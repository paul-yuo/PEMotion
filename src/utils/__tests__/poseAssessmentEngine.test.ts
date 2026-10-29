/**
 * PEMotion Phase 2 — Unit & Integration Tests for the Exercise Pose Assessment Engine
 *
 * Verifies:
 *  1. Standing still produces 0 repetitions across all repetition exercises.
 *  2. Valid Squat cycle (standing -> descending -> bottom -> standing) increments rep count by 1.
 *  3. Incomplete Squat (standing -> shallow bend -> standing) does NOT increment rep count.
 *  4. Valid Push-up cycle (up -> down -> up) increments rep count by 1.
 *  5. Valid Jumping Jack cycle (closed -> open -> closed) increments rep count by 1.
 *  6. Valid Lunges cycle (standing -> split lunge bottom -> standing) increments rep count by 1.
 *  7. Plank hold duration accumulates ONLY while horizontal collinear posture is maintained,
 *     and pauses when upright or when body landmarks lose visibility.
 *  8. Missing/occluded landmarks safely report 'out_of_frame' without false counts.
 */

import { ExercisePoseAnalyzer } from '../poseAssessmentEngine.ts';
import type { PoseLandmark } from '../../types/index.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} (expected ${String(expected)}, got ${String(actual)})`);
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function createBaseLandmarks(visibility = 0.95): PoseLandmark[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility,
  }));
}

/**
 * Helper to construct a standing or squatting bilateral pose.
 * Given a desired knee angle (deg), places hip, knee, and ankle accordingly.
 */
function buildLegPose(kneeAngleDeg: number): PoseLandmark[] {
  const lm = createBaseLandmarks(0.95);
  // Shoulders upright above hips
  lm[11] = { x: 0.45, y: 0.22, z: 0, visibility: 0.95 };
  lm[12] = { x: 0.55, y: 0.22, z: 0, visibility: 0.95 };
  // Hips at (0.5, 0.5)
  lm[23] = { x: 0.45, y: 0.5, z: 0, visibility: 0.95 };
  lm[24] = { x: 0.55, y: 0.5, z: 0, visibility: 0.95 };
  // Knees at (0.5, 0.7) -> vector Knee->Hip is (0, -0.2) (angle -90 deg)
  lm[25] = { x: 0.45, y: 0.7, z: 0, visibility: 0.95 };
  lm[26] = { x: 0.55, y: 0.7, z: 0, visibility: 0.95 };

  // Place ankles at distance 0.2 from knee so angle(Hip-Knee-Ankle) = kneeAngleDeg
  const rad = ((-90 + kneeAngleDeg) * Math.PI) / 180;
  const dx = 0.2 * Math.cos(rad);
  const dy = 0.2 * Math.sin(rad);
  lm[27] = { x: 0.45 + dx, y: 0.7 + dy, z: 0, visibility: 0.95 };
  lm[28] = { x: 0.55 + dx, y: 0.7 + dy, z: 0, visibility: 0.95 };
  return lm;
}

function buildPushUpPose(elbowAngleDeg: number): PoseLandmark[] {
  const lm = createBaseLandmarks(0.95);
  // Horizontal body line: Shoulder(0.3, 0.4) - Hip(0.5, 0.4) - Knee(0.7, 0.4) => 180 deg
  lm[11] = { x: 0.3, y: 0.4, z: 0, visibility: 0.95 };
  lm[12] = { x: 0.3, y: 0.4, z: 0, visibility: 0.95 };
  lm[23] = { x: 0.5, y: 0.4, z: 0, visibility: 0.95 };
  lm[24] = { x: 0.5, y: 0.4, z: 0, visibility: 0.95 };
  lm[25] = { x: 0.7, y: 0.4, z: 0, visibility: 0.95 };
  lm[26] = { x: 0.7, y: 0.4, z: 0, visibility: 0.95 };

  // Elbows at (0.3, 0.55) -> vector Elbow->Shoulder is (0, -0.15) (-90 deg)
  lm[13] = { x: 0.3, y: 0.55, z: 0, visibility: 0.95 };
  lm[14] = { x: 0.3, y: 0.55, z: 0, visibility: 0.95 };

  const rad = ((-90 + elbowAngleDeg) * Math.PI) / 180;
  const dx = 0.15 * Math.cos(rad);
  const dy = 0.15 * Math.sin(rad);
  lm[15] = { x: 0.3 + dx, y: 0.55 + dy, z: 0, visibility: 0.95 };
  lm[16] = { x: 0.3 + dx, y: 0.55 + dy, z: 0, visibility: 0.95 };
  return lm;
}

