/**
 * PEMotion Phase 2 & Phase 3 — Unit & Verification Tests for Pose Assessment Engine
 *
 * Verifies:
 *  1. Standing still produces 0 repetitions across all repetition exercises.
 *  2. Incomplete Squat (standing -> shallow bend -> standing) does NOT increment rep count;
 *     full Squat cycle (standing -> descending -> bottom -> standing) increments rep count by 1.
 *  3. Single-frame glitch bottom rejection: A 1-frame transient drop below bottom threshold
 *     while standing must NEVER trigger a false repetition count.
 *  4. Standing push-up rejection: Upright posture with elbow flexion does NOT count a push-up.
 *  5. Valid horizontal push-up full cycle (horizontal plank -> chest down -> full extension)
 *     increments rep count to 1.
 *  6. Valid Jumping Jack cycle (closed -> open -> closed) increments rep count by 1.
 *  7. Lunge rear-knee lockout rejection: Bending lead knee while keeping rear knee locked out
 *     (rear knee > 132°) does NOT count a lunge repetition.
 *  8. Lunge bilateral tracking: Left and right lead lunges are accurately distinguished
 *     and tracked in metrics while total rep count increments.
 *  9. Out-of-frame reset: Dropping to bottom and stepping out of frame must reset the cycle,
 *     so returning to standing does NOT credit a repetition.
 *  10. Plank hold duration accumulates ONLY while horizontal collinear posture is maintained,
 *     and pauses when upright or when body landmarks lose visibility.
 *  11. Missing/occluded landmarks safely report 'out_of_frame' without false counts.
 */

import {
  ExercisePoseAnalyzer,
  calculateJointAngle3D,
  calculatePreliminaryScore,
  calculateRubricBreakdown,
  parseRubricText,
} from '../poseAssessmentEngine.ts';
import { MEDIAPIPE_POSE_WORKER_HTML } from '../mediapipePoseHtml.ts';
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

function buildPushUpPose(elbowAngleDeg: number, isStanding: boolean = false): PoseLandmark[] {
  const lm = createBaseLandmarks(0.95);
  if (!isStanding) {
    // Horizontal body line: Shoulder(0.3, 0.4) - Hip(0.5, 0.4) - Knee(0.7, 0.4) => 180 deg
    lm[11] = { x: 0.3, y: 0.4, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.3, y: 0.4, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.5, y: 0.4, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.5, y: 0.4, z: 0, visibility: 0.95 };
    lm[25] = { x: 0.7, y: 0.4, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.7, y: 0.4, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.9, y: 0.4, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.9, y: 0.4, z: 0, visibility: 0.95 };

    // Elbows at (0.3, 0.55) -> vector Elbow->Shoulder is (0, -0.15) (-90 deg)
    lm[13] = { x: 0.3, y: 0.55, z: 0, visibility: 0.95 };
    lm[14] = { x: 0.3, y: 0.55, z: 0, visibility: 0.95 };

    const rad = ((-90 + elbowAngleDeg) * Math.PI) / 180;
    const dx = 0.15 * Math.cos(rad);
    const dy = 0.15 * Math.sin(rad);
    lm[15] = { x: 0.3 + dx, y: 0.55 + dy, z: 0, visibility: 0.95 };
    lm[16] = { x: 0.3 + dx, y: 0.55 + dy, z: 0, visibility: 0.95 };
  } else {
    // Upright vertical standing posture (dx = 0, dy = 0.65 -> non-horizontal)
    lm[11] = { x: 0.5, y: 0.2, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.5, y: 0.2, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.5, y: 0.5, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.5, y: 0.5, z: 0, visibility: 0.95 };
    lm[25] = { x: 0.5, y: 0.7, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.5, y: 0.7, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.5, y: 0.85, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.5, y: 0.85, z: 0, visibility: 0.95 };

    lm[13] = { x: 0.5, y: 0.35, z: 0, visibility: 0.95 };
    lm[14] = { x: 0.5, y: 0.35, z: 0, visibility: 0.95 };
    const rad = ((-90 + elbowAngleDeg) * Math.PI) / 180;
    const dx = 0.15 * Math.cos(rad);
    const dy = 0.15 * Math.sin(rad);
    lm[15] = { x: 0.5 + dx, y: 0.35 + dy, z: 0, visibility: 0.95 };
    lm[16] = { x: 0.5 + dx, y: 0.35 + dy, z: 0, visibility: 0.95 };
  }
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

function buildLungePose(
  leadKneeDeg: number,
  rearKneeDeg: number,
  splitAnkles: boolean,
  leadSide: 'left' | 'right' = 'left'
): PoseLandmark[] {
  const lm = createBaseLandmarks(0.95);
  lm[11] = { x: 0.45, y: 0.22, z: 0, visibility: 0.95 };
  lm[12] = { x: 0.55, y: 0.22, z: 0, visibility: 0.95 };
  lm[23] = { x: 0.45, y: 0.5, z: 0, visibility: 0.95 };
  lm[24] = { x: 0.55, y: 0.5, z: 0, visibility: 0.95 };
  lm[25] = { x: 0.45, y: 0.7, z: 0, visibility: 0.95 };
  lm[26] = { x: 0.55, y: 0.7, z: 0, visibility: 0.95 };

  const leftAngle = leadSide === 'left' ? leadKneeDeg : rearKneeDeg;
  const rightAngle = leadSide === 'right' ? leadKneeDeg : rearKneeDeg;

  // Knee->Hip is (0, -0.2) (-90 deg). Place Left Ankle at -90 + leftAngle, Right Ankle at -90 - rightAngle if split
  const radL = ((-90 + leftAngle) * Math.PI) / 180;
  const radR = ((-90 + (splitAnkles ? -rightAngle : rightAngle)) * Math.PI) / 180;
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
console.log('Running PEMotion Pose Assessment Engine Hardening verification tests...');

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

// 3. Single-frame glitch bottom rejection at high-FPS live video cadence (dt < 80ms)
{
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 20);
  let t = 1000;
  // Stand ready
  for (let i = 0; i < 5; i++) squatAnalyzer.processFrame(buildLegPose(175), (t += 50));

  // Single-frame glitch to 95° bottom depth (only 1 frame at dt = 50ms < 80ms)
  const glitchSnap = squatAnalyzer.processFrame(buildLegPose(95), (t += 50));
  assertEqual(glitchSnap.repCount, 0, 'Glitch frame must not count repetition');
  assertOk(glitchSnap.phase !== 'bottom', 'Glitch frame must NEVER confirm bottom phase');

  // Next frame returns immediately to standing (175°)
  for (let i = 0; i < 5; i++) {
    const recoverySnap = squatAnalyzer.processFrame(buildLegPose(175), (t += 50));
    assertEqual(recoverySnap.repCount, 0, 'Single-frame glitch must NEVER produce a false repetition');
  }
  console.log('✓ Test 3 passed: Single-frame glitch rejected without false repetition count');
}

// 4. Standing push-up rejection (Issue 04)
{
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 15);
  let t = 1000;
  // Stand upright with extended arms (170°)
  for (let i = 0; i < 5; i++) pushUpAnalyzer.processFrame(buildPushUpPose(170, true), (t += 150));
  // Bend elbows to 85° while upright
  for (let i = 0; i < 6; i++) {
    const snap = pushUpAnalyzer.processFrame(buildPushUpPose(85, true), (t += 150));
    assertEqual(snap.isPostureValid, false, 'Standing push-up must have isPostureValid = false');
    assertOk(
      snap.feedback.includes('horizontally'),
      'Standing push-up feedback must instruct horizontal posture'
    );
  }
  // Return to extended arms while upright
  let snap = pushUpAnalyzer.processFrame(buildPushUpPose(170, true), (t += 800));
  for (let i = 0; i < 5; i++) snap = pushUpAnalyzer.processFrame(buildPushUpPose(170, true), (t += 150));
  assertEqual(snap.repCount, 0, 'Standing upright while bending elbows must NEVER count as push-up');
  console.log('✓ Test 4 passed: Standing push-up strictly rejected with corrective feedback');
}

// 5. Valid horizontal push-up full cycle (Issue 04)
{
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 15);
  let t = 1000;
  // Ready plank (horizontal, elbow 170°)
  for (let i = 0; i < 5; i++) pushUpAnalyzer.processFrame(buildPushUpPose(170, false), (t += 150));
  // Lower chest (elbow 88° <= 102°)
  for (let i = 0; i < 6; i++) pushUpAnalyzer.processFrame(buildPushUpPose(88, false), (t += 150));
  // Press up to full extension (170° >= 152°)
  let snap = pushUpAnalyzer.processFrame(buildPushUpPose(170, false), (t += 800));
  for (let i = 0; i < 5; i++) snap = pushUpAnalyzer.processFrame(buildPushUpPose(170, false), (t += 150));
  assertEqual(snap.repCount, 1, 'Valid horizontal push-up cycle must increment repCount to 1');
  console.log('✓ Test 5 passed: Valid horizontal push-up movement cycle counted accurately');
}

// 6. Jumping Jack full cycle
{
  const jjAnalyzer = new ExercisePoseAnalyzer('Jumping Jack', 30);
  let t = 1000;
  for (let i = 0; i < 5; i++) jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 150));
  for (let i = 0; i < 5; i++) jjAnalyzer.processFrame(buildJumpingJackPose(true), (t += 150));
  let snap = jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 800));
  for (let i = 0; i < 5; i++) snap = jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 150));
  assertEqual(snap.repCount, 1, 'Valid Jumping Jack cycle must increment repCount to 1');
  console.log('✓ Test 6 passed: Jumping Jack closed->open->closed cycle counted accurately');
}

// 7. Lunge rear-knee lockout rejection (Issue 05)
{
  const lungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 20);
  let t = 1000;
  // Standing ready
  for (let i = 0; i < 5; i++) lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  // Lead knee bent (92° <= 112°), but rear knee straight/locked out (160° > 132°)
  let bottomSnap = lungeAnalyzer.processFrame(buildLungePose(92, 160, true), (t += 150));
  for (let i = 1; i < 6; i++) {
    bottomSnap = lungeAnalyzer.processFrame(buildLungePose(92, 160, true), (t += 150));
  }
  assertOk(
    bottomSnap.feedback.includes('trailing knee') || bottomSnap.feedback.includes('back knee'),
    `Feedback must instruct bending trailing knee when rear knee is straight (got "${bottomSnap.feedback}")`
  );
  // Return to standing
  let snap = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 800));
  for (let i = 0; i < 5; i++) snap = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  assertEqual(snap.repCount, 0, 'Lunge with straight rear knee must NEVER count as repetition');
  console.log('✓ Test 7 passed: Lunge with rear-knee lockout rejected');
}

