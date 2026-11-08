/**
 * PEMotion Phase 2 — MediaPipe Pose Landmarker Exercise Assessment Engine
 *
 * Uses MediaPipe Pose Landmarker 33 body landmarks (0..32) to analyze real-time
 * human movement across the 5 thesis exercises:
 *   1. Squat
 *   2. Push-up
 *   3. Jumping Jack
 *   4. Lunges
 *   5. Plank
 *
 * NOTE: Facial landmarks (0..10) are NOT used for identity recognition or facial analysis.
 * Only body joints (11..32: shoulders, elbows, wrists, hips, knees, ankles) are evaluated.
 */

import type {
  ActivityRubric,
  ExerciseType,
  PoseLandmark,
  ExerciseSessionMetrics,
  RubricCriterion,
} from '../types/index.ts';

export const POSE_LANDMARK_INDEX = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

export const BODY_SKELETON_CONNECTIONS: Array<[number, number]> = [
  // Torso
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  // Left Arm
  [11, 13],
  [13, 15],
  // Right Arm
  [12, 14],
  [14, 16],
  // Left Leg
  [23, 25],
  [25, 27],
  // Right Leg
  [24, 26],
  [26, 28],
];

/**
 * Configurable movement analysis thresholds and hysteresis parameters.
 */
export const EXERCISE_THRESHOLDS = {
  MIN_LANDMARK_VISIBILITY: 0.45,
  EMA_SMOOTHING_ALPHA: 0.38,
  MIN_PHASE_CONFIRMATION_FRAMES: 2,
  MIN_REP_INTERVAL_MS: 650,

  SQUAT: {
    STANDING_KNEE_ANGLE_MIN: 158,   // Full extension required to arm/complete rep
    DESCENDING_KNEE_ANGLE: 142,     // Entering squat descent
    BOTTOM_KNEE_ANGLE_MAX: 120,     // Calibrated valid squat depth threshold (was 112)
    MIN_TORSO_HIP_ANGLE: 45,        // Guard against excessive forward collapse
  },

  PUSH_UP: {
    UP_ELBOW_ANGLE_MIN: 152,        // Plank extension at top of push-up
    DESCENDING_ELBOW_ANGLE: 135,    // Entering push-up descent
    BOTTOM_ELBOW_ANGLE_MAX: 110,    // Calibrated valid chest-down elbow flexion (was 102)
    MIN_BODY_LINE_ANGLE: 145,       // Shoulder-hip-ankle collinearity check
  },

  JUMPING_JACK: {
    OPEN_ANKLE_RATIO_MIN: 1.15,     // Calibrated ankle spread relative to shoulder width (was 1.28)
    CLOSED_ANKLE_RATIO_MAX: 0.98,   // Feet together relative to shoulder width (closed)
    WRIST_ABOVE_SHOULDER_MARGIN: -0.05, // Calibrated: wrists within 0.05 of shoulders in normalized Y
  },

  LUNGES: {
    STANDING_KNEE_ANGLE_MIN: 158,   // Both knees extended when standing
    DESCENDING_KNEE_ANGLE: 140,     // Entering lunge descent
    BOTTOM_LEAD_KNEE_MAX: 112,      // Lead knee flexion at bottom of lunge
    BOTTOM_REAR_KNEE_MAX: 132,      // Rear knee flexion confirmation
    MIN_KNEE_SEPARATION: 0.05,      // Normalized separation to distinguish lunge vs squat
  },

  PLANK: {
    MIN_BODY_LINE_ANGLE: 152,       // Shoulder-hip-ankle straight line minimum
    MAX_BODY_LINE_ANGLE: 198,       // Guard against extreme hyperextension/pike
    MAX_DELTA_SEC: 0.5,             // Cap single frame time delta to prevent timer jumps
  },
} as const;

export type MovementPhase =
  | 'calibrating'
  | 'out_of_frame'
  | 'ready'
  | 'descending'
  | 'bottom'
  | 'ascending'
  | 'open'
  | 'holding'
  | 'paused';

export interface ExerciseAnalysisSnapshot {
  exerciseType: ExerciseType;
  phase: MovementPhase;
  repCount: number;
  holdSeconds: number;
  isPostureValid: boolean;
  isBodyVisible: boolean;
  visibilityScore: number; // 0..100
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
  feedback: string;
  formAccuracyPercent: number;
}

/**
 * Calculates the 2D interior angle (in degrees, 0..180) at vertex B formed by points A-B-C.
 */
export function calculateJointAngle(
  a: PoseLandmark,
  b: PoseLandmark,
  c: PoseLandmark
): number {
  const radians =
    Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180.0) / Math.PI);
  if (angle > 180.0) {
    angle = 360.0 - angle;
  }
  return angle;
}

/**
 * Euclidean distance in normalized 2D image space.
 */
export function calculateDistance2D(a: PoseLandmark, b: PoseLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Parses a target numeric value from an activity target description (e.g., "20 repetitions" -> 20, "Hold for 30 seconds" -> 30).
 */
export function parseTargetValue(
  exerciseType: ExerciseType,
  targetDescription: string
): number {
  const match = targetDescription.match(/(\d+)/);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (parsed > 0) return parsed;
  }
  return exerciseType === 'Plank' ? 30 : 15;
}

/**
 * Stateful, smoothed exercise analyzer driven strictly by MediaPipe Pose Landmarker frames.
 */
export class ExercisePoseAnalyzer {
  private exerciseType: ExerciseType;
  private targetCount: number;

  private phase: MovementPhase = 'calibrating';
  private repCount: number = 0;
  private holdSeconds: number = 0;

  private smoothedPrimaryAngle: number | null = null;
  private smoothedSecondaryMetric: number | null = null;

  private candidatePhase: MovementPhase | null = null;
  private candidateFrameCount: number = 0;
  private reachedBottomInCurrentCycle: boolean = false;
  private lastRepTimestampMs: number = 0;
  private lastFrameTimestampMs: number | null = null;
  private landmarkLossGraceFrames: number = 0;
  private lastAnalysisSnapshot: ExerciseAnalysisSnapshot | null = null;

  // Lunge bilateral tracking
  private leftLungeReps: number = 0;
  private rightLungeReps: number = 0;
  private currentLungeLeadSide: 'left' | 'right' | null = null;

