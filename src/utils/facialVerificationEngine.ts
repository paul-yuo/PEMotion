/**
 * PEMotion Facial Identity Verification Engine
 *
 * Fully adheres to the approved undergraduate thesis manuscript:
 * - Chapter 1: Specific Objective 1b (1:1 facial identity biometric authentication)
 * - Chapter 2: FaceNet (Schroff et al., 2015) and MobileFaceNets (Chen et al., 2018)
 * - Chapter 3: System Flowchart (Figure 2) & Use-Case Model (Figure 3)
 * - Kleppmann et al. (2019): Offline-first edge biometric verification
 *
 * Privacy Architecture:
 * - Raw facial photos are NEVER stored or transmitted plain.
 * - Faces are projected into a compact, normalized numerical feature vector space.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export const FACIAL_VERIFICATION_CONSTANTS = {
  // Calibrated matching thresholds
  COSINE_MATCH_THRESHOLD: 0.78,
  EUCLIDEAN_MATCH_THRESHOLD: 0.45,
  CONFIDENCE_BASE_SIMILARITY: 0.5,
  CONFIDENCE_RANGE: 0.45,

  // Enrollment configuration
  REQUIRED_ENROLLMENT_SAMPLES: 3,
  MIN_INTER_SAMPLE_SIMILARITY: 0.70,

  // Multi-pose guided enrollment rules
  FRONT_MAX_YAW_DEG: 12,
  FRONT_MAX_PITCH_DEG: 15,
  FRONT_MAX_ROLL_DEG: 12,
  TURN_MIN_YAW_DEG: 14,
  TURN_MAX_YAW_DEG: 42,
  TURN_MAX_PITCH_DEG: 20,
  TURN_MAX_ROLL_DEG: 20,
  BLINK_CLOSED_EAR_MAX: 0.20,
  BLINK_OPEN_EAR_MIN: 0.22,
  BLINK_CLOSED_SCORE_MIN: 0.42,
  BLINK_OPEN_SCORE_MAX: 0.30,
  REQUIRED_HOLD_FRAMES_PER_STEP: 2,
  VERIFICATION_PROBE_FRAMES: 3,
  VERIFICATION_MAX_ATTEMPTS: 3,
  VERIFICATION_FRONT_MAX_YAW_DEG: 15,
  VERIFICATION_FRONT_MAX_PITCH_DEG: 16,
  VERIFICATION_FRONT_MAX_ROLL_DEG: 15,

  // Face quality gates
  MIN_FACE_BOX_RATIO: 0.18,
  MAX_FACE_BOX_RATIO: 0.78,
  MIN_BRIGHTNESS: 38,
  MAX_BRIGHTNESS: 235,

  // Storage key prefix
  STORAGE_KEY_PREFIX: '@pemotion/face_embedding_v1:',
  STORAGE_TIMESTAMP_PREFIX: '@pemotion/face_enrolled_at_v1:',
  STORAGE_TEMPLATE_PREFIX: '@pemotion/face_template_v2:',

  // Anti-spoofing constraints
  MIN_LIVENESS_MICRO_MOVEMENTS: 2,
  MAX_ALLOWED_HEAD_YAW_DEG: 20,
  MAX_ALLOWED_HEAD_PITCH_DEG: 20,
  MAX_ALLOWED_HEAD_ROLL_DEG: 20,
};

export type EnrollmentStepId =
  | 'front_center'
  | 'turn_left'
  | 'turn_right'
  | 'blink_liveness'
  | 'front_confirm';

export interface EnrollmentStepDefinition {
  id: EnrollmentStepId;
  shortLabel: string;
  title: string;
  instruction: string;
}

export const ENROLLMENT_STEPS: EnrollmentStepDefinition[] = [
  {
    id: 'front_center',
    shortLabel: 'Front',
    title: 'Center Your Face',
    instruction: 'Look straight at the camera and hold still',
  },
  {
    id: 'turn_left',
    shortLabel: 'Left',
    title: 'Turn Head Left',
    instruction: 'Slowly turn your head to the LEFT',
  },
  {
    id: 'turn_right',
    shortLabel: 'Right',
    title: 'Turn Head Right',
    instruction: 'Slowly turn your head to the RIGHT',
  },
  {
    id: 'blink_liveness',
    shortLabel: 'Blink',
    title: 'Liveness Check',
    instruction: 'Look forward and blink both eyes naturally',
  },
  {
    id: 'front_confirm',
    shortLabel: 'Confirm',
    title: 'Final Front Scan',
    instruction: 'Look straight ahead to complete enrollment',
  },
];

export interface VerificationResult {
  isMatch: boolean;
  cosineSimilarity: number;
  euclideanDistance: number;
  confidencePercent: number;
  status: 'verified' | 'failed' | 'bypassed_review';
  reason?: string;
}

export interface EnrollmentResult {
  success: boolean;
  normalizedMeanEmbedding?: number[];
  sampleCount: number;
  pairwiseSimilarity: number;
  error?: string;
}

export interface FaceAlignment {
  yaw: number; // degrees (-left, +right)
  pitch: number; // degrees (-down, +up)
  roll: number; // degrees (-tilt left, +tilt right)
  isAligned: boolean;
  guidanceMessage?: string;
}

export interface FaceLivenessSignals {
  avgEar: number;
  blinkScore?: number; // MediaPipe blendshape eyeBlink score [0..1]
  isBlinking: boolean;
  eyesOpen?: boolean;
}

export interface FaceQualityMetrics {
  faceBoxRatio: number; // face width / frame width
  isCentered: boolean;
  brightness: number; // 0..255 mean luminance
  isQualityOk: boolean;
  qualityMessage?: string;
}

export interface FaceFrameObservation {
  embedding: number[];
  alignment: FaceAlignment;
  liveness: FaceLivenessSignals;
  quality?: FaceQualityMetrics;
  faceCount?: number;
  timestampMs?: number;
}

export interface EnrolledBiometricTemplate {
  version: 2;
  frontEmbedding: number[];
  leftEmbedding?: number[];
  rightEmbedding?: number[];
  livenessVerified: boolean;
  enrolledAt: string;
}

export interface EnrollmentStepSnapshot {
  currentStepIndex: number;
  currentStep: EnrollmentStepDefinition;
  completedSteps: EnrollmentStepId[];
  stepProgress: number; // 0..1 within current step
  overallProgress: number; // 0..1 across all 5 steps
  isStepConditionMet: boolean;
  guidanceMessage: string;
  isComplete: boolean;
  finalResult?: EnrollmentResult;
  template?: EnrolledBiometricTemplate;
  error?: string;
}

export type BlinkPhase = 'await_open' | 'eyes_closed' | 'completed';

export interface VerificationSessionSnapshot {
  stage: 'liveness' | 'aligning' | 'verifying' | 'matched' | 'mismatch' | 'exhausted';
  livenessConfirmed: boolean;
  blinkPhase: BlinkPhase;
  probeProgress: number; // 0..1 across 3 frontal probe frames
  attemptsRemaining: number;
  matchConfidence: number;
  guidanceMessage: string;
  result?: VerificationResult;
  processingTimeMs?: number;
}

export interface BiometricEvaluationMetrics {
  threshold: number;
  genuineCount: number;
  impostorCount: number;
  falseAccepts: number;
  falseRejects: number;
  far: number; // False Acceptance Rate (0..1)
  frr: number; // False Rejection Rate (0..1)
  tar: number; // True Acceptance Rate (1 - FRR)
  accuracy: number;
}

export interface AntiSpoofingState {
  hasBlinked: boolean;
  hasNaturalMovement: boolean;
  frameCount: number;
  isLivenessConfirmed: boolean;
}

export class FacialVerificationEngine {
  /**
   * Computes the dot product of two numerical vectors.
   */
  public static dotProduct(vecA: number[], vecB: number[]): number {
    if (vecA.length !== vecB.length || vecA.length === 0) {
      return 0;
    }
    let sum = 0;
    for (let i = 0; i < vecA.length; i++) {
      sum += vecA[i] * vecB[i];
    }
    return sum;
  }

  /**
   * Computes the Euclidean norm (L2 norm) of a vector.
   */
  public static vectorMagnitude(vec: number[]): number {
    let sumSq = 0;
    for (let i = 0; i < vec.length; i++) {
      sumSq += vec[i] * vec[i];
    }
    return Math.sqrt(sumSq);
  }

  /**
   * Normalizes a vector to unit length (L2 norm = 1.0).
   */
  public static normalizeVector(vec: number[]): number[] {
    const mag = this.vectorMagnitude(vec);
    if (mag === 0 || !Number.isFinite(mag)) {
      return new Array(vec.length).fill(0);
    }
    return vec.map((val) => val / mag);
  }

  /**
   * Calculates the Cosine Similarity between two numerical embeddings:
   * Cosine Similarity = (A · B) / (||A|| * ||B||)
   *
   * Yields 1.0 for identical vectors, 0.0 for orthogonal vectors, and -1.0 for diametrically opposed vectors.
   */
  public static calculateCosineSimilarity(
    vecA: number[],
    vecB: number[]
  ): number {
    if (
      !Array.isArray(vecA) ||
      !Array.isArray(vecB) ||
      vecA.length === 0 ||
      vecB.length === 0 ||
      vecA.length !== vecB.length
    ) {
      return 0;
    }

    const dot = this.dotProduct(vecA, vecB);
    const magA = this.vectorMagnitude(vecA);
    const magB = this.vectorMagnitude(vecB);

    if (magA === 0 || magB === 0 || !Number.isFinite(magA) || !Number.isFinite(magB)) {
      return 0;
    }

    const rawSim = dot / (magA * magB);
    // Clamp to valid mathematical domain [-1.0, 1.0] to account for floating point inaccuracies
    return Math.max(-1.0, Math.min(1.0, rawSim));
  }

  /**
   * Calculates the Euclidean distance between two numerical embeddings:
   * Euclidean Distance = sqrt( sum( (A_i - B_i)^2 ) )
   */
  public static calculateEuclideanDistance(
    vecA: number[],
    vecB: number[]
  ): number {
    if (
      !Array.isArray(vecA) ||
      !Array.isArray(vecB) ||
      vecA.length === 0 ||
      vecB.length === 0 ||
      vecA.length !== vecB.length
    ) {
      return Infinity;
    }

    let sumSq = 0;
    for (let i = 0; i < vecA.length; i++) {
      const diff = vecA[i] - vecB[i];
      sumSq += diff * diff;
    }
    return Math.sqrt(sumSq);
  }

  /**
   * Maps cosine similarity to calibrated percentage match confidence (0% to 100%):
   * formula: Math.min(100, Math.max(0, Math.round(((similarity - 0.5) / 0.45) * 100)))
   */
  public static calculateMatchConfidence(similarity: number): number {
    if (!Number.isFinite(similarity)) return 0;
    const { CONFIDENCE_BASE_SIMILARITY, CONFIDENCE_RANGE } =
      FACIAL_VERIFICATION_CONSTANTS;
    const ratio = (similarity - CONFIDENCE_BASE_SIMILARITY) / CONFIDENCE_RANGE;
    return Math.min(100, Math.max(0, Math.round(ratio * 100)));
  }

  /**
   * Performs 1:1 facial identity biometric verification between an enrolled baseline embedding
   * and a live probe embedding.
   */
  public static verifyEmbedding(
    enrolledEmbedding: number[],
    probeEmbedding: number[]
  ): VerificationResult {
    if (!enrolledEmbedding || enrolledEmbedding.length === 0) {
      return {
        isMatch: false,
        cosineSimilarity: 0,
        euclideanDistance: Infinity,
        confidencePercent: 0,
        status: 'failed',
        reason: 'Missing enrolled biometric profile.',
      };
    }

    if (!probeEmbedding || probeEmbedding.length === 0) {
      return {
        isMatch: false,
        cosineSimilarity: 0,
        euclideanDistance: Infinity,
        confidencePercent: 0,
        status: 'failed',
        reason: 'No facial features extracted from camera probe.',
      };
    }

    if (enrolledEmbedding.length !== probeEmbedding.length) {
      return {
        isMatch: false,
        cosineSimilarity: 0,
        euclideanDistance: Infinity,
        confidencePercent: 0,
        status: 'failed',
        reason: `Dimension mismatch: Enrolled ${enrolledEmbedding.length} vs Probe ${probeEmbedding.length}.`,
      };
    }

    const similarity = this.calculateCosineSimilarity(
      enrolledEmbedding,
      probeEmbedding
    );
    const distance = this.calculateEuclideanDistance(
      this.normalizeVector(enrolledEmbedding),
      this.normalizeVector(probeEmbedding)
    );
    const confidencePercent = this.calculateMatchConfidence(similarity);

    const isMatch =
      similarity >= FACIAL_VERIFICATION_CONSTANTS.COSINE_MATCH_THRESHOLD;

    return {
      isMatch,
      cosineSimilarity: Math.round(similarity * 10000) / 10000,
      euclideanDistance: Math.round(distance * 10000) / 10000,
      confidencePercent,
      status: isMatch ? 'verified' : 'failed',
      reason: isMatch
        ? `Identity biometrically verified (${confidencePercent}% confidence).`
        : `Biometric confidence insufficient (${confidencePercent}% < threshold 62%).`,
    };
  }

  /**
   * Multi-sample baseline enrollment:
   * Captures multiple consecutive valid face embeddings (e.g., 3 samples),
   * performs cross-sample consistency validation, and computes the normalized mean embedding.
   */
  public static computeEnrollmentEmbedding(
    samples: number[][]
  ): EnrollmentResult {
    if (!samples || samples.length === 0) {
      return {
        success: false,
        sampleCount: 0,
        pairwiseSimilarity: 0,
        error: 'No biometric samples provided for enrollment.',
      };
    }

    const expectedDim = samples[0].length;
    if (expectedDim === 0) {
      return {
        success: false,
        sampleCount: 0,
        pairwiseSimilarity: 0,
        error: 'Empty feature vector.',
      };
    }

    for (let i = 1; i < samples.length; i++) {
      if (samples[i].length !== expectedDim) {
        return {
          success: false,
          sampleCount: samples.length,
          pairwiseSimilarity: 0,
          error: `Vector dimension mismatch between sample 0 (${expectedDim}) and sample ${i} (${samples[i].length}).`,
        };
      }
    }

    // Cross-check pairwise similarities if multiple samples are provided
    let totalPairwiseSim = 0;
    let pairCount = 0;
    let minPairSim = 1.0;

    if (samples.length > 1) {
      for (let i = 0; i < samples.length; i++) {
        for (let j = i + 1; j < samples.length; j++) {
          const sim = this.calculateCosineSimilarity(samples[i], samples[j]);
          totalPairwiseSim += sim;
          pairCount += 1;
          if (sim < minPairSim) {
            minPairSim = sim;
          }
        }
      }

      const avgPairwise = pairCount > 0 ? totalPairwiseSim / pairCount : 1.0;

      // Ensure user did not move erratically or switch faces during enrollment
      if (minPairSim < FACIAL_VERIFICATION_CONSTANTS.MIN_INTER_SAMPLE_SIMILARITY) {
        return {
          success: false,
          sampleCount: samples.length,
          pairwiseSimilarity: Math.round(avgPairwise * 100) / 100,
          error: `Inconsistent enrollment samples (min similarity ${minPairSim.toFixed(
            2
          )} < ${FACIAL_VERIFICATION_CONSTANTS.MIN_INTER_SAMPLE_SIMILARITY}). Please hold still facing the camera.`,
        };
      }
    }

    // Compute arithmetic mean vector
    const meanVector = new Array(expectedDim).fill(0);
    for (const sample of samples) {
      const normalizedSample = this.normalizeVector(sample);
      for (let d = 0; d < expectedDim; d++) {
        meanVector[d] += normalizedSample[d] / samples.length;
      }
    }

    // Normalize final mean vector to unit length
    const normalizedMean = this.normalizeVector(meanVector);

    return {
      success: true,
      normalizedMeanEmbedding: normalizedMean,
      sampleCount: samples.length,
      pairwiseSimilarity:
        pairCount > 0
          ? Math.round((totalPairwiseSim / pairCount) * 100) / 100
          : 1.0,
    };
  }

  /**
   * Validates head alignment (yaw, pitch, roll) from facial pose angles.
   * Keeps students looking forward towards the camera within +/- 20 degrees.
   */
  public static checkHeadAlignment(
    yawDeg: number,
    pitchDeg: number,
    rollDeg: number
  ): FaceAlignment {
    const {
      MAX_ALLOWED_HEAD_YAW_DEG,
      MAX_ALLOWED_HEAD_PITCH_DEG,
      MAX_ALLOWED_HEAD_ROLL_DEG,
    } = FACIAL_VERIFICATION_CONSTANTS;

    const absYaw = Math.abs(yawDeg);
    const absPitch = Math.abs(pitchDeg);
    const absRoll = Math.abs(rollDeg);

    if (absYaw > MAX_ALLOWED_HEAD_YAW_DEG) {
      return {
        yaw: yawDeg,
        pitch: pitchDeg,
        roll: rollDeg,
        isAligned: false,
        guidanceMessage:
          yawDeg > 0
            ? 'Turn your face slightly left to center'
            : 'Turn your face slightly right to center',
      };
    }

    if (absPitch > MAX_ALLOWED_HEAD_PITCH_DEG) {
      return {
        yaw: yawDeg,
        pitch: pitchDeg,
        roll: rollDeg,
        isAligned: false,
        guidanceMessage:
          pitchDeg > 0
            ? 'Lower your chin slightly to face the camera'
            : 'Raise your chin slightly to face the camera',
      };
    }

    if (absRoll > MAX_ALLOWED_HEAD_ROLL_DEG) {
      return {
        yaw: yawDeg,
        pitch: pitchDeg,
        roll: rollDeg,
        isAligned: false,
        guidanceMessage: 'Hold your head straight upright without tilting',
      };
    }

    return {
      yaw: yawDeg,
      pitch: pitchDeg,
      roll: rollDeg,
      isAligned: true,
      guidanceMessage: 'Face aligned. Hold still.',
    };
  }

  // ==========================================
  // Local Offline Storage Caching (Kleppmann et al., 2019)
  // ==========================================

  public static async saveEnrolledEmbeddingLocally(
    userId: string,
    embedding: number[]
  ): Promise<void> {
    if (!userId || !embedding || embedding.length === 0) return;
    try {
      const key = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_KEY_PREFIX}${userId}`;
      const timeKey = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_TIMESTAMP_PREFIX}${userId}`;
      await AsyncStorage.setItem(key, JSON.stringify(embedding));
      await AsyncStorage.setItem(timeKey, new Date().toISOString());
    } catch (e) {
      console.warn('Failed to cache face embedding locally:', e);
    }
  }

  public static async getLocalEnrolledEmbedding(
    userId: string
  ): Promise<number[] | null> {
    if (!userId) return null;
    try {
      const key = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_KEY_PREFIX}${userId}`;
      const data = await AsyncStorage.getItem(key);
      if (!data) return null;
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as number[];
      }
      return null;
    } catch {
      return null;
    }
  }

  public static async saveEnrolledTemplateLocally(
    userId: string,
    template: EnrolledBiometricTemplate
  ): Promise<void> {
    if (!userId || !template || !template.frontEmbedding?.length) return;
    try {
      await this.saveEnrolledEmbeddingLocally(userId, template.frontEmbedding);
      const templateKey = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_TEMPLATE_PREFIX}${userId}`;
      await AsyncStorage.setItem(templateKey, JSON.stringify(template));
    } catch (e) {
      console.warn('Failed to cache multi-angle face template locally:', e);
    }
  }

  public static async getLocalEnrolledTemplate(
    userId: string
  ): Promise<EnrolledBiometricTemplate | null> {
    if (!userId) return null;
    try {
      const templateKey = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_TEMPLATE_PREFIX}${userId}`;
      const raw = await AsyncStorage.getItem(templateKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<EnrolledBiometricTemplate>;
      if (
        parsed &&
        parsed.version === 2 &&
        Array.isArray(parsed.frontEmbedding) &&
        parsed.frontEmbedding.length > 0
      ) {
        return parsed as EnrolledBiometricTemplate;
      }
      return null;
    } catch {
      return null;
    }
  }

  public static async clearLocalEnrolledEmbedding(
    userId: string
  ): Promise<void> {
    if (!userId) return;
    try {
      const key = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_KEY_PREFIX}${userId}`;
      const timeKey = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_TIMESTAMP_PREFIX}${userId}`;
      const templateKey = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_TEMPLATE_PREFIX}${userId}`;
      await AsyncStorage.multiRemove([key, timeKey, templateKey]);
    } catch (e) {
      console.warn('Failed to clear local face embedding:', e);
    }
  }

  /**
   * Computes standard biometric evaluation metrics (FAR, FRR, TAR, Accuracy) from
   * independent genuine-user and impostor cosine similarity test scores.
   * Aligns with Chapter 3 Biometric Verification Testing.
   */
  public static computeBiometricMetrics(
    genuineScores: number[],
    impostorScores: number[],
    threshold: number = FACIAL_VERIFICATION_CONSTANTS.COSINE_MATCH_THRESHOLD
  ): BiometricEvaluationMetrics {
    const genuineCount = genuineScores.length;
    const impostorCount = impostorScores.length;
    let falseRejects = 0;
    let falseAccepts = 0;

    for (const score of genuineScores) {
      if (score < threshold) {
        falseRejects += 1;
      }
    }
    for (const score of impostorScores) {
      if (score >= threshold) {
        falseAccepts += 1;
      }
    }

    const frr = genuineCount > 0 ? falseRejects / genuineCount : 0;
    const far = impostorCount > 0 ? falseAccepts / impostorCount : 0;
    const tar = 1 - frr;
    const total = genuineCount + impostorCount;
    const accuracy =
      total > 0 ? (total - falseRejects - falseAccepts) / total : 0;

    return {
      threshold,
      genuineCount,
      impostorCount,
      falseAccepts,
      falseRejects,
      far: Math.round(far * 10000) / 10000,
      frr: Math.round(frr * 10000) / 10000,
      tar: Math.round(tar * 10000) / 10000,
      accuracy: Math.round(accuracy * 10000) / 10000,
    };
  }
}