// 8. Lunge bilateral tracking (Issue 05)
{
  const lungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 20);
  let t = 1000;
  // Ready
  for (let i = 0; i < 5; i++) lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));

  // Left lead lunge (lead 92°, rear 110° <= 132°, split)
  for (let i = 0; i < 6; i++) lungeAnalyzer.processFrame(buildLungePose(92, 110, true, 'left'), (t += 150));
  // Return to standing
  let snap1 = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 800));
  for (let i = 0; i < 5; i++) snap1 = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  assertEqual(snap1.repCount, 1, 'First valid left lunge must increment rep count to 1');

  // Right lead lunge (lead 92°, rear 110° <= 132°, split)
  for (let i = 0; i < 6; i++) lungeAnalyzer.processFrame(buildLungePose(92, 110, true, 'right'), (t += 150));
  // Return to standing
  let snap2 = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 800));
  for (let i = 0; i < 5; i++) snap2 = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  assertEqual(snap2.repCount, 2, 'Second valid right lunge must increment rep count to 2');

  const sideCounts = lungeAnalyzer.getLungeSideCounts();
  assertEqual(sideCounts.left, 1, 'Left lunge count must be 1');
  assertEqual(sideCounts.right, 1, 'Right lunge count must be 1');

  const summary = lungeAnalyzer.buildSessionSummary();
  assertEqual(summary.metrics.leftLungeReps, 1, 'metrics.leftLungeReps must be 1');
  assertEqual(summary.metrics.rightLungeReps, 1, 'metrics.rightLungeReps must be 1');
  console.log('✓ Test 8 passed: Bilateral lunge tracking distinguishes left and right reps');
}

// 9. Out-of-frame reset prevents false reps (Issue 01)
{
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 20);
  let t = 1000;
  // Ready
  for (let i = 0; i < 5; i++) squatAnalyzer.processFrame(buildLegPose(175), (t += 150));
  // Full squat bottom
  for (let i = 0; i < 6; i++) squatAnalyzer.processFrame(buildLegPose(95), (t += 150));
  // Before standing up, user steps out of frame (empty landmarks)
  const outSnap = squatAnalyzer.processFrame([], (t += 150));
  assertEqual(outSnap.phase, 'out_of_frame', 'Empty landmarks must trigger out_of_frame');

  // User steps back in directly standing (175°)
  let returnSnap = squatAnalyzer.processFrame(buildLegPose(175), (t += 800));
  for (let i = 0; i < 5; i++) returnSnap = squatAnalyzer.processFrame(buildLegPose(175), (t += 150));
  assertEqual(returnSnap.repCount, 0, 'Stepping out of frame at bottom must reset cycle without counting a rep');
  console.log('✓ Test 9 passed: Out-of-frame correctly clears cycle and prevents false reps');
}

// 10. Plank hold duration & posture pause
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
  console.log('✓ Test 10 passed: Plank hold duration accumulates only during valid posture and pauses otherwise');
}

// 11. Out-of-frame / missing landmarks handling
{
  const analyzer = new ExercisePoseAnalyzer('Squat', 20);
  const snap = analyzer.processFrame([], 2000);
  assertEqual(snap.phase, 'out_of_frame', 'Missing landmarks must enter out_of_frame phase');
  assertEqual(snap.isBodyVisible, false, 'isBodyVisible must be false');
  assertEqual(snap.repCount, 0, 'repCount must remain 0');
  console.log('✓ Test 11 passed: Missing/occluded pose landmarks handled safely');
}

// 12. Lunge equal knee angles lead-side hysteresis stability (Fix 05)
{
  const lungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 15);
  let t = 1000;
  // Ready standing stance
  for (let i = 0; i < 5; i++) lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));

  // Enter descent with left knee slightly more bent (105° vs 108°) -> locks 'left'
  for (let i = 0; i < 3; i++) {
    lungeAnalyzer.processFrame(buildLungePose(105, 108, true, 'left'), (t += 150));
  }

  // Reach bottom with very close knee angles (90.2° vs 89.8° and alternating slightly)
  // Left = 90.2°, Right = 89.8° (delta = 0.4° < 12°)
  for (let i = 0; i < 3; i++) {
    const snap = lungeAnalyzer.processFrame(buildLungePose(90.2, 89.8, true, 'left'), (t += 150));
    assertOk(
      snap.feedback.includes('Good left lunge depth'),
      `Lead leg must remain locked to 'left' under minor knee angle noise (got: "${snap.feedback}")`
    );
  }
  // Noise flips delta slightly: Left = 89.8°, Right = 90.2° (delta = 0.4° < 12°)
  for (let i = 0; i < 3; i++) {
    const snap = lungeAnalyzer.processFrame(buildLungePose(89.8, 90.2, true, 'right'), (t += 150));
    assertOk(
      snap.feedback.includes('Good left lunge depth'),
      `Hysteresis must prevent flipping lead leg when delta is < 12° (got: "${snap.feedback}")`
    );
  }

  // Stand back up to complete rep
  let snap = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 800));
  for (let i = 0; i < 5; i++) snap = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  assertEqual(snap.repCount, 1, 'Lunge rep must complete');
  assertEqual(lungeAnalyzer.getLungeSideCounts().left, 1, 'Lunge counted for left side');
  assertEqual(lungeAnalyzer.getLungeSideCounts().right, 0, 'Right lunge must remain 0');
  console.log('✓ Test 12 passed: Lunge equal knee angles lead-side hysteresis remains stable');
}

// 13. Lunge alternating legs (Left -> Standing -> Right -> Standing)
{
  const lungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 15);
  let t = 1000;
  // Ready
  for (let i = 0; i < 5; i++) lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));

  // 1. Left lunge descent -> bottom (90°) -> ascend -> standing
  for (let i = 0; i < 6; i++) lungeAnalyzer.processFrame(buildLungePose(90, 95, true, 'left'), (t += 150));
  let snapL = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 800));
  for (let i = 0; i < 5; i++) snapL = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  assertEqual(snapL.repCount, 1, 'First (left) lunge counted');
  assertEqual(lungeAnalyzer.getLungeSideCounts().left, 1, 'Left lunge = 1');

  // 2. Right lunge descent -> bottom (90°) -> ascend -> standing
  for (let i = 0; i < 6; i++) lungeAnalyzer.processFrame(buildLungePose(90, 95, true, 'right'), (t += 150));
  let snapR = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 800));
  for (let i = 0; i < 5; i++) snapR = lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  assertEqual(snapR.repCount, 2, 'Total repetitions must equal 2');
  assertEqual(lungeAnalyzer.getLungeSideCounts().left, 1, 'Left lunges must equal 1');
  assertEqual(lungeAnalyzer.getLungeSideCounts().right, 1, 'Right lunges must equal 1');
  console.log('✓ Test 13 passed: Bilateral alternating lunges tracked accurately');
}

// 14. Push-up head-on orientation rejection with side-profile guidance (Fix 06)
{
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 15);
  const headOnPose = createBaseLandmarks(0.95);
  // Head-on view: shoulders and lower body both centered horizontally in X (dx = 0.04), but vertical in Y (dy = 0.50)
  headOnPose[11] = { x: 0.48, y: 0.25, z: 0, visibility: 0.95 };
  headOnPose[12] = { x: 0.52, y: 0.25, z: 0, visibility: 0.95 };
  headOnPose[23] = { x: 0.49, y: 0.50, z: 0, visibility: 0.95 };
  headOnPose[24] = { x: 0.51, y: 0.50, z: 0, visibility: 0.95 };
  headOnPose[25] = { x: 0.49, y: 0.65, z: 0, visibility: 0.95 };
  headOnPose[26] = { x: 0.51, y: 0.65, z: 0, visibility: 0.95 };
  headOnPose[27] = { x: 0.49, y: 0.75, z: 0, visibility: 0.95 };
  headOnPose[28] = { x: 0.51, y: 0.75, z: 0, visibility: 0.95 };

  let snap = pushUpAnalyzer.processFrame(headOnPose, 1000);
  for (let i = 0; i < 5; i++) snap = pushUpAnalyzer.processFrame(headOnPose, 1000 + i * 150);
  assertEqual(snap.isPostureValid, false, 'Head-on push-up posture must be rejected');
  assertOk(
    snap.feedback.includes('side') && snap.feedback.includes('horizontally'),
    `Feedback must instruct side horizontal orientation (got: "${snap.feedback}")`
  );
  console.log('✓ Test 14 passed: Head-on push-up rejected with side-profile horizontal guidance');
}

// 15. Push-up sagging hip rejection (< 145°)
{
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 15);
  const saggingPose = createBaseLandmarks(0.95);
  // Horizontal orientation: Shoulder(0.3, 0.4), Knee(0.7, 0.4), Ankle(0.9, 0.4)
  saggingPose[11] = { x: 0.3, y: 0.4, z: 0, visibility: 0.95 };
  saggingPose[12] = { x: 0.3, y: 0.4, z: 0, visibility: 0.95 };
  // Hip sags down significantly to y = 0.58 (creates angle ~110° < 145°)
  saggingPose[23] = { x: 0.5, y: 0.58, z: 0, visibility: 0.95 };
  saggingPose[24] = { x: 0.5, y: 0.58, z: 0, visibility: 0.95 };
  saggingPose[25] = { x: 0.7, y: 0.4, z: 0, visibility: 0.95 };
  saggingPose[26] = { x: 0.7, y: 0.4, z: 0, visibility: 0.95 };
  saggingPose[27] = { x: 0.9, y: 0.4, z: 0, visibility: 0.95 };
  saggingPose[28] = { x: 0.9, y: 0.4, z: 0, visibility: 0.95 };

  // Arms extended
  saggingPose[13] = { x: 0.3, y: 0.55, z: 0, visibility: 0.95 };
  saggingPose[14] = { x: 0.3, y: 0.55, z: 0, visibility: 0.95 };
  saggingPose[15] = { x: 0.3, y: 0.70, z: 0, visibility: 0.95 };
  saggingPose[16] = { x: 0.3, y: 0.70, z: 0, visibility: 0.95 };

  let snap = pushUpAnalyzer.processFrame(saggingPose, 1000);
  for (let i = 0; i < 5; i++) snap = pushUpAnalyzer.processFrame(saggingPose, 1000 + i * 150);
  assertEqual(snap.isPostureValid, false, 'Sagging hip body line (<145°) must have isPostureValid = false');
  console.log('✓ Test 15 passed: Push-up sagging hip posture (<145°) strictly rejected');
}

