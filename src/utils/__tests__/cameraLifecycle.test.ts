/**
 * PEMotion Camera Lifecycle & Capture Synchronization Unit Tests
 *
 * Validates:
 *  1. Normal capture lifecycle (beginCapture -> onCaptureSuccess)
 *  2. Timed-out capture rejection (stale late-resolving promises discarded)
 *  3. Bounded recovery & circuit breaker (max 3 consecutive timeouts -> camera_unavailable)
 *  4. Camera toggle re-entrancy protection and generation invalidation
 *  5. Manual recovery after circuit breaker trips
 *  6. Lifecycle generation mismatch rejection
 */

import { CameraLifecycleCoordinator } from '../cameraLifecycleCoordinator.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`FAIL: ${message}\nExpected: ${String(expected)}\nActual:   ${String(actual)}`);
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

console.log('Running PEMotion Camera Lifecycle Coordinator Tests...');

// 1. Normal Capture Lifecycle
{
  const coordinator = new CameraLifecycleCoordinator();
  assertEqual(coordinator.getState(), 'idle', 'Initial state must be idle');
  assertEqual(coordinator.canStartCapture(), true, 'Should be able to start capture initially');

  const ticket = coordinator.beginCapture();
  assertOk(ticket !== null, 'beginCapture must return a valid capture ticket');
  assertEqual(ticket!.captureId, 1, 'First captureId must be 1');
  assertEqual(ticket!.lifecycleGen, 1, 'Initial lifecycleGen must be 1');
  assertEqual(coordinator.getState(), 'capturing', 'State must be capturing');
  assertEqual(coordinator.isCapturePending(), true, 'Capture pending flag must be true');
  assertEqual(coordinator.canStartCapture(), false, 'Concurrent capture start must be blocked');

  // Complete capture successfully
  const success = coordinator.onCaptureSuccess(ticket!.captureId, ticket!.lifecycleGen);
  assertEqual(success, true, 'Valid completion must be accepted');
  assertEqual(coordinator.getState(), 'ready', 'State after capture must be ready');
  assertEqual(coordinator.isCapturePending(), false, 'Capture pending flag must be cleared');
  assertEqual(coordinator.getConsecutiveTimeouts(), 0, 'Consecutive timeouts must be 0');
  assertEqual(coordinator.canStartCapture(), true, 'Ready state must allow new capture');

  console.log('✓ Test 1 passed: Normal capture lifecycle operates cleanly');
}

// 2. Timed-Out Capture Rejection (Stale Promise Rejection)
{
  const coordinator = new CameraLifecycleCoordinator();
  const ticket = coordinator.beginCapture();
  assertOk(ticket !== null, 'Capture ticket must be created');

  // Simulate timeout watchdog firing
  const timeoutResult = coordinator.onCaptureTimeout(ticket!.captureId, ticket!.lifecycleGen);
  assertEqual(timeoutResult.shouldCircuitBreak, false, 'First timeout must not trip circuit breaker');
  assertEqual(timeoutResult.consecutiveTimeouts, 1, 'Consecutive timeouts must be 1');
  assertEqual(coordinator.getState(), 'capture_timeout', 'State must be capture_timeout');

  // Now simulate late native promise resolution (e.g. Android Camera2 HAL responds 2000ms later)
  const lateSuccess = coordinator.onCaptureSuccess(ticket!.captureId, ticket!.lifecycleGen);
  assertEqual(lateSuccess, false, 'Late resolving promise from timed-out capture MUST be rejected');

  console.log('✓ Test 2 passed: Timed-out capture rejection correctly drops late-resolving promises');
}