function isBlinkEyesClosed(liveness: FaceLivenessSignals): boolean {
  const { BLINK_CLOSED_EAR_MAX, BLINK_CLOSED_SCORE_MIN } =
    FACIAL_VERIFICATION_CONSTANTS;
  if (liveness.isBlinking) return true;
  if (
    typeof liveness.blinkScore === 'number' &&
    liveness.blinkScore >= BLINK_CLOSED_SCORE_MIN
  ) {
    return true;
  }
  return liveness.avgEar <= BLINK_CLOSED_EAR_MAX;
}

function isBlinkEyesOpen(liveness: FaceLivenessSignals): boolean {
  const { BLINK_OPEN_EAR_MIN, BLINK_OPEN_SCORE_MAX } =
    FACIAL_VERIFICATION_CONSTANTS;
  if (isBlinkEyesClosed(liveness)) return false;
  if (typeof liveness.eyesOpen === 'boolean') return liveness.eyesOpen;
  if (
    typeof liveness.blinkScore === 'number' &&
    liveness.blinkScore > BLINK_OPEN_SCORE_MAX
  ) {
    return false;
  }
  return liveness.avgEar >= BLINK_OPEN_EAR_MIN;
}

function normalizeMeanVector(vectors: number[][]): number[] | undefined {
  if (!vectors || vectors.length === 0) return undefined;
  const dim = vectors[0].length;
  if (dim === 0) return undefined;
  const mean = new Array(dim).fill(0);
  for (const vec of vectors) {
    if (vec.length !== dim) continue;
    const normVec = FacialVerificationEngine.normalizeVector(vec);
    for (let i = 0; i < dim; i++) {
      mean[i] += normVec[i] / vectors.length;
    }
  }
  return FacialVerificationEngine.normalizeVector(mean);
}