// 16. Push-up missing ankle fallback to knees
{
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 15);
  // Build standard valid push-up pose
  const fallbackPose = buildPushUpPose(170, false);
  // Occlude ankles (low visibility 0.10)
  fallbackPose[27].visibility = 0.10;
  fallbackPose[28].visibility = 0.10;
  // Knees remain highly visible (0.95)
  fallbackPose[25].visibility = 0.95;
  fallbackPose[26].visibility = 0.95;

  let snap = pushUpAnalyzer.processFrame(fallbackPose, 1000);
  for (let i = 0; i < 5; i++) snap = pushUpAnalyzer.processFrame(fallbackPose, 1000 + i * 150);
  assertEqual(snap.isPostureValid, true, 'Push-up with occluded ankles must fall back to knees and validate');
  console.log('✓ Test 16 passed: Push-up missing ankle fallback to knees evaluates correctly');
}

// 17. Dynamic rubric scoring weights (70/30, 50/50, 80/20)
{
  const fullPlank = new ExercisePoseAnalyzer('Plank', 30);
  let t = 1000;
  // 75 frames * 400ms = 30.0 seconds of valid hold
  for (let i = 0; i < 75; i++) {
    fullPlank.processFrame(buildPlankPose(true), (t += 400));
  }
  const fullSummary = fullPlank.buildSessionSummary();
  assertEqual(fullSummary.preliminaryScore, 100, '30s hold on 30s target with default rubric must yield 100');

  // Test partial completion: 38 frames * 400ms = 15.2s hold on 30s target (50% completion, 100% form accuracy)
  const partialPlank = new ExercisePoseAnalyzer('Plank', 30);
  let t2 = 1000;
  for (let i = 0; i < 38; i++) {
    partialPlank.processFrame(buildPlankPose(true), (t2 += 400));
  }

  // 50% completion ratio (15s / 30s), 100% form accuracy
  // With 70/30: 0.5 * 70 + 1.0 * 30 = 35 + 30 = 65
  const partial7030 = partialPlank.buildSessionSummary({
    completionWeight: 70,
    formWeight: 30,
    minFormThreshold: 60,
  });
  assertEqual(partial7030.preliminaryScore, 65, '50% completion + 100% form with 70/30 rubric must yield 65');

  // With 50/50: 0.5 * 50 + 1.0 * 50 = 25 + 50 = 75
  const partial5050 = partialPlank.buildSessionSummary({
    completionWeight: 50,
    formWeight: 50,
    minFormThreshold: 60,
  });
  assertEqual(partial5050.preliminaryScore, 75, '50% completion + 100% form with 50/50 rubric must yield 75');

  // With 80/20: 0.5 * 80 + 1.0 * 20 = 40 + 20 = 60
  const partial8020 = partialPlank.buildSessionSummary({
    completionWeight: 80,
    formWeight: 20,
    minFormThreshold: 60,
  });
  assertEqual(partial8020.preliminaryScore, 60, '50% completion + 100% form with 80/20 rubric must yield 60');

  console.log('✓ Test 17 passed: Dynamic rubric weighting (70/30, 50/50, 80/20) verified');
}

// 18. Rubric minFormThreshold enforcement
{
  const plankAnalyzer = new ExercisePoseAnalyzer('Plank', 30);
  let t = 1000;
  // Feed 38 frames of valid horizontal plank (15.2s hold -> 50% completion)
  for (let i = 0; i < 38; i++) {
    plankAnalyzer.processFrame(buildPlankPose(true), (t += 400));
  }
  // Feed 62 frames of standing upright posture (invalid for plank, hold paused, total = 100 frames, 38 valid)
  for (let i = 0; i < 62; i++) {
    plankAnalyzer.processFrame(buildPlankPose(false), (t += 400));
  }

  const formAcc = plankAnalyzer.getFormAccuracyPercent();
  assertOk(formAcc < 60, `Form accuracy should be < 60% (got ${formAcc}%)`);

  // With minFormThreshold = 60%: Form accuracy (38%) is below threshold, so 0 form points
  // 15s / 30s target = 50% completion. 50% * 70 = 35 score
  const belowThresholdSummary = plankAnalyzer.buildSessionSummary({
    completionWeight: 70,
    formWeight: 30,
    minFormThreshold: 60,
  });
  assertEqual(belowThresholdSummary.preliminaryScore, 35, 'Form below minFormThreshold must yield 0 form points (35 total)');

  // Without threshold (minFormThreshold = 0):
  // 50% * 70 + (38 / 100) * 30 = 35 + 11.4 = 46 score
  const standardSummary = plankAnalyzer.buildSessionSummary({
    completionWeight: 70,
    formWeight: 30,
    minFormThreshold: 0,
  });
  assertEqual(standardSummary.preliminaryScore, 46, 'Without minFormThreshold, partial form points are awarded (46 total)');

  console.log('✓ Test 18 passed: Rubric minFormThreshold successfully enforces technique standards');
}

// 19. CoGrader Rubric Importer, Breakdown & Multi-Criteria Preliminary Score
{
  const parsed = parseRubricText(
    'Completion: 60%, Form: 30%, Cadence: 10%, Min Form: 70%'
  );
  assertEqual(parsed.completionWeight, 60, 'Parsed completionWeight must be 60');
  assertEqual(parsed.formWeight, 30, 'Parsed formWeight must be 30');
  assertEqual(parsed.cadenceWeight, 10, 'Parsed cadenceWeight must be 10');
  assertEqual(parsed.minFormThreshold, 70, 'Parsed minFormThreshold must be 70');
  assertEqual(parsed.criteria.length, 3, 'Parsed criteria should contain 3 items');

  const sampleMetrics = {
    source: 'mediapipe_pose_landmarker' as const,
    exerciseType: 'Squat' as const,
    targetCount: 20,
    completedReps: 20,
    validHoldSeconds: 0,
    totalSessionSeconds: 30,
    framesProcessed: 100,
    validPoseFrames: 90,
    avgVisibility: 92,
    formAccuracyPercent: 90,
    cadenceScore: 100,
    primaryMetricSummary: 'Last joint angle 172°',
  };

  const coGraderScore = calculatePreliminaryScore(sampleMetrics, {
    completionWeight: 60,
    formWeight: 30,
    cadenceWeight: 10,
    minFormThreshold: 70,
    presetName: 'CoGrader 60/30/10',
  });
  // 100% * 0.60 (60) + 90% * 0.30 (27) + 100% * 0.10 (10) = 97
  assertEqual(coGraderScore, 97, 'Multi-criteria CoGrader preliminary score should equal 97');

  const breakdown = calculateRubricBreakdown(sampleMetrics, coGraderScore, {
    completionWeight: 60,
    formWeight: 30,
    cadenceWeight: 10,
    minFormThreshold: 70,
    presetName: 'CoGrader 60/30/10',
  });
  assertEqual(breakdown.completionEarnedPts, 60, 'Completion earned points should be 60');
  assertEqual(breakdown.formEarnedPts, 27, 'Form earned points should be 27');
  assertEqual(breakdown.cadenceEarnedPts, 10, 'Cadence earned points should be 10');
  assertEqual(breakdown.calculatedTotal, 97, 'Breakdown calculated total should be 97');

  console.log('✓ Test 19 passed: CoGrader rubric text parser, multi-criteria score, and point breakdown verified');
}

// 20. Jumping Jack & Lunges Form Accuracy Evaluation and Jumping Jack 1-Frame Glitch Rejection
{
  const jjAnalyzer = new ExercisePoseAnalyzer('Jumping Jack', 20);
  let t = 1000;
  // Stand in valid closed position for 4 frames at high FPS (20 FPS, dt = 50ms < 80ms)
  for (let i = 0; i < 4; i++) {
    jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 50));
  }
  // Feed a single 1-frame glitch to open position (must NOT confirm 'open' or arm a rep)
  const jjGlitch = jjAnalyzer.processFrame(buildJumpingJackPose(true), (t += 50));
  assertOk(jjGlitch.phase !== 'open', 'Single-frame open glitch must not confirm open phase');
  // Return to closed position -> must NOT count a ghost rep
  for (let i = 0; i < 4; i++) {
    const snap = jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 50));
    assertEqual(snap.repCount, 0, 'Single-frame Jumping Jack glitch must never count a false rep');
  }

  // Feed uncoordinated Jumping Jack frames (feet wide, but arms still down at sides)
  const badJJ = buildJumpingJackPose(true);
  badJJ[15] = { x: 0.38, y: 0.58, z: 0, visibility: 0.95 };
  badJJ[16] = { x: 0.62, y: 0.58, z: 0, visibility: 0.95 };
  let badSnap = jjAnalyzer.processFrame(badJJ, (t += 150));
  for (let i = 0; i < 4; i++) {
    badSnap = jjAnalyzer.processFrame(badJJ, (t += 150));
  }
  assertEqual(
    badSnap.isPostureValid,
    false,
    'Uncoordinated Jumping Jack (feet wide with arms down) must mark isPostureValid = false'
  );
  assertOk(
    badSnap.formAccuracyPercent < 100,
    `Jumping Jack formAccuracyPercent must drop below 100% on bad form (got ${badSnap.formAccuracyPercent}%)`
  );

  // Verify Lunge with locked-out rear knee marks isPostureValid = false and reduces formAccuracyPercent
  const lungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 20);
  let tl = 1000;
  for (let i = 0; i < 5; i++) {
    const s = lungeAnalyzer.processFrame(buildLungePose(92, 160, true), (tl += 150));
    if (i >= 2) {
      assertEqual(
        s.isPostureValid,
        false,
        'Lunge with straight rear knee (160° > 132°) must mark isPostureValid = false'
      );
    }
  }
  assertOk(
    lungeAnalyzer.getFormAccuracyPercent() < 100,
    'Lunge formAccuracyPercent must be < 100% when rear knee is locked out'
  );
  console.log(
    '✓ Test 20 passed: Jumping Jack & Lunges form accuracy and 1-frame glitch rejection verified'
  );
}