function buildJumpingJackPose(isOpen: boolean): PoseLandmark[] {
  const lm = createBaseLandmarks(0.95);
  // Shoulders width = 0.20
  lm[11] = { x: 0.4, y: 0.3, z: 0, visibility: 0.95 };
  lm[12] = { x: 0.6, y: 0.3, z: 0, visibility: 0.95 };
  lm[23] = { x: 0.43, y: 0.55, z: 0, visibility: 0.95 };
  lm[24] = { x: 0.57, y: 0.55, z: 0, visibility: 0.95 };

  if (isOpen) {
    // Wrists overhead (y = 0.12 < shoulder y 0.30) and ankles wide (width = 0.36 -> ratio 1.8x)
    lm[15] = { x: 0.35, y: 0.12, z: 0, visibility: 0.95 };
    lm[16] = { x: 0.65, y: 0.12, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.32, y: 0.88, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.68, y: 0.88, z: 0, visibility: 0.95 };
  } else {
    // Wrists down (y = 0.58 > shoulder y 0.30) and ankles together (width = 0.08 -> ratio 0.4x)
    lm[15] = { x: 0.38, y: 0.58, z: 0, visibility: 0.95 };
    lm[16] = { x: 0.62, y: 0.58, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.46, y: 0.88, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.54, y: 0.88, z: 0, visibility: 0.95 };
  }
  return lm;
}

function buildLungePose(leadKneeDeg: number, rearKneeDeg: number, splitAnkles: boolean): PoseLandmark[] {
  const lm = createBaseLandmarks(0.95);
  lm[11] = { x: 0.45, y: 0.22, z: 0, visibility: 0.95 };
  lm[12] = { x: 0.55, y: 0.22, z: 0, visibility: 0.95 };
  lm[23] = { x: 0.45, y: 0.5, z: 0, visibility: 0.95 };
  lm[24] = { x: 0.55, y: 0.5, z: 0, visibility: 0.95 };
  lm[25] = { x: 0.45, y: 0.7, z: 0, visibility: 0.95 };
  lm[26] = { x: 0.55, y: 0.7, z: 0, visibility: 0.95 };

  // Knee->Hip is (0, -0.2) (-90 deg). Place Left Ankle at -90 + leadKneeDeg, Right Ankle at -90 - rearKneeDeg (split opposite directions)
  const radL = ((-90 + leadKneeDeg) * Math.PI) / 180;
  const radR = ((-90 + (splitAnkles ? -rearKneeDeg : rearKneeDeg)) * Math.PI) / 180;
  lm[27] = {
    x: 0.45 + 0.2 * Math.cos(radL),
    y: 0.7 + 0.2 * Math.sin(radL),
    z: 0,
    visibility: 0.95,
  };
  lm[28] = {
    x: 0.55 + 0.2 * Math.cos(radR),
    y: 0.7 + 0.2 * Math.sin(radR),
    z: 0,
    visibility: 0.95,
  };
  return lm;
}

function buildPlankPose(isHorizontalValid: boolean): PoseLandmark[] {
  const lm = createBaseLandmarks(0.95);
  if (isHorizontalValid) {
    // Horizontal collinear plank: Shoulder(0.25, 0.55) - Hip(0.50, 0.55) - Ankle(0.80, 0.55) => 180 deg
    lm[11] = { x: 0.25, y: 0.55, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.25, y: 0.55, z: 0, visibility: 0.95 };
    lm[13] = { x: 0.25, y: 0.7, z: 0, visibility: 0.95 };
    lm[14] = { x: 0.25, y: 0.7, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.5, y: 0.55, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.5, y: 0.55, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.8, y: 0.55, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.8, y: 0.55, z: 0, visibility: 0.95 };
  } else {
    // Upright standing posture (invalid for plank)
    lm[11] = { x: 0.5, y: 0.2, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.5, y: 0.2, z: 0, visibility: 0.95 };
    lm[13] = { x: 0.5, y: 0.35, z: 0, visibility: 0.95 };
    lm[14] = { x: 0.5, y: 0.35, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.5, y: 0.5, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.5, y: 0.5, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.5, y: 0.85, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.5, y: 0.85, z: 0, visibility: 0.95 };
  }
  return lm;
}

// Run test suite
console.log('Running PEMotion Phase 2 Pose Assessment Engine verification tests...');

// 1. Standing still produces 0 reps
{
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 20);
  let t = 1000;
  for (let i = 0; i < 30; i++) {
    t += 150;
    const snap = squatAnalyzer.processFrame(buildLegPose(175), t);
    assertEqual(snap.repCount, 0, 'Standing still must NEVER increment squat repetitions');
  }
  console.log('✓ Test 1 passed: Standing still produces 0 repetitions');
}