  // Session telemetry
  private sessionStartMs: number = Date.now();
  private activeSessionMs: number = 0;
  private repTimestampsMs: number[] = [];
  private framesProcessed: number = 0;
  private validPoseFrames: number = 0;
  private postureValidFrames: number = 0;
  private visibilityAccumulator: number = 0;

  constructor(exerciseType: ExerciseType, targetCount: number) {
    this.exerciseType = exerciseType;
    this.targetCount = targetCount;
  }

  public reset(exerciseType?: ExerciseType, targetCount?: number): void {
    if (exerciseType) this.exerciseType = exerciseType;
    if (targetCount !== undefined) this.targetCount = targetCount;
    this.phase = 'calibrating';
    this.repCount = 0;
    this.holdSeconds = 0;
    this.smoothedPrimaryAngle = null;
    this.smoothedSecondaryMetric = null;
    this.candidatePhase = null;
    this.candidateFrameCount = 0;
    this.reachedBottomInCurrentCycle = false;
    this.lastRepTimestampMs = 0;
    this.lastFrameTimestampMs = null;
    this.landmarkLossGraceFrames = 0;
    this.lastAnalysisSnapshot = null;
    this.leftLungeReps = 0;
    this.rightLungeReps = 0;
    this.currentLungeLeadSide = null;
    this.sessionStartMs = Date.now();
    this.activeSessionMs = 0;
    this.repTimestampsMs = [];
    this.framesProcessed = 0;
    this.validPoseFrames = 0;
    this.postureValidFrames = 0;
    this.visibilityAccumulator = 0;
  }

  public getLungeSideCounts(): { left: number; right: number } {
    return { left: this.leftLungeReps, right: this.rightLungeReps };
  }

  private smooth(prev: number | null, next: number, dtMs?: number): number {
    if (prev === null || Number.isNaN(prev)) return next;
    let alpha: number = EXERCISE_THRESHOLDS.EMA_SMOOTHING_ALPHA;
    if (typeof dtMs === 'number' && dtMs > 0) {
      // Time-aware exponential smoothing:
      // With effective tau ~ 120ms, alpha scales dynamically with frame arrival intervals:
      // at 30 FPS (dt~33ms), alpha ~ 0.38 (standard smooth tracking);
      // at 8-10 FPS (dt~100ms), alpha ~ 0.57 (responsive with noise rejection);
      // at low FPS (dt~250ms), alpha is capped at 0.85 to avoid artificial phase transition delays.
      const timeAlpha = 1 - Math.exp(-dtMs / 120);
      alpha = Math.max(EXERCISE_THRESHOLDS.EMA_SMOOTHING_ALPHA, Math.min(0.85, timeAlpha));
    }
    return alpha * next + (1 - alpha) * prev;
  }

  private transitionWithHysteresis(nextPhase: MovementPhase, _dtMs?: number): boolean {
    if (this.phase === nextPhase) {
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
      return true;
    }

    // Directional progression protection:
    // Inflection phase ('bottom') cannot be entered directly from 'ready' or 'calibrating' without prior descent.
    // Jumping directly to 'bottom' in 1 frame is physically anomalous; route through 'descending' candidate.
    if (nextPhase === 'bottom' && this.phase !== 'descending' && this.phase !== 'bottom') {
      this.phase = 'descending';
      this.candidatePhase = 'bottom';
      this.candidateFrameCount = 1;
      return false;
    }

    if (this.candidatePhase === nextPhase) {
      this.candidateFrameCount += 1;
    } else {
      this.candidatePhase = nextPhase;
      this.candidateFrameCount = 1;
    }

    // Strict phase confirmation: require candidateFrameCount >= MIN_PHASE_CONFIRMATION_FRAMES (>= 2 frames).
    // Single-frame glitches are strictly rejected, preventing false inflection triggers at low FPS.
    const isConfirmed =
      this.candidateFrameCount >= EXERCISE_THRESHOLDS.MIN_PHASE_CONFIRMATION_FRAMES;

    if (isConfirmed) {
      this.phase = nextPhase;
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
      return true;
    }
    return false;
  }