// 21. Squat & Push-up 1-Frame Glitch Rejection During Descent (high-FPS live video dt < 80ms)
{
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 20);
  let t = 1000;
  // Stand ready
  for (let i = 0; i < 4; i++) squatAnalyzer.processFrame(buildLegPose(175), (t += 50));
  // Enter descending phase (shallow bend 130°) for 3 frames -> phase becomes 'descending'
  for (let i = 0; i < 3; i++) squatAnalyzer.processFrame(buildLegPose(130), (t += 50));
  // Feed a single 1-frame spike to 95° (bottom angle) at 20 FPS (dt = 50ms < 80ms), then immediately return to standing 175°
  squatAnalyzer.processFrame(buildLegPose(95), (t += 50));
  for (let i = 0; i < 5; i++) {
    const snap = squatAnalyzer.processFrame(buildLegPose(175), (t += 50));
    assertEqual(
      snap.repCount,
      0,
      'Single-frame spike to bottom angle during shallow descent must NEVER arm a false squat rep'
    );
  }
  console.log('✓ Test 21 passed: Single-frame bottom spike during descent rejected without false rep');
}

// 22. Rubric Breakdown & Preliminary Score Harmonization Below Minimum Form Threshold + Real Cadence
{
  const lowFormMetrics = {
    source: 'mediapipe_pose_landmarker' as const,
    exerciseType: 'Squat' as const,
    targetCount: 20,
    completedReps: 10, // 50% completion
    validHoldSeconds: 0,
    totalSessionSeconds: 25,
    framesProcessed: 100,
    validPoseFrames: 100,
    avgVisibility: 90,
    formAccuracyPercent: 45, // Below 60% minFormThreshold
    cadenceScore: 90,
    primaryMetricSummary: 'Last joint angle 170°',
  };
  const rubric = {
    completionWeight: 70,
    formWeight: 30,
    minFormThreshold: 60,
    presetName: 'Balanced (70/30)',
  };

  const prelim = calculatePreliminaryScore(lowFormMetrics, rubric);
  const breakdown = calculateRubricBreakdown(lowFormMetrics, prelim, rubric);
  assertEqual(prelim, 35, '50% completion with 70% weight and 0 form points (below threshold) = 35');
  assertEqual(
    breakdown.calculatedTotal,
    prelim,
    'Rubric breakdown calculatedTotal must exactly match calculatePreliminaryScore'
  );
  assertEqual(
    breakdown.completionEarnedPts + breakdown.formEarnedPts + breakdown.cadenceEarnedPts,
    prelim,
    'Itemized earned points must sum to preliminary score'
  );
  console.log('✓ Test 22 passed: Preliminary score and rubric breakdown math harmonized');
}

// 23. Jumping Jack Wrist Margin & Mutual Exclusivity (meanWristY = meanShoulderY + 0.03 is neutral, not overhead)
{
  const jjAnalyzer = new ExercisePoseAnalyzer('Jumping Jack', 20);
  let t = 1000;
  for (let i = 0; i < 4; i++) {
    jjAnalyzer.processFrame(buildJumpingJackPose(false), (t += 150));
  }

  // Construct pose with wide ankles (ratio 1.8x) but wrists slightly below shoulders (meanWristY = meanShoulderY + 0.03)
  const midWristPose = buildJumpingJackPose(true);
  // Shoulders are at y = 0.30 -> set wrists to y = 0.33 (meanShoulderY + 0.03)
  midWristPose[15] = { x: 0.35, y: 0.33, z: 0, visibility: 0.95 };
  midWristPose[16] = { x: 0.65, y: 0.33, z: 0, visibility: 0.95 };

  for (let i = 0; i < 4; i++) {
    const snap = jjAnalyzer.processFrame(midWristPose, (t += 150));
    assertOk(
      snap.phase !== 'open',
      `Wrists below shoulders (meanShoulderY + 0.03) must NOT enter open phase (got ${snap.phase})`
    );
    assertEqual(
      snap.secondaryMetricValue,
      'Mid',
      'Wrists at meanShoulderY + 0.03 must be in neutral Mid zone (neither Overhead nor Down)'
    );
  }
  console.log('✓ Test 23 passed: Jumping Jack wrist margin prevents below-shoulder overhead false positives');
}

// 24. Squat, Push-up, and Lunges Intermediate Angle Dead-Zone Elimination & Ascending Transition
{
  // A. Squat intermediate zone (150° in [142°, 158°))
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 15);
  let t = 1000;
  for (let i = 0; i < 4; i++) squatAnalyzer.processFrame(buildLegPose(175), (t += 150));
  // Shallow bend at 150° before bottom -> must give intermediate descending coaching, not initial prompt
  let preBottomSnap = squatAnalyzer.processFrame(buildLegPose(150), (t += 300));
  for (let i = 0; i < 4; i++) preBottomSnap = squatAnalyzer.processFrame(buildLegPose(150), (t += 300));
  assertOk(
    preBottomSnap.feedback.includes('Continue bending your knees'),
    `Squat at 150° before bottom must provide intermediate coaching (got "${preBottomSnap.feedback}")`
  );
  // Reach bottom (95°)
  for (let i = 0; i < 5; i++) squatAnalyzer.processFrame(buildLegPose(95), (t += 200));
  // Ascend into intermediate zone (150°) -> must transition to 'ascending' and instruct locking out knees
  let ascSquatSnap = squatAnalyzer.processFrame(buildLegPose(150), (t += 300));
  for (let i = 0; i < 4; i++) ascSquatSnap = squatAnalyzer.processFrame(buildLegPose(150), (t += 300));
  assertEqual(ascSquatSnap.phase, 'ascending', 'Squat at 150° after bottom must transition to ascending');
  assertOk(
    ascSquatSnap.feedback.includes('Almost up'),
    `Squat at 150° after bottom must emit lockout coaching (got "${ascSquatSnap.feedback}")`
  );

  // B. Push-up intermediate zone (145° in [135°, 152°))
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 15);
  for (let i = 0; i < 4; i++) pushUpAnalyzer.processFrame(buildPushUpPose(170, false), (t += 150));
  for (let i = 0; i < 5; i++) pushUpAnalyzer.processFrame(buildPushUpPose(90, false), (t += 200));
  let ascPushUpSnap = pushUpAnalyzer.processFrame(buildPushUpPose(145, false), (t += 300));
  for (let i = 0; i < 4; i++) ascPushUpSnap = pushUpAnalyzer.processFrame(buildPushUpPose(145, false), (t += 300));
  assertEqual(ascPushUpSnap.phase, 'ascending', 'Push-up at 145° after bottom must transition to ascending');
  assertOk(
    ascPushUpSnap.feedback.includes('Almost up'),
    `Push-up at 145° after bottom must emit full extension coaching (got "${ascPushUpSnap.feedback}")`
  );

  // C. Lunges intermediate zone (148° in [140°, 158°))
  const lungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 15);
  for (let i = 0; i < 4; i++) lungeAnalyzer.processFrame(buildLungePose(175, 175, false), (t += 150));
  for (let i = 0; i < 5; i++) lungeAnalyzer.processFrame(buildLungePose(92, 105, true, 'left'), (t += 200));
  let ascLungeSnap = lungeAnalyzer.processFrame(buildLungePose(148, 152, true, 'left'), (t += 300));
  for (let i = 0; i < 4; i++) ascLungeSnap = lungeAnalyzer.processFrame(buildLungePose(148, 152, true, 'left'), (t += 300));
  assertEqual(ascLungeSnap.phase, 'ascending', 'Lunge at 148° after bottom must transition to ascending');
  assertOk(
    ascLungeSnap.feedback.includes('Almost there'),
    `Lunge at 148° after bottom must emit knee straightening coaching (got "${ascLungeSnap.feedback}")`
  );

  console.log('✓ Test 24 passed: Squat, Push-up, and Lunges intermediate angle dead-zones eliminated');
}

// 25. Side-Profile Unilateral Visibility Gate (Near Side 0.92, Far Side Occluded 0.25) & Plank Pike/Sag Coaching
{
  const makeSideProfile = (lm: PoseLandmark[]): PoseLandmark[] => {
    // Near side (Left: 11, 13, 15, 23, 25, 27) = 0.92; Far side (Right: 12, 14, 16, 24, 26, 28) = 0.25 with noisy off-axis coords
    for (const idx of [11, 13, 15, 23, 25, 27]) {
      if (lm[idx]) lm[idx] = { ...lm[idx], visibility: 0.92 };
    }
    for (const idx of [12, 14, 16, 24, 26, 28]) {
      if (lm[idx]) lm[idx] = { ...lm[idx], x: 0.5, y: 0.1, visibility: 0.25 };
    }
    return lm;
  };

  // Side-profile Squat
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 10);
  let t = 1000;
  for (let i = 0; i < 5; i++) {
    const snap = squatAnalyzer.processFrame(makeSideProfile(buildLegPose(172)), (t += 150));
    assertEqual(snap.isBodyVisible, true, 'Side-profile Squat with visible left chain (0.92) and occluded right chain (0.25) must remain visible');
    assertOk(snap.phase !== 'out_of_frame', 'Side-profile Squat must not enter out_of_frame');
  }

  // Side-profile Push-up
  const pushUpAnalyzer = new ExercisePoseAnalyzer('Push-up', 10);
  for (let i = 0; i < 5; i++) {
    const snap = pushUpAnalyzer.processFrame(makeSideProfile(buildPushUpPose(168, false)), (t += 150));
    assertEqual(snap.isBodyVisible, true, 'Side-profile Push-up with visible left chain (0.92) and occluded right chain (0.25) must remain visible');
    assertEqual(snap.isPostureValid, true, 'Side-profile Push-up must evaluate horizontal posture from visible side');
  }

  // Side-profile Plank + Pike/Sag feedback
  const plankAnalyzer = new ExercisePoseAnalyzer('Plank', 30);
  for (let i = 0; i < 5; i++) {
    const snap = plankAnalyzer.processFrame(makeSideProfile(buildPlankPose(true)), (t += 200));
    assertEqual(snap.isBodyVisible, true, 'Side-profile Plank must remain visible');
    assertEqual(snap.isPostureValid, true, 'Side-profile Plank must validate horizontal alignment');
  }

  // Piked hips in Plank (hipY = 0.35 < midLineY 0.55 - 0.04)
  const pikedPlank = makeSideProfile(buildPlankPose(true));
  pikedPlank[23] = { x: 0.5, y: 0.35, z: 0, visibility: 0.92 };
  let pikeSnap = plankAnalyzer.processFrame(pikedPlank, (t += 300));
  for (let i = 0; i < 4; i++) pikeSnap = plankAnalyzer.processFrame(pikedPlank, (t += 300));
  assertOk(
    pikeSnap.feedback.includes('lower your hips'),
    `Plank hip pike must instruct lowering hips (got "${pikeSnap.feedback}")`
  );

  console.log('✓ Test 25 passed: Side-profile unilateral visibility gate and Plank pike/sag feedback verified');
}

