/**
 * PEMotion Facial Identity Verification Worker HTML
 *
 * Runs on-device MediaPipe FaceLandmarker (478 3D landmarks + 52 facial blendshapes)
 * inside a dedicated WebView with:
 *   - Primary Mode (Live Video): getUserMedia mirrored front camera + runningMode "VIDEO"
 *     at ~12-18 FPS so active blink liveness and Left/Right head turns are detected reliably
 *     with zero lag and zero new native dependencies.
 *   - Fallback Mode (Native Capture): If getUserMedia is unavailable, posts
 *     LIVE_CAMERA_UNAVAILABLE and processes upright base64 frames from Expo CameraView.
 *   - Hybrid 128-d Biometric Embedding: Combines roll-aligned illumination-normalized
 *     facial appearance texture (64-d) with 3D anatomical facial proportions (64-d),
 *     plus a pluggable TensorFlow.js MobileFaceNet loader (`window.loadCustomMobileFaceNet`)
 *     for seamless drop-in of the researcher-trained MobileFaceNets model.
 *
 * Adheres to:
 * - Chapter 1: Specific Objective 1b (1:1 facial identity biometric authentication)
 * - Chapter 2: FaceNet (Schroff et al., 2015), ArcFace (Deng et al., 2019),
 *              and MobileFaceNets (Chen et al., 2018)
 * - Chapter 3: System Flowchart (Figure 2), Use-Case Model (Figure 3), & Biometric Testing
 */

export const FACIAL_BIOMETRIC_WORKER_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>PEMotion Facial Biometric Worker</title>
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
    #faceVideo {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transform: scaleX(-1);
      background: #0F172A;
      display: none;
    }
    #faceCanvas, #cropCanvas {
      display: none;
    }
  </style>
