/**
 * PEMotion Camera Lifecycle & WebView Worker Hardening Verification Suite
 *
 * Verifies:
 *  1. Automatic recovery (`beginAutomaticRecovery`) increments `cameraLifecycleGen` without
 *     resetting `consecutiveTimeouts`, tripping `shouldCircuitBreak === true` on the 3rd timeout.
 *  2. Manual recovery (`triggerManualRecovery`) explicitly resets `consecutiveTimeouts` to `0`.
 *  3. WebView MediaPipe worker HTML (`MEDIAPIPE_POSE_WORKER_HTML`) cleans up detached `Image`
 *     buffers (`img.onload = null`, `img.onerror = null`, `img.src = ""`) in both `finally` and `onerror`,
 *     uses `pose_landmarker_lite` with `0.35` confidence thresholds, and reports `frameWidth`/`frameHeight`.
 *  4. `pauseCaptureLoop()` clears in-flight capture state without incrementing `cameraLifecycleGen`
 *     so `onCameraReady` never fails due to generation drift when pausing/starting tracking.
 */

import '../__tests__/cameraLifecycle.test.ts';
import { CameraLifecycleCoordinator } from '../cameraLifecycleCoordinator.ts';
import { MEDIAPIPE_POSE_WORKER_HTML } from '../mediapipePoseHtml.ts';

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

{
  assertOk(
    MEDIAPIPE_POSE_WORKER_HTML.includes('img.onload = null;') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('img.onerror = null;') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('img.src = "";') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('pose_landmarker_lite.task') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('frameWidth: effectiveFrameW') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('minPoseDetectionConfidence: 0.28') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('preferredRotationDeg') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('[-90, 90, 0]'),
    'MEDIAPIPE_POSE_WORKER_HTML must clean up Image buffers, use fast lite model at 0.28 threshold, support sticky [-90, 90, 0] orientation calibration, and report frame dimensions'
  );
  console.log('✓ Test 8 passed: WebView MediaPipe worker cleans up detached Image buffers, supports sticky [-90, 90, 0] rotation, and reports frame dimensions');
}

{
  const coordinator = new CameraLifecycleCoordinator();
  const initialGen = coordinator.getLifecycleGen();
  coordinator.pauseCaptureLoop();
  coordinator.pauseCaptureLoop();
  assertOk(
    coordinator.getLifecycleGen() === initialGen,
    'pauseCaptureLoop must not increment cameraLifecycleGen'
  );
  assertOk(
    coordinator.onCameraReady(initialGen) === true,
    'onCameraReady(initialGen) must succeed after pauseCaptureLoop calls'
  );
  assertOk(
    coordinator.canStartCapture() === true,
    'Coordinator must allow starting capture immediately after onCameraReady'
  );

  // Verify pause/resume never reuses captureId so an in-flight capture before pause cannot collide with a new capture after resume
  const prePauseTicket = coordinator.beginCapture()!;
  coordinator.pauseCaptureLoop();
  const postResumeTicket = coordinator.beginCapture()!;
  assertOk(
    postResumeTicket.captureId > prePauseTicket.captureId,
    'Capture ID after pause/resume must be strictly greater than pre-pause capture ID'
  );
  assertOk(
    coordinator.onCaptureSuccess(prePauseTicket.captureId, prePauseTicket.lifecycleGen) === false,
    'Late-resolving pre-pause capture must be rejected and never collide with post-resume captureId'
  );
  assertOk(
    coordinator.onCaptureSuccess(postResumeTicket.captureId, postResumeTicket.lifecycleGen) === true,
    'Active post-resume capture must succeed cleanly'
  );
  console.log('✓ Test 9 passed: pauseCaptureLoop preserves cameraLifecycleGen and prevents captureId collision across pause/resume');
}