/**
 * 5-Step Guided Multi-Pose + Active Liveness Biometric Enrollment Session:
 *   1. Front Center (steady neutral frontal capture)
 *   2. Turn Head Left (yaw -14° to -42°, 3D geometry & left profile template)
 *   3. Turn Head Right (yaw +14° to +42°, 3D geometry & right profile template)
 *   4. Blink Liveness Check (verified eyes-open -> eyes-closed -> eyes-open cycle)
 *   5. Final Front Confirm (steady frontal capture + cross-sample consistency validation)
 */
export class BiometricEnrollmentSession {
  private currentStepIndex = 0;
  private completedSteps: EnrollmentStepId[] = [];
  private stepHoldFrames = 0;
  private blinkPhase: BlinkPhase = 'await_open';
  private frontSamples: number[][] = [];
  private leftSamples: number[][] = [];
  private rightSamples: number[][] = [];
  private isComplete = false;
  private finalResult?: EnrollmentResult;
  private template?: EnrolledBiometricTemplate;

  public reset(): void {
    this.currentStepIndex = 0;
    this.completedSteps = [];
    this.stepHoldFrames = 0;
    this.blinkPhase = 'await_open';
    this.frontSamples = [];
    this.leftSamples = [];
    this.rightSamples = [];
    this.isComplete = false;
    this.finalResult = undefined;
    this.template = undefined;
  }