// 26. buildSessionSummary vs calculateRubricBreakdown Harmonization with Default (undefined) Rubric
{
  const plankAnalyzer = new ExercisePoseAnalyzer('Plank', 30);
  let t = 1000;
  // 38 valid frames (15.2s hold -> 50% completion) + 62 invalid frames -> 38% form accuracy (< 60% default minFormThreshold)
  for (let i = 0; i < 38; i++) plankAnalyzer.processFrame(buildPlankPose(true), (t += 400));
  for (let i = 0; i < 62; i++) plankAnalyzer.processFrame(buildPlankPose(false), (t += 400));

  const summary = plankAnalyzer.buildSessionSummary(undefined);
  const breakdown = calculateRubricBreakdown(summary.metrics, summary.preliminaryScore, undefined);

  assertEqual(
    summary.preliminaryScore,
    breakdown.calculatedTotal,
    'buildSessionSummary(undefined) preliminaryScore must equal calculateRubricBreakdown(undefined).calculatedTotal when formAccuracyPercent < 60%'
  );
  assertEqual(summary.preliminaryScore, 35, 'Default 60% minFormThreshold must zero form points at 38% form accuracy');
  console.log('✓ Test 26 passed: buildSessionSummary and calculateRubricBreakdown harmonized when rubric is undefined');
}

// 27. Indoor / Dark-Clothing Visibility Resilience & Low-FPS Mobile Camera Cadence (dtMs >= 320ms)
{
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 20);
  let t = 1000;

  // Simulate standing in dark cargo pants & black socks indoors:
  // Shoulders & hips have 0.88 visibility, while knees & ankles have 0.30 visibility (< 0.45)
  const makeDarkPantsPose = (kneeAngle: number): PoseLandmark[] => {
    const lm = buildLegPose(kneeAngle);
    lm[25] = { ...lm[25], visibility: 0.30 };
    lm[26] = { ...lm[26], visibility: 0.30 };
    lm[27] = { ...lm[27], visibility: 0.28 };
    lm[28] = { ...lm[28], visibility: 0.28 };
    return lm;
  };

  // Frame 1 & 2: Standing ready at real mobile capture interval (dtMs = 500ms)
  const s1 = squatAnalyzer.processFrame(makeDarkPantsPose(175), (t += 500));
  const s2 = squatAnalyzer.processFrame(makeDarkPantsPose(175), (t += 500));
  assertEqual(s1.isBodyVisible, true, 'Dark pants/socks pose with visible torso and 0.28-0.30 leg visibility must remain visible');
  assertEqual(s2.phase, 'ready', 'Standing frame must enter ready phase');

  // Frame 3 & 4: Squat bottom at 500ms mobile capture interval
  squatAnalyzer.processFrame(makeDarkPantsPose(92), (t += 500));
  const sBottom = squatAnalyzer.processFrame(makeDarkPantsPose(92), (t += 500));
  assertEqual(sBottom.phase, 'bottom', 'Mobile cadence squat bottom must confirm bottom phase');

  // Frame 5 & 6: Stand back up to 175°
  squatAnalyzer.processFrame(makeDarkPantsPose(175), (t += 500));
  const sUp = squatAnalyzer.processFrame(makeDarkPantsPose(175), (t += 500));
  assertEqual(sUp.repCount, 1, 'Full squat cycle in indoor lighting with dark clothing at 2 FPS must count 1 rep');
  console.log('✓ Test 27 passed: Indoor dark-clothing visibility resilience and low-FPS mobile rep counting verified');
}

// 28. Fast-Track First-Frame Body Landmark Acquisition (Never Stuck in STANDBY / calibrating / out_of_frame)
{
  // Squat starting at relaxed 150° knee angle on Frame 1
  const squatAnalyzer = new ExercisePoseAnalyzer('Squat', 15);
  const firstSquatSnap = squatAnalyzer.processFrame(buildLegPose(150), 1000);
  assertEqual(firstSquatSnap.isBodyVisible, true, 'First Squat frame must mark isBodyVisible = true');
  assertEqual(firstSquatSnap.phase, 'ready', 'First Squat frame at 150° must immediately transition from calibrating to ready');

  // Jumping Jack starting at intermediate shoulder-width stance (ratio ~1.05x) on Frame 1
  const jjAnalyzer = new ExercisePoseAnalyzer('Jumping Jack', 20);
  const midStanceJJ = buildJumpingJackPose(false);
  // Set ankle width = 0.21 (shoulder width = 0.20 -> ratio 1.05x, between 0.98 and 1.15)
  midStanceJJ[27] = { x: 0.395, y: 0.88, z: 0, visibility: 0.90 };
  midStanceJJ[28] = { x: 0.605, y: 0.88, z: 0, visibility: 0.90 };
  const firstJJSnap = jjAnalyzer.processFrame(midStanceJJ, 1000);
  assertEqual(firstJJSnap.isBodyVisible, true, 'First Jumping Jack frame must mark isBodyVisible = true');
  assertEqual(firstJJSnap.phase, 'ready', 'First Jumping Jack frame in mid stance must immediately enter ready phase');

  // Recovery from out_of_frame on the very first frame back in view
  jjAnalyzer.processFrame([], 1500);
  const recoveredJJSnap = jjAnalyzer.processFrame(midStanceJJ, 2000);
  assertEqual(recoveredJJSnap.isBodyVisible, true, 'First frame after out_of_frame must mark isBodyVisible = true');
  assertEqual(recoveredJJSnap.phase, 'ready', 'First frame after out_of_frame must immediately exit out_of_frame to ready');

  console.log('✓ Test 28 passed: Fast-track first-frame body landmark acquisition verified across intermediate stances');
}

// 29. calculateJointAngle3D accuracy (including Z-axis foreshortened bends)
{
  const a: PoseLandmark = { x: 0, y: 0, z: 0, visibility: 1 };
  const b: PoseLandmark = { x: 0, y: 0, z: -0.4, visibility: 1 };
  const c: PoseLandmark = { x: 0, y: 0.4, z: -0.4, visibility: 1 };
  const angle90 = calculateJointAngle3D(a, b, c);
  assertOk(
    Math.abs(angle90 - 90) < 0.5,
    `3D right angle along Z-Y plane must be ~90° (got ${angle90.toFixed(2)}°)`
  );

  const straightC: PoseLandmark = { x: 0, y: 0, z: -0.8, visibility: 1 };
  const angle180 = calculateJointAngle3D(a, b, straightC);
  assertOk(
    Math.abs(angle180 - 180) < 0.5,
    `3D collinear points must be ~180° (got ${angle180.toFixed(2)}°)`
  );
  console.log('✓ Test 29 passed: calculateJointAngle3D accurately computes 3D angles across Z depth');
}

