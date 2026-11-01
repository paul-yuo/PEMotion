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
    const POSE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

    let poseLandmarker = null;
    let isBusy = false;
    const canvas = document.getElementById("frameCanvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    function sendToRN(payload) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      } catch (e) {}
    }

    async function initPoseLandmarker() {
      try {
        sendToRN({ type: "STATUS", status: "loading_model", message: "Loading MediaPipe Pose Landmarker model..." });
        const visionModule = await import(VISION_BUNDLE_URL);
        const { FilesetResolver, PoseLandmarker } = visionModule;

        const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);

        try {
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: POSE_MODEL_URL,
              delegate: "GPU"
            },
            runningMode: "IMAGE",
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
          });
        } catch (gpuError) {
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: POSE_MODEL_URL,
              delegate: "CPU"
            },
            runningMode: "IMAGE",
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
          });
        }

        sendToRN({
          type: "MODEL_READY",
          model: "pose_landmarker_lite (33 body landmarks)"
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
        sendToRN({ type: "FRAME_SKIPPED", timestampMs, frameId: frameId || 0 });
        return;
      }
      isBusy = true;
      const img = new Image();
      img.onload = function() {
        try {
          const targetWidth = 256;
          const scale = targetWidth / (img.width || 256);
          const targetHeight = Math.max(1, Math.round((img.height || 256) * scale));
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          const result = poseLandmarker.detect(canvas);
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
            landmarks: poseLandmarks
          });
        } catch (detectErr) {
          sendToRN({
            type: "DETECT_ERROR",
            frameId: frameId || 0,
            error: detectErr && detectErr.message ? detectErr.message : String(detectErr)
          });
        } finally {
          isBusy = false;
        }
      };
      img.onerror = function() {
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
      } catch (e) {}
    };

    initPoseLandmarker();
  </script>
</body>
</html>`;

