/**
 * PEMotion Phase 2 — MediaPipe Pose Landmarker Live Video & Fallback Inference Worker HTML
 *
 * Runs Google's official @mediapipe/tasks-vision PoseLandmarker inside a dedicated
 * WebView context so WASM/WebGL tensor operations never block the React Native UI thread.
 *
 * Primary Mode (Live Video):
 *   - Opens live camera via navigator.mediaDevices.getUserMedia()
 *   - Renders full-bleed <video> + synchronized <canvas> directly on top (0ms visual lag)
 *   - Runs PoseLandmarker in runningMode: "VIDEO" (GPU primary, CPU fallback) at 24-30 FPS
 *   - Posts throttled (~15-20 Hz) POSE_RESULT messages with both 2D landmarks and 3D worldLandmarks
 *
 * Fallback Mode (Native Capture):
 *   - If getUserMedia is unavailable or denied, posts LIVE_CAMERA_UNAVAILABLE
 *   - Processes base64 still frames via window.processBase64Frame() with inverse 2D rotation
 *     so landmarks never shift off the body when orientation probing rotates the frame
 *
 * Exclusively uses PoseLandmarker (33 body landmarks). Does NOT load FaceLandmarker
 * or any facial recognition / identity verification models.
 */

export const MEDIAPIPE_POSE_WORKER_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>PEMotion MediaPipe Pose Landmarker Worker</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0F172A;
    }
    #stage {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0F172A;
    }
    #liveVideo {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      background: #0F172A;
      display: none;
    }
    #overlayCanvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      display: none;
    }
    #frameCanvas {
      display: none;
    }
  </style>