  public getSnapshot(
    guidanceMessage?: string,
    isStepConditionMet = false,
    error?: string
  ): EnrollmentStepSnapshot {
    const safeIdx = Math.min(this.currentStepIndex, ENROLLMENT_STEPS.length - 1);
    const currentStep = ENROLLMENT_STEPS[safeIdx];
    const reqFrames = FACIAL_VERIFICATION_CONSTANTS.REQUIRED_HOLD_FRAMES_PER_STEP;

    let stepProgress = 0;
    if (this.isComplete) {
      stepProgress = 1;
    } else if (currentStep.id === 'blink_liveness') {
      stepProgress =
        this.blinkPhase === 'completed'
          ? 1
          : this.blinkPhase === 'eyes_closed'
          ? 0.65
          : 0.2;
    } else {
      stepProgress = Math.min(1, this.stepHoldFrames / reqFrames);
    }

    const overallProgress = this.isComplete
      ? 1
      : Math.min(
          1,
          (this.completedSteps.length + stepProgress) / ENROLLMENT_STEPS.length
        );

    return {
      currentStepIndex: safeIdx,
      currentStep,
      completedSteps: [...this.completedSteps],
      stepProgress,
      overallProgress,
      isStepConditionMet,
      guidanceMessage: guidanceMessage || currentStep.instruction,
      isComplete: this.isComplete,
      finalResult: this.finalResult,
      template: this.template,
      error,
    };
  }