// 3. Bounded Recovery and Circuit Breaker
{
  const coordinator = new CameraLifecycleCoordinator({ maxConsecutiveTimeouts: 3 });

  // Timeout 1
  const t1 = coordinator.beginCapture()!;
  coordinator.onCaptureTimeout(t1.captureId, t1.lifecycleGen);
  assertEqual(coordinator.getConsecutiveTimeouts(), 1, 'Timeout count should be 1');

  // Recovery remount resets ready state
  coordinator.onCameraReady(t1.lifecycleGen);

  // Timeout 2
  const t2 = coordinator.beginCapture()!;
  coordinator.onCaptureTimeout(t2.captureId, t2.lifecycleGen);
  assertEqual(coordinator.getConsecutiveTimeouts(), 2, 'Timeout count should be 2');

  coordinator.onCameraReady(t2.lifecycleGen);

  // Timeout 3 -> Circuit breaker triggers
  const t3 = coordinator.beginCapture()!;
  const timeoutResult3 = coordinator.onCaptureTimeout(t3.captureId, t3.lifecycleGen);
  assertEqual(timeoutResult3.shouldCircuitBreak, true, 'Third timeout must trip circuit breaker');
  assertEqual(coordinator.getState(), 'camera_unavailable', 'State must transition to camera_unavailable');
  assertEqual(coordinator.canStartCapture(), false, 'New captures must be blocked when circuit is broken');
  assertEqual(coordinator.beginCapture(), null, 'beginCapture must return null when camera is unavailable');

  console.log('✓ Test 3 passed: Bounded recovery circuit breaker trips after 3 consecutive timeouts');
}

// 4. Camera Facing Toggle Lifecycle & Rapid-Toggle Protection
{
  const coordinator = new CameraLifecycleCoordinator();
  const initialGen = coordinator.getLifecycleGen();

  // In-flight capture exists
  const ticket = coordinator.beginCapture()!;
  assertEqual(coordinator.isCapturePending(), true, 'Capture pending');

  // User taps switch camera
  const toggleResult = coordinator.requestCameraToggle();
  assertEqual(toggleResult.canToggle, true, 'First toggle request must succeed');
  assertEqual(toggleResult.newLifecycleGen, initialGen + 1, 'Lifecycle generation must increment');
  assertEqual(coordinator.isSwitching(), true, 'Switching flag must be active');
  assertEqual(coordinator.canStartCapture(), false, 'Capture must be blocked while switching');

  // User immediately taps switch camera again rapidly
  const rapidToggleResult = coordinator.requestCameraToggle();
  assertEqual(rapidToggleResult.canToggle, false, 'Rapid toggle tap must be rejected');

  // Late resolution from the previous camera facing arrives
  const lateFromOldCamera = coordinator.onCaptureSuccess(ticket.captureId, ticket.lifecycleGen);
  assertEqual(lateFromOldCamera, false, 'Capture from old camera generation must be rejected');

  // Native onCameraReady fires for the new camera
  const readyResult = coordinator.onCameraReady(toggleResult.newLifecycleGen);
  assertEqual(readyResult, true, 'Camera ready must be accepted for current generation');
  assertEqual(coordinator.isSwitching(), false, 'Switching flag must clear');
  assertEqual(coordinator.getState(), 'ready', 'State must return to ready');
  assertEqual(coordinator.canStartCapture(), true, 'Captures allowed on new camera');

  console.log('✓ Test 4 passed: Camera facing toggle invalidates in-flight captures and guards re-entrancy');
}

// 5. Manual User Recovery from Circuit Breaker
{
  const coordinator = new CameraLifecycleCoordinator({ maxConsecutiveTimeouts: 2 });

  // Trip circuit breaker
  const t1 = coordinator.beginCapture()!;
  coordinator.onCaptureTimeout(t1.captureId, t1.lifecycleGen);
  coordinator.onCameraReady(t1.lifecycleGen);

  const t2 = coordinator.beginCapture()!;
  const res = coordinator.onCaptureTimeout(t2.captureId, t2.lifecycleGen);
  assertEqual(res.shouldCircuitBreak, true, 'Circuit broken');
  assertEqual(coordinator.getState(), 'camera_unavailable', 'State is camera_unavailable');

  // User taps "Restart Camera"
  const newGen = coordinator.triggerManualRecovery();
  assertEqual(coordinator.getConsecutiveTimeouts(), 0, 'Timeout counter reset to 0');
  assertEqual(coordinator.getState(), 'recovering', 'State transitions to recovering');

  // Camera re-mounts and fires ready
  coordinator.onCameraReady(newGen);
  assertEqual(coordinator.getState(), 'ready', 'State transitions to ready after remount');
  assertEqual(coordinator.canStartCapture(), true, 'New captures permitted after recovery');

  const tNew = coordinator.beginCapture();
  assertOk(tNew !== null, 'New capture ticket successfully acquired');
  assertEqual(tNew!.lifecycleGen, newGen, 'New capture runs on new lifecycle generation');

  console.log('✓ Test 5 passed: Manual user recovery resets circuit breaker and restores capture ability');
}

