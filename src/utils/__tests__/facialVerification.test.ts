/**
 * PEMotion Facial Identity Verification Engine Test Suite
 *
 * Thesis Reference:
 * - Chapter 1: Specific Objective 1b (1:1 biometric identity verification)
 * - Chapter 2: FaceNet (Schroff et al., 2015) & MobileFaceNets (Chen et al., 2018)
 * - Chapter 3: System Flowchart (Figure 2) & Use-Case Model (Figure 3)
 */

import {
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

console.log('\nALL 7 FACIAL VERIFICATION & BIOMETRIC ENGINE TESTS PASSED SUCCESSFULLY!\n');