// 30. Front-View Push-up (3D worldLandmarks + 2D vertical drop fallback + standing upright rejection)
{
  const buildFrontPushUp = (
    stage: 'top' | 'bottom' | 'standing'
  ): { lm: PoseLandmark[]; world: PoseLandmark[] } => {
    const lm = createBaseLandmarks(0.95);
    const world = createBaseLandmarks(0.95);

    if (stage === 'standing') {
      // Standing upright facing camera, bending elbows
      lm[11] = { x: 0.38, y: 0.22, z: 0, visibility: 0.95 };
      lm[12] = { x: 0.62, y: 0.22, z: 0, visibility: 0.95 };
      lm[13] = { x: 0.35, y: 0.38, z: 0, visibility: 0.95 };
      lm[14] = { x: 0.65, y: 0.38, z: 0, visibility: 0.95 };
      lm[15] = { x: 0.35, y: 0.48, z: 0, visibility: 0.95 };
      lm[16] = { x: 0.65, y: 0.48, z: 0, visibility: 0.95 };
      lm[23] = { x: 0.42, y: 0.54, z: 0, visibility: 0.95 };
      lm[24] = { x: 0.58, y: 0.54, z: 0, visibility: 0.95 };
      lm[25] = { x: 0.42, y: 0.74, z: 0, visibility: 0.95 };
      lm[26] = { x: 0.58, y: 0.74, z: 0, visibility: 0.95 };
      lm[27] = { x: 0.42, y: 0.92, z: 0, visibility: 0.95 };
      lm[28] = { x: 0.58, y: 0.92, z: 0, visibility: 0.95 };

      world[11] = { x: -0.2, y: -0.5, z: 0, visibility: 0.95 };
      world[12] = { x: 0.2, y: -0.5, z: 0, visibility: 0.95 };
      world[13] = { x: -0.24, y: -0.22, z: 0, visibility: 0.95 };
      world[14] = { x: 0.24, y: -0.22, z: 0, visibility: 0.95 };
      world[15] = { x: -0.24, y: -0.22, z: -0.25, visibility: 0.95 };
      world[16] = { x: 0.24, y: -0.22, z: -0.25, visibility: 0.95 };
      world[23] = { x: -0.14, y: 0.0, z: 0, visibility: 0.95 };
      world[24] = { x: 0.14, y: 0.0, z: 0, visibility: 0.95 };
      world[25] = { x: -0.14, y: 0.42, z: 0, visibility: 0.95 };
      world[26] = { x: 0.14, y: 0.42, z: 0, visibility: 0.95 };
      return { lm, world };
    }

    if (stage === 'top') {
      // Facing camera in high plank: wide shoulders (0.30), wrists planted below shoulders, hips near shoulder line
      lm[11] = { x: 0.35, y: 0.40, z: 0, visibility: 0.95 };
      lm[12] = { x: 0.65, y: 0.40, z: 0, visibility: 0.95 };
      lm[13] = { x: 0.32, y: 0.56, z: 0, visibility: 0.95 };
      lm[14] = { x: 0.68, y: 0.56, z: 0, visibility: 0.95 };
      lm[15] = { x: 0.30, y: 0.72, z: 0, visibility: 0.95 };
      lm[16] = { x: 0.70, y: 0.72, z: 0, visibility: 0.95 };
      lm[23] = { x: 0.40, y: 0.38, z: 0, visibility: 0.95 };
      lm[24] = { x: 0.60, y: 0.38, z: 0, visibility: 0.95 };
      lm[25] = { x: 0.42, y: 0.44, z: 0, visibility: 0.95 };
      lm[26] = { x: 0.58, y: 0.44, z: 0, visibility: 0.95 };

      // 3D metric coordinates: torso extends horizontally along +Z, elbows extended (~175°)
      world[11] = { x: -0.2, y: -0.1, z: -0.45, visibility: 0.95 };
      world[12] = { x: 0.2, y: -0.1, z: -0.45, visibility: 0.95 };
      world[13] = { x: -0.21, y: 0.18, z: -0.45, visibility: 0.95 };
      world[14] = { x: 0.21, y: 0.18, z: -0.45, visibility: 0.95 };
      world[15] = { x: -0.22, y: 0.46, z: -0.45, visibility: 0.95 };
      world[16] = { x: 0.22, y: 0.46, z: -0.45, visibility: 0.95 };
      world[23] = { x: -0.14, y: -0.05, z: 0.05, visibility: 0.95 };
      world[24] = { x: 0.14, y: -0.05, z: 0.05, visibility: 0.95 };
      world[25] = { x: -0.14, y: 0.0, z: 0.48, visibility: 0.95 };
      world[26] = { x: 0.14, y: 0.0, z: 0.48, visibility: 0.95 };
      return { lm, world };
    }

    // Bottom of front-view push-up: chest drops close to wrist level (armDropRatio ~0.33), 3D elbows ~90°
    lm[11] = { x: 0.35, y: 0.62, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.65, y: 0.62, z: 0, visibility: 0.95 };
    lm[13] = { x: 0.22, y: 0.60, z: 0, visibility: 0.95 };
    lm[14] = { x: 0.78, y: 0.60, z: 0, visibility: 0.95 };
    lm[15] = { x: 0.30, y: 0.72, z: 0, visibility: 0.95 };
    lm[16] = { x: 0.70, y: 0.72, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.40, y: 0.58, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.60, y: 0.58, z: 0, visibility: 0.95 };
    lm[25] = { x: 0.42, y: 0.62, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.58, y: 0.62, z: 0, visibility: 0.95 };

    world[11] = { x: -0.2, y: 0.2, z: -0.45, visibility: 0.95 };
    world[12] = { x: 0.2, y: 0.2, z: -0.45, visibility: 0.95 };
    world[13] = { x: -0.35, y: 0.2, z: -0.45, visibility: 0.95 };
    world[14] = { x: 0.35, y: 0.2, z: -0.45, visibility: 0.95 };
    world[15] = { x: -0.35, y: 0.45, z: -0.45, visibility: 0.95 };
    world[16] = { x: 0.35, y: 0.45, z: -0.45, visibility: 0.95 };
    world[23] = { x: -0.14, y: 0.18, z: 0.05, visibility: 0.95 };
    world[24] = { x: 0.14, y: 0.18, z: 0.05, visibility: 0.95 };
    world[25] = { x: -0.14, y: 0.2, z: 0.48, visibility: 0.95 };
    world[26] = { x: 0.14, y: 0.2, z: 0.48, visibility: 0.95 };
    return { lm, world };
  };

  // A. Front-view standing upright MUST be rejected
  const standingAnalyzer = new ExercisePoseAnalyzer('Push-up', 10);
  let ts = 1000;
  for (let i = 0; i < 6; i++) {
    const { lm, world } = buildFrontPushUp('standing');
    const snap = standingAnalyzer.processFrame(lm, (ts += 100), world);
    assertEqual(snap.isPostureValid, false, 'Standing upright facing camera must be rejected for Push-up');
    assertEqual(snap.repCount, 0, 'Standing upright facing camera must NEVER count push-up reps');
  }

  // B. Front-view Push-up with 3D worldLandmarks counts 2 valid reps
  const front3DAnalyzer = new ExercisePoseAnalyzer('Push-up', 10);
  let t3 = 1000;
  for (let rep = 0; rep < 2; rep++) {
    const top = buildFrontPushUp('top');
    const bottom = buildFrontPushUp('bottom');
    for (let i = 0; i < 3; i++) {
      const s = front3DAnalyzer.processFrame(top.lm, (t3 += 100), top.world);
      assertEqual(s.isPostureValid, true, 'Front-view high plank top posture must be valid');
    }
    for (let i = 0; i < 4; i++) {
      const s = front3DAnalyzer.processFrame(bottom.lm, (t3 += 100), bottom.world);
      assertEqual(s.isPostureValid, true, 'Front-view push-up bottom posture must be valid');
    }
    let upSnap = front3DAnalyzer.processFrame(top.lm, (t3 += 550), top.world);
    for (let i = 0; i < 3; i++) {
      upSnap = front3DAnalyzer.processFrame(top.lm, (t3 += 100), top.world);
    }
    assertEqual(upSnap.repCount, rep + 1, `Front-view 3D Push-up rep #${rep + 1} must be counted`);
  }

  // C. Front-view Push-up 2D-only vertical drop fallback (no worldLandmarks) also counts valid rep
  const front2DAnalyzer = new ExercisePoseAnalyzer('Push-up', 10);
  let t2 = 1000;
  const top2D = buildFrontPushUp('top').lm;
  const bottom2D = buildFrontPushUp('bottom').lm;
  for (let i = 0; i < 3; i++) front2DAnalyzer.processFrame(top2D, (t2 += 100));
  for (let i = 0; i < 4; i++) front2DAnalyzer.processFrame(bottom2D, (t2 += 100));
  let snap2D = front2DAnalyzer.processFrame(top2D, (t2 += 550));
  for (let i = 0; i < 3; i++) snap2D = front2DAnalyzer.processFrame(top2D, (t2 += 100));
  assertEqual(snap2D.repCount, 1, 'Front-view 2D vertical-drop Push-up fallback must count 1 rep');

  console.log('✓ Test 30 passed: Front-view Push-up (3D worldLandmarks + 2D vertical drop + standing rejection) verified');
}

// 31. Front-View Lunges (3D worldLandmarks Z-depth split stance & alternating left/right tracking)
{
  const buildFrontLunge3D = (
    stage: 'standing' | 'bottom',
    leadSide: 'left' | 'right' = 'left'
  ): { lm: PoseLandmark[]; world: PoseLandmark[] } => {
    const lm = createBaseLandmarks(0.95);
    const world = createBaseLandmarks(0.95);

    lm[11] = { x: 0.40, y: 0.22, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.60, y: 0.22, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.43, y: 0.50, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.57, y: 0.50, z: 0, visibility: 0.95 };

    if (stage === 'standing') {
      lm[25] = { x: 0.43, y: 0.70, z: 0, visibility: 0.95 };
      lm[26] = { x: 0.57, y: 0.70, z: 0, visibility: 0.95 };
      lm[27] = { x: 0.44, y: 0.88, z: 0, visibility: 0.95 };
      lm[28] = { x: 0.56, y: 0.88, z: 0, visibility: 0.95 };

      world[23] = { x: -0.12, y: 0.0, z: 0.0, visibility: 0.95 };
      world[24] = { x: 0.12, y: 0.0, z: 0.0, visibility: 0.95 };
      world[25] = { x: -0.12, y: 0.42, z: 0.0, visibility: 0.95 };
      world[26] = { x: 0.12, y: 0.42, z: 0.0, visibility: 0.95 };
      world[27] = { x: -0.12, y: 0.84, z: 0.0, visibility: 0.95 };
      world[28] = { x: 0.12, y: 0.84, z: 0.0, visibility: 0.95 };
      return { lm, world };
    }

    // Front view lunge bottom: 2D ankles have tiny 2D separation (< 0.05) and foreshortened ~175° 2D knee angles,
    // while 3D worldLandmarks have clear Z-depth separation (0.95m) and ~93° lead / ~101° rear 3D knee angles.
    lm[25] = { x: 0.46, y: 0.68, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.48, y: 0.69, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.46, y: 0.86, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.48, y: 0.87, z: 0, visibility: 0.95 };

    world[23] = { x: -0.12, y: 0.0, z: 0.0, visibility: 0.95 };
    world[24] = { x: 0.12, y: 0.0, z: 0.0, visibility: 0.95 };

    if (leadSide === 'left') {
      // Left leg forward (z = -0.40), Right leg back (z = +0.55)
      world[25] = { x: -0.12, y: 0.02, z: -0.40, visibility: 0.95 };
      world[27] = { x: -0.12, y: 0.42, z: -0.40, visibility: 0.95 };
      world[26] = { x: 0.12, y: 0.38, z: 0.15, visibility: 0.95 };
      world[28] = { x: 0.12, y: 0.42, z: 0.55, visibility: 0.95 };
    } else {
      // Right leg forward (z = -0.40), Left leg back (z = +0.55)
      world[26] = { x: 0.12, y: 0.02, z: -0.40, visibility: 0.95 };
      world[28] = { x: 0.12, y: 0.42, z: -0.40, visibility: 0.95 };
      world[25] = { x: -0.12, y: 0.38, z: 0.15, visibility: 0.95 };
      world[27] = { x: -0.12, y: 0.42, z: 0.55, visibility: 0.95 };
    }
    return { lm, world };
  };

  const frontLungeAnalyzer = new ExercisePoseAnalyzer('Lunges', 10);
  let t = 1000;
  const stand = buildFrontLunge3D('standing');
  for (let i = 0; i < 3; i++) frontLungeAnalyzer.processFrame(stand.lm, (t += 100), stand.world);

  // 1. Left lead front-view lunge
  const leftBottom = buildFrontLunge3D('bottom', 'left');
  for (let i = 0; i < 4; i++) {
    frontLungeAnalyzer.processFrame(leftBottom.lm, (t += 100), leftBottom.world);
  }
  let s1 = frontLungeAnalyzer.processFrame(stand.lm, (t += 550), stand.world);
  for (let i = 0; i < 3; i++) s1 = frontLungeAnalyzer.processFrame(stand.lm, (t += 100), stand.world);
  assertEqual(s1.repCount, 1, 'Front-view 3D left lunge must increment repCount to 1');

  // 2. Right lead front-view lunge
  const rightBottom = buildFrontLunge3D('bottom', 'right');
  for (let i = 0; i < 4; i++) {
    frontLungeAnalyzer.processFrame(rightBottom.lm, (t += 100), rightBottom.world);
  }
  let s2 = frontLungeAnalyzer.processFrame(stand.lm, (t += 550), stand.world);
  for (let i = 0; i < 3; i++) s2 = frontLungeAnalyzer.processFrame(stand.lm, (t += 100), stand.world);
  assertEqual(s2.repCount, 2, 'Front-view 3D right lunge must increment repCount to 2');

  const counts = frontLungeAnalyzer.getLungeSideCounts();
  assertEqual(counts.left, 1, 'Front-view 3D left lunge count must equal 1');
  assertEqual(counts.right, 1, 'Front-view 3D right lunge count must equal 1');
  console.log('✓ Test 31 passed: Front-view 3D Lunges Z-depth split stance and alternating left/right tracking verified');
}