  public processFrame(obs: FaceFrameObservation): EnrollmentStepSnapshot {
    if (this.isComplete) {
      return this.getSnapshot('Biometric enrollment complete!', true);
    }

    // Rule 1: Single-face enforcement
    if (obs.faceCount !== undefined && obs.faceCount > 1) {
      this.stepHoldFrames = 0;
      return this.getSnapshot(
        'Multiple faces detected. Only the student must be in front of the camera.',
        false
      );
    }

    // Rule 2: Embedding integrity check
    if (!obs.embedding || obs.embedding.length === 0) {
      this.stepHoldFrames = 0;
      return this.getSnapshot(
        'Looking for face... Center your face inside the oval.',
        false
      );
    }

    // Rule 3: Face framing, distance, and lighting quality gate
    if (obs.quality && !obs.quality.isQualityOk) {
      this.stepHoldFrames = 0;
      return this.getSnapshot(
        obs.quality.qualityMessage || 'Adjust distance and lighting.',
        false
      );
    }

    const step = ENROLLMENT_STEPS[this.currentStepIndex];
    const { yaw, pitch, roll } = obs.alignment;
    const C = FACIAL_VERIFICATION_CONSTANTS;
    const reqFrames = C.REQUIRED_HOLD_FRAMES_PER_STEP;

    if (step.id === 'front_center' || step.id === 'front_confirm') {
      const yawOk = Math.abs(yaw) <= C.FRONT_MAX_YAW_DEG;
      const pitchOk = Math.abs(pitch) <= C.FRONT_MAX_PITCH_DEG;
      const rollOk = Math.abs(roll) <= C.FRONT_MAX_ROLL_DEG;
      const eyesOpen = isBlinkEyesOpen(obs.liveness);

      if (!yawOk || !pitchOk || !rollOk) {
        this.stepHoldFrames = 0;
        const alignMsg =
          !yawOk
            ? yaw > 0
              ? 'Turn slightly left to look straight ahead'
              : 'Turn slightly right to look straight ahead'
            : !pitchOk
            ? pitch > 0
              ? 'Lower your chin slightly'
              : 'Raise your chin slightly'
            : 'Keep your head level and upright';
        return this.getSnapshot(alignMsg, false);
      }

      if (!eyesOpen) {
        return this.getSnapshot('Keep both eyes open and look straight ahead', false);
      }

      this.frontSamples.push(obs.embedding);
      this.stepHoldFrames += 1;

      if (this.stepHoldFrames >= reqFrames) {
        this.completedSteps.push(step.id);
        this.stepHoldFrames = 0;

        if (step.id === 'front_confirm') {
          return this.finalizeEnrollment();
        }

        this.currentStepIndex += 1;
        return this.getSnapshot(
          `✓ Front captured! Now: ${ENROLLMENT_STEPS[this.currentStepIndex].instruction}`,
          true
        );
      }

      return this.getSnapshot(
        step.id === 'front_center'
          ? 'Great! Hold steady facing forward...'
          : 'Almost done! Hold steady facing forward...',
        true
      );
    }

    if (step.id === 'turn_left') {
      // Negative yaw = user turned toward their LEFT
      if (yaw > 8) {
        this.stepHoldFrames = 0;
        return this.getSnapshot(
          'Turn to your LEFT (opposite direction)',
          false
        );
      }
      if (yaw > -C.TURN_MIN_YAW_DEG) {
        this.stepHoldFrames = 0;
        return this.getSnapshot(
          'Slowly turn your head further to the LEFT',
          false
        );
      }
      if (yaw < -C.TURN_MAX_YAW_DEG) {
        this.stepHoldFrames = 0;
        return this.getSnapshot(
          'Turned too far — turn slightly back toward camera',
          false
        );
      }
      if (
        Math.abs(pitch) > C.TURN_MAX_PITCH_DEG ||
        Math.abs(roll) > C.TURN_MAX_ROLL_DEG
      ) {
        this.stepHoldFrames = 0;
        return this.getSnapshot('Keep your head level while turning left', false);
      }

      this.leftSamples.push(obs.embedding);
      this.stepHoldFrames += 1;

      if (this.stepHoldFrames >= reqFrames) {
        this.completedSteps.push('turn_left');
        this.stepHoldFrames = 0;
        this.currentStepIndex += 1;
        return this.getSnapshot(
          `✓ Left angle captured! Now: ${ENROLLMENT_STEPS[this.currentStepIndex].instruction}`,
          true
        );
      }

      return this.getSnapshot('Perfect left angle! Hold briefly...', true);
    }

    if (step.id === 'turn_right') {
      // Positive yaw = user turned toward their RIGHT
      if (yaw < -8) {
        this.stepHoldFrames = 0;
        return this.getSnapshot(
          'Turn to your RIGHT (opposite direction)',
          false
        );
      }
      if (yaw < C.TURN_MIN_YAW_DEG) {
        this.stepHoldFrames = 0;
        return this.getSnapshot(
          'Slowly turn your head further to the RIGHT',
          false
        );
      }
      if (yaw > C.TURN_MAX_YAW_DEG) {
        this.stepHoldFrames = 0;
        return this.getSnapshot(
          'Turned too far — turn slightly back toward camera',
          false
        );
      }
      if (
        Math.abs(pitch) > C.TURN_MAX_PITCH_DEG ||
        Math.abs(roll) > C.TURN_MAX_ROLL_DEG
      ) {
        this.stepHoldFrames = 0;
        return this.getSnapshot('Keep your head level while turning right', false);
      }

      this.rightSamples.push(obs.embedding);
      this.stepHoldFrames += 1;

      if (this.stepHoldFrames >= reqFrames) {
        this.completedSteps.push('turn_right');
        this.stepHoldFrames = 0;
        this.blinkPhase = 'await_open';
        this.currentStepIndex += 1;
        return this.getSnapshot(
          `✓ Right angle captured! Now: ${ENROLLMENT_STEPS[this.currentStepIndex].instruction}`,
          true
        );
      }

      return this.getSnapshot('Perfect right angle! Hold briefly...', true);
    }

    if (step.id === 'blink_liveness') {
      if (Math.abs(yaw) > 18 || Math.abs(pitch) > 18 || Math.abs(roll) > 18) {
        return this.getSnapshot(
          'Look forward toward the camera before blinking',
          false
        );
      }

      const closed = isBlinkEyesClosed(obs.liveness);
      const open = isBlinkEyesOpen(obs.liveness);

      if (this.blinkPhase === 'await_open') {
        if (open) {
          this.stepHoldFrames = 1;
          return this.getSnapshot('Now blink both eyes naturally', true);
        }
        if (closed && this.stepHoldFrames >= 1) {
          this.blinkPhase = 'eyes_closed';
          return this.getSnapshot('Blink detected! Open your eyes...', true);
        }
        return this.getSnapshot('Look straight ahead with eyes open, then blink', false);
      }

      if (this.blinkPhase === 'eyes_closed') {
        if (open) {
          this.blinkPhase = 'completed';
          this.completedSteps.push('blink_liveness');
          this.stepHoldFrames = 0;
          this.currentStepIndex += 1;
          return this.getSnapshot(
            '✓ Liveness confirmed! Hold straight ahead for final scan.',
            true
          );
        }
        return this.getSnapshot('Open your eyes to complete liveness check', true);
      }
    }

    return this.getSnapshot(step.instruction, false);
  }

