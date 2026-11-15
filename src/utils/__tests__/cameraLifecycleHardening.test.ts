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
      MEDIAPIPE_POSE_WORKER_HTML.includes('frameWidth: effectiveFrameW'),
    'MEDIAPIPE_POSE_WORKER_HTML must clean up Image buffers, use fast lite model, and report frame dimensions'
  );
  console.log('✓ Test 8 passed: WebView MediaPipe worker cleans up detached Image buffers and reports frame dimensions');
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
  console.log('✓ Test 9 passed: pauseCaptureLoop preserves cameraLifecycleGen and keeps CameraView ready');
}
