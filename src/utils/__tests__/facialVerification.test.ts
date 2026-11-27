/**
 * PEMotion Facial Identity Verification Engine Test Suite
 *
 * Thesis Reference:
 * - Chapter 1: Specific Objective 1b (1:1 biometric identity verification)
 * - Chapter 2: FaceNet (Schroff et al., 2015) & MobileFaceNets (Chen et al., 2018)
 * - Chapter 3: System Flowchart (Figure 2) & Use-Case Model (Figure 3)
 */

import {
  BiometricEnrollmentSession,
  BiometricVerificationSession,
  ENROLLMENT_STEPS,
  FacialVerificationEngine,
  FACIAL_VERIFICATION_CONSTANTS,
} from '../facialVerificationEngine.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `FAIL: ${message}\nExpected: ${String(expected)}\nActual:   ${String(actual)}`
    );
  }
}

function assertApprox(
  actual: number,
  expected: number,
  epsilon: number,
  message: string
): void {
  if (Math.abs(actual - expected) > epsilon) {
    throw new Error(
      `FAIL: ${message}\nExpected ~${expected} (±${epsilon})\nActual:   ${actual}`
    );
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${message}`);
  }
}

console.log('Running PEMotion Facial Verification & Biometric Engine Tests...\n');

// =========================================================================
// TEST 1: Vector Math, Dot Product & Unit Normalization
// =========================================================================
{
  const v1 = [1, 2, 3];
  const v2 = [4, 5, 6];
  const dot = FacialVerificationEngine.dotProduct(v1, v2);
  // 1*4 + 2*5 + 3*6 = 4 + 10 + 18 = 32
  assertEqual(dot, 32, 'Dot product of [1,2,3] and [4,5,6] must be 32');

  const mag = FacialVerificationEngine.vectorMagnitude([3, 4]);
  assertEqual(mag, 5, 'Magnitude of [3,4] must be 5');

  const normalized = FacialVerificationEngine.normalizeVector([3, 4]);
  assertApprox(normalized[0], 0.6, 0.0001, 'Normalized component X must be 0.6');
  assertApprox(normalized[1], 0.8, 0.0001, 'Normalized component Y must be 0.8');
  assertApprox(
    FacialVerificationEngine.vectorMagnitude(normalized),
    1.0,
    0.0001,
    'Normalized vector must have unit magnitude 1.0'
  );
  console.log('✓ Test 1 passed: Vector dot product and normalization verified');
}

// =========================================================================
// TEST 2: Cosine Similarity and Euclidean Distance
// =========================================================================
{
  // Identical vectors: Cosine = 1.0, Euclidean = 0.0
  const a = [0.5, 0.5, 0.5, 0.5];
  const simIdentical = FacialVerificationEngine.calculateCosineSimilarity(a, a);
  assertApprox(simIdentical, 1.0, 0.0001, 'Cosine similarity of identical vectors must be 1.0');

  const distIdentical = FacialVerificationEngine.calculateEuclideanDistance(a, a);
  assertApprox(distIdentical, 0.0, 0.0001, 'Euclidean distance of identical vectors must be 0.0');

  // Orthogonal vectors: Cosine = 0.0
  const b = [1, 0];
  const c = [0, 1];
  const simOrtho = FacialVerificationEngine.calculateCosineSimilarity(b, c);
  assertApprox(simOrtho, 0.0, 0.0001, 'Cosine similarity of orthogonal vectors must be 0.0');

  // Opposite vectors: Cosine = -1.0
  const d = [1, 2, 3];
  const oppD = [-1, -2, -3];
  const simOpp = FacialVerificationEngine.calculateCosineSimilarity(d, oppD);
  assertApprox(simOpp, -1.0, 0.0001, 'Cosine similarity of opposite vectors must be -1.0');
  console.log('✓ Test 2 passed: Cosine similarity and Euclidean distance math verified');
}

// =========================================================================
// TEST 3: Confidence Score Calibration Formula
// =========================================================================
{
  // formula: Math.min(100, Math.max(0, Math.round(((similarity - 0.5) / 0.45) * 100)))
  const conf100 = FacialVerificationEngine.calculateMatchConfidence(0.95);
  assertEqual(conf100, 100, 'Similarity >= 0.95 must map to 100% confidence');

  const confThreshold = FacialVerificationEngine.calculateMatchConfidence(0.78);
  // (0.78 - 0.5) / 0.45 = 0.28 / 0.45 = 62.22% -> 62%
  assertEqual(confThreshold, 62, 'Similarity 0.78 must map to ~62% confidence');

  const confZero = FacialVerificationEngine.calculateMatchConfidence(0.50);
  assertEqual(confZero, 0, 'Similarity <= 0.50 must map to 0% confidence');

  const confNegative = FacialVerificationEngine.calculateMatchConfidence(0.20);
  assertEqual(confNegative, 0, 'Low similarity must clamp to 0% confidence');
  console.log('✓ Test 3 passed: Confidence score calibration formula verified');
}

// =========================================================================
// TEST 4: Genuine User Verification vs Impostor Rejection (FAR & FRR)
// =========================================================================
{
  // Generate a mock canonical 128-d baseline embedding for Student A
  const studentA = new Array(128).fill(0).map((_, i) => Math.sin(i / 10));
  const normalizedA = FacialVerificationEngine.normalizeVector(studentA);

  // Probe 1: Genuine Student A (slight sensor noise added, similarity ~ 0.94)
  const genuineProbe = normalizedA.map((val, i) => val + (Math.cos(i) * 0.03));
  const resultGenuine = FacialVerificationEngine.verifyEmbedding(normalizedA, genuineProbe);

  assertOk(resultGenuine.isMatch, 'Genuine student probe must be accepted');
  assertEqual(resultGenuine.status, 'verified', 'Status must be verified');
  assertOk(
    resultGenuine.cosineSimilarity >= FACIAL_VERIFICATION_CONSTANTS.COSINE_MATCH_THRESHOLD,
    'Genuine cosine similarity must be >= threshold 0.78'
  );
  assertOk(resultGenuine.confidencePercent >= 80, 'Genuine confidence must be >= 80%');

  // Probe 2: Impostor Student B (completely different random embedding)
  const impostorProbe = new Array(128).fill(0).map((_, i) => Math.cos(i * 1.5));
  const normalizedImpostor = FacialVerificationEngine.normalizeVector(impostorProbe);
  const resultImpostor = FacialVerificationEngine.verifyEmbedding(normalizedA, normalizedImpostor);

  assertEqual(resultImpostor.isMatch, false, 'Impostor probe must be rejected');
  assertEqual(resultImpostor.status, 'failed', 'Status must be failed');
  assertOk(
    resultImpostor.cosineSimilarity < FACIAL_VERIFICATION_CONSTANTS.COSINE_MATCH_THRESHOLD,
    'Impostor cosine similarity must be below 0.78'
  );
  console.log('✓ Test 4 passed: Genuine user acceptance and impostor rejection verified');
}

// =========================================================================
// TEST 5: Multi-Sample Baseline Enrollment & Mean Unit Normalization
// =========================================================================
{
  const baseVector = new Array(128).fill(0).map((_, i) => Math.sin(i));
  const sample1 = FacialVerificationEngine.normalizeVector(baseVector);
  const sample2 = FacialVerificationEngine.normalizeVector(
    baseVector.map((v, i) => v + Math.sin(i * 2) * 0.02)
  );
  const sample3 = FacialVerificationEngine.normalizeVector(
    baseVector.map((v, i) => v + Math.cos(i * 2) * 0.02)
  );

  const enrollment = FacialVerificationEngine.computeEnrollmentEmbedding([
    sample1,
    sample2,
    sample3,
  ]);

  assertEqual(enrollment.success, true, 'Consistent samples must succeed enrollment');
  assertEqual(enrollment.sampleCount, 3, 'Sample count must be 3');
  assertOk(enrollment.pairwiseSimilarity >= 0.95, 'Pairwise similarity must be high');
  assertOk(
    enrollment.normalizedMeanEmbedding !== undefined,
    'Must produce normalized mean embedding'
  );

  const meanNorm = FacialVerificationEngine.vectorMagnitude(
    enrollment.normalizedMeanEmbedding!
  );
  assertApprox(meanNorm, 1.0, 0.0001, 'Final mean embedding must have unit magnitude 1.0');

  // Test erratic / inconsistent samples (e.g. user swapping or moving wildly)
  const outlierSample = new Array(128).fill(0).map((_, i) => -Math.sin(i)); // inverted
  const badEnrollment = FacialVerificationEngine.computeEnrollmentEmbedding([
    sample1,
    sample2,
    outlierSample,
  ]);
  assertEqual(
    badEnrollment.success,
    false,
    'Inconsistent samples below similarity threshold must be rejected'
  );
  assertOk(
    badEnrollment.error?.includes('Inconsistent enrollment samples') ?? false,
    'Error message must state inconsistent samples'
  );
  console.log('✓ Test 5 passed: Multi-sample baseline enrollment and outlier rejection verified');
}

// =========================================================================
// TEST 6: Head Alignment & Guidance Message Verification
// =========================================================================
{
  // Perfect center: yaw 0, pitch 0, roll 0
  const center = FacialVerificationEngine.checkHeadAlignment(0, 0, 0);
  assertEqual(center.isAligned, true, 'Center head pose must be aligned');

  // Excessive yaw left (+25 deg)
  const yawLeft = FacialVerificationEngine.checkHeadAlignment(25, 0, 0);
  assertEqual(yawLeft.isAligned, false, 'Excessive yaw must be unaligned');
  assertEqual(yawLeft.guidanceMessage, 'Turn your face slightly left to center', 'Yaw left guidance');

  // Excessive yaw right (-25 deg)
  const yawRight = FacialVerificationEngine.checkHeadAlignment(-25, 0, 0);
  assertEqual(yawRight.isAligned, false, 'Excessive yaw must be unaligned');
  assertEqual(yawRight.guidanceMessage, 'Turn your face slightly right to center', 'Yaw right guidance');

  // Excessive pitch up (+25 deg)
  const pitchUp = FacialVerificationEngine.checkHeadAlignment(0, 25, 0);
  assertEqual(pitchUp.isAligned, false, 'Excessive pitch must be unaligned');
  assertEqual(pitchUp.guidanceMessage, 'Lower your chin slightly to face the camera', 'Pitch down guidance');

  // Excessive roll tilt (+25 deg)
  const rollTilt = FacialVerificationEngine.checkHeadAlignment(0, 0, 25);
  assertEqual(rollTilt.isAligned, false, 'Excessive roll must be unaligned');
  assertEqual(rollTilt.guidanceMessage, 'Hold your head straight upright without tilting', 'Roll guidance');
  console.log('✓ Test 6 passed: Head alignment (yaw/pitch/roll) validation verified');
}

// =========================================================================
// TEST 7: Missing Data & Dimension Mismatch Safety
// =========================================================================
{
  const valid = [1, 2, 3];
  const empty: number[] = [];
  const wrongDim = [1, 2, 3, 4];

  const resMissing = FacialVerificationEngine.verifyEmbedding(valid, empty);
  assertEqual(resMissing.isMatch, false, 'Empty probe must fail');
  assertEqual(resMissing.status, 'failed', 'Status must be failed');

  const resMismatch = FacialVerificationEngine.verifyEmbedding(valid, wrongDim);
  assertEqual(resMismatch.isMatch, false, 'Dimension mismatch must fail');
  assertOk(resMismatch.reason?.includes('Dimension mismatch') ?? false, 'Reason must state mismatch');
  console.log('✓ Test 7 passed: Missing data and dimension mismatch handled safely');
}

// =========================================================================
// TEST 8: 5-Step Guided Multi-Pose + Blink Liveness Enrollment Session
// =========================================================================
{
  assertEqual(ENROLLMENT_STEPS.length, 5, 'Guided enrollment must define 5 sequential steps');

  const frontVec = FacialVerificationEngine.normalizeVector(
    new Array(128).fill(0).map((_, i) => Math.sin(i / 7 + 0.5))
  );
  const leftVec = FacialVerificationEngine.normalizeVector(
    new Array(128).fill(0).map((_, i) => Math.sin(i / 7 + 0.9))
  );
  const rightVec = FacialVerificationEngine.normalizeVector(
    new Array(128).fill(0).map((_, i) => Math.sin(i / 7 + 0.1))
  );
  const goodQuality = {
    faceBoxRatio: 0.42,
    isCentered: true,
    brightness: 130,
    isQualityOk: true,
    qualityMessage: 'Good lighting & framing',
  };

  const session = new BiometricEnrollmentSession();

  // Quality gate rejection (too dark) must NOT advance step 1
  const darkSnap = session.processFrame({
    embedding: frontVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, blinkScore: 0.05, isBlinking: false, eyesOpen: true },
    quality: {
      faceBoxRatio: 0.42,
      isCentered: true,
      brightness: 20,
      isQualityOk: false,
      qualityMessage: 'Lighting is too dark — face a brighter light',
    },
    faceCount: 1,
  });
  assertEqual(darkSnap.currentStep.id, 'front_center', 'Poor lighting must not advance Step 1');
  assertEqual(darkSnap.completedSteps.length, 0, 'No steps completed under poor lighting');

  // Step 1: Front Center (2 frames)
  session.processFrame({
    embedding: frontVec,
    alignment: { yaw: 2, pitch: -3, roll: 1, isAligned: true },
    liveness: { avgEar: 0.28, blinkScore: 0.05, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  const afterFront = session.processFrame({
    embedding: frontVec,
    alignment: { yaw: -2, pitch: 2, roll: 0, isAligned: true },
    liveness: { avgEar: 0.29, blinkScore: 0.04, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  assertEqual(afterFront.currentStep.id, 'turn_left', 'After Step 1 Front, must require Turn Left');

  // Turning the WRONG direction (right: +22 deg) must stay on turn_left
  const wrongDir = session.processFrame({
    embedding: rightVec,
    alignment: { yaw: 22, pitch: 0, roll: 0, isAligned: false },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  assertEqual(wrongDir.currentStep.id, 'turn_left', 'Turning right during turn_left must not advance');
  assertOk(
    wrongDir.guidanceMessage.includes('LEFT'),
    'Wrong-direction turn must instruct user to turn LEFT'
  );

  // Step 2: Turn Left (yaw -22 deg, 2 frames)
  session.processFrame({
    embedding: leftVec,
    alignment: { yaw: -22, pitch: 0, roll: 0, isAligned: false },
    liveness: { avgEar: 0.27, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  const afterLeft = session.processFrame({
    embedding: leftVec,
    alignment: { yaw: -24, pitch: 2, roll: 1, isAligned: false },
    liveness: { avgEar: 0.27, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  assertEqual(afterLeft.currentStep.id, 'turn_right', 'After Turn Left, must require Turn Right');

  // Step 3: Turn Right (yaw +22 deg, 2 frames)
  session.processFrame({
    embedding: rightVec,
    alignment: { yaw: 22, pitch: 0, roll: 0, isAligned: false },
    liveness: { avgEar: 0.27, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  const afterRight = session.processFrame({
    embedding: rightVec,
    alignment: { yaw: 25, pitch: -2, roll: 0, isAligned: false },
    liveness: { avgEar: 0.27, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  assertEqual(
    afterRight.currentStep.id,
    'blink_liveness',
    'After Turn Right, must require Blink Liveness'
  );

  // Static eyes (photo spoof) must NEVER pass blink_liveness
  for (let i = 0; i < 4; i++) {
    const staticSnap = session.processFrame({
      embedding: frontVec,
      alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
      liveness: { avgEar: 0.29, blinkScore: 0.05, isBlinking: false, eyesOpen: true },
      quality: goodQuality,
      faceCount: 1,
    });
    assertEqual(staticSnap.currentStep.id, 'blink_liveness', 'Static eyes must stay in blink_liveness');
  }

  // Step 4: Real blink cycle (eyes closed -> eyes reopened)
  session.processFrame({
    embedding: frontVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.14, blinkScore: 0.72, isBlinking: true, eyesOpen: false },
    quality: goodQuality,
    faceCount: 1,
  });
  const afterBlink = session.processFrame({
    embedding: frontVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, blinkScore: 0.06, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  assertEqual(
    afterBlink.currentStep.id,
    'front_confirm',
    'Completed blink cycle must advance to final front_confirm step'
  );

  // Step 5: Final Front Confirm (2 frames)
  session.processFrame({
    embedding: frontVec,
    alignment: { yaw: 1, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, blinkScore: 0.04, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });
  const finalSnap = session.processFrame({
    embedding: frontVec,
    alignment: { yaw: 0, pitch: 1, roll: -1, isAligned: true },
    liveness: { avgEar: 0.29, blinkScore: 0.03, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    faceCount: 1,
  });

  assertEqual(finalSnap.isComplete, true, 'Enrollment must complete after all 5 steps');
  assertEqual(finalSnap.completedSteps.length, 5, 'All 5 steps must be recorded as completed');
  assertOk(Boolean(finalSnap.template?.livenessVerified), 'Template must record livenessVerified=true');
  assertOk(Boolean(finalSnap.template?.leftEmbedding?.length === 128), 'Template must retain 128-d left profile');
  assertOk(Boolean(finalSnap.template?.rightEmbedding?.length === 128), 'Template must retain 128-d right profile');
  assertApprox(
    FacialVerificationEngine.vectorMagnitude(finalSnap.template!.frontEmbedding),
    1.0,
    0.001,
    'Enrolled front baseline embedding must be unit-normalized'
  );

  // Mid-enrollment face swap attack: different person appears at Step 5 -> MUST reject and reset
  const swapSession = new BiometricEnrollmentSession();
  const impostorVec = FacialVerificationEngine.normalizeVector(
    new Array(128).fill(0).map((_, i) => -Math.sin(i / 7 + 0.5))
  );
  // Complete Steps 1-4 as Student A
  for (let i = 0; i < 2; i++) {
    swapSession.processFrame({
      embedding: frontVec,
      alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
      liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
      quality: goodQuality,
    });
  }
  for (let i = 0; i < 2; i++) {
    swapSession.processFrame({
      embedding: leftVec,
      alignment: { yaw: -22, pitch: 0, roll: 0, isAligned: false },
      liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
      quality: goodQuality,
    });
  }
  for (let i = 0; i < 2; i++) {
    swapSession.processFrame({
      embedding: rightVec,
      alignment: { yaw: 22, pitch: 0, roll: 0, isAligned: false },
      liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
      quality: goodQuality,
    });
  }
  swapSession.processFrame({
    embedding: frontVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
  });
  swapSession.processFrame({
    embedding: frontVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.14, isBlinking: true, eyesOpen: false },
    quality: goodQuality,
  });
  swapSession.processFrame({
    embedding: frontVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
  });
  // Swap to Impostor at Step 5
  swapSession.processFrame({
    embedding: impostorVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
  });
  const swapResult = swapSession.processFrame({
    embedding: impostorVec,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
  });
  assertEqual(swapResult.isComplete, false, 'Mid-enrollment face swap must be rejected');
  assertOk(Boolean(swapResult.error), 'Mid-enrollment face swap must return consistency error');
  console.log('✓ Test 8 passed: 5-step guided multi-pose enrollment, blink liveness & swap defense verified');
}

// =========================================================================
// TEST 9: Active Blink Liveness + 3-Frame Consensus Verification Gate
// =========================================================================
{
  const enrolled = FacialVerificationEngine.normalizeVector(
    new Array(128).fill(0).map((_, i) => Math.cos(i / 8))
  );
  const genuineProbe = FacialVerificationEngine.normalizeVector(
    enrolled.map((v, i) => v + Math.sin(i) * 0.025)
  );
  const impostorProbe = FacialVerificationEngine.normalizeVector(
    new Array(128).fill(0).map((_, i) => Math.sin(i * 1.9))
  );
  const goodQuality = {
    faceBoxRatio: 0.40,
    isCentered: true,
    brightness: 135,
    isQualityOk: true,
  };

  // 9.1 Static photo spoof (even with exact enrolled vector!) CANNOT bypass blink liveness
  const verifyGenuine = new BiometricVerificationSession(enrolled);
  for (let i = 0; i < 6; i++) {
    const spoofAttempt = verifyGenuine.processFrame({
      embedding: enrolled,
      alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
      liveness: { avgEar: 0.29, blinkScore: 0.05, isBlinking: false, eyesOpen: true },
      quality: goodQuality,
      timestampMs: 1000 + i * 100,
    });
    assertEqual(spoofAttempt.livenessConfirmed, false, 'Static photo without blink must NOT pass liveness');
    assertEqual(spoofAttempt.stage, 'liveness', 'Must stay in liveness stage until real blink completes');
  }

  // Complete real blink (eyes closed -> eyes reopened)
  verifyGenuine.processFrame({
    embedding: genuineProbe,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.14, blinkScore: 0.70, isBlinking: true, eyesOpen: false },
    quality: goodQuality,
    timestampMs: 1700,
  });
  const afterBlink = verifyGenuine.processFrame({
    embedding: genuineProbe,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, blinkScore: 0.05, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    timestampMs: 1850,
  });
  assertEqual(afterBlink.livenessConfirmed, true, 'Real blink must unlock 1:1 face matching stage');

  // Feed 3 frontal probe frames -> consensus match succeeds
  verifyGenuine.processFrame({
    embedding: genuineProbe,
    alignment: { yaw: 2, pitch: -1, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    timestampMs: 1950,
  });
  verifyGenuine.processFrame({
    embedding: genuineProbe,
    alignment: { yaw: 0, pitch: 1, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    timestampMs: 2050,
  });
  const matched = verifyGenuine.processFrame({
    embedding: genuineProbe,
    alignment: { yaw: -1, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    timestampMs: 2150,
  });
  assertEqual(matched.stage, 'matched', 'Genuine user must match after blink + 3 consensus frames');
  assertOk(matched.matchConfidence >= 80, 'Genuine match confidence must be >= 80%');

  // 9.2 Impostor exhausts 3 fair consensus attempts (with 1200ms retry cooldown)
  const verifyImpostor = new BiometricVerificationSession(enrolled);
  // Pass blink first
  verifyImpostor.processFrame({
    embedding: impostorProbe,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    timestampMs: 1000,
  });
  verifyImpostor.processFrame({
    embedding: impostorProbe,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.14, isBlinking: true, eyesOpen: false },
    quality: goodQuality,
    timestampMs: 1150,
  });
  verifyImpostor.processFrame({
    embedding: impostorProbe,
    alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
    liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
    quality: goodQuality,
    timestampMs: 1300,
  });

  let lastImpostorSnap = verifyImpostor.getSnapshot();
  for (let attempt = 0; attempt < 3; attempt++) {
    const baseTime = 2000 + attempt * 2000; // respect 1200ms cooldown
    for (let f = 0; f < 3; f++) {
      lastImpostorSnap = verifyImpostor.processFrame({
        embedding: impostorProbe,
        alignment: { yaw: 0, pitch: 0, roll: 0, isAligned: true },
        liveness: { avgEar: 0.28, isBlinking: false, eyesOpen: true },
        quality: goodQuality,
        timestampMs: baseTime + f * 100,
      });
    }
  }
  assertEqual(lastImpostorSnap.stage, 'exhausted', 'Impostor must be exhausted after 3 failed consensus attempts');
  assertEqual(lastImpostorSnap.attemptsRemaining, 0, 'Remaining attempts must reach 0');
  console.log('✓ Test 9 passed: Active blink liveness & 3-frame consensus verification gate verified');
}

// =========================================================================
// TEST 10: Chapter 3 Biometric Testing Metrics (FAR, FRR, TAR, Accuracy)
// =========================================================================
{
  const genuineScores = [0.92, 0.89, 0.85, 0.81, 0.72]; // 1 false reject at 0.78 -> FRR = 0.20
  const impostorScores = [0.42, 0.55, 0.61, 0.71, 0.80]; // 1 false accept at 0.78 -> FAR = 0.20
  const metrics = FacialVerificationEngine.computeBiometricMetrics(
    genuineScores,
    impostorScores,
    0.78
  );
  assertApprox(metrics.far, 0.2, 0.0001, 'FAR must equal 0.20');
  assertApprox(metrics.frr, 0.2, 0.0001, 'FRR must equal 0.20');
  assertApprox(metrics.tar, 0.8, 0.0001, 'TAR must equal 0.80');
  assertApprox(metrics.accuracy, 0.8, 0.0001, 'Overall accuracy must equal 0.80');
  console.log('✓ Test 10 passed: Biometric FAR/FRR/TAR evaluation metrics verified');
}

console.log('\nALL 10 FACIAL VERIFICATION & BIOMETRIC ENGINE TESTS PASSED SUCCESSFULLY!\n');