</head>
<body>
  <div id="stage">
    <video id="liveVideo" autoplay playsinline muted></video>
    <canvas id="overlayCanvas"></canvas>
    <canvas id="frameCanvas"></canvas>
  </div>
  <script type="module">
    const VISION_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
    const VISION_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
    const POSE_MODEL_LITE_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
    const POSE_MODEL_FULL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";

    const BODY_SKELETON_CONNECTIONS = [
      [11, 12], [11, 23], [12, 24], [23, 24],
      [11, 13], [13, 15],
      [12, 14], [14, 16],
      [23, 25], [25, 27],
      [24, 26], [26, 28]
    ];

    let poseLandmarker = null;
    let isBusy = false;
    let lastVideoTimestamp = -1;
    let activeDelegate = "GPU";
    let activeRunningMode = "VIDEO";
    let preferredRotationDeg = 0;

    // Live Video Mode state
    let liveStream = null;
    let liveCameraRunning = false;
    let liveTrackingActive = false;
    let currentFacingMode = "user";
    let skeletonColor = "#4ADE80";
    let rafId = null;
    let lastProcessedVideoTime = -1;
    let lastPostTimeMs = 0;
    let liveFrameSequence = 0;
    let cameraSwitchSeq = 0;

    const liveVideo = document.getElementById("liveVideo");
    const overlayCanvas = document.getElementById("overlayCanvas");
    const overlayCtx = overlayCanvas.getContext("2d");
    const canvas = document.getElementById("frameCanvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    function sendToRN(payload) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      } catch (e) {}
    }

    function formatLandmarks(rawList) {
      if (!rawList || rawList.length === 0) return [];
      return rawList.map((lm) => ({
        x: Number(lm.x.toFixed(4)),
        y: Number(lm.y.toFixed(4)),
        z: Number((lm.z || 0).toFixed(4)),
        visibility: lm.visibility !== undefined ? Number(lm.visibility.toFixed(3)) : 0.9
      }));
    }

    function inverseRotateLandmark(lm, rotationDeg) {
      const normalizedRot = ((rotationDeg % 360) + 360) % 360;
      let x = lm.x;
      let y = lm.y;
      if (normalizedRot === 90) {
        // drawOrientedFrame +90 CW: x_c = 1 - v, y_c = u => inverse: u = y_c, v = 1 - x_c
        x = lm.y;
        y = 1 - lm.x;
      } else if (normalizedRot === 270) {
        // drawOrientedFrame -90 CCW: x_c = v, y_c = 1 - u => inverse: u = 1 - y_c, v = x_c
        x = 1 - lm.y;
        y = lm.x;
      } else if (normalizedRot === 180) {
        // drawOrientedFrame 180: x_c = 1 - u, y_c = 1 - v => inverse: u = 1 - x_c, v = 1 - y_c
        x = 1 - lm.x;
        y = 1 - lm.y;
      }
      return {
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        z: Number((lm.z || 0).toFixed(4)),
        visibility: lm.visibility !== undefined ? Number(lm.visibility.toFixed(3)) : 0.9
      };
    }

    function clearOverlayCanvas() {
      if (!overlayCtx) return;
      overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
      overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    }

    function drawSkeletonOnOverlay(landmarks) {
      if (!overlayCtx) return;
      const viewW = window.innerWidth || overlayCanvas.clientWidth || 320;
      const viewH = window.innerHeight || overlayCanvas.clientHeight || 420;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.round(viewW * dpr));
      const targetH = Math.max(1, Math.round(viewH * dpr));
      if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
        overlayCanvas.width = targetW;
        overlayCanvas.height = targetH;
      }

      overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      overlayCtx.clearRect(0, 0, viewW, viewH);

      if (!landmarks || landmarks.length < 29) return;

      const vidW = liveVideo.videoWidth || 640;
      const vidH = liveVideo.videoHeight || 480;
      const videoAspect = vidW / Math.max(1, vidH);
      const viewAspect = viewW / Math.max(1, viewH);

      // Exact object-fit: cover crop transform matching <video>
      let drawW = viewW;
      let drawH = viewH;
      let offsetX = 0;
      let offsetY = 0;
      if (viewAspect > videoAspect) {
        drawW = viewW;
        drawH = viewW / videoAspect;
        offsetY = (viewH - drawH) / 2;
      } else {
        drawH = viewH;
        drawW = viewH * videoAspect;
        offsetX = (viewW - drawW) / 2;
      }

      const mirror = currentFacingMode === "user";
      const minVis = 0.20;
      const mapPt = (lm) => ({
        x: offsetX + (mirror ? 1 - lm.x : lm.x) * drawW,
        y: offsetY + lm.y * drawH
      });

      // Draw bones
      overlayCtx.strokeStyle = skeletonColor;
      overlayCtx.lineWidth = 3.5;
      overlayCtx.lineCap = "round";
      overlayCtx.beginPath();
      for (let i = 0; i < BODY_SKELETON_CONNECTIONS.length; i++) {
        const [aIdx, bIdx] = BODY_SKELETON_CONNECTIONS[i];
        const a = landmarks[aIdx];
        const b = landmarks[bIdx];
        if (!a || !b) continue;
        if ((a.visibility !== undefined && a.visibility < minVis) ||
            (b.visibility !== undefined && b.visibility < minVis)) {
          continue;
        }
        const p1 = mapPt(a);
        const p2 = mapPt(b);
        overlayCtx.moveTo(p1.x, p1.y);
        overlayCtx.lineTo(p2.x, p2.y);
      }
      overlayCtx.stroke();

      // Draw body joint nodes (indices 11..28 only — no facial landmarks)
      overlayCtx.fillStyle = "#FFFFFF";
      overlayCtx.strokeStyle = skeletonColor;
      overlayCtx.lineWidth = 2.5;
      for (let idx = 11; idx <= 28; idx++) {
        const lm = landmarks[idx];
        if (!lm || (lm.visibility !== undefined && lm.visibility < minVis)) continue;
        const pt = mapPt(lm);
        overlayCtx.beginPath();
        overlayCtx.arc(pt.x, pt.y, 5.2, 0, Math.PI * 2);
        overlayCtx.fill();
        overlayCtx.stroke();
      }
    }

    function runLiveVideoLoop() {
      if (!liveCameraRunning) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(runLiveVideoLoop);

      if (!liveTrackingActive) {
        clearOverlayCanvas();
        return;
      }

      if (!poseLandmarker || liveVideo.readyState < 2 || liveVideo.videoWidth <= 0) {
        return;
      }

      // Only run inference when a new camera frame has arrived
      if (liveVideo.currentTime === lastProcessedVideoTime) {
        return;
      }
      lastProcessedVideoTime = liveVideo.currentTime;

      try {
        const tInferStart = performance.now();
        let videoTs = Math.round(tInferStart);
        if (!Number.isFinite(videoTs) || videoTs <= lastVideoTimestamp) {
          videoTs = lastVideoTimestamp + 1;
        }
        lastVideoTimestamp = videoTs;

        const result =
          activeRunningMode === "VIDEO" && typeof poseLandmarker.detectForVideo === "function"
            ? poseLandmarker.detectForVideo(liveVideo, videoTs)
            : poseLandmarker.detect(liveVideo);

        const tInferEnd = performance.now();
        const inferDurationMs = Math.round(tInferEnd - tInferStart);

        const rawLandmarks =
          result && result.landmarks && result.landmarks.length > 0
            ? result.landmarks[0]
            : null;
        const rawWorldLandmarks =
          result && result.worldLandmarks && result.worldLandmarks.length > 0
            ? result.worldLandmarks[0]
            : null;

        // Draw skeleton on the EXACT same frame as <video> (0ms visual lag, full 24-30 FPS)
        drawSkeletonOnOverlay(rawLandmarks);

        // Throttle React Native state bridge messages to ~15-18 Hz (every ~55ms)
        if (tInferEnd - lastPostTimeMs >= 55) {
          lastPostTimeMs = tInferEnd;
          liveFrameSequence += 1;
          sendToRN({
            type: "POSE_RESULT",
            source: "live_video",
            timestampMs: Date.now(),
            frameId: liveFrameSequence,
            inferDurationMs,
            decodeDurationMs: 0,
            frameWidth: liveVideo.videoWidth || 640,
            frameHeight: liveVideo.videoHeight || 480,
            delegate: activeDelegate,
            landmarks: formatLandmarks(rawLandmarks),
            worldLandmarks: formatLandmarks(rawWorldLandmarks)
          });
        }
      } catch (err) {
        // Keep RAF loop alive on transient frame hiccup
      }
    }

    function stopMediaTracks() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      liveCameraRunning = false;
      lastProcessedVideoTime = -1;
      if (liveStream) {
        try {
          liveStream.getTracks().forEach((track) => track.stop());
        } catch (e) {}
        liveStream = null;
      }
      try {
        liveVideo.pause();
        liveVideo.srcObject = null;
      } catch (e) {}
      clearOverlayCanvas();
    }

    async function startLiveCameraInternal(facing) {
      const mySeq = ++cameraSwitchSeq;
      const requestedFacing = facing === "environment" ? "environment" : "user";
      currentFacingMode = requestedFacing;

      stopMediaTracks();

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        liveVideo.style.display = "none";
        overlayCanvas.style.display = "none";
        sendToRN({
          type: "LIVE_CAMERA_UNAVAILABLE",
          reason: "navigator.mediaDevices.getUserMedia is not available in this WebView."
        });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: requestedFacing,
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30 }
          },
          audio: false
        });

        // Guard against stale async completion if another switch/stop happened
        if (mySeq !== cameraSwitchSeq) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        liveStream = stream;
        liveVideo.srcObject = stream;
        liveVideo.style.transform = requestedFacing === "user" ? "scaleX(-1)" : "none";
        liveVideo.style.display = "block";
        overlayCanvas.style.display = "block";

        await new Promise((resolve, reject) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          liveVideo.onloadedmetadata = finish;
          liveVideo.onplaying = finish;
          liveVideo.onerror = () => {
            if (settled) return;
            settled = true;
            reject(new Error("Video element failed to play live camera stream."));
          };
          const playPromise = liveVideo.play();
          if (playPromise && typeof playPromise.then === "function") {
            playPromise.then(finish).catch(reject);
          }
          setTimeout(finish, 1200);
        });

        if (mySeq !== cameraSwitchSeq) return;

        liveCameraRunning = true;
        lastProcessedVideoTime = -1;
        sendToRN({
          type: "LIVE_CAMERA_READY",
          facingMode: requestedFacing,
          videoWidth: liveVideo.videoWidth || 640,
          videoHeight: liveVideo.videoHeight || 480
        });

        if (rafId === null) {
          rafId = requestAnimationFrame(runLiveVideoLoop);
        }
      } catch (err) {
        if (mySeq !== cameraSwitchSeq) return;
        stopMediaTracks();
        liveVideo.style.display = "none";
        overlayCanvas.style.display = "none";
        sendToRN({
          type: "LIVE_CAMERA_UNAVAILABLE",
          reason: err && err.message ? (err.name ? err.name + ": " + err.message : err.message) : String(err)
        });
      }
    }

    window.startLiveCamera = function(facing) {
      startLiveCameraInternal(facing || currentFacingMode);
    };

    window.stopLiveCamera = function() {
      cameraSwitchSeq += 1;
      stopMediaTracks();
      liveVideo.style.display = "none";
      overlayCanvas.style.display = "none";
    };

    window.setFacingMode = function(facing) {
      const normalized = facing === "environment" ? "environment" : "user";
      startLiveCameraInternal(normalized);
    };

    window.setLiveTrackingActive = function(active) {
      liveTrackingActive = Boolean(active);
      if (!liveTrackingActive) {
        clearOverlayCanvas();
      } else if (liveCameraRunning && rafId === null) {
        rafId = requestAnimationFrame(runLiveVideoLoop);
      }
    };

    window.pauseLiveTracking = function() {
      window.setLiveTrackingActive(false);
    };

    window.resumeLiveTracking = function() {
      window.setLiveTrackingActive(true);
    };

    window.setSkeletonColor = function(hexColor) {
      if (typeof hexColor === "string" && hexColor.length > 0) {
        skeletonColor = hexColor;
      }
    };

    async function createLandmarkerWithFallback(PoseLandmarker, vision, delegate, modelUrl, runningMode) {
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: delegate
        },
        runningMode: runningMode,
        numPoses: 1,
        minPoseDetectionConfidence: 0.28,
        minPosePresenceConfidence: 0.28,
        minTrackingConfidence: 0.28
      });
    }

    async function initWithModeAndDelegate(PoseLandmarker, vision, delegate, runningMode) {
      try {
        return await createLandmarkerWithFallback(PoseLandmarker, vision, delegate, POSE_MODEL_LITE_URL, runningMode);
      } catch (liteErr) {
        return await createLandmarkerWithFallback(PoseLandmarker, vision, delegate, POSE_MODEL_FULL_URL, runningMode);
      }
    }

    async function initPoseLandmarker() {
      try {
        sendToRN({ type: "STATUS", status: "loading_model", message: "Loading MediaPipe Pose Landmarker model..." });
        const visionModule = await import(VISION_BUNDLE_URL);
        const { FilesetResolver, PoseLandmarker } = visionModule;

        const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);

        // Primary: runningMode "VIDEO" with GPU delegate -> CPU fallback (fast temporal tracking)
        try {
          poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "GPU", "VIDEO");
          activeDelegate = "GPU";
          activeRunningMode = "VIDEO";
        } catch (gpuVidErr) {
          try {
            poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "CPU", "VIDEO");
            activeDelegate = "CPU";
            activeRunningMode = "VIDEO";
          } catch (cpuVidErr) {
            try {
              poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "GPU", "IMAGE");
              activeDelegate = "GPU";
              activeRunningMode = "IMAGE";
            } catch (gpuImgErr) {
              poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "CPU", "IMAGE");
              activeDelegate = "CPU";
              activeRunningMode = "IMAGE";
            }
          }
        }

        sendToRN({
          type: "MODEL_READY",
          model: "pose_landmarker (33 body landmarks)",
          delegate: activeDelegate,
          runningMode: activeRunningMode
        });
      } catch (err) {
        sendToRN({
          type: "MODEL_ERROR",
          error: err && err.message ? err.message : String(err)
        });
      }
    }

    window.resetFrameProcessing = function() {
      isBusy = false;
      preferredRotationDeg = 0;
    };

    function drawOrientedFrame(img, srcW, srcH, targetW, targetH, rotationDeg) {
      const normalizedRot = ((rotationDeg % 360) + 360) % 360;
      if (normalizedRot === 90 || normalizedRot === 270) {
        const rotW = targetH;
        const rotH = targetW;
        if (canvas.width !== rotW || canvas.height !== rotH) {
          canvas.width = rotW;
          canvas.height = rotH;
        }
        ctx.save();
        ctx.translate(rotW / 2, rotH / 2);
        ctx.rotate(normalizedRot === 90 ? Math.PI / 2 : -Math.PI / 2);
        ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
        ctx.restore();
        return { width: srcH, height: srcW };
      } else if (normalizedRot === 180) {
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.save();
        ctx.translate(targetW / 2, targetH / 2);
        ctx.rotate(Math.PI);
        ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
        ctx.restore();
        return { width: srcW, height: srcH };
      } else {
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        return { width: srcW, height: srcH };
      }
    }

    function runLandmarkerOnCanvas(baseTimestampMs) {
      if (activeRunningMode === "IMAGE" && typeof poseLandmarker.detect === "function") {
        return poseLandmarker.detect(canvas);
      }
      let videoTimestamp = Number(baseTimestampMs);
      if (!Number.isFinite(videoTimestamp) || videoTimestamp <= lastVideoTimestamp) {
        videoTimestamp = lastVideoTimestamp + 1;
      }
      lastVideoTimestamp = videoTimestamp;
      return poseLandmarker.detectForVideo(canvas, videoTimestamp);
    }

    window.processBase64Frame = function(base64Data, timestampMs, frameId) {
      if (!poseLandmarker || isBusy) {
        sendToRN({
          type: "FRAME_SKIPPED",
          timestampMs: timestampMs || Date.now(),
          frameId: frameId || 0,
          reason: !poseLandmarker ? "model_not_ready" : "worker_busy"
        });
        return;
      }
      isBusy = true;
      const tDecodeStart = performance.now();
      const img = new Image();
      img.onload = function() {
        const tDecodeEnd = performance.now();
        const decodeDurationMs = Math.round(tDecodeEnd - tDecodeStart);
        try {
          const srcW = img.naturalWidth || img.width || 320;
          const srcH = img.naturalHeight || img.height || 420;
          // Match BlazePose native 256x256 input tensor scale for fast WebGL/CPU inference
          const maxDim = 256;
          const scale = maxDim / Math.max(srcW, srcH, 1);
          const targetWidth = Math.max(1, Math.round(srcW * scale));
          const targetHeight = Math.max(1, Math.round(srcH * scale));

          const tInferStart = performance.now();

          // Build ordered orientation candidates:
          // 1. Always try the sticky preferredRotationDeg first (single-pass fast path once calibrated).
          // 2. If uncalibrated (preferredRotationDeg === 0) and raw image is landscape (srcW > srcH),
          //    probe -90 (270° CCW, typical front sensor) and +90 (90° CW, typical rear sensor) if 0° yields no pose.
          const candidateRotations = [preferredRotationDeg];
          if (srcW > srcH) {
            for (const deg of [-90, 90, 0]) {
              if (!candidateRotations.includes(deg)) {
                candidateRotations.push(deg);
              }
            }
          } else if (preferredRotationDeg !== 0) {
            candidateRotations.push(0);
          }

          let result = null;
          let appliedRotationDeg = 0;

          for (let i = 0; i < candidateRotations.length; i++) {
            const rotDeg = candidateRotations[i];
            drawOrientedFrame(img, srcW, srcH, targetWidth, targetHeight, rotDeg);
            const candidateResult = runLandmarkerOnCanvas((Number(timestampMs) || Date.now()) + i);
            if (i === 0) {
              result = candidateResult;
              appliedRotationDeg = rotDeg;
            }
            if (candidateResult && candidateResult.landmarks && candidateResult.landmarks.length > 0) {
              result = candidateResult;
              appliedRotationDeg = rotDeg;
              preferredRotationDeg = rotDeg;
              break;
            }
          }

          const tInferEnd = performance.now();
          const inferDurationMs = Math.round(tInferEnd - tInferStart);

          // Apply exact inverse 2D rotation so landmarks stay locked to the original frame orientation
          const poseLandmarks =
            result && result.landmarks && result.landmarks.length > 0
              ? result.landmarks[0].map((lm) => inverseRotateLandmark(lm, appliedRotationDeg))
              : [];

          const worldLandmarks =
            result && result.worldLandmarks && result.worldLandmarks.length > 0
              ? formatLandmarks(result.worldLandmarks[0])
              : [];

          // Because landmarks are inverse-rotated back into original image coordinates,
          // report original srcW/srcH dimensions for exact center-crop alignment
          const effectiveFrameW = srcW;
          const effectiveFrameH = srcH;

          sendToRN({
            type: "POSE_RESULT",
            source: "native_capture",
            timestampMs: timestampMs || Date.now(),
            frameId: frameId || 0,
            inferDurationMs,
            decodeDurationMs,
            frameWidth: effectiveFrameW,
            frameHeight: effectiveFrameH,
            delegate: activeDelegate,
            landmarks: poseLandmarks,
            worldLandmarks: worldLandmarks
          });
        } catch (detectErr) {
          sendToRN({
            type: "DETECT_ERROR",
            frameId: frameId || 0,
            error: detectErr && detectErr.message ? detectErr.message : String(detectErr)
          });
        } finally {
          img.onload = null;
          img.onerror = null;
          img.src = "";
          isBusy = false;
        }
      };
      img.onerror = function() {
        img.onload = null;
        img.onerror = null;
        img.src = "";
        isBusy = false;
        sendToRN({
          type: "DETECT_ERROR",
          frameId: frameId || 0,
          error: "Failed to decode camera frame image"
        });
      };
      img.src = "data:image/jpeg;base64," + base64Data;
    };

    window.cleanupPoseLandmarker = function() {
      try {
        window.stopLiveCamera();
        if (poseLandmarker && poseLandmarker.close) {
          poseLandmarker.close();
        }
        poseLandmarker = null;
        lastVideoTimestamp = -1;
        preferredRotationDeg = 0;
        isBusy = false;
      } catch (e) {}
    };

    sendToRN({ type: "WEBVIEW_READY" });
    initPoseLandmarker();
  </script>
</body>
</html>`;