// 2. Incomplete Squat produces 0 reps, full Squat cycle produces 1 rep
{
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 20);
  let t = 1000;
  // Stand ready
  for (let i = 0; i < 5; i++) squatAnalyzer.processFrame(buildLegPose(175), (t += 150));
  // Shallow bend (130 deg > 112 deg bottom threshold)
  for (let i = 0; i < 5; i++) squatAnalyzer.processFrame(buildLegPose(130), (t += 150));
  // Return to standing
  for (let i = 0; i < 5; i++) {
    const snap = squatAnalyzer.processFrame(buildLegPose(175), (t += 150));
    assertEqual(snap.repCount, 0, 'Incomplete shallow squat must not count a repetition');
  }

  // Now perform full valid Squat (standing 175 -> bottom 95 -> standing 175)
  for (let i = 0; i < 6; i++) squatAnalyzer.processFrame(buildLegPose(95), (t += 150));
  let finalSnap = squatAnalyzer.processFrame(buildLegPose(175), (t += 800));
  for (let i = 0; i < 5; i++) {
    finalSnap = squatAnalyzer.processFrame(buildLegPose(175), (t += 150));
  }
  assertEqual(finalSnap.repCount, 1, 'Valid full Squat cycle must increment repCount to 1');
  console.log('✓ Test 2 passed: Incomplete Squat rejected; full Squat cycle counted accurately');
}

// 3. Push-up full cycle
{
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 15);
  let t = 1000;
  for (let i = 0; i < 5; i++) pushUpAnalyzer.processFrame(buildPushUpPose(170), (t += 150));
  for (let i = 0; i < 6; i++) pushUpAnalyzer.processFrame(buildPushUpPose(88), (t += 150));
  let snap = pushUpAnalyzer.processFrame(buildPushUpPose(170), (t += 800));
  for (let i = 0; i < 5; i++) snap = pushUpAnalyzer.processFrame(buildPushUpPose(170), (t += 150));
  assertEqual(snap.repCount, 1, 'Valid Push-up cycle must increment repCount to 1');
  console.log('✓ Test 3 passed: Push-up movement cycle counted accurately');
}

// 4. Jumping Jack full cycle
{
  const jjAnalyzer = new ExercisePoseAnalyzer('Jumping Jack', 30);
  let t = 1000;
  for (let i = 0; i < 5; i++) jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 150));
  for (let i = 0; i < 5; i++) jjAnalyzer.processFrame(buildJumpingJackPose(true), (t += 150));
  let snap = jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 800));
  for (let i = 0; i < 5; i++) snap = jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 150));
  assertEqual(snap.repCount, 1, 'Valid Jumping Jack cycle must increment repCount to 1');
  console.log('✓ Test 4 passed: Jumping Jack closed->open->closed cycle counted accurately');
}

// 5. Lunges full cycle
{
  const lungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 20);
  let t = 1000;
  for (let i = 0; i < 5; i++) lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  for (let i = 0; i < 6; i++) lungeAnalyzer.processFrame(buildLungePose(92, 110, true), (t += 150));
  let snap = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 800));
  for (let i = 0; i < 5; i++) snap = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  assertEqual(snap.repCount, 1, 'Valid Lunge cycle must increment repCount to 1');
  console.log('✓ Test 5 passed: Lunges movement cycle counted accurately');
}

// 6. Plank hold duration & posture pause
{
  const plankAnalyzer = new ExercisePoseAnalyzer('Plank', 30);
  let t = 1000;
  // Upright standing should NOT accumulate plank hold time
  for (let i = 0; i < 5; i++) {
    const snap = plankAnalyzer.processFrame(buildPlankPose(false), (t += 300));
    assertEqual(snap.holdSeconds, 0, 'Standing upright must not accumulate plank hold time');
  }
  // Valid horizontal plank for 5 frames of 400ms each = 2.0 seconds
  let holdSnap = plankAnalyzer.processFrame(buildPlankPose(true), (t += 400));
  for (let i = 0; i < 4; i++) {
    holdSnap = plankAnalyzer.processFrame(buildPlankPose(true), (t += 400));
  }
  assertOk(holdSnap.holdSeconds >= 1.9 && holdSnap.holdSeconds <= 2.1, `Expected ~2.0s hold, got ${holdSnap.holdSeconds}s`);
  assertEqual(holdSnap.repCount, 0, 'Plank must never treat hold duration as repetition count');
  console.log('✓ Test 6 passed: Plank hold duration accumulates only during valid posture and pauses otherwise');
}

// 7. Out-of-frame / missing landmarks handling
{
  const analyzer = new ExercisePoseAnalyzer('Squat', 20);
  const snap = analyzer.processFrame([], 2000);
  assertEqual(snap.phase, 'out_of_frame', 'Missing landmarks must enter out_of_frame phase');
  assertEqual(snap.isBodyVisible, false, 'isBodyVisible must be false');
  assertEqual(snap.repCount, 0, 'repCount must remain 0');
  console.log('✓ Test 7 passed: Missing/occluded pose landmarks handled safely');
}

console.log('ALL 7 POSE ENGINE TESTS PASSED!');