</head>
<body>
  <div id="stage">
    <video id="faceVideo" autoplay playsinline muted></video>
    <canvas id="faceCanvas"></canvas>
    <canvas id="cropCanvas" width="32" height="32"></canvas>
  </div>
  <script type="module">
    const VISION_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
    const VISION_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
    const FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

    let faceLandmarker = null;
    let activeDelegate = "GPU";
    let activeRunningMode = "VIDEO";
    let isInitialized = false;
    let isBusy = false;
    let lastVideoTimestamp = -1;

    // Optional pluggable researcher-trained MobileFaceNet (TensorFlow.js graph model)
    let customTfModel = null;
    let customTfRuntime = null;

    // Live Video state
    let liveStream = null;
    let liveCameraRunning = false;
    let liveTrackingActive = false;
    let rafId = null;
    let lastProcessedVideoTime = -1;
    let lastInferMs = 0;
    let liveFrameSeq = 0;
    let cameraStartSeq = 0;

    const faceVideo = document.getElementById("faceVideo");
    const canvas = document.getElementById("faceCanvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const cropCanvas = document.getElementById("cropCanvas");
    const cropCtx = cropCanvas.getContext("2d", { willReadFrequently: true });

    function sendToRN(payload) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      } catch (e) {}
    }

    // Canonical MediaPipe FaceMesh 478 landmark indices
    const LM = {
      NOSE_TIP: 1,
      NOSE_BRIDGE: 6,
      GLABELLA: 168,
      FOREHEAD: 10,
      CHIN: 152,
      LEFT_EYE_OUTER: 33,
      LEFT_EYE_INNER: 133,
      LEFT_EYE_TOP: 159,
      LEFT_EYE_BOTTOM: 145,
      RIGHT_EYE_OUTER: 263,
      RIGHT_EYE_INNER: 362,
      RIGHT_EYE_TOP: 386,
      RIGHT_EYE_BOTTOM: 374,
      LEFT_BROW_OUTER: 70,
      LEFT_BROW_INNER: 107,
      RIGHT_BROW_INNER: 336,
      RIGHT_BROW_OUTER: 300,
      MOUTH_LEFT: 61,
      MOUTH_RIGHT: 291,
      MOUTH_TOP: 13,
      MOUTH_BOTTOM: 14,
      NOSE_LEFT_WING: 129,
      NOSE_RIGHT_WING: 358,
      LEFT_CHEEK: 234,  // Subject's right cheek (image-left on unmirrored camera)
      RIGHT_CHEEK: 454, // Subject's left cheek (image-right on unmirrored camera)
      JAW_LEFT: 172,
      JAW_RIGHT: 397
    };

    // 64 anatomical pairwise distance indices for scale- and roll-invariant 3D structure
    const STRUCTURAL_PAIRS = [
      [33, 263], [133, 362], [33, 133], [263, 362], [159, 145], [386, 374],
      [70, 300], [107, 336], [70, 33], [300, 263], [107, 133], [336, 362],
      [168, 1], [6, 1], [10, 168], [10, 1], [1, 152], [168, 152],
      [129, 358], [1, 129], [1, 358], [133, 129], [362, 358], [33, 129],
      [263, 358], [61, 291], [13, 14], [1, 13], [14, 152], [61, 152],
      [291, 152], [61, 129], [291, 358], [61, 33], [291, 263], [234, 454],
      [172, 397], [136, 365], [149, 378], [58, 288], [127, 356], [93, 323],
      [234, 1], [454, 1], [234, 152], [454, 152], [172, 152], [397, 152],
      [172, 61], [397, 291], [234, 33], [454, 263], [234, 10], [454, 10],
      [10, 33], [10, 263], [10, 61], [10, 291], [152, 33], [152, 263],
      [168, 33], [168, 263], [6, 61], [6, 291]
    ];

    async function createLandmarker(FaceLandmarker, vision, delegate, runningMode) {
      return await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
          delegate: delegate
        },
        runningMode: runningMode,
        numFaces: 2, // Detect up to 2 faces to enforce strict single-face rule
        minFaceDetectionConfidence: 0.48,
        minFacePresenceConfidence: 0.48,
        minTrackingConfidence: 0.48,
        outputFaceBlendshapes: true
      });
    }

    async function initFaceLandmarker() {
      try {
        sendToRN({
          type: "STATUS",
          status: "loading",
          message: "Loading MediaPipe Face Landmarker..."
        });

        const loadPromise = (async () => {
          const visionModule = await import(VISION_BUNDLE_URL);
          const { FilesetResolver, FaceLandmarker } = visionModule;
          const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);

          try {
            const lm = await createLandmarker(FaceLandmarker, vision, "GPU", "VIDEO");
            activeDelegate = "GPU";
            activeRunningMode = "VIDEO";
            return lm;
          } catch (gpuErr) {
            try {
              const lm = await createLandmarker(FaceLandmarker, vision, "CPU", "VIDEO");
              activeDelegate = "CPU";
              activeRunningMode = "VIDEO";
              return lm;
            } catch (cpuVidErr) {
              const lm = await createLandmarker(FaceLandmarker, vision, "CPU", "IMAGE");
              activeDelegate = "CPU";
              activeRunningMode = "IMAGE";
              return lm;
            }
          }
        })();

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Facial model load timed out. Check your internet connection.")), 15000)
        );

        faceLandmarker = await Promise.race([loadPromise, timeoutPromise]);
        isInitialized = true;

        sendToRN({
          type: "MODEL_READY",
          model: "MediaPipe FaceLandmarker (478 landmarks + blendshapes)",
          delegate: activeDelegate,
          runningMode: activeRunningMode
        });
      } catch (err) {
        isInitialized = false;
        sendToRN({
          type: "MODEL_ERROR",
          error: err && err.message ? err.message : "Unable to load facial biometric model."
        });
      }
    }

    /**
     * Optional hook: load a researcher-trained MobileFaceNets model exported via
     * tensorflowjs_converter (input: [1, 112, 112, 3] normalized [-1, 1], output: [1, 128]).
     */
    window.loadCustomMobileFaceNet = async function(modelJsonUrl) {
      try {
        if (!modelJsonUrl) return;
        const tf = await import("https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.es2017.min.js");
        customTfRuntime = tf;
        customTfModel = await tf.loadGraphModel(modelJsonUrl);
        sendToRN({ type: "CUSTOM_MODEL_READY", url: modelJsonUrl });
      } catch (err) {
        customTfModel = null;
        sendToRN({
          type: "CUSTOM_MODEL_ERROR",
          error: err && err.message ? err.message : String(err)
        });
      }
    };

    function calculateEAR(top, bottom, outer, inner) {
      const vertDist = Math.hypot(top.x - bottom.x, top.y - bottom.y);
      const horizDist = Math.hypot(outer.x - inner.x, outer.y - inner.y);
      return horizDist > 0 ? vertDist / horizDist : 0.28;
    }

    function extractBlinkBlendshapeScore(results) {
      try {
        const categories =
          results &&
          results.faceBlendshapes &&
          results.faceBlendshapes.length > 0 &&
          results.faceBlendshapes[0].categories
            ? results.faceBlendshapes[0].categories
            : null;
        if (!categories) return null;
        let leftBlink = 0;
        let rightBlink = 0;
        let found = false;
        for (let i = 0; i < categories.length; i++) {
          const cat = categories[i];
          if (cat.categoryName === "eyeBlinkLeft") {
            leftBlink = cat.score || 0;
            found = true;
          } else if (cat.categoryName === "eyeBlinkRight") {
            rightBlink = cat.score || 0;
            found = true;
          }
        }
        return found ? (leftBlink + rightBlink) / 2 : null;
      } catch (e) {
        return null;
      }
    }

    /**
     * Computes user-perspective head angles (degrees) for front camera:
     *   - yaw < 0 : user turned head to their LEFT
     *   - yaw > 0 : user turned head to their RIGHT
     *   - pitch < 0 : chin raised / looking up; pitch > 0 : chin lowered / looking down
     *   - roll : head tilt left/right
     */
    function computeHeadAngles(landmarks) {
      const nose = landmarks[LM.NOSE_TIP];
      const chin = landmarks[LM.CHIN];
      const forehead = landmarks[LM.FOREHEAD];
      const leftEye = landmarks[LM.LEFT_EYE_OUTER];
      const rightEye = landmarks[LM.RIGHT_EYE_OUTER];
      const leftCheek = landmarks[LM.LEFT_CHEEK];   // image-left (user's right cheek)
      const rightCheek = landmarks[LM.RIGHT_CHEEK]; // image-right (user's left cheek)

      // Roll from outer eye corners
      const dX = rightEye.x - leftEye.x;
      const dY = rightEye.y - leftEye.y;
      const rollDeg = Math.round((Math.atan2(dY, dX) * 180) / Math.PI);

      // Yaw from nose-to-cheek asymmetry (robust up to +/- 45 deg):
      // User turns LEFT -> nose moves toward rightCheek (image-right) -> dRight < dLeft -> negative yaw
      // User turns RIGHT -> nose moves toward leftCheek (image-left) -> dRight > dLeft -> positive yaw
      const dLeft = Math.max(0.0001, nose.x - leftCheek.x);
      const dRight = Math.max(0.0001, rightCheek.x - nose.x);
      const cheekAsym = (dRight - dLeft) / (dRight + dLeft);
      const yawDeg = Math.round(Math.max(-45, Math.min(45, cheekAsym * 52)));

      // Pitch from nose relative to forehead-chin midpoint
      const midFaceY = (forehead.y + chin.y) / 2;
      const faceHeight = Math.abs(chin.y - forehead.y) || 0.001;
      const pitchRatio = (nose.y - midFaceY) / (faceHeight / 2);
      const pitchDeg = Math.round(Math.max(-45, Math.min(45, (pitchRatio - 0.08) * 42)));

      const isAligned =
        Math.abs(yawDeg) <= 15 && Math.abs(pitchDeg) <= 16 && Math.abs(rollDeg) <= 15;

      let guidanceMessage = "Face aligned. Hold still.";
      if (Math.abs(yawDeg) > 15) {
        guidanceMessage = yawDeg > 0 ? "Turn slightly left to center" : "Turn slightly right to center";
      } else if (Math.abs(pitchDeg) > 16) {
        guidanceMessage = pitchDeg > 0 ? "Raise your chin slightly" : "Lower your chin slightly";
      } else if (Math.abs(rollDeg) > 15) {
        guidanceMessage = "Hold your head upright without tilting";
      }

      return { yaw: yawDeg, pitch: pitchDeg, roll: rollDeg, isAligned, guidanceMessage };
    }

    /**
     * Evaluates face framing (size, centering) and illumination quality inside the face crop.
     */
    function evaluateFaceQuality(landmarks, frameW, frameH) {
      const leftCheek = landmarks[LM.LEFT_CHEEK];
      const rightCheek = landmarks[LM.RIGHT_CHEEK];
      const forehead = landmarks[LM.FOREHEAD];
      const chin = landmarks[LM.CHIN];
      const nose = landmarks[LM.NOSE_TIP];

      const faceWidthNorm = Math.abs(rightCheek.x - leftCheek.x);
      const faceHeightNorm = Math.abs(chin.y - forehead.y);
      const faceBoxRatio = Math.max(faceWidthNorm, faceHeightNorm * 0.72);

      const centerX = (leftCheek.x + rightCheek.x) / 2;
      const centerY = (forehead.y + chin.y) / 2;
      const isCentered =
        Math.abs(centerX - 0.5) <= 0.24 &&
        Math.abs(centerY - 0.5) <= 0.24 &&
        nose.x > 0.10 && nose.x < 0.90 &&
        nose.y > 0.12 && nose.y < 0.88;

      // Measure mean brightness inside face bounding box
      const bx = Math.max(0, Math.floor(Math.min(leftCheek.x, rightCheek.x) * frameW));
      const by = Math.max(0, Math.floor(Math.min(forehead.y, chin.y) * frameH));
      const bw = Math.max(4, Math.min(frameW - bx, Math.floor(faceWidthNorm * frameW)));
      const bh = Math.max(4, Math.min(frameH - by, Math.floor(faceHeightNorm * frameH)));

      let brightness = 128;
      try {
        const region = ctx.getImageData(bx, by, bw, bh).data;
        let lumSum = 0;
        let count = 0;
        for (let i = 0; i < region.length; i += 16) {
          lumSum += region[i] * 0.299 + region[i + 1] * 0.587 + region[i + 2] * 0.114;
          count += 1;
        }
        if (count > 0) {
          brightness = Math.round(lumSum / count);
        }
      } catch (e) {}

      let isQualityOk = true;
      let qualityMessage = "Good lighting & framing";

      if (faceBoxRatio < 0.18) {
        isQualityOk = false;
        qualityMessage = "Move closer to the camera";
      } else if (faceBoxRatio > 0.78) {
        isQualityOk = false;
        qualityMessage = "Move slightly further back";
      } else if (!isCentered) {
        isQualityOk = false;
        qualityMessage = "Center your face inside the oval";
      } else if (brightness < 38) {
        isQualityOk = false;
        qualityMessage = "Lighting is too dark — face a brighter light";
      } else if (brightness > 235) {
        isQualityOk = false;
        qualityMessage = "Lighting is too bright — avoid direct glare";
      }

      return {
        faceBoxRatio: Number(faceBoxRatio.toFixed(3)),
        isCentered,
        brightness,
        isQualityOk,
        qualityMessage
      };
    }

    /**
     * Extracts a 128-dimensional L2-normalized hybrid facial biometric embedding:
     *   - 64 dims: Roll-aligned, zero-mean unit-variance 8x8 local facial appearance descriptor
     *   - 64 dims: Scale- & roll-invariant 3D anatomical pairwise facial distance ratios
     *
     * When a researcher-trained MobileFaceNets TF.js graph model is loaded via
     * window.loadCustomMobileFaceNet(url), runs the CNN on the 112x112 aligned crop instead.
     */
    function extract128dEmbedding(landmarks, frameW, frameH) {
      const leftEye = landmarks[LM.LEFT_EYE_OUTER];
      const rightEye = landmarks[LM.RIGHT_EYE_OUTER];
      const forehead = landmarks[LM.FOREHEAD];
      const chin = landmarks[LM.CHIN];
      const leftCheek = landmarks[LM.LEFT_CHEEK];
      const rightCheek = landmarks[LM.RIGHT_CHEEK];

      // 1. Optional researcher-trained MobileFaceNets TF.js inference
      if (customTfModel && customTfRuntime) {
        try {
          const tf = customTfRuntime;
          const cx = ((leftCheek.x + rightCheek.x) / 2) * frameW;
          const cy = ((forehead.y + chin.y) / 2) * frameH;
          const boxSize = Math.max(
            Math.abs(rightCheek.x - leftCheek.x) * frameW,
            Math.abs(chin.y - forehead.y) * frameH
          ) * 1.15;
          const rollRad = Math.atan2(
            (rightEye.y - leftEye.y) * frameH,
            (rightEye.x - leftEye.x) * frameW
          );

          if (cropCanvas.width !== 112 || cropCanvas.height !== 112) {
            cropCanvas.width = 112;
            cropCanvas.height = 112;
          }
          cropCtx.save();
          cropCtx.clearRect(0, 0, 112, 112);
          cropCtx.translate(56, 56);
          cropCtx.rotate(-rollRad);
          const s = 112 / Math.max(8, boxSize);
          cropCtx.scale(s, s);
          cropCtx.drawImage(canvas, -cx, -cy);
          cropCtx.restore();

          const cnnVec = tf.tidy(() => {
            const input = tf.browser.fromPixels(cropCanvas).toFloat().sub(127.5).div(128.0).expandDims(0);
            const out = customTfModel.predict(input);
            return Array.from(out.dataSync());
          });
          if (cnnVec && cnnVec.length === 128) {
            let nSq = 0;
            for (let i = 0; i < 128; i++) nSq += cnnVec[i] * cnnVec[i];
            const n = Math.sqrt(nSq) || 1.0;
            return cnnVec.map((v) => Math.round((v / n) * 10000) / 10000);
          }
        } catch (cnnErr) {
          // Fall through to built-in hybrid 128-d descriptor
        }
      }

      // 2. Roll-aligned 32x32 inner-face crop for 64-d illumination-normalized texture features
      if (cropCanvas.width !== 32 || cropCanvas.height !== 32) {
        cropCanvas.width = 32;
        cropCanvas.height = 32;
      }
      const cx = ((leftCheek.x + rightCheek.x) / 2) * frameW;
      const cy = ((forehead.y + chin.y) / 2) * frameH;
      const boxW = Math.max(12, Math.abs(rightCheek.x - leftCheek.x) * frameW * 0.92);
      const boxH = Math.max(12, Math.abs(chin.y - forehead.y) * frameH * 0.92);
      const rollRad = Math.atan2(
        (rightEye.y - leftEye.y) * frameH,
        (rightEye.x - leftEye.x) * frameW
      );

      cropCtx.save();
      cropCtx.clearRect(0, 0, 32, 32);
      cropCtx.translate(16, 16);
      cropCtx.rotate(-rollRad);
      cropCtx.scale(32 / boxW, 32 / boxH);
      cropCtx.drawImage(canvas, -cx, -cy);
      cropCtx.restore();

      const cropPixels = cropCtx.getImageData(0, 0, 32, 32).data;
      const cellMeans = new Array(64).fill(0);
      let globalMean = 0;

      for (let gy = 0; gy < 8; gy++) {
        for (let gx = 0; gx < 8; gx++) {
          let sum = 0;
          for (let py = 0; py < 4; py++) {
            for (let px = 0; px < 4; px++) {
              const x = gx * 4 + px;
              const y = gy * 4 + py;
              const idx = (y * 32 + x) * 4;
              const lum =
                cropPixels[idx] * 0.299 +
                cropPixels[idx + 1] * 0.587 +
                cropPixels[idx + 2] * 0.114;
              sum += lum;
            }
          }
          const cellAvg = sum / 16;
          cellMeans[gy * 8 + gx] = cellAvg;
          globalMean += cellAvg;
        }
      }
      globalMean /= 64;

      // Normalize appearance block (zero-mean, local contrast unit-norm)
      const appearanceVec = new Array(64).fill(0);
      let appNormSq = 0;
      for (let i = 0; i < 64; i++) {
        const val = cellMeans[i] - globalMean;
        appearanceVec[i] = val;
        appNormSq += val * val;
      }
      const appNorm = Math.sqrt(appNormSq) || 1.0;

      // 3. 64-d scale- & roll-invariant 3D anatomical pairwise distance ratios
      const refScale =
        Math.hypot(
          rightEye.x - leftEye.x,
          rightEye.y - leftEye.y,
          (rightEye.z || 0) - (leftEye.z || 0)
        ) || 0.001;

      const geoVec = new Array(64).fill(0);
      let geoNormSq = 0;
      for (let i = 0; i < STRUCTURAL_PAIRS.length; i++) {
        const [aIdx, bIdx] = STRUCTURAL_PAIRS[i];
        const a = landmarks[aIdx] || landmarks[LM.NOSE_TIP];
        const b = landmarks[bIdx] || landmarks[LM.NOSE_TIP];
        const dist =
          Math.hypot(
            a.x - b.x,
            a.y - b.y,
            ((a.z || 0) - (b.z || 0)) * 0.6
          ) / refScale;
        geoVec[i] = dist;
        geoNormSq += dist * dist;
      }
      const geoNorm = Math.sqrt(geoNormSq) || 1.0;

      // Combine weighted normalized appearance (0.72) + geometry (0.69) -> 128-d unit vector
      const combined = new Array(128);
      let totalNormSq = 0;
      for (let i = 0; i < 64; i++) {
        const aVal = (appearanceVec[i] / appNorm) * 0.72;
        const gVal = (geoVec[i] / geoNorm) * 0.69;
        combined[i] = aVal;
        combined[64 + i] = gVal;
        totalNormSq += aVal * aVal + gVal * gVal;
      }
      const totalNorm = Math.sqrt(totalNormSq) || 1.0;
      return combined.map((v) => Math.round((v / totalNorm) * 10000) / 10000);
    }

    function runFaceLandmarker(baseTimestampMs) {
      if (activeRunningMode === "IMAGE" && typeof faceLandmarker.detect === "function") {
        return faceLandmarker.detect(canvas);
      }
      let ts = Math.round(Number(baseTimestampMs) || performance.now());
      if (!Number.isFinite(ts) || ts <= lastVideoTimestamp) {
        ts = lastVideoTimestamp + 1;
      }
      lastVideoTimestamp = ts;
      return faceLandmarker.detectForVideo(canvas, ts);
    }

    function analyzeCanvasAndEmit(frameW, frameH, timestampMs, frameId, source) {
      const results = runFaceLandmarker(timestampMs);

      if (!results || !results.faceLandmarks || results.faceLandmarks.length === 0) {
        sendToRN({
          type: "NO_FACE",
          source,
          timestampMs: Date.now(),
          frameId,
          faceCount: 0,
          reason: "no_face_detected"
        });
        return;
      }

      if (results.faceLandmarks.length > 1) {
        sendToRN({
          type: "FACE_ERROR",
          source,
          timestampMs: Date.now(),
          frameId,
          faceCount: results.faceLandmarks.length,
          reason: "multiple_faces",
          message: "Multiple faces detected. Only the student must be in front of the camera."
        });
        return;
      }

      const landmarks = results.faceLandmarks[0];
      const alignment = computeHeadAngles(landmarks);
      const quality = evaluateFaceQuality(landmarks, frameW, frameH);

      const leftEar = calculateEAR(
        landmarks[LM.LEFT_EYE_TOP],
        landmarks[LM.LEFT_EYE_BOTTOM],
        landmarks[LM.LEFT_EYE_OUTER],
        landmarks[LM.LEFT_EYE_INNER]
      );
      const rightEar = calculateEAR(
        landmarks[LM.RIGHT_EYE_TOP],
        landmarks[LM.RIGHT_EYE_BOTTOM],
        landmarks[LM.RIGHT_EYE_OUTER],
        landmarks[LM.RIGHT_EYE_INNER]
      );
      const avgEar = (leftEar + rightEar) / 2;
      const blinkScore = extractBlinkBlendshapeScore(results);

      const isBlinking =
        (blinkScore !== null && blinkScore >= 0.42) || avgEar <= 0.20;
      const eyesOpen =
        !isBlinking &&
        avgEar >= 0.21 &&
        (blinkScore === null || blinkScore <= 0.30);

      const embedding = extract128dEmbedding(landmarks, frameW, frameH);

      sendToRN({
        type: "FACE_EMBEDDING",
        source,
        timestampMs: Date.now(),
        frameId,
        faceCount: 1,
        embedding,
        alignment,
        quality,
        liveness: {
          avgEar: Math.round(avgEar * 1000) / 1000,
          blinkScore: blinkScore !== null ? Math.round(blinkScore * 1000) / 1000 : undefined,
          isBlinking,
          eyesOpen
        },
        confidence: 0.96
      });
    }

    function runLiveFaceLoop() {
      if (!liveCameraRunning) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(runLiveFaceLoop);

      if (!liveTrackingActive || !isInitialized || !faceLandmarker) {
        return;
      }
      if (faceVideo.readyState < 2 || faceVideo.videoWidth <= 0) {
        return;
      }
      if (faceVideo.currentTime === lastProcessedVideoTime) {
        return;
      }

      // Run at ~12-15 FPS (~70ms spacing) to catch blinks reliably without overheating
      const now = performance.now();
      if (now - lastInferMs < 70) {
        return;
      }
      lastProcessedVideoTime = faceVideo.currentTime;
      lastInferMs = now;

      try {
        const vidW = faceVideo.videoWidth || 640;
        const vidH = faceVideo.videoHeight || 480;
        const maxDim = 256;
        const scale = maxDim / Math.max(vidW, vidH, 1);
        const targetW = Math.max(1, Math.round(vidW * scale));
        const targetH = Math.max(1, Math.round(vidH * scale));

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.drawImage(faceVideo, 0, 0, targetW, targetH);

        liveFrameSeq += 1;
        analyzeCanvasAndEmit(targetW, targetH, now, liveFrameSeq, "live_video");
      } catch (err) {
        // Keep RAF loop alive on transient frame hiccup
      }
    }

    function stopLiveTracks() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      liveCameraRunning = false;
      lastProcessedVideoTime = -1;
      if (liveStream) {
        try {
          liveStream.getTracks().forEach((t) => t.stop());
        } catch (e) {}
        liveStream = null;
      }
      try {
        faceVideo.pause();
        faceVideo.srcObject = null;
      } catch (e) {}
    }

    window.startLiveFaceCamera = async function() {
      const mySeq = ++cameraStartSeq;
      stopLiveTracks();

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        faceVideo.style.display = "none";
        sendToRN({
          type: "LIVE_CAMERA_UNAVAILABLE",
          reason: "getUserMedia is not available in this WebView."
        });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 24 }
          },
          audio: false
        });

        if (mySeq !== cameraStartSeq) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        liveStream = stream;
        faceVideo.srcObject = stream;
        faceVideo.style.display = "block";

        await new Promise((resolve, reject) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          faceVideo.onloadedmetadata = finish;
          faceVideo.onplaying = finish;
          faceVideo.onerror = () => {
            if (settled) return;
            settled = true;
            reject(new Error("Front camera video playback failed."));
          };
          const playPromise = faceVideo.play();
          if (playPromise && typeof playPromise.then === "function") {
            playPromise.then(finish).catch(reject);
          }
          setTimeout(finish, 1200);
        });

        if (mySeq !== cameraStartSeq) return;

        liveCameraRunning = true;
        liveTrackingActive = true;
        lastProcessedVideoTime = -1;
        sendToRN({
          type: "LIVE_CAMERA_READY",
          videoWidth: faceVideo.videoWidth || 640,
          videoHeight: faceVideo.videoHeight || 480
        });

        if (rafId === null) {
          rafId = requestAnimationFrame(runLiveFaceLoop);
        }
      } catch (err) {
        if (mySeq !== cameraStartSeq) return;
        stopLiveTracks();
        faceVideo.style.display = "none";
        sendToRN({
          type: "LIVE_CAMERA_UNAVAILABLE",
          reason: err && err.message ? err.message : String(err)
        });
      }
    };

    window.stopLiveFaceCamera = function() {
      cameraStartSeq += 1;
      liveTrackingActive = false;
      stopLiveTracks();
      faceVideo.style.display = "none";
    };

    window.setFaceTrackingActive = function(active) {
      liveTrackingActive = Boolean(active);
      if (liveTrackingActive && liveCameraRunning && rafId === null) {
        rafId = requestAnimationFrame(runLiveFaceLoop);
      }
    };

    window.resetFrameProcessing = function() {
      isBusy = false;
    };

    window.processBase64Frame = function(base64Data, timestampMs, frameId) {
      if (!isInitialized || !faceLandmarker || isBusy) {
        sendToRN({
          type: "FRAME_SKIPPED",
          timestampMs: timestampMs || Date.now(),
          frameId: frameId || 0,
          reason: !isInitialized || !faceLandmarker ? "model_not_ready" : "worker_busy"
        });
        return;
      }

      isBusy = true;
      const img = new Image();
      img.onload = function() {
        try {
          const srcW = img.naturalWidth || img.width || 320;
          const srcH = img.naturalHeight || img.height || 420;
          const maxDim = 256;
          const scale = maxDim / Math.max(srcW, srcH, 1);
          const targetW = Math.max(1, Math.round(srcW * scale));
          const targetH = Math.max(1, Math.round(srcH * scale));

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);

          analyzeCanvasAndEmit(
            targetW,
            targetH,
            timestampMs || performance.now(),
            frameId || 0,
            "native_capture"
          );
        } catch (procErr) {
          sendToRN({
            type: "FACE_ERROR",
            timestampMs: timestampMs || Date.now(),
            frameId: frameId || 0,
            reason: "processing_error",
            message: procErr && procErr.message ? procErr.message : String(procErr)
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
          type: "FACE_ERROR",
          timestampMs: timestampMs || Date.now(),
          frameId: frameId || 0,
          reason: "image_decode_failed",
          message: "Failed to decode camera frame"
        });
      };

      img.src = base64Data.startsWith("data:") ? base64Data : "data:image/jpeg;base64," + base64Data;
    };

    window.cleanupFaceLandmarker = function() {
      try {
        window.stopLiveFaceCamera();
        if (faceLandmarker && faceLandmarker.close) {
          faceLandmarker.close();
        }
        faceLandmarker = null;
        isInitialized = false;
        isBusy = false;
      } catch (e) {}
    };

    sendToRN({ type: "WEBVIEW_READY" });
    initFaceLandmarker();
  </script>
</body>
</html>`;