  /**
   * Processes a single frame of 33 MediaPipe Pose landmarks.
   * When landmarks are empty or null, safely reports out-of-frame without incrementing any counter.
   */
  public processFrame(
    landmarks: PoseLandmark[] | null | undefined,
    timestampMs: number = Date.now()
  ): ExerciseAnalysisSnapshot {
    this.framesProcessed += 1;

    if (!landmarks || landmarks.length === 0) {
      this.lastFrameTimestampMs = timestampMs;
      this.phase = 'out_of_frame';
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
      this.reachedBottomInCurrentCycle = false;
      this.currentLungeLeadSide = null;
      this.landmarkLossGraceFrames = 0;
      const snapshot: ExerciseAnalysisSnapshot = {
        exerciseType: this.exerciseType,
        phase: 'out_of_frame',
        repCount: this.repCount,
        holdSeconds: Number(this.holdSeconds.toFixed(1)),
        isPostureValid: false,
        isBodyVisible: false,
        visibilityScore: 0,
        primaryMetricLabel: 'Pose Status',
        primaryMetricValue: 'No body',
        secondaryMetricLabel: 'Landmarks',
        secondaryMetricValue: '0 / 33',
        feedback: 'No body detected — step back so your full body is inside the camera frame.',
        formAccuracyPercent: this.getFormAccuracyPercent(),
      };
      this.lastAnalysisSnapshot = snapshot;
      return snapshot;
    }

    const hasValidLandmarks = landmarks.length >= 29;
    let avgVisibility = 0;
    let visibleCount = 0;
    let requiredIndices: number[] = [];

    if (hasValidLandmarks) {
      requiredIndices = this.getRequiredIndices();
      let visSum = 0;
      for (const idx of requiredIndices) {
        const lm = landmarks[idx];
        const v = lm?.visibility ?? 0;
        visSum += v;
        const inBounds = lm && lm.x >= -0.05 && lm.x <= 1.05 && lm.y >= -0.05 && lm.y <= 1.05;
        if (v >= EXERCISE_THRESHOLDS.MIN_LANDMARK_VISIBILITY && inBounds) {
          visibleCount += 1;
        }
      }
      avgVisibility = Math.round((visSum / requiredIndices.length) * 100);
    }

    const hasEnoughVisible = hasValidLandmarks && visibleCount >= Math.ceil(requiredIndices.length * 0.65);

    if (!hasEnoughVisible) {
      this.landmarkLossGraceFrames += 1;
      // 3-frame grace buffer on landmark loss: tolerate momentary occlusions without resetting repetition progress
      if (this.landmarkLossGraceFrames <= 3 && this.lastAnalysisSnapshot) {
        return {
          ...this.lastAnalysisSnapshot,
          visibilityScore: avgVisibility,
          feedback: 'Maintaining tracking... stay in view.',
        };
      }

      this.lastFrameTimestampMs = timestampMs;
      this.phase = 'out_of_frame';
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
      this.reachedBottomInCurrentCycle = false;
      this.currentLungeLeadSide = null;
      const snapshot: ExerciseAnalysisSnapshot = {
        exerciseType: this.exerciseType,
        phase: 'out_of_frame',
        repCount: this.repCount,
        holdSeconds: Number(this.holdSeconds.toFixed(1)),
        isPostureValid: false,
        isBodyVisible: false,
        visibilityScore: avgVisibility,
        primaryMetricLabel: !hasValidLandmarks ? 'Pose Status' : 'Visibility',
        primaryMetricValue: !hasValidLandmarks ? 'No body' : `${avgVisibility}%`,
        secondaryMetricLabel: !hasValidLandmarks ? 'Landmarks' : 'Key Joints',
        secondaryMetricValue: !hasValidLandmarks ? '0 / 33' : `${visibleCount}/${requiredIndices.length}`,
        feedback: !hasValidLandmarks
          ? 'No body detected — step back so your full body is inside the camera frame.'
          : 'Key joints partially occluded — ensure shoulders, hips, knees, and ankles are visible.',
        formAccuracyPercent: this.getFormAccuracyPercent(),
      };
      this.lastAnalysisSnapshot = snapshot;
      return snapshot;
    }

    // Reset grace counter when landmarks are successfully tracked
    this.landmarkLossGraceFrames = 0;
    this.validPoseFrames += 1;
    this.visibilityAccumulator += avgVisibility;

    const dtMs =
      this.lastFrameTimestampMs !== null && timestampMs > this.lastFrameTimestampMs
        ? timestampMs - this.lastFrameTimestampMs
        : undefined;
    this.lastFrameTimestampMs = timestampMs;
    if (dtMs !== undefined && dtMs > 0) {
      // Cap per-frame delta at 2000ms so pauses or camera stalls never inflate active workout duration
      this.activeSessionMs += Math.min(2000, dtMs);
    }

    let snapshot: ExerciseAnalysisSnapshot;
    switch (this.exerciseType) {
      case 'Squat':
        snapshot = this.evaluateSquat(landmarks!, avgVisibility, timestampMs, dtMs);
        break;
      case 'Push-up':
        snapshot = this.evaluatePushUp(landmarks!, avgVisibility, timestampMs, dtMs);
        break;
      case 'Jumping Jack':
        snapshot = this.evaluateJumpingJack(landmarks!, avgVisibility, timestampMs, dtMs);
        break;
      case 'Lunges':
        snapshot = this.evaluateLunges(landmarks!, avgVisibility, timestampMs, dtMs);
        break;
      case 'Plank':
        snapshot = this.evaluatePlank(landmarks!, avgVisibility, timestampMs, dtMs);
        break;
      default:
        snapshot = this.evaluateSquat(landmarks!, avgVisibility, timestampMs, dtMs);
        break;
    }
    this.lastAnalysisSnapshot = snapshot;
    return snapshot;
  }