  private finalizeEnrollment(): EnrollmentStepSnapshot {
    const result = FacialVerificationEngine.computeEnrollmentEmbedding(
      this.frontSamples
    );

    if (!result.success || !result.normalizedMeanEmbedding) {
      const errMsg =
        result.error ||
        'Facial samples were inconsistent across enrollment steps. Please restart and keep the same person in frame.';
      this.reset();
      return this.getSnapshot(errMsg, false, errMsg);
    }

    const leftEmbedding = normalizeMeanVector(this.leftSamples);
    const rightEmbedding = normalizeMeanVector(this.rightSamples);

    this.isComplete = true;
    this.finalResult = result;
    this.template = {
      version: 2,
      frontEmbedding: result.normalizedMeanEmbedding,
      leftEmbedding,
      rightEmbedding,
      livenessVerified: true,
      enrolledAt: new Date().toISOString(),
    };

    return this.getSnapshot(
      '✓ Multi-angle biometric enrollment & liveness complete!',
      true
    );
  }
}

/**
 * Active Liveness + Multi-Frame 1:1 Pre-Assessment Verification Session:
 *   Stage 1: Active blink liveness verification (eyes open -> closed -> open)
 *   Stage 2: 3-frame aligned frontal probe consensus matching against enrolled template
 *   Fair Attempt Guard: up to 3 full consensus attempts with retry cooldown to reduce FRR
 */
