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
    let liveConsecutiveEmptyFrames = 0;
    let liveLowConfidenceFrames = 0;
    let explicitDeviceTiltDeg = null;
    let detectedDeviceTiltDeg = null;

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

    try {
      window.addEventListener("devicemotion", (ev) => {
        const g = ev && ev.accelerationIncludingGravity;
        if (!g || typeof g.x !== "number" || typeof g.y !== "number") return;
        const ax = Math.abs(g.x);
        const ay = Math.abs(g.y);
        if (ax > 4.5 && ax > ay * 1.4) {
          // Landscape-left (top pointing left, floor on left edge of portrait screen) -> -90
          // Landscape-right (top pointing right, floor on right edge of portrait screen) -> +90
          detectedDeviceTiltDeg = g.x > 0 ? -90 : 90;
        } else if (ay > 4.5 && ay > ax * 1.4) {
          detectedDeviceTiltDeg = 0;
        }
      }, { passive: true });
    } catch (e) {}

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

    /**
     * Scores a candidate MediaPipe pose in oriented canvas coordinates (Y+ = downward).
     * Favors high core body landmark visibility and physically upright or floor-planked
     * anatomy (shoulders above or level with hips/ankles), penalizing inverted candidates.
     */
    function scorePoseOrientation(rawList) {
      if (!rawList || rawList.length < 29) {
        return { score: -1, meanVis: 0 };
      }
      const coreIndices = [11, 12, 23, 24, 25, 26, 27, 28];
      let visSum = 0;
      for (let i = 0; i < coreIndices.length; i++) {
        const lm = rawList[coreIndices[i]];
        visSum += lm && lm.visibility !== undefined ? lm.visibility : 0.5;
      }
      const meanVis = visSum / coreIndices.length;

      const shoulderY = (rawList[11].y + rawList[12].y) / 2;
      const hipY = (rawList[23].y + rawList[24].y) / 2;
      const ankleY = (rawList[27].y + rawList[28].y) / 2;
      const shoulderX = (rawList[11].x + rawList[12].x) / 2;
      const ankleX = (rawList[27].x + rawList[28].x) / 2;

      const dx = Math.abs(shoulderX - ankleX);
      const dy = ankleY - shoulderY;

      let orientationBonus = 0;
      if (shoulderY < hipY + 0.04 && hipY < ankleY + 0.08) {
        // Upright standing, squat, lunge, high knees, wall sit
        orientationBonus = 0.35;
      } else if (dx >= Math.abs(dy) * 0.45 && shoulderY <= ankleY + 0.16) {
        // Horizontal plank, push-up, or sit-up with torso above/level with floor
        orientationBonus = 0.30;
      } else if (shoulderY > ankleY + 0.18) {
        // Strongly penalize upside-down candidates
        orientationBonus = -0.40;
      }

      return { score: meanVis + orientationBonus, meanVis };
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
        const vidW = liveVideo.videoWidth || 640;
        const vidH = liveVideo.videoHeight || 480;
        const maxDim = 256;
        const scale = maxDim / Math.max(vidW, vidH, 1);
        const targetW = Math.max(1, Math.round(vidW * scale));
        const targetH = Math.max(1, Math.round(vidH * scale));

        const baseTs = Math.round(tInferStart);
        let appliedRotationDeg = preferredRotationDeg;
        let result = null;

        const shouldRecalibrate =
          liveConsecutiveEmptyFrames >= 8 || liveLowConfidenceFrames >= 12;

        if (!shouldRecalibrate) {
          // Fast path: 1 inference pass per frame at sticky preferredRotationDeg (24-30 FPS)
          drawOrientedFrame(liveVideo, vidW, vidH, targetW, targetH, preferredRotationDeg);
          result = runLandmarkerOnCanvas(baseTs);
          appliedRotationDeg = preferredRotationDeg;

          const fastRaw =
            result && result.landmarks && result.landmarks.length > 0
              ? result.landmarks[0]
              : null;
          if (!fastRaw || fastRaw.length < 29) {
            liveConsecutiveEmptyFrames += 1;
          } else {
            liveConsecutiveEmptyFrames = 0;
            const evalScore = scorePoseOrientation(fastRaw);
            if (evalScore.meanVis < 0.35 || evalScore.score < 0.40) {
              liveLowConfidenceFrames += 1;
            } else {
              liveLowConfidenceFrames = 0;
            }
          }
        } else {
          // Recalibrate across [0, 90, -90] to lock onto physical gravity-upright orientation
          const probeRotations = [0, 90, -90];
          let bestScore = -1;
          let bestResult = null;
          let bestRot = preferredRotationDeg;

          for (let i = 0; i < probeRotations.length; i++) {
            const rotDeg = probeRotations[i];
            drawOrientedFrame(liveVideo, vidW, vidH, targetW, targetH, rotDeg);
            const candidateResult = runLandmarkerOnCanvas(baseTs + i);
            const candidateRaw =
              candidateResult && candidateResult.landmarks && candidateResult.landmarks.length > 0
                ? candidateResult.landmarks[0]
                : null;
            if (candidateRaw && candidateRaw.length >= 29) {
              const { score } = scorePoseOrientation(candidateRaw);
              if (score > bestScore) {
                bestScore = score;
                bestResult = candidateResult;
                bestRot = rotDeg;
              }
            }
          }

          if (bestResult && bestScore > 0.25) {
            result = bestResult;
            appliedRotationDeg = bestRot;
            preferredRotationDeg = bestRot;
            liveConsecutiveEmptyFrames = 0;
            liveLowConfidenceFrames = 0;
          } else {
            // Avoid probing every single frame when nobody is in front of the camera
            liveConsecutiveEmptyFrames = 0;
            liveLowConfidenceFrames = 0;
          }
        }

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

        // Dual coordinate spaces:
        // - analysisLandmarks: gravity-upright (Y+ points to physical floor) for biomechanics
        // - renderLandmarks: inverse-rotated back to 0° <video> space for 100% pixel-locked overlay
        const analysisLandmarks = formatLandmarks(rawLandmarks);
        const renderLandmarks =
          rawLandmarks && rawLandmarks.length > 0
            ? rawLandmarks.map((lm) => inverseRotateLandmark(lm, appliedRotationDeg))
            : [];

        // Draw skeleton on the EXACT same frame as <video> (0ms visual lag, full 24-30 FPS)
        drawSkeletonOnOverlay(renderLandmarks);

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
            frameWidth: vidW,
            frameHeight: vidH,
            appliedRotationDeg,
            delegate: activeDelegate,
            landmarks: renderLandmarks,
            analysisLandmarks: analysisLandmarks,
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
      preferredRotationDeg = 0;
      liveConsecutiveEmptyFrames = 0;
      liveLowConfidenceFrames = 0;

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

    window.setDeviceTilt = function(tiltDeg) {
      if (tiltDeg === 0 || tiltDeg === 90 || tiltDeg === -90) {
        explicitDeviceTiltDeg = tiltDeg;
      } else {
        explicitDeviceTiltDeg = null;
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
      liveConsecutiveEmptyFrames = 0;
      liveLowConfidenceFrames = 0;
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

    window.processBase64Frame = function(base64Data, timestampMs, frameId, isPortraitViewfinder, facingMode) {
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
      const portraitViewfinder = isPortraitViewfinder !== false;
      if (facingMode === "user" || facingMode === "environment") {
        currentFacingMode = facingMode;
      }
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
          // 1. Always try sticky preferredRotationDeg first (fast single-pass path).
          // 2. If that fails (no body or very low quality), probe [-90, 90, 0] to lock onto
          //    the gravity-upright orientation regardless of portrait/landscape phone tilt.
          const candidateRotations = [preferredRotationDeg];
          for (const deg of [-90, 90, 0]) {
            if (!candidateRotations.includes(deg)) {
              candidateRotations.push(deg);
            }
          }

          let result = null;
          let appliedRotationDeg = preferredRotationDeg;
          let bestScore = -1;

          // First pass: sticky orientation
          drawOrientedFrame(img, srcW, srcH, targetWidth, targetHeight, candidateRotations[0]);
          const firstResult = runLandmarkerOnCanvas(Number(timestampMs) || Date.now());
          const firstRaw =
            firstResult && firstResult.landmarks && firstResult.landmarks.length > 0
              ? firstResult.landmarks[0]
              : null;
          if (firstRaw && firstRaw.length >= 29) {
            const firstEval = scorePoseOrientation(firstRaw);
            result = firstResult;
            appliedRotationDeg = candidateRotations[0];
            bestScore = firstEval.score;
          }

          // Probe remaining candidates only when sticky pass found no pose or poor orientation score
          if (bestScore < 0.45) {
            for (let i = 1; i < candidateRotations.length; i++) {
              const rotDeg = candidateRotations[i];
              drawOrientedFrame(img, srcW, srcH, targetWidth, targetHeight, rotDeg);
              const candidateResult = runLandmarkerOnCanvas((Number(timestampMs) || Date.now()) + i);
              const candidateRaw =
                candidateResult && candidateResult.landmarks && candidateResult.landmarks.length > 0
                  ? candidateResult.landmarks[0]
                  : null;
              if (candidateRaw && candidateRaw.length >= 29) {
                const { score } = scorePoseOrientation(candidateRaw);
                if (score > bestScore) {
                  bestScore = score;
                  result = candidateResult;
                  appliedRotationDeg = rotDeg;
                  preferredRotationDeg = rotDeg;
                }
              }
            }
          }

          const tInferEnd = performance.now();
          const inferDurationMs = Math.round(tInferEnd - tInferStart);

          const rawDetected =
            result && result.landmarks && result.landmarks.length > 0
              ? result.landmarks[0]
              : [];

          // 1. analysisLandmarks: gravity-upright (Y+ points toward physical floor)
          const analysisLandmarks = formatLandmarks(rawDetected);

          // 2. Undo our own canvas rotation back into the decoded JPEG frame space
          const jpegLandmarks =
            rawDetected.length > 0
              ? rawDetected.map((lm) => inverseRotateLandmark(lm, appliedRotationDeg))
              : [];

          // 3. Android EXIF accelerometer compensation:
          // When takePictureAsync({ skipProcessing: false }) returns an EXIF-rotated landscape JPEG
          // (srcW > srcH) while CameraView is locked to portrait (portraitViewfinder === true),
          // un-rotate the landscape JPEG coordinates back into portrait CameraView sensor space
          // so renderLandmarks NEVER float 90° off the user's body.
          let renderLandmarks = jpegLandmarks;
          let effectiveFrameW = srcW;
          let effectiveFrameH = srcH;

          if (portraitViewfinder && srcW > srcH) {
            const exifCompensationDeg =
              explicitDeviceTiltDeg === 90 || explicitDeviceTiltDeg === -90
                ? explicitDeviceTiltDeg
                : detectedDeviceTiltDeg === 90 || detectedDeviceTiltDeg === -90
                ? detectedDeviceTiltDeg
                : -90;
            renderLandmarks = jpegLandmarks.map((lm) =>
              inverseRotateLandmark(lm, exifCompensationDeg)
            );
            effectiveFrameW = Math.min(srcW, srcH);
            effectiveFrameH = Math.max(srcW, srcH);
          }

          const worldLandmarks =
            result && result.worldLandmarks && result.worldLandmarks.length > 0
              ? formatLandmarks(result.worldLandmarks[0])
              : [];

          sendToRN({
            type: "POSE_RESULT",
            source: "native_capture",
            timestampMs: timestampMs || Date.now(),
            frameId: frameId || 0,
            inferDurationMs,
            decodeDurationMs,
            frameWidth: effectiveFrameW,
            frameHeight: effectiveFrameH,
            appliedRotationDeg,
            delegate: activeDelegate,
            landmarks: renderLandmarks,
            analysisLandmarks: analysisLandmarks,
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
        liveConsecutiveEmptyFrames = 0;
        liveLowConfidenceFrames = 0;
        isBusy = false;
      } catch (e) {}
    };

    sendToRN({ type: "WEBVIEW_READY" });
    initPoseLandmarker();
  </script>
</body>
</html>`;