  private getRequiredIndices(): number[] {
    switch (this.exerciseType) {
      case 'Squat':
      case 'Lunges':
        return [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
      case 'Push-up':
        return [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_ELBOW,
          POSE_LANDMARK_INDEX.RIGHT_ELBOW,
          POSE_LANDMARK_INDEX.LEFT_WRIST,
          POSE_LANDMARK_INDEX.RIGHT_WRIST,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
        ];
      case 'Jumping Jack':
        return [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_WRIST,
          POSE_LANDMARK_INDEX.RIGHT_WRIST,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
      case 'Plank':
        return [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_ELBOW,
          POSE_LANDMARK_INDEX.RIGHT_ELBOW,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
    }
  }

  /**
   * Pick the side (left or right) with higher combined landmark visibility, or average both if both are clearly visible.
   */
  private getBestSideLandmarks(
    landmarks: PoseLandmark[],
    leftTriplet: [number, number, number],
    rightTriplet: [number, number, number]
  ): { angle: number; sideLabel: string } {
    const [lA, lB, lC] = leftTriplet.map((i) => landmarks[i]);
    const [rA, rB, rC] = rightTriplet.map((i) => landmarks[i]);

    const leftVis =
      ((lA.visibility ?? 0) + (lB.visibility ?? 0) + (lC.visibility ?? 0)) / 3;
    const rightVis =
      ((rA.visibility ?? 0) + (rB.visibility ?? 0) + (rC.visibility ?? 0)) / 3;

    const leftAngle = calculateJointAngle(lA, lB, lC);
    const rightAngle = calculateJointAngle(rA, rB, rC);

    if (Math.abs(leftVis - rightVis) < 0.15) {
      return { angle: (leftAngle + rightAngle) / 2, sideLabel: 'Bilateral' };
    }
    return leftVis >= rightVis
      ? { angle: leftAngle, sideLabel: 'Left' }
      : { angle: rightAngle, sideLabel: 'Right' };
  }

  private evaluateSquat(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number
  ): ExerciseAnalysisSnapshot {
    const { angle: rawKneeAngle } = this.getBestSideLandmarks(
      landmarks,
      [
        POSE_LANDMARK_INDEX.LEFT_HIP,
        POSE_LANDMARK_INDEX.LEFT_KNEE,
        POSE_LANDMARK_INDEX.LEFT_ANKLE,
      ],
      [
        POSE_LANDMARK_INDEX.RIGHT_HIP,
        POSE_LANDMARK_INDEX.RIGHT_KNEE,
        POSE_LANDMARK_INDEX.RIGHT_ANKLE,
      ]
    );

    const { angle: rawHipAngle } = this.getBestSideLandmarks(
      landmarks,
      [
        POSE_LANDMARK_INDEX.LEFT_SHOULDER,
        POSE_LANDMARK_INDEX.LEFT_HIP,
        POSE_LANDMARK_INDEX.LEFT_KNEE,
      ],
      [
        POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
        POSE_LANDMARK_INDEX.RIGHT_HIP,
        POSE_LANDMARK_INDEX.RIGHT_KNEE,
      ]
    );

    const kneeAngle = this.smooth(this.smoothedPrimaryAngle, rawKneeAngle, dtMs);
    const hipAngle = this.smooth(this.smoothedSecondaryMetric, rawHipAngle, dtMs);
    this.smoothedPrimaryAngle = kneeAngle;
    this.smoothedSecondaryMetric = hipAngle;

    const T = EXERCISE_THRESHOLDS.SQUAT;
    const torsoUpright = hipAngle >= T.MIN_TORSO_HIP_ANGLE;
    if (torsoUpright) this.postureValidFrames += 1;

    let feedback = 'Stand upright with feet shoulder-width apart to begin.';

    if (kneeAngle >= T.STANDING_KNEE_ANGLE_MIN) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount += 1;
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Repetition #${this.repCount} counted! Full squat extension verified.`;
      } else {
        this.transitionWithHysteresis('ready', dtMs);
        feedback =
          this.phase === 'descending'
            ? `Incomplete squat depth — lower hips until knees reach ≤${T.BOTTOM_KNEE_ANGLE_MAX}°.`
            : 'Standing ready — lower your hips into a controlled squat.';
      }
    } else if (kneeAngle <= T.BOTTOM_KNEE_ANGLE_MAX) {
      if (!torsoUpright) {
        feedback = 'Keep your chest upright — avoid leaning your torso too far forward.';
      } else {
        this.transitionWithHysteresis('bottom', dtMs);
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
        }
        feedback = 'Good squat depth reached! Drive upward to full standing extension.';
      }
    } else if (kneeAngle < T.DESCENDING_KNEE_ANGLE) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = 'Ascending — extend knees fully (>158°) to complete repetition.';
      } else {
        this.transitionWithHysteresis('descending', dtMs);
        feedback = 'Descending — lower hips slightly deeper until thighs approach parallel.';
      }
    }

    return {
      exerciseType: 'Squat',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid: torsoUpright,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Knee Angle',
      primaryMetricValue: `${Math.round(kneeAngle)}°`,
      secondaryMetricLabel: 'Hip Angle',
      secondaryMetricValue: `${Math.round(hipAngle)}°`,
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  private evaluatePushUp(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number
  ): ExerciseAnalysisSnapshot {
    const { angle: rawElbowAngle } = this.getBestSideLandmarks(
      landmarks,
      [
        POSE_LANDMARK_INDEX.LEFT_SHOULDER,
        POSE_LANDMARK_INDEX.LEFT_ELBOW,
        POSE_LANDMARK_INDEX.LEFT_WRIST,
      ],
      [
        POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
        POSE_LANDMARK_INDEX.RIGHT_ELBOW,
        POSE_LANDMARK_INDEX.RIGHT_WRIST,
      ]
    );

    const { angle: rawBodyLineAngle } = this.getBestSideLandmarks(
      landmarks,
      [
        POSE_LANDMARK_INDEX.LEFT_SHOULDER,
        POSE_LANDMARK_INDEX.LEFT_HIP,
        POSE_LANDMARK_INDEX.LEFT_KNEE,
      ],
      [
        POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
        POSE_LANDMARK_INDEX.RIGHT_HIP,
        POSE_LANDMARK_INDEX.RIGHT_KNEE,
      ]
    );

    const elbowAngle = this.smooth(this.smoothedPrimaryAngle, rawElbowAngle, dtMs);
    const bodyLineAngle = this.smooth(this.smoothedSecondaryMetric, rawBodyLineAngle, dtMs);
    this.smoothedPrimaryAngle = elbowAngle;
    this.smoothedSecondaryMetric = bodyLineAngle;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
    const lKnee = landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE];
    const rKnee = landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

    const midShoulderX = (lShoulder.x + rShoulder.x) / 2;
    const midShoulderY = (lShoulder.y + rShoulder.y) / 2;

    let lowerBodyX = (lHip.x + rHip.x) / 2;
    let lowerBodyY = (lHip.y + rHip.y) / 2;
    if (lAnkle && rAnkle && (lAnkle.visibility ?? 0) >= 0.35 && (rAnkle.visibility ?? 0) >= 0.35) {
      lowerBodyX = (lAnkle.x + rAnkle.x) / 2;
      lowerBodyY = (lAnkle.y + rAnkle.y) / 2;
    } else if (lKnee && rKnee && (lKnee.visibility ?? 0) >= 0.35 && (rKnee.visibility ?? 0) >= 0.35) {
      lowerBodyX = (lKnee.x + rKnee.x) / 2;
      lowerBodyY = (lKnee.y + rKnee.y) / 2;
    }

    const dx = Math.abs(midShoulderX - lowerBodyX);
    const dy = Math.abs(midShoulderY - lowerBodyY);
    // CAMERA ORIENTATION SPECIFICATION:
    // Human pose estimation in 2D normalized space requires a sagittal (side-profile) camera view
    // to accurately evaluate elbow flexion (depth) and spinal collinearity (plank alignment).
    // In head-on (frontal) orientation, body extension occurs along the camera's Z-axis, which is
    // compressed in 2D (deltaX ~ 0), causing severe foreshortening and landmark self-occlusion.
    // Standing upright also has deltaX << deltaY. Both are strictly rejected.
    const isHorizontalPosture = dx >= dy * 0.30;

    const T = EXERCISE_THRESHOLDS.PUSH_UP;
    const isAligned = bodyLineAngle >= T.MIN_BODY_LINE_ANGLE;
    const isPostureValid = isAligned && isHorizontalPosture;
    if (isPostureValid) this.postureValidFrames += 1;

    let feedback = 'Hold high plank position with arms extended.';

    if (!isHorizontalPosture) {
      this.transitionWithHysteresis('ready', dtMs);
      feedback = 'Position phone to view your body from the side horizontally in a plank position.';
    } else if (elbowAngle >= T.UP_ELBOW_ANGLE_MIN) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount += 1;
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Push-up #${this.repCount} counted! Full arm extension verified.`;
      } else {
        this.transitionWithHysteresis('ready', dtMs);
        feedback = isAligned
          ? `Plank position ready — lower your chest by bending elbows to ≤${T.BOTTOM_ELBOW_ANGLE_MAX}°.`
          : 'Straighten your torso and hips before lowering.';
      }
    } else if (elbowAngle <= T.BOTTOM_ELBOW_ANGLE_MAX) {
      if (!isAligned) {
        feedback = 'Keep your hips aligned with your shoulders — avoid sagging or piking.';
      } else {
        this.transitionWithHysteresis('bottom', dtMs);
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
        }
        feedback = 'Bottom phase reached! Press back up to full elbow extension.';
      }
    } else if (elbowAngle < T.DESCENDING_ELBOW_ANGLE) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = 'Pressing up — lock elbows above 152° to complete the rep.';
      } else {
        this.transitionWithHysteresis('descending', dtMs);
        feedback = 'Lowering — bend elbows deeper toward 90°.';
      }
    }

    return {
      exerciseType: 'Push-up',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Elbow Angle',
      primaryMetricValue: `${Math.round(elbowAngle)}°`,
      secondaryMetricLabel: 'Torso Line',
      secondaryMetricValue: `${Math.round(bodyLineAngle)}°`,
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  private evaluateJumpingJack(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number
  ): ExerciseAnalysisSnapshot {
    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
    const lWrist = landmarks[POSE_LANDMARK_INDEX.LEFT_WRIST];
    const rWrist = landmarks[POSE_LANDMARK_INDEX.RIGHT_WRIST];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

    const shoulderWidth = Math.max(0.05, calculateDistance2D(lShoulder, rShoulder));
    const ankleSpread = calculateDistance2D(lAnkle, rAnkle);
    const rawSpreadRatio = ankleSpread / shoulderWidth;

    const spreadRatio = this.smooth(this.smoothedPrimaryAngle, rawSpreadRatio, dtMs);
    this.smoothedPrimaryAngle = spreadRatio;

    const meanShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const meanHipY = (lHip.y + rHip.y) / 2;
    const meanWristY = (lWrist.y + rWrist.y) / 2;
    const handsOverhead =
      meanWristY < meanShoulderY - EXERCISE_THRESHOLDS.JUMPING_JACK.WRIST_ABOVE_SHOULDER_MARGIN;
    const handsDown = meanWristY > meanShoulderY + 0.04;

    const T = EXERCISE_THRESHOLDS.JUMPING_JACK;
    const isOpenPosition = handsOverhead && spreadRatio >= T.OPEN_ANKLE_RATIO_MIN;
    const isClosedPosition = handsDown && spreadRatio <= T.CLOSED_ANKLE_RATIO_MAX;
    const isUpright = meanShoulderY < meanHipY - 0.08;
    const isTransitionCoordinated =
      !handsOverhead &&
      !handsDown &&
      spreadRatio > T.CLOSED_ANKLE_RATIO_MAX &&
      spreadRatio < T.OPEN_ANKLE_RATIO_MIN;
    const isPostureValid =
      isUpright && (isOpenPosition || isClosedPosition || isTransitionCoordinated);

    if (isPostureValid) {
      this.postureValidFrames += 1;
    }
    let feedback = 'Start with feet together and arms at your sides.';

    if (isOpenPosition) {
      this.transitionWithHysteresis('open', dtMs);
      if (this.phase === 'open') {
        this.reachedBottomInCurrentCycle = true;
      }
      feedback = 'Open position detected! Jump feet back together and lower arms.';
    } else if (isClosedPosition) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount += 1;
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Jumping Jack #${this.repCount} counted! Great rhythm.`;
      } else {
        this.transitionWithHysteresis('ready', dtMs);
        feedback = 'Closed stance ready — jump feet wide while raising hands overhead.';
      }
    } else {
      feedback = handsOverhead
        ? 'Spread your feet wider apart as your arms go overhead.'
        : 'Raise both arms completely above your shoulders while jumping wide.';
    }

    return {
      exerciseType: 'Jumping Jack',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Stance Ratio',
      primaryMetricValue: `${spreadRatio.toFixed(2)}x`,
      secondaryMetricLabel: 'Arms Position',
      secondaryMetricValue: handsOverhead ? 'Overhead' : handsDown ? 'Down' : 'Mid',
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  private evaluateLunges(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number
  ): ExerciseAnalysisSnapshot {
    const leftKneeAngle = calculateJointAngle(
      landmarks[POSE_LANDMARK_INDEX.LEFT_HIP],
      landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE],
      landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE]
    );
    const rightKneeAngle = calculateJointAngle(
      landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP],
      landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE],
      landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]
    );

    const isLeftLeading = leftKneeAngle <= rightKneeAngle;
    const rawLeadKnee = isLeftLeading ? leftKneeAngle : rightKneeAngle;
    const rawRearKnee = isLeftLeading ? rightKneeAngle : leftKneeAngle;

    const leadKnee = this.smooth(this.smoothedPrimaryAngle, rawLeadKnee, dtMs);
    const rearKnee = this.smooth(this.smoothedSecondaryMetric, rawRearKnee, dtMs);
    this.smoothedPrimaryAngle = leadKnee;
    this.smoothedSecondaryMetric = rearKnee;

    const ankleSeparation = calculateDistance2D(
      landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE],
      landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]
    );

    const T = EXERCISE_THRESHOLDS.LUNGES;
    const hasSplitStance = ankleSeparation >= T.MIN_KNEE_SEPARATION;
    const isRearKneeBent = rearKnee <= T.BOTTOM_REAR_KNEE_MAX;
    const isStandingUpright =
      leadKnee >= T.STANDING_KNEE_ANGLE_MIN && rearKnee >= T.STANDING_KNEE_ANGLE_MIN;
    const isPostureValid =
      isStandingUpright ||
      (hasSplitStance && (leadKnee > T.BOTTOM_LEAD_KNEE_MAX || isRearKneeBent));

    if (isPostureValid) {
      this.postureValidFrames += 1;
    }

    let feedback = 'Stand tall, then step one leg forward into a lunge.';

    if (isStandingUpright) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        if (this.currentLungeLeadSide === 'left') {
          this.leftLungeReps += 1;
        } else if (this.currentLungeLeadSide === 'right') {
          this.rightLungeReps += 1;
        } else {
          this.leftLungeReps += 1;
        }
        this.repCount += 1;
        this.repTimestampsMs.push(timestampMs);
        const sideLabel = this.currentLungeLeadSide
          ? `${this.currentLungeLeadSide.toUpperCase()} leg`
          : 'Lunge';
        this.reachedBottomInCurrentCycle = false;
        this.currentLungeLeadSide = null;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Lunge #${this.repCount} counted (${sideLabel})! Returned to full standing stance.`;
      } else {
        this.transitionWithHysteresis('ready', dtMs);
        feedback = `Standing ready — step forward and bend lead knee to ≤${T.BOTTOM_LEAD_KNEE_MAX}°.`;
      }
    } else if (leadKnee <= T.BOTTOM_LEAD_KNEE_MAX && hasSplitStance) {
      if (!isRearKneeBent) {
        feedback = `Bend your trailing knee toward the floor (${Math.round(rearKnee)}° > ${T.BOTTOM_REAR_KNEE_MAX}°).`;
      } else {
        this.transitionWithHysteresis('bottom', dtMs);
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
        }
        // Stable lead-leg assignment: lock in lead leg during descent/bottom cycle
        // Prevent frame-to-frame noise or nearly equal knee angles from fluctuating the classification
        if (this.currentLungeLeadSide === null) {
          this.currentLungeLeadSide = isLeftLeading ? 'left' : 'right';
        } else if (Math.abs(leftKneeAngle - rightKneeAngle) >= 12) {
          this.currentLungeLeadSide = isLeftLeading ? 'left' : 'right';
        }
        feedback = `Good ${this.currentLungeLeadSide} lunge depth! Push through your front heel back to standing.`;
      }
    } else if (leadKnee < T.DESCENDING_KNEE_ANGLE) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = 'Returning to standing — extend both knees fully.';
      } else {
        this.transitionWithHysteresis('descending', dtMs);
        if (this.currentLungeLeadSide === null && hasSplitStance) {
          this.currentLungeLeadSide = isLeftLeading ? 'left' : 'right';
        }
        feedback = hasSplitStance
          ? 'Lower your hips until your front knee bends to ~90°.'
          : 'Step further apart into a split lunge stance.';
      }
    }

    return {
      exerciseType: 'Lunges',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Lead Knee',
      primaryMetricValue: `${Math.round(leadKnee)}°`,
      secondaryMetricLabel: 'Trailing Knee',
      secondaryMetricValue: `${Math.round(rearKnee)}°`,
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  private evaluatePlank(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number
  ): ExerciseAnalysisSnapshot {
    const { angle: rawBodyLineAngle } = this.getBestSideLandmarks(
      landmarks,
      [
        POSE_LANDMARK_INDEX.LEFT_SHOULDER,
        POSE_LANDMARK_INDEX.LEFT_HIP,
        POSE_LANDMARK_INDEX.LEFT_ANKLE,
      ],
      [
        POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
        POSE_LANDMARK_INDEX.RIGHT_HIP,
        POSE_LANDMARK_INDEX.RIGHT_ANKLE,
      ]
    );

    const bodyLineAngle = this.smooth(this.smoothedPrimaryAngle, rawBodyLineAngle, dtMs);
    this.smoothedPrimaryAngle = bodyLineAngle;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

    const dx = Math.abs((lShoulder.x + rShoulder.x) / 2 - (lAnkle.x + rAnkle.x) / 2);
    const dy = Math.abs((lShoulder.y + rShoulder.y) / 2 - (lAnkle.y + rAnkle.y) / 2);
    // Ensure person is horizontal/inclined rather than standing upright
    const isHorizontalPosture = dx >= dy * 0.55;

    const T = EXERCISE_THRESHOLDS.PLANK;
    const isBodyAligned =
      bodyLineAngle >= T.MIN_BODY_LINE_ANGLE &&
      bodyLineAngle <= T.MAX_BODY_LINE_ANGLE;
    const isValidPlank = isBodyAligned && isHorizontalPosture;

    const dtSec =
      dtMs !== undefined
        ? Math.min(
            T.MAX_DELTA_SEC,
            Math.max(0, dtMs / 1000)
          )
        : 0;

    let feedback = 'Position your body horizontally in a forearm or high plank.';

    if (isValidPlank) {
      this.postureValidFrames += 1;
      this.holdSeconds += dtSec;
      this.phase = 'holding';
      feedback = 'Valid plank posture maintained — hold timer is accumulating.';
    } else {
      this.phase = 'paused';
      if (!isHorizontalPosture) {
        feedback = 'Timer paused — get into horizontal plank position visible from the side.';
      } else {
        feedback = `Timer paused — align shoulders, hips, and ankles (${Math.round(bodyLineAngle)}° < ${T.MIN_BODY_LINE_ANGLE}°).`;
      }
    }

    return {
      exerciseType: 'Plank',
      phase: this.phase,
      repCount: 0,
      holdSeconds: Number(this.holdSeconds.toFixed(1)),
      isPostureValid: isValidPlank,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Body Alignment',
      primaryMetricValue: `${Math.round(bodyLineAngle)}°`,
      secondaryMetricLabel: 'Valid Hold',
      secondaryMetricValue: `${this.holdSeconds.toFixed(1)}s`,
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  public getFormAccuracyPercent(): number {
    if (this.validPoseFrames === 0) return 0;
    return Math.round((this.postureValidFrames / this.validPoseFrames) * 100);
  }

  /**
   * Computes objective movement cadence & rhythm consistency (0..100) from actual
   * inter-repetition intervals, or plank hold steadiness.
   */
  public getCadenceScore(): number {
    if (this.exerciseType === 'Plank') {
      if (this.validPoseFrames === 0) return 85;
      return Math.max(60, Math.min(100, this.getFormAccuracyPercent()));
    }

    if (this.repTimestampsMs.length < 2) {
      return 85;
    }

    const intervals: number[] = [];
    for (let i = 1; i < this.repTimestampsMs.length; i++) {
      intervals.push(this.repTimestampsMs[i] - this.repTimestampsMs[i - 1]);
    }

    const meanMs =
      intervals.reduce((acc, v) => acc + v, 0) / intervals.length;
    if (meanMs <= 0) return 85;

    const variance =
      intervals.reduce((acc, v) => acc + Math.pow(v - meanMs, 2), 0) /
      intervals.length;
    const stdDevMs = Math.sqrt(variance);
    const cv = stdDevMs / meanMs;

    // Rhythm consistency: CV <= 0.15 -> 100%, higher irregularity reduces score
    const consistencyScore = Math.max(
      55,
      Math.min(100, 100 - Math.max(0, cv - 0.1) * 90)
    );

    // Pacing penalty if rushing too fast (<900ms/rep) or stalling excessively (>6500ms/rep)
    let pacingPenalty = 0;
    if (meanMs < 900) {
      pacingPenalty = Math.min(20, ((900 - meanMs) / 500) * 20);
    } else if (meanMs > 6500) {
      pacingPenalty = Math.min(15, ((meanMs - 6500) / 4000) * 15);
    }

    return Math.round(Math.max(50, Math.min(100, consistencyScore - pacingPenalty)));
  }

  /**
   * Computes final session metrics and an objective preliminary score (0..100)
   * derived strictly from actual completed reps/hold duration and pose form accuracy.
   * Never fabricates a random score.
   */
  public buildSessionSummary(rubric?: ActivityRubric): {
    metrics: ExerciseSessionMetrics;
    preliminaryScore: number;
    completedSummaryText: string;
  } {
    const activeSeconds =
      this.activeSessionMs > 0
        ? Math.round(this.activeSessionMs / 1000)
        : Math.round((Date.now() - this.sessionStartMs) / 1000);
    const totalSessionSeconds = Math.max(1, activeSeconds);

    const avgVisibility =
      this.validPoseFrames > 0
        ? Math.round(this.visibilityAccumulator / this.validPoseFrames)
        : 0;
    const formAccuracyPercent = this.getFormAccuracyPercent();

    const isPlank = this.exerciseType === 'Plank';
    const achievedValue = isPlank
      ? Math.round(this.holdSeconds)
      : this.repCount;
    const completionRatio = Math.min(
      1,
      this.targetCount > 0 ? achievedValue / this.targetCount : 0
    );

    const compWeight = rubric?.completionWeight ?? 70;
    const formWeight = rubric?.formWeight ?? 30;
    const cadenceWeight = rubric?.cadenceWeight ?? 0;
    const minForm = rubric?.minFormThreshold ?? 0;

    // Calculate form component only if minForm is respected
    const effectiveFormAccuracy =
      formAccuracyPercent >= minForm ? formAccuracyPercent : 0;

    const cadenceScore = this.getCadenceScore();
    const rawScore =
      achievedValue === 0
        ? 0
        : Math.round(completionRatio * compWeight) +
          Math.round((effectiveFormAccuracy / 100) * formWeight) +
          Math.round((cadenceScore / 100) * cadenceWeight);
    const preliminaryScore = Math.max(0, Math.min(100, rawScore));

    const completedSummaryText = isPlank
      ? `${this.holdSeconds.toFixed(1)}s valid hold (target ${this.targetCount}s)`
      : `${this.repCount} / ${this.targetCount} repetitions`;

    const primaryMetricSummary =
      this.smoothedPrimaryAngle !== null
        ? this.exerciseType === 'Jumping Jack'
          ? `Peak stance ratio ${this.smoothedPrimaryAngle.toFixed(2)}x`
          : this.exerciseType === 'Lunges'
          ? `Total ${this.repCount} reps (Left: ${this.leftLungeReps}, Right: ${this.rightLungeReps})`
          : `Last joint angle ${Math.round(this.smoothedPrimaryAngle)}°`
        : 'No pose metrics recorded';

    return {
      metrics: {
        source: 'mediapipe_pose_landmarker',
        exerciseType: this.exerciseType,
        targetCount: this.targetCount,
        completedReps: this.repCount,
        validHoldSeconds: Number(this.holdSeconds.toFixed(1)),
        totalSessionSeconds,
        framesProcessed: this.framesProcessed,
        validPoseFrames: this.validPoseFrames,
        avgVisibility,
        formAccuracyPercent,
        cadenceScore,
        primaryMetricSummary,
        leftLungeReps: this.exerciseType === 'Lunges' ? this.leftLungeReps : undefined,
        rightLungeReps: this.exerciseType === 'Lunges' ? this.rightLungeReps : undefined,
      },
      preliminaryScore,
      completedSummaryText,
    };
  }
}

/**
 * CoGrader-style multi-criteria preliminary score calculator.
 * Evaluates completion ratio, posture/form accuracy, cadence/rhythm, and minimum form threshold.
 * Harmonized with `calculateRubricBreakdown` so itemized points always sum to the preliminary score.
 */
export function calculatePreliminaryScore(
  metrics: ExerciseSessionMetrics,
  rubric?: ActivityRubric
): number {
  const compWeight = rubric?.completionWeight ?? 70;
  const formWeight = rubric?.formWeight ?? 30;
  const cadenceWeight = rubric?.cadenceWeight ?? 0;
  const minForm = rubric?.minFormThreshold ?? 60;

  const isPlank = metrics.exerciseType === 'Plank';
  const achieved = isPlank
    ? Math.round(metrics.validHoldSeconds ?? 0)
    : (metrics.completedReps ?? 0);
  if (achieved === 0) return 0;

  // 1. Completion Score (0 to 100)
  const target = Math.max(1, metrics.targetCount || 20);
  const completionPct = Math.round(Math.min(100, (achieved / target) * 100));

  // 2. Form Accuracy Score (0 to 100)
  const formPct = Math.round(
    Math.min(
      100,
      Math.max(
        0,
        metrics.validPoseFrames > 0
          ? metrics.formAccuracyPercent ??
              (metrics.validPoseFrames / Math.max(1, metrics.framesProcessed)) * 100
          : 0
      )
    )
  );

  // 3. Cadence / Tempo Consistency Score (default 85 if unmeasured)
  const cadencePct = Math.round(
    Math.min(100, Math.max(0, metrics.cadenceScore ?? 85))
  );

  // 4. Itemized Weighted Aggregate (Minimum Form Threshold Gate zeroes form points when below threshold)
  const completionEarnedPts = Math.round((completionPct / 100) * compWeight);
  const formEarnedPts =
    formPct < minForm ? 0 : Math.round((formPct / 100) * formWeight);
  const cadenceEarnedPts = Math.round((cadencePct / 100) * cadenceWeight);

  const rawScore = completionEarnedPts + formEarnedPts + cadenceEarnedPts;
  return Math.round(Math.min(100, Math.max(0, rawScore)));
}

/**
 * Computes CoGrader-style itemized point breakdown for teacher review and submission cards.
 */
export function calculateRubricBreakdown(
  metrics: ExerciseSessionMetrics | undefined,
  preliminaryScore: number,
  rubric?: ActivityRubric
): {
  completionEarnedPts: number;
  completionMaxPts: number;
  formEarnedPts: number;
  formMaxPts: number;
  cadenceEarnedPts: number;
  cadenceMaxPts: number;
  completionPct: number;
  formPct: number;
  cadencePct: number;
  belowMinFormThreshold: boolean;
  minFormThreshold: number;
  calculatedTotal: number;
} {
  const completionMaxPts = rubric?.completionWeight ?? 70;
  const formMaxPts = rubric?.formWeight ?? 30;
  const cadenceMaxPts = rubric?.cadenceWeight ?? 0;
  const minFormThreshold = rubric?.minFormThreshold ?? 60;

  if (!metrics) {
    const compEarned = Math.round((preliminaryScore / 100) * completionMaxPts);
    const formEarned = Math.max(0, Math.min(formMaxPts, preliminaryScore - compEarned));
    return {
      completionEarnedPts: compEarned,
      completionMaxPts,
      formEarnedPts: formEarned,
      formMaxPts,
      cadenceEarnedPts: 0,
      cadenceMaxPts,
      completionPct: preliminaryScore,
      formPct: preliminaryScore,
      cadencePct: 85,
      belowMinFormThreshold: false,
      minFormThreshold,
      calculatedTotal: preliminaryScore,
    };
  }

  const isPlank = metrics.exerciseType === 'Plank';
  const achieved = isPlank
    ? Math.round(metrics.validHoldSeconds ?? 0)
    : (metrics.completedReps ?? 0);
  const target = Math.max(1, metrics.targetCount || 20);
  const completionPct = Math.round(Math.min(100, (achieved / target) * 100));
  const formPct = Math.round(
    Math.min(100, Math.max(0, metrics.formAccuracyPercent ?? 0))
  );
  const cadencePct = Math.round(
    Math.min(100, Math.max(0, metrics.cadenceScore ?? 85))
  );
  const belowMinFormThreshold = formPct < minFormThreshold;

  const completionEarnedPts =
    achieved === 0 ? 0 : Math.round((completionPct / 100) * completionMaxPts);
  const formEarnedPts =
    achieved === 0 || belowMinFormThreshold
      ? 0
      : Math.round((formPct / 100) * formMaxPts);
  const cadenceEarnedPts =
    achieved === 0 ? 0 : Math.round((cadencePct / 100) * cadenceMaxPts);

  const calculatedTotal = Math.max(
    0,
    Math.min(100, completionEarnedPts + formEarnedPts + cadenceEarnedPts)
  );

  return {
    completionEarnedPts,
    completionMaxPts,
    formEarnedPts,
    formMaxPts,
    cadenceEarnedPts,
    cadenceMaxPts,
    completionPct,
    formPct,
    cadencePct,
    belowMinFormThreshold,
    minFormThreshold,
    calculatedTotal,
  };
}

/**
 * Parses pasted CoGrader/syllabus rubric text into structured weights & criteria.
 * Example input: "Completion: 60%, Form: 30%, Cadence: 10%, Min Form: 70%"
 */
export function parseRubricText(text: string): {
  completionWeight: number;
  formWeight: number;
  cadenceWeight: number;
  minFormThreshold: number;
  criteria: RubricCriterion[];
} {
  const normalized = text || '';
  const compMatch = normalized.match(
    /(?:completion|reps|repetitions|target|volume)\s*[:=-]?\s*(\d{1,3})\s*%?/i
  );
  const formMatch = normalized.match(
    /(?:form|posture|technique|alignment|accuracy)\s*[:=-]?\s*(\d{1,3})\s*%?/i
  );
  const cadenceMatch = normalized.match(
    /(?:cadence|rhythm|tempo|pacing|speed)\s*[:=-]?\s*(\d{1,3})\s*%?/i
  );
  const minMatch = normalized.match(
    /(?:min(?:\s*form|\s*threshold|\s*accuracy)?|threshold|gate)\s*[:=-]?\s*(\d{1,3})\s*%?/i
  );

  let completionWeight = compMatch ? Math.min(100, Math.max(0, Number(compMatch[1]))) : 70;
  let formWeight = formMatch ? Math.min(100, Math.max(0, Number(formMatch[1]))) : 30;
  let cadenceWeight = cadenceMatch ? Math.min(100, Math.max(0, Number(cadenceMatch[1]))) : 0;
  const minFormThreshold = minMatch
    ? Math.min(95, Math.max(0, Number(minMatch[1])))
    : 60;

  // If only completion was specified and form wasn't, balance to 100%
  if (compMatch && !formMatch && !cadenceMatch) {
    formWeight = Math.max(0, 100 - completionWeight);
  } else if (!compMatch && formMatch && !cadenceMatch) {
    completionWeight = Math.max(0, 100 - formWeight);
  }

  const criteria: RubricCriterion[] = [
    {
      id: 'completion',
      name: 'Repetition / Hold Completion',
      weight: completionWeight,
      description: 'Percentage of target repetitions or plank hold seconds completed.',
    },
    {
      id: 'form',
      name: 'Posture & Joint Alignment',
      weight: formWeight,
      description: `Biomechanical joint angle accuracy (Min threshold: ${minFormThreshold}%).`,
    },
  ];

  if (cadenceWeight > 0) {
    criteria.push({
      id: 'cadence',
      name: 'Cadence & Tempo Consistency',
      weight: cadenceWeight,
      description: 'Steady movement pacing and controlled eccentric/concentric rhythm.',
    });
  }

  return {
    completionWeight,
    formWeight,
    cadenceWeight,
    minFormThreshold,
    criteria,
  };
}