export class BiometricVerificationSession {
  private enrolledBaseline: number[];
  private template: EnrolledBiometricTemplate | null;
  private requireBlinkLiveness: boolean;
  private livenessConfirmed = false;
  private blinkPhase: BlinkPhase = 'await_open';
  private sawOpenEyes = false;
  private probeSamples: number[][] = [];
  private attemptsRemaining: number =
    FACIAL_VERIFICATION_CONSTANTS.VERIFICATION_MAX_ATTEMPTS;
  private stage: VerificationSessionSnapshot['stage'] = 'liveness';
  private lastConfidence = 0;
  private lastResult?: VerificationResult;
  private sessionStartMs: number | null = null;
  private nextAttemptAllowedAtMs = 0;

  constructor(
    enrolledBaseline: number[],
    template: EnrolledBiometricTemplate | null = null,
    options?: { requireBlinkLiveness?: boolean }
  ) {
    this.enrolledBaseline = enrolledBaseline;
    this.template = template;
    this.requireBlinkLiveness = options?.requireBlinkLiveness !== false;
    this.livenessConfirmed = !this.requireBlinkLiveness;
    this.stage = this.livenessConfirmed ? 'aligning' : 'liveness';
  }

  public reset(
    enrolledBaseline?: number[],
    template?: EnrolledBiometricTemplate | null
  ): void {
    if (enrolledBaseline) {
      this.enrolledBaseline = enrolledBaseline;
    }
    if (template !== undefined) {
      this.template = template;
    }
    this.livenessConfirmed = !this.requireBlinkLiveness;
    this.blinkPhase = this.livenessConfirmed ? 'completed' : 'await_open';
    this.sawOpenEyes = false;
    this.probeSamples = [];
    this.attemptsRemaining =
      FACIAL_VERIFICATION_CONSTANTS.VERIFICATION_MAX_ATTEMPTS;
    this.stage = this.livenessConfirmed ? 'aligning' : 'liveness';
    this.lastConfidence = 0;
    this.lastResult = undefined;
    this.sessionStartMs = null;
    this.nextAttemptAllowedAtMs = 0;
  }

  public getSnapshot(guidanceMessage?: string): VerificationSessionSnapshot {
    const reqProbes = FACIAL_VERIFICATION_CONSTANTS.VERIFICATION_PROBE_FRAMES;
    return {
      stage: this.stage,
      livenessConfirmed: this.livenessConfirmed,
      blinkPhase: this.blinkPhase,
      probeProgress:
        this.stage === 'matched'
          ? 1
          : Math.min(1, this.probeSamples.length / reqProbes),
      attemptsRemaining: this.attemptsRemaining,
      matchConfidence: this.lastConfidence,
      guidanceMessage:
        guidanceMessage ||
        (this.livenessConfirmed
          ? 'Look straight ahead to verify identity'
          : 'Look forward and blink once to prove liveness'),
      result: this.lastResult,
    };
  }