// 6. Generation Mismatch & Stop Teardown
{
  const coordinator = new CameraLifecycleCoordinator();
  coordinator.beginCapture();
  coordinator.stop();

  assertEqual(coordinator.getState(), 'idle', 'State after stop must be idle');
  assertEqual(coordinator.isCapturePending(), false, 'Capture pending flag must be false after stop');

  console.log('✓ Test 6 passed: Stop teardown resets coordinator state cleanly');
}

// 7. Automatic Recovery Preserves Consecutive Timeouts to Trip Circuit Breaker on 3rd Failure
{
  const coordinator = new CameraLifecycleCoordinator({ maxConsecutiveTimeouts: 3 });

  // Timeout 1 -> Automatic recovery remounts CameraView (generation 2), preserving consecutiveTimeouts = 1
  const t1 = coordinator.beginCapture()!;
  const r1 = coordinator.onCaptureTimeout(t1.captureId, t1.lifecycleGen);
  assertEqual(r1.shouldCircuitBreak, false, 'Timeout 1 must not trip circuit breaker');
  assertEqual(coordinator.getConsecutiveTimeouts(), 1, 'Consecutive timeouts must be 1');

  const gen2 = coordinator.beginAutomaticRecovery();
  assertEqual(gen2, t1.lifecycleGen + 1, 'beginAutomaticRecovery must increment lifecycleGen');
  assertEqual(coordinator.getConsecutiveTimeouts(), 1, 'beginAutomaticRecovery MUST preserve consecutiveTimeouts = 1');
  coordinator.onCameraReady(gen2);

  // Timeout 2 -> Automatic recovery remounts CameraView (generation 3), preserving consecutiveTimeouts = 2
  const t2 = coordinator.beginCapture()!;
  const r2 = coordinator.onCaptureTimeout(t2.captureId, t2.lifecycleGen);
  assertEqual(r2.shouldCircuitBreak, false, 'Timeout 2 must not trip circuit breaker');
  assertEqual(coordinator.getConsecutiveTimeouts(), 2, 'Consecutive timeouts must be 2');

  const gen3 = coordinator.beginAutomaticRecovery();
  assertEqual(coordinator.getConsecutiveTimeouts(), 2, 'beginAutomaticRecovery MUST preserve consecutiveTimeouts = 2');
  coordinator.onCameraReady(gen3);

  // Timeout 3 -> Circuit breaker MUST trip on the 3rd consecutive timeout
  const t3 = coordinator.beginCapture()!;
  const r3 = coordinator.onCaptureTimeout(t3.captureId, t3.lifecycleGen);
  assertEqual(r3.shouldCircuitBreak, true, '3rd consecutive timeout after beginAutomaticRecovery MUST trip circuit breaker');
  assertEqual(coordinator.getState(), 'camera_unavailable', 'State must be camera_unavailable');

  // Manual recovery resets consecutiveTimeouts to 0
  const gen4 = coordinator.triggerManualRecovery();
  assertEqual(coordinator.getConsecutiveTimeouts(), 0, 'triggerManualRecovery must reset consecutiveTimeouts to 0');
  coordinator.onCameraReady(gen4);
  assertEqual(coordinator.getState(), 'ready', 'Camera ready after manual recovery');

  console.log('✓ Test 7 passed: beginAutomaticRecovery preserves consecutiveTimeouts and trips circuit breaker on 3rd timeout');
}

console.log('ALL CAMERA LIFECYCLE TESTS PASSED!');
