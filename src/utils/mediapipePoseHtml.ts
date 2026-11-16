/**
 * PEMotion Phase 2 — MediaPipe Pose Landmarker Inference Worker HTML
 *
 * Runs Google's official @mediapipe/tasks-vision PoseLandmarker inside a dedicated
 * WebView context so WASM/WebGL tensor operations never block the React Native UI thread.
 *
 * Exclusively uses PoseLandmarker (33 body landmarks). Does NOT load FaceLandmarker
 * or any facial recognition / identity verification models.
 */

export const MEDIAPIPE_POSE_WORKER_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PEMotion MediaPipe Pose Landmarker Worker</title>
</head>
<body style="margin:0;padding:0;background:transparent;overflow:hidden;">
  <canvas id="frameCanvas" style="display:none;"></canvas>
  <script type="module">
    const VISION_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
    const VISION_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
    const POSE_MODEL_LITE_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
    const POSE_MODEL_FULL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";

    let poseLandmarker = null;
    let isBusy = false;
    let lastVideoTimestamp = -1;
    let activeDelegate = "GPU";
    let activeRunningMode = "IMAGE";
    let preferredRotationDeg = 0;
    const canvas = document.getElementById("frameCanvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    function sendToRN(payload) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      } catch (e) {}
    }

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

        // Prefer IMAGE runningMode for still-capture frames so full-frame BlazePose person detection
        // runs on every frame without getting stuck on stale temporal ROI crops or canvas dimension changes.
        try {
          poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "GPU", "IMAGE");
          activeDelegate = "GPU";
          activeRunningMode = "IMAGE";
        } catch (gpuImgErr) {
          try {
            poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "CPU", "IMAGE");
            activeDelegate = "CPU";
            activeRunningMode = "IMAGE";
          } catch (cpuImgErr) {
            try {
              poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "GPU", "VIDEO");
              activeDelegate = "GPU";
              activeRunningMode = "VIDEO";
            } catch (gpuVidErr) {
              poseLandmarker = await initWithModeAndDelegate(PoseLandmarker, vision, "CPU", "VIDEO");
              activeDelegate = "CPU";
              activeRunningMode = "VIDEO";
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
          let effectiveFrameW = srcW;
          let effectiveFrameH = srcH;

          for (let i = 0; i < candidateRotations.length; i++) {
            const rotDeg = candidateRotations[i];
            const dims = drawOrientedFrame(img, srcW, srcH, targetWidth, targetHeight, rotDeg);
            const candidateResult = runLandmarkerOnCanvas((Number(timestampMs) || Date.now()) + i);
            if (i === 0) {
              result = candidateResult;
              effectiveFrameW = dims.width;
              effectiveFrameH = dims.height;
            }
            if (candidateResult && candidateResult.landmarks && candidateResult.landmarks.length > 0) {
              result = candidateResult;
              effectiveFrameW = dims.width;
              effectiveFrameH = dims.height;
              preferredRotationDeg = rotDeg;
              break;
            }
          }

          const tInferEnd = performance.now();
          const inferDurationMs = Math.round(tInferEnd - tInferStart);

          const poseLandmarks =
            result && result.landmarks && result.landmarks.length > 0
              ? result.landmarks[0].map((lm) => ({
                  x: Number(lm.x.toFixed(4)),
                  y: Number(lm.y.toFixed(4)),
                  z: Number(lm.z.toFixed(4)),
                  visibility: lm.visibility !== undefined ? Number(lm.visibility.toFixed(3)) : 0.9
                }))
              : [];

          sendToRN({
            type: "POSE_RESULT",
            timestampMs: timestampMs || Date.now(),
            frameId: frameId || 0,
            inferDurationMs,
            decodeDurationMs,
            frameWidth: effectiveFrameW,
            frameHeight: effectiveFrameH,
            delegate: activeDelegate,
            landmarks: poseLandmarks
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
        if (poseLandmarker && poseLandmarker.close) {
          poseLandmarker.close();
        }
        poseLandmarker = null;
        lastVideoTimestamp = -1;
        preferredRotationDeg = 0;
        isBusy = false;
      } catch (e) {}
    };

    initPoseLandmarker();
  </script>
</body>
</html>`;

