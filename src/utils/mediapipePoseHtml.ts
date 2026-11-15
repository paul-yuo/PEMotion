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
    const canvas = document.getElementById("frameCanvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    function sendToRN(payload) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      } catch (e) {}
    }

    async function createLandmarkerWithFallback(PoseLandmarker, vision, delegate, modelUrl) {
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: delegate
        },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.35,
        minPosePresenceConfidence: 0.35,
        minTrackingConfidence: 0.35
      });
    }

    async function initPoseLandmarker() {
      try {
        sendToRN({ type: "STATUS", status: "loading_model", message: "Loading MediaPipe Pose Landmarker model..." });
        const visionModule = await import(VISION_BUNDLE_URL);
        const { FilesetResolver, PoseLandmarker } = visionModule;

        const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);

        try {
          try {
            poseLandmarker = await createLandmarkerWithFallback(PoseLandmarker, vision, "GPU", POSE_MODEL_LITE_URL);
          } catch (liteGpuErr) {
            poseLandmarker = await createLandmarkerWithFallback(PoseLandmarker, vision, "GPU", POSE_MODEL_FULL_URL);
          }
          activeDelegate = "GPU";
        } catch (gpuError) {
          console.warn("MediaPipe GPU delegate unavailable, falling back to CPU", gpuError);
          try {
            poseLandmarker = await createLandmarkerWithFallback(PoseLandmarker, vision, "CPU", POSE_MODEL_LITE_URL);
          } catch (liteCpuErr) {
            poseLandmarker = await createLandmarkerWithFallback(PoseLandmarker, vision, "CPU", POSE_MODEL_FULL_URL);
          }
          activeDelegate = "CPU";
        }

        sendToRN({
          type: "MODEL_READY",
          model: "pose_landmarker (33 body landmarks)",
          delegate: activeDelegate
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
    };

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
          const maxDim = 320;
          const scale = maxDim / Math.max(srcW, srcH, 1);
          const targetWidth = Math.max(1, Math.round(srcW * scale));
          const targetHeight = Math.max(1, Math.round(srcH * scale));
          if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
            canvas.width = targetWidth;
            canvas.height = targetHeight;
          }
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          // Guarantee strictly monotonically increasing timestamp required by detectForVideo()
          let videoTimestamp = Number(timestampMs);
          if (!Number.isFinite(videoTimestamp) || videoTimestamp <= lastVideoTimestamp) {
            videoTimestamp = lastVideoTimestamp + 1;
          }
          lastVideoTimestamp = videoTimestamp;

          const tInferStart = performance.now();
          let result = poseLandmarker.detectForVideo(canvas, videoTimestamp);
          let effectiveFrameW = srcW;
          let effectiveFrameH = srcH;

          // Fallback for Android devices where raw camera buffer is unrotated landscape (srcW > srcH)
          if ((!result || !result.landmarks || result.landmarks.length === 0) && srcW > srcH) {
            const rotW = targetHeight;
            const rotH = targetWidth;
            canvas.width = rotW;
            canvas.height = rotH;
            ctx.save();
            ctx.translate(rotW / 2, rotH / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.drawImage(img, -targetWidth / 2, -targetHeight / 2, targetWidth, targetHeight);
            ctx.restore();
            lastVideoTimestamp = videoTimestamp + 1;
            result = poseLandmarker.detectForVideo(canvas, lastVideoTimestamp);
            if (result && result.landmarks && result.landmarks.length > 0) {
              effectiveFrameW = srcH;
              effectiveFrameH = srcW;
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
        isBusy = false;
      } catch (e) {}
    };

    initPoseLandmarker();
  </script>
</body>
</html>`;