  public processFrame(obs: FaceFrameObservation): VerificationSessionSnapshot {
    const nowMs = obs.timestampMs ?? Date.now();
    if (this.sessionStartMs === null) {
      this.sessionStartMs = nowMs;
    }

    if (this.stage === 'matched' || this.stage === 'exhausted') {
      return this.getSnapshot(
        this.stage === 'matched'
          ? `✓ Identity verified! (${this.lastConfidence}% confidence)`
          : 'Facial verification was unsuccessful after 3 attempts.'
      );
    }

    if (obs.faceCount !== undefined && obs.faceCount > 1) {
      this.probeSamples = [];
      return this.getSnapshot(
        'Multiple faces detected. Only the student must be visible.'
      );
    }

    if (!obs.embedding || obs.embedding.length === 0) {
      this.probeSamples = [];
      return this.getSnapshot(
        'Looking for face... Center your face inside the oval.'
      );
    }

    if (obs.quality && !obs.quality.isQualityOk) {
      this.probeSamples = [];
      return this.getSnapshot(
        obs.quality.qualityMessage || 'Adjust face framing and lighting.'
      );
    }

    if (!this.enrolledBaseline || this.enrolledBaseline.length === 0) {
      return this.getSnapshot(
        'No enrolled baseline found. Please enroll your face first.'
      );
    }

    const { yaw, pitch, roll } = obs.alignment;
    const C = FACIAL_VERIFICATION_CONSTANTS;

    // Stage 1: Active Blink Liveness Gate (defeats photo/screen replay attacks)
    if (!this.livenessConfirmed) {
      this.stage = 'liveness';
      if (Math.abs(yaw) > 18 || Math.abs(pitch) > 18 || Math.abs(roll) > 18) {
        return this.getSnapshot('Look straight at the camera, then blink once');
      }

      const closed = isBlinkEyesClosed(obs.liveness);
      const open = isBlinkEyesOpen(obs.liveness);

      if (this.blinkPhase === 'await_open') {
        if (open) {
          this.sawOpenEyes = true;
          return this.getSnapshot('Step 1/2: Blink both eyes naturally now');
        }
        if (closed && this.sawOpenEyes) {
          this.blinkPhase = 'eyes_closed';
          return this.getSnapshot('Blink detected! Open your eyes...');
        }
        return this.getSnapshot('Keep eyes open facing camera, then blink once');
      }

      if (this.blinkPhase === 'eyes_closed') {
        if (open) {
          this.blinkPhase = 'completed';
          this.livenessConfirmed = true;
          this.stage = 'aligning';
          return this.getSnapshot(
            '✓ Liveness confirmed! Step 2/2: Hold still facing forward...'
          );
        }
        return this.getSnapshot('Open your eyes to continue verification');
      }
    }

    // Brief cooldown after a failed attempt so a user can adjust lighting before next burst
    if (nowMs < this.nextAttemptAllowedAtMs) {
      return this.getSnapshot(
        `Face mismatch (${this.lastConfidence}% match). Hold steady for retry (${this.attemptsRemaining} left)...`
      );
    }

    // Stage 2: Frontal alignment + 3-frame consensus probe matching
    const aligned =
      Math.abs(yaw) <= C.VERIFICATION_FRONT_MAX_YAW_DEG &&
      Math.abs(pitch) <= C.VERIFICATION_FRONT_MAX_PITCH_DEG &&
      Math.abs(roll) <= C.VERIFICATION_FRONT_MAX_ROLL_DEG;

    if (!aligned) {
      this.stage = 'aligning';
      this.probeSamples = [];
      return this.getSnapshot(
        obs.alignment.guidanceMessage || 'Look straight ahead inside the oval'
      );
    }

    if (!isBlinkEyesOpen(obs.liveness)) {
      return this.getSnapshot('Keep both eyes open while verifying...');
    }

    this.stage = 'verifying';
    this.probeSamples.push(obs.embedding);

    if (this.probeSamples.length < C.VERIFICATION_PROBE_FRAMES) {
      return this.getSnapshot(
        `Verifying identity (${this.probeSamples.length}/${C.VERIFICATION_PROBE_FRAMES})... Hold still`
      );
    }

    // Compute normalized mean probe embedding for noise-resilient 1:1 matching
    const consensusProbe =
      normalizeMeanVector(this.probeSamples) || obs.embedding;
    this.probeSamples = [];

    const baselineResult = FacialVerificationEngine.verifyEmbedding(
      this.enrolledBaseline,
      consensusProbe
    );

    let bestResult = baselineResult;
    if (
      !bestResult.isMatch &&
      this.template?.frontEmbedding &&
      this.template.frontEmbedding.length === consensusProbe.length
    ) {
      const localFrontRes = FacialVerificationEngine.verifyEmbedding(
        this.template.frontEmbedding,
        consensusProbe
      );
      if (localFrontRes.cosineSimilarity > bestResult.cosineSimilarity) {
        bestResult = localFrontRes;
      }
    }

    this.lastResult = bestResult;
    this.lastConfidence = bestResult.confidencePercent;
    const processingTimeMs =
      this.sessionStartMs !== null ? Math.max(0, nowMs - this.sessionStartMs) : 0;

    if (bestResult.isMatch) {
      this.stage = 'matched';
      return {
        ...this.getSnapshot(
          `✓ Identity verified! (${bestResult.confidencePercent}% confidence)`
        ),
        processingTimeMs,
      };
    }

    this.attemptsRemaining = Math.max(0, this.attemptsRemaining - 1);
    if (this.attemptsRemaining <= 0) {
      this.stage = 'exhausted';
      return {
        ...this.getSnapshot(
          'Facial verification was unsuccessful after 3 attempts.'
        ),
        processingTimeMs,
      };
    }

    this.stage = 'mismatch';
    this.nextAttemptAllowedAtMs = nowMs + 1200;
    return {
      ...this.getSnapshot(
        `Face mismatch (${bestResult.confidencePercent}% match). ${this.attemptsRemaining} attempt(s) remaining.`
      ),
      processingTimeMs,
    };
  }
}