// 32. Hard Rep Cap Enforcement Across All Repetition Exercises (repCount NEVER exceeds targetCount)
{
  const target = 5;

  // Squat rep cap
  const sq = new ExercisePoseAnalyzer('Squat', target);
  let t = 1000;
  let lastSqSnap = sq.processFrame(buildLegPose(175), t);
  for (let cycle = 0; cycle < 7; cycle++) {
    for (let i = 0; i < 3; i++) lastSqSnap = sq.processFrame(buildLegPose(95), (t += 120));
    for (let i = 0; i < 3; i++) lastSqSnap = sq.processFrame(buildLegPose(175), (t += 220));
  }
  assertEqual(lastSqSnap.repCount, target, 'Squat repCount must be hard-capped at targetCount (5)');
  assertEqual(
    lastSqSnap.feedback,
    'Target reached! Tap Submit to finish.',
    'Squat feedback at cap must instruct user to tap Submit'
  );

  // Push-up rep cap
  const pu = new ExercisePoseAnalyzer('Push-up', target);
  let tPu = 1000;
  let lastPuSnap = pu.processFrame(buildPushUpPose(170, false), tPu);
  for (let cycle = 0; cycle < 7; cycle++) {
    for (let i = 0; i < 3; i++) lastPuSnap = pu.processFrame(buildPushUpPose(90, false), (tPu += 120));
    for (let i = 0; i < 3; i++) lastPuSnap = pu.processFrame(buildPushUpPose(170, false), (tPu += 220));
  }
  assertEqual(lastPuSnap.repCount, target, 'Push-up repCount must be hard-capped at targetCount (5)');
  assertEqual(
    lastPuSnap.feedback,
    'Target reached! Tap Submit to finish.',
    'Push-up feedback at cap must instruct user to tap Submit'
  );

  // Jumping Jack rep cap
  const jj = new ExercisePoseAnalyzer('Jumping Jack', target);
  let tJj = 1000;
  let lastJjSnap = jj.processFrame(buildJumpingJackPose(false), tJj);
  for (let cycle = 0; cycle < 7; cycle++) {
    for (let i = 0; i < 3; i++) lastJjSnap = jj.processFrame(buildJumpingJackPose(true), (tJj += 120));
    for (let i = 0; i < 3; i++) lastJjSnap = jj.processFrame(buildJumpingJackPose(false), (tJj += 220));
  }
  assertEqual(lastJjSnap.repCount, target, 'Jumping Jack repCount must be hard-capped at targetCount (5)');
  assertEqual(
    lastJjSnap.feedback,
    'Target reached! Tap Submit to finish.',
    'Jumping Jack feedback at cap must instruct user to tap Submit'
  );

  // Lunges rep cap
  const lg = new ExercisePoseAnalyzer('Lunges', target);
  let tLg = 1000;
  let lastLgSnap = lg.processFrame(buildLungePose(175, 175, false), tLg);
  for (let cycle = 0; cycle < 7; cycle++) {
    const side = cycle % 2 === 0 ? 'left' : 'right';
    for (let i = 0; i < 3; i++) lastLgSnap = lg.processFrame(buildLungePose(92, 108, true, side), (tLg += 120));
    for (let i = 0; i < 3; i++) lastLgSnap = lg.processFrame(buildLungePose(175, 175, false), (tLg += 220));
  }
  assertEqual(lastLgSnap.repCount, target, 'Lunges repCount must be hard-capped at targetCount (5)');
  assertEqual(
    lastLgSnap.feedback,
    'Target reached! Tap Submit to finish.',
    'Lunges feedback at cap must instruct user to tap Submit'
  );

  console.log('✓ Test 32 passed: Hard rep cap strictly enforced across Squat, Push-up, Jumping Jack, and Lunges');
}

// 33. MediaPipe WebView Live Video Mode & Fallback Inverse 2D Rotation Contract Verification
{
  assertOk(
    MEDIAPIPE_POSE_WORKER_HTML.includes('getUserMedia') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('detectForVideo') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('worldLandmarks') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('window.setFacingMode') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('window.setSkeletonColor') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('LIVE_CAMERA_UNAVAILABLE') &&
      MEDIAPIPE_POSE_WORKER_HTML.includes('inverseRotateLandmark'),
    'MEDIAPIPE_POSE_WORKER_HTML must include Live Video Mode APIs, worldLandmarks, and fallback inverse 2D rotation'
  );
  console.log('✓ Test 33 passed: MediaPipe WebView Live Video Mode & inverse 2D rotation contract verified');
}

// 34. Sit-ups: counts valid lying -> curled-up -> lying cycles and rejects partial crunches
{
  const buildSitUpPose = (hipAngleDeg: number, kneeBendDeg: number = 90): PoseLandmark[] => {
    const lm = createBaseLandmarks(0.95);
    // Side view: Hip at (0.50, 0.72), Knee at (0.66, 0.56) -> Hip->Knee vector is (+0.16, -0.16) (-45°)
    lm[23] = { x: 0.50, y: 0.72, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.50, y: 0.72, z: 0, visibility: 0.95 };
    lm[25] = { x: 0.66, y: 0.56, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.66, y: 0.56, z: 0, visibility: 0.95 };

    // Place shoulder at distance 0.24 from hip at (-45 - hipAngleDeg)° so angle(Shoulder-Hip-Knee) = hipAngleDeg
    const shoulderRad = ((-45 - hipAngleDeg) * Math.PI) / 180;
    const sx = 0.50 + 0.24 * Math.cos(shoulderRad);
    const sy = 0.72 + 0.24 * Math.sin(shoulderRad);
    lm[11] = { x: sx, y: sy, z: 0, visibility: 0.95 };
    lm[12] = { x: sx, y: sy, z: 0, visibility: 0.95 };

    // Knee->Hip vector is (-0.16, +0.16) (+135°). Place ankle at (135 - kneeBendDeg)° so angle(Hip-Knee-Ankle) = kneeBendDeg
    const ankleRad = ((135 - kneeBendDeg) * Math.PI) / 180;
    const ax = 0.66 + 0.20 * Math.cos(ankleRad);
    const ay = 0.56 + 0.20 * Math.sin(ankleRad);
    lm[27] = { x: ax, y: ay, z: 0, visibility: 0.95 };
    lm[28] = { x: ax, y: ay, z: 0, visibility: 0.95 };
    return lm;
  };

  const sitUpAnalyzer = new ExercisePoseAnalyzer('Sit-ups', 10);
  let t = 1000;
  // Lying ready (145°)
  for (let i = 0; i < 4; i++) sitUpAnalyzer.processFrame(buildSitUpPose(145, 90), (t += 120));
  // Partial crunch (100° > 80° peak threshold) -> return to lying
  for (let i = 0; i < 4; i++) sitUpAnalyzer.processFrame(buildSitUpPose(100, 90), (t += 120));
  for (let i = 0; i < 4; i++) {
    const snap = sitUpAnalyzer.processFrame(buildSitUpPose(145, 90), (t += 150));
    assertEqual(snap.repCount, 0, 'Partial sit-up crunch (100°) must NOT count a repetition');
  }

  // Full valid sit-up: lying (145°) -> curled peak (68° <= 80°) -> lying (145°)
  for (let i = 0; i < 4; i++) sitUpAnalyzer.processFrame(buildSitUpPose(68, 90), (t += 120));
  let finalSitUp = sitUpAnalyzer.processFrame(buildSitUpPose(145, 90), (t += 550));
  for (let i = 0; i < 3; i++) finalSitUp = sitUpAnalyzer.processFrame(buildSitUpPose(145, 90), (t += 120));
  assertEqual(finalSitUp.repCount, 1, 'Valid full Sit-up cycle must increment repCount to 1');
  assertEqual(finalSitUp.primaryMetricLabel, 'Torso Angle', 'Sit-ups primary metric label must be Torso Angle');
  assertEqual(finalSitUp.secondaryMetricLabel, 'Knee Bend', 'Sit-ups secondary metric label must be Knee Bend');
  console.log('✓ Test 34 passed: Sit-ups counts valid full cycles and rejects partial crunches');
}

// 35. High Knees: counts alternating left/right knee lifts in front view and rejects standing still
{
  const buildHighKneesPose = (raisedSide: 'none' | 'left' | 'right'): PoseLandmark[] => {
    const lm = createBaseLandmarks(0.95);
    lm[11] = { x: 0.40, y: 0.22, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.60, y: 0.22, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.43, y: 0.50, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.57, y: 0.50, z: 0, visibility: 0.95 };
    lm[25] = { x: 0.43, y: 0.70, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.57, y: 0.70, z: 0, visibility: 0.95 };
    lm[27] = { x: 0.43, y: 0.88, z: 0, visibility: 0.95 };
    lm[28] = { x: 0.57, y: 0.88, z: 0, visibility: 0.95 };

    if (raisedSide === 'left') {
      lm[25] = { x: 0.43, y: 0.48, z: 0, visibility: 0.95 }; // knee above hip (delta -0.02 <= 0.04)
      lm[27] = { x: 0.43, y: 0.68, z: 0, visibility: 0.95 }; // shin hanging down
    } else if (raisedSide === 'right') {
      lm[26] = { x: 0.57, y: 0.48, z: 0, visibility: 0.95 };
      lm[28] = { x: 0.57, y: 0.68, z: 0, visibility: 0.95 };
    }
    return lm;
  };

  const hkAnalyzer = new ExercisePoseAnalyzer('High Knees', 15);
  let t = 1000;
  // Standing still -> 0 reps
  for (let i = 0; i < 12; i++) {
    const snap = hkAnalyzer.processFrame(buildHighKneesPose('none'), (t += 120));
    assertEqual(snap.repCount, 0, 'Standing still must NEVER count High Knees');
  }

  // Left knee lift -> lower -> rep #1
  for (let i = 0; i < 3; i++) hkAnalyzer.processFrame(buildHighKneesPose('left'), (t += 120));
  let s1 = hkAnalyzer.processFrame(buildHighKneesPose('none'), (t += 400));
  for (let i = 0; i < 3; i++) s1 = hkAnalyzer.processFrame(buildHighKneesPose('none'), (t += 120));
  assertEqual(s1.repCount, 1, 'Left high knee cycle must increment repCount to 1');

  // Right knee lift -> lower -> rep #2
  for (let i = 0; i < 3; i++) hkAnalyzer.processFrame(buildHighKneesPose('right'), (t += 120));
  let s2 = hkAnalyzer.processFrame(buildHighKneesPose('none'), (t += 400));
  for (let i = 0; i < 3; i++) s2 = hkAnalyzer.processFrame(buildHighKneesPose('none'), (t += 120));
  assertEqual(s2.repCount, 2, 'Right high knee cycle must increment repCount to 2');
  assertEqual(s2.primaryMetricLabel, 'Knee Height', 'High Knees primary metric label must be Knee Height');
  assertEqual(s2.secondaryMetricLabel, 'Active Leg', 'High Knees secondary metric label must be Active Leg');
  console.log('✓ Test 35 passed: High Knees counts alternating left/right lifts and rejects standing still');
}

