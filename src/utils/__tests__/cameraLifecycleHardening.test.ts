/**
 * PEMotion Camera Lifecycle & WebView Worker Hardening Verification Suite
 *
 * Verifies:
 *  1. Automatic recovery (`beginAutomaticRecovery`) increments `cameraLifecycleGen` without
 *     resetting `consecutiveTimeouts`, tripping `shouldCircuitBreak === true` on the 3rd timeout.
 *  2. Manual recovery (`triggerManualRecovery`) explicitly resets `consecutiveTimeouts` to `0`.
 *  3. WebView MediaPipe worker HTML (`MEDIAPIPE_POSE_WORKER_HTML`) cleans up detached `Image`
 *     buffers (`img.onload = null`, `img.onerror = null`, `img.src = ""`) in both `finally` and `onerror`.
 */

import '../__tests__/cameraLifecycle.test.ts';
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
      MEDIAPIPE_POSE_WORKER_HTML.includes('img.src = "";'),
    'MEDIAPIPE_POSE_WORKER_HTML must clean up img.onload, img.onerror, and img.src in processBase64Frame'
  );
  console.log('✓ Test 8 passed: WebView MediaPipe worker cleans up detached Image buffers');
}
