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

  // Storage key prefix
  STORAGE_KEY_PREFIX: '@pemotion/face_embedding_v1:',
  STORAGE_TIMESTAMP_PREFIX: '@pemotion/face_enrolled_at_v1:',

  // Anti-spoofing constraints
  MIN_LIVENESS_MICRO_MOVEMENTS: 2,
  MAX_ALLOWED_HEAD_YAW_DEG: 20,
  MAX_ALLOWED_HEAD_PITCH_DEG: 20,
  MAX_ALLOWED_HEAD_ROLL_DEG: 20,
};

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

  public static async clearLocalEnrolledEmbedding(
    userId: string
  ): Promise<void> {
    if (!userId) return;
    try {
      const key = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_KEY_PREFIX}${userId}`;
      const timeKey = `${FACIAL_VERIFICATION_CONSTANTS.STORAGE_TIMESTAMP_PREFIX}${userId}`;
      await AsyncStorage.multiRemove([key, timeKey]);
    } catch (e) {
      console.warn('Failed to clear local face embedding:', e);
    }
  }
}