// 36. Standing Crunches: counts cross-body elbow-to-knee touches and rejects arms-only movement
{
  const buildStandingCrunchPose = (
    mode: 'open' | 'arms_only' | 'crunch_lr' | 'crunch_rl'
  ): PoseLandmark[] => {
    const lm = createBaseLandmarks(0.95);
    // Upright torsoHeight = 0.50 - 0.22 = 0.28
    lm[11] = { x: 0.40, y: 0.22, z: 0, visibility: 0.95 };
    lm[12] = { x: 0.60, y: 0.22, z: 0, visibility: 0.95 };
    lm[13] = { x: 0.34, y: 0.34, z: 0, visibility: 0.95 };
    lm[14] = { x: 0.66, y: 0.34, z: 0, visibility: 0.95 };
    lm[23] = { x: 0.43, y: 0.50, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.57, y: 0.50, z: 0, visibility: 0.95 };
    lm[25] = { x: 0.43, y: 0.72, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.57, y: 0.72, z: 0, visibility: 0.95 };

    if (mode === 'arms_only') {
      // Left elbow drops near right knee, but right knee stays down at y = 0.72 (> hipY + 0.10 = 0.60)
      lm[13] = { x: 0.55, y: 0.62, z: 0, visibility: 0.95 };
    } else if (mode === 'crunch_lr') {
      // Left elbow meets lifted right knee (y = 0.50 <= 0.60)
      lm[13] = { x: 0.50, y: 0.48, z: 0, visibility: 0.95 };
      lm[26] = { x: 0.52, y: 0.50, z: 0, visibility: 0.95 };
    } else if (mode === 'crunch_rl') {
      // Right elbow meets lifted left knee (y = 0.50 <= 0.60)
      lm[14] = { x: 0.50, y: 0.48, z: 0, visibility: 0.95 };
      lm[25] = { x: 0.48, y: 0.50, z: 0, visibility: 0.95 };
    }
    return lm;
  };

  const scAnalyzer = new ExercisePoseAnalyzer('Standing Crunches', 15);
  let t = 1000;
  for (let i = 0; i < 4; i++) scAnalyzer.processFrame(buildStandingCrunchPose('open'), (t += 120));

  // Arms-only crunch without knee lift must be rejected
  let armsOnlySnap = scAnalyzer.processFrame(buildStandingCrunchPose('arms_only'), (t += 120));
  for (let i = 0; i < 4; i++) {
    armsOnlySnap = scAnalyzer.processFrame(buildStandingCrunchPose('arms_only'), (t += 120));
  }
  assertEqual(armsOnlySnap.isPostureValid, false, 'Arms-only standing crunch without knee lift must mark isPostureValid = false');
  for (let i = 0; i < 4; i++) {
    const snap = scAnalyzer.processFrame(buildStandingCrunchPose('open'), (t += 150));
    assertEqual(snap.repCount, 0, 'Arms-only movement must NEVER count a Standing Crunch rep');
  }

  // Valid Left-to-Right crunch -> open -> rep #1
  for (let i = 0; i < 4; i++) scAnalyzer.processFrame(buildStandingCrunchPose('crunch_lr'), (t += 120));
  let s1 = scAnalyzer.processFrame(buildStandingCrunchPose('open'), (t += 550));
  for (let i = 0; i < 3; i++) s1 = scAnalyzer.processFrame(buildStandingCrunchPose('open'), (t += 120));
  assertEqual(s1.repCount, 1, 'Valid Left-to-Right Standing Crunch must count rep #1');

  // Valid Right-to-Left crunch -> open -> rep #2
  for (let i = 0; i < 4; i++) scAnalyzer.processFrame(buildStandingCrunchPose('crunch_rl'), (t += 120));
  let s2 = scAnalyzer.processFrame(buildStandingCrunchPose('open'), (t += 550));
  for (let i = 0; i < 3; i++) s2 = scAnalyzer.processFrame(buildStandingCrunchPose('open'), (t += 120));
  assertEqual(s2.repCount, 2, 'Valid Right-to-Left Standing Crunch must count rep #2');
  assertEqual(s2.primaryMetricLabel, 'Crunch Gap', 'Standing Crunches primary metric label must be Crunch Gap');
  assertEqual(s2.secondaryMetricLabel, 'Side', 'Standing Crunches secondary metric label must be Side');
  console.log('✓ Test 36 passed: Standing Crunches counts cross-body crunches and rejects arms-only movement');
}

// 37. Wall Sit: accumulates holdSeconds only at 72°–118° knee bend + upright torso; pauses when standing
{
  const buildWallSitPose = (kneeAngleDeg: number, torsoAngleDeg: number = 90): PoseLandmark[] => {
    const lm = createBaseLandmarks(0.95);
    // Side view: Hip at (0.45, 0.56), Knee at (0.65, 0.56) -> Hip->Knee is (+0.20, 0) (0°)
    lm[23] = { x: 0.45, y: 0.56, z: 0, visibility: 0.95 };
    lm[24] = { x: 0.45, y: 0.56, z: 0, visibility: 0.95 };
    lm[25] = { x: 0.65, y: 0.56, z: 0, visibility: 0.95 };
    lm[26] = { x: 0.65, y: 0.56, z: 0, visibility: 0.95 };

    // Shoulder at distance 0.26 from Hip at (-torsoAngleDeg)° => 90° puts shoulder upright at (0.45, 0.30)
    const torsoRad = ((-torsoAngleDeg) * Math.PI) / 180;
    const sx = 0.45 + 0.26 * Math.cos(torsoRad);
    const sy = 0.56 + 0.26 * Math.sin(torsoRad);
    lm[11] = { x: sx, y: sy, z: 0, visibility: 0.95 };
    lm[12] = { x: sx, y: sy, z: 0, visibility: 0.95 };

    // Knee->Hip is (-0.20, 0) (+180°). Ankle at (180 - kneeAngleDeg)° => 90° puts ankle straight down at (0.65, 0.76)
    const ankleRad = ((180 - kneeAngleDeg) * Math.PI) / 180;
    const ax = 0.65 + 0.20 * Math.cos(ankleRad);
    const ay = 0.56 + 0.20 * Math.sin(ankleRad);
    lm[27] = { x: ax, y: ay, z: 0, visibility: 0.95 };
    lm[28] = { x: ax, y: ay, z: 0, visibility: 0.95 };
    return lm;
  };

  const wallSitAnalyzer = new ExercisePoseAnalyzer('Wall Sit', 30);
  let t = 1000;

  // Standing upright (170°) must NOT accumulate hold time
  for (let i = 0; i < 4; i++) {
    const snap = wallSitAnalyzer.processFrame(buildLegPose(170), (t += 300));
    assertEqual(snap.holdSeconds, 0, 'Standing upright must not accumulate Wall Sit hold time');
    assertEqual(snap.phase, 'paused', 'Standing upright must pause Wall Sit timer');
  }

  // Valid Wall Sit (90° knee, 90° upright torso): 5 frames * 400ms = ~2.0s hold
  let holdSnap = wallSitAnalyzer.processFrame(buildWallSitPose(90, 90), (t += 400));
  for (let i = 0; i < 4; i++) {
    holdSnap = wallSitAnalyzer.processFrame(buildWallSitPose(90, 90), (t += 400));
  }
  assertEqual(holdSnap.phase, 'holding', 'Valid 90° Wall Sit must enter holding phase');
  assertEqual(holdSnap.isPostureValid, true, 'Valid 90° Wall Sit must mark isPostureValid = true');
  assertEqual(holdSnap.repCount, 0, 'Wall Sit must never count repetitions');
  assertOk(
    holdSnap.holdSeconds >= 1.5 && holdSnap.holdSeconds <= 2.1,
    `Expected ~1.6-2.0s Wall Sit hold, got ${holdSnap.holdSeconds}s`
  );
  const pausedBaseline = holdSnap.holdSeconds;

  // Stand back up (170°): timer must immediately pause and NOT advance holdSeconds
  let standSnap = wallSitAnalyzer.processFrame(buildLegPose(170), (t += 400));
  for (let i = 0; i < 3; i++) {
    standSnap = wallSitAnalyzer.processFrame(buildLegPose(170), (t += 400));
  }
  assertEqual(standSnap.phase, 'paused', 'Standing up from Wall Sit must immediately pause timer');
  assertEqual(standSnap.holdSeconds, pausedBaseline, 'Standing up must NOT accumulate additional Wall Sit holdSeconds');

  // Verify Wall Sit scoring treats validHoldSeconds as completion metric (same as Plank)
  const wsSummary = wallSitAnalyzer.buildSessionSummary();
  assertOk(
    wsSummary.completedSummaryText.includes('valid hold'),
    `Wall Sit summary must format as timed hold (got "${wsSummary.completedSummaryText}")`
  );
  assertOk(wsSummary.preliminaryScore > 0, 'Wall Sit with valid hold seconds must earn non-zero preliminary score');
  console.log('✓ Test 37 passed: Wall Sit accumulates timed hold only at valid knee/torso posture and pauses when standing');
}

console.log('ALL 37 POSE ENGINE HARDENING TESTS PASSED!');

