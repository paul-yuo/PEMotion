/**
 * PEMotion Phase 2 — MediaPipe Pose Landmarker Exercise Assessment Engine
 *
 * Uses MediaPipe Pose Landmarker 33 body landmarks (0..32) to analyze real-time
 * human movement across the 9 PEMotion exercises:
 *   1. Squat
 *   2. Push-up
 *   3. Jumping Jack
 *   4. Lunges
 *   5. Plank
 *   6. Sit-ups
 *   7. High Knees
 *   8. Standing Crunches
 *   9. Wall Sit
 *
 * NOTE: Facial landmarks (0..10) are NOT used for identity recognition or facial analysis.
 * Only body joints (11..32: shoulders, elbows, wrists, hips, knees, ankles) are evaluated.
 */

import { isTimedHoldExercise } from '../types/index.ts';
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

export const BODY_SKELETON_CONNECTIONS: [number, number][] = [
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
  EMA_SMOOTHING_ALPHA: 0.55,
  MIN_PHASE_CONFIRMATION_FRAMES: 2,
  MIN_REP_INTERVAL_MS: 450,

  SQUAT: {
    STANDING_KNEE_ANGLE_MIN: 158,   // Full extension required to arm/complete rep
    DESCENDING_KNEE_ANGLE: 142,     // Entering squat descent
    BOTTOM_KNEE_ANGLE_MAX: 120,     // Calibrated valid squat depth threshold (was 112)
    MIN_TORSO_HIP_ANGLE: 45,        // Guard against excessive forward collapse
  },

  PUSH_UP: {
    UP_ELBOW_ANGLE_MIN: 152,        // Plank extension at top of push-up (side view)
    FRONT_UP_ELBOW_ANGLE_MIN: 145,  // Plank extension at top of push-up (front view)
    DESCENDING_ELBOW_ANGLE: 135,    // Entering push-up descent
    BOTTOM_ELBOW_ANGLE_MAX: 110,    // Calibrated valid chest-down elbow flexion (was 102)
    MIN_BODY_LINE_ANGLE: 145,       // Shoulder-hip-ankle collinearity check
    FRONT_MIN_SHOULDER_WIDTH: 0.10, // Minimum 2D shoulder width to classify front-facing view
    FRONT_MAX_HIP_TO_SHOULDER_RATIO: 1.35, // Max |hipY - shoulderY| / shoulderWidth2D in front plank
    FRONT_MAX_SHOULDER_TILT_RATIO: 0.35,   // Max |lShoulderY - rShoulderY| / shoulderWidth2D
    FRONT_TOP_ARM_DROP_RATIO: 0.70,        // Front-view top plank vertical arm drop ratio
    FRONT_BOTTOM_ARM_DROP_RATIO: 0.42,     // Front-view bottom chest-down vertical arm drop ratio
  },

  JUMPING_JACK: {
    OPEN_ANKLE_RATIO_MIN: 1.15,     // Calibrated ankle spread relative to shoulder width (was 1.28)
    CLOSED_ANKLE_RATIO_MAX: 0.98,   // Feet together relative to shoulder width (closed)
    WRIST_ABOVE_SHOULDER_MARGIN: 0.02, // Wrists must reach at least shoulder level / overhead in top-down Y
  },

  LUNGES: {
    STANDING_KNEE_ANGLE_MIN: 158,   // Both knees extended when standing
    DESCENDING_KNEE_ANGLE: 140,     // Entering lunge descent
    BOTTOM_LEAD_KNEE_MAX: 112,      // Lead knee flexion at bottom of lunge
    BOTTOM_REAR_KNEE_MAX: 132,      // Rear knee flexion confirmation
    MIN_KNEE_SEPARATION: 0.05,      // Normalized separation to distinguish lunge vs squat
    FRONT_MIN_ANKLE_Z_SEPARATION: 0.18, // 3D world-space ankle Z separation (meters) for front-view split stance
    FRONT_MIN_KNEE_Z_SEPARATION: 0.15,  // 3D world-space knee Z separation (meters) for front-view split stance
    FRONT_MIN_ANKLE_Y_STAGGER: 0.04,    // 2D vertical ankle stagger for front-view split stance
    FRONT_MIN_KNEE_Y_STAGGER: 0.05,     // 2D vertical knee stagger for front-view split stance
    FRONT_HIP_KNEE_COMPRESSION_MAX: 0.45, // 2D fallback vertical hip-to-knee / torso ratio at lunge bottom
  },

  PLANK: {
    MIN_BODY_LINE_ANGLE: 152,       // Shoulder-hip-ankle straight line minimum
    MAX_BODY_LINE_ANGLE: 198,       // Guard against extreme hyperextension/pike
    MAX_DELTA_SEC: 0.5,             // Cap single frame time delta to prevent timer jumps
  },

  SIT_UPS: {
    LYING_HIP_ANGLE_MIN: 128,       // Shoulders lowered back toward floor — ready/completed rep position
    CURLING_HIP_ANGLE: 112,         // Entering sit-up ascent
    TOP_HIP_ANGLE_MAX: 80,          // Valid curled-up peak toward knees
    MIN_KNEE_BEND_MAX: 135,         // Form check: knees remain bent during sit-up rather than straight
  },

  HIGH_KNEES: {
    KNEE_LIFT_MARGIN: 0.04,         // Knee reaches hip height: knee.y <= hip.y + 0.04
    KNEE_DOWN_MARGIN: 0.12,         // Both knees lowered back down: knee.y >= hip.y + 0.12
    MIN_KNEE_FLEXION_MAX: 125,      // Lifted knee must actually bend
    MIN_REP_INTERVAL_MS_CARDIO: 350, // Supports rhythmic alternating cardio pace without double-counting
  },

  STANDING_CRUNCHES: {
    CRUNCH_DISTANCE_RATIO_MAX: 0.75, // min(dist(L_Elbow, R_Knee), dist(R_Elbow, L_Knee)) / torsoHeight
    OPEN_DISTANCE_RATIO_MIN: 1.15,   // Returned to upright open stance
    KNEE_LIFT_RATIO_MAX: 0.10,       // Active knee rises toward hip: activeKnee.y <= activeHip.y + 0.10
  },

  WALL_SIT: {
    MIN_KNEE_ANGLE: 72,             // Guard against collapsing too low
    MAX_KNEE_ANGLE: 118,            // Deep enough seated wall-sit position (~90° ideal)
    MIN_TORSO_UPRIGHT_ANGLE: 70,    // Back stays upright against wall (Shoulder-Hip-Knee 70°..125°)
    MAX_TORSO_UPRIGHT_ANGLE: 125,
    MAX_DELTA_SEC: 0.5,             // Cap single frame delta to prevent timer jumps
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
 * Calculates the 3D interior angle (in degrees, 0..180) at vertex B formed by vectors BA and BC
 * using the 3D dot product on MediaPipe worldLandmarks (metric coordinates in meters).
 * Falls back to 2D calculateJointAngle if either segment is degenerate.
 */
export function calculateJointAngle3D(
  a: PoseLandmark,
  b: PoseLandmark,
  c: PoseLandmark
): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const baz = (a.z ?? 0) - (b.z ?? 0);
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const bcz = (c.z ?? 0) - (b.z ?? 0);

  const magBA = Math.sqrt(bax * bax + bay * bay + baz * baz);
  const magBC = Math.sqrt(bcx * bcx + bcy * bcy + bcz * bcz);
  if (magBA < 1e-6 || magBC < 1e-6) {
    return calculateJointAngle(a, b, c);
  }
  const dot = bax * bcx + bay * bcy + baz * bcz;
  const cosAngle = Math.max(-1, Math.min(1, dot / (magBA * magBC)));
  return (Math.acos(cosAngle) * 180.0) / Math.PI;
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
  return isTimedHoldExercise(exerciseType) ? 30 : 15;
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
  private smoothedLeftKnee: number | null = null;
  private smoothedRightKnee: number | null = null;
  private smoothedFrontArmDropRatio: number | null = null;
  private frontPushUpPeakArmDrop: number = 0;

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

  // High Knees & Standing Crunches side tracking
  private activeRaisedSide: 'left' | 'right' | null = null;
  private activeCrunchSide: 'L→R' | 'R→L' | null = null;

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
    this.smoothedLeftKnee = null;
    this.smoothedRightKnee = null;
    this.smoothedFrontArmDropRatio = null;
    this.frontPushUpPeakArmDrop = 0;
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
    this.activeRaisedSide = null;
    this.activeCrunchSide = null;
    this.sessionStartMs = Date.now();
    this.activeSessionMs = 0;
    this.repTimestampsMs = [];
    this.framesProcessed = 0;
    this.validPoseFrames = 0;
    this.postureValidFrames = 0;
    this.visibilityAccumulator = 0;
  }

  private resetRepCycleOnTrackingLoss(): void {
    this.phase = 'out_of_frame';
    this.candidatePhase = null;
    this.candidateFrameCount = 0;
    this.reachedBottomInCurrentCycle = false;
    this.currentLungeLeadSide = null;
    this.activeRaisedSide = null;
    this.activeCrunchSide = null;
    this.smoothedPrimaryAngle = null;
    this.smoothedSecondaryMetric = null;
    this.smoothedLeftKnee = null;
    this.smoothedRightKnee = null;
    this.smoothedFrontArmDropRatio = null;
    this.frontPushUpPeakArmDrop = 0;
  }

  private hasReachedTarget(): boolean {
    return this.repCount >= this.targetCount;
  }

  public getLungeSideCounts(): { left: number; right: number } {
    return { left: this.leftLungeReps, right: this.rightLungeReps };
  }

  private smooth(prev: number | null, next: number, dtMs?: number): number {
    if (prev === null || Number.isNaN(prev)) return next;
    let alpha: number = EXERCISE_THRESHOLDS.EMA_SMOOTHING_ALPHA;
    if (typeof dtMs === 'number' && dtMs > 0) {
      // Time-aware exponential smoothing with responsive tau ~ 60ms:
      // at 20-30 FPS (dt~33-50ms), alpha ~ 0.55-0.57 (smooth yet responsive);
      // at 6-10 FPS (dt~100-160ms), alpha ~ 0.81-0.90 so fast reps never trail.
      const timeAlpha = 1 - Math.exp(-dtMs / 60);
      alpha = Math.max(EXERCISE_THRESHOLDS.EMA_SMOOTHING_ALPHA, Math.min(0.9, timeAlpha));
    }
    return alpha * next + (1 - alpha) * prev;
  }

  private transitionWithHysteresis(nextPhase: MovementPhase, dtMs?: number): boolean {
    if (this.phase === nextPhase) {
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
      return true;
    }

    // At lower frame rates (dtMs >= 80ms, <12.5 FPS), confirm phase transitions in 1 frame
    // so rapid movements never get missed; keep 2-frame confirmation at high FPS (dtMs < 80ms)
    // to reject single-frame glitches in 15-30 FPS live video mode.
    if (
      typeof dtMs === 'number' &&
      dtMs >= 80 &&
      this.phase !== 'calibrating' &&
      this.phase !== 'out_of_frame'
    ) {
      this.phase = nextPhase;
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
      return true;
    }

    // Directional progression protection (high FPS):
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

    // Strict phase confirmation at high FPS: require candidateFrameCount >= MIN_PHASE_CONFIRMATION_FRAMES (>= 2 frames).
    // Single-frame glitches are strictly rejected, preventing false inflection triggers.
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

  private isLandmarkVisibleAndInBounds(
    lm: PoseLandmark | undefined,
    minVis: number = EXERCISE_THRESHOLDS.MIN_LANDMARK_VISIBILITY
  ): boolean {
    if (!lm) return false;
    const v = lm.visibility ?? 0;
    const inBounds = lm.x >= -0.25 && lm.x <= 1.25 && lm.y >= -0.25 && lm.y <= 1.25;
    return v >= minVis && inBounds;
  }

  /**
   * Evaluates whether at least one complete anatomical side (Left or Right chain)
   * or front-facing key joint group is clearly visible and in bounds.
   */
  private checkSideProfileVisibility(
    landmarks: PoseLandmark[]
  ): { passed: boolean; sideVisibilityAvg?: number } {
    const avgChainVis = (indices: number[]): number => {
      if (indices.length === 0) return 0;
      const sum = indices.reduce((acc, idx) => acc + (landmarks[idx]?.visibility ?? 0), 0);
      return Math.round((sum / indices.length) * 100);
    };

    switch (this.exerciseType) {
      case 'Squat': {
        const leftChain = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
        ];
        const rightChain = [
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
        const leftOk = leftChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        const rightOk = rightChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        if (!leftOk && !rightOk) return { passed: false };
        const bestAvg = Math.max(
          leftOk ? avgChainVis(leftChain) : 0,
          rightOk ? avgChainVis(rightChain) : 0
        );
        return { passed: true, sideVisibilityAvg: bestAvg };
      }
      case 'Push-up': {
        const leftUpper = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_ELBOW,
          POSE_LANDMARK_INDEX.LEFT_WRIST,
          POSE_LANDMARK_INDEX.LEFT_HIP,
        ];
        const rightUpper = [
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_ELBOW,
          POSE_LANDMARK_INDEX.RIGHT_WRIST,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
        ];
        const leftLowerOk =
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE]) ||
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE]);
        const rightLowerOk =
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE]) ||
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]);
        const leftOk =
          leftUpper.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx])) &&
          leftLowerOk;
        const rightOk =
          rightUpper.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx])) &&
          rightLowerOk;

        // Front-view push-up: both shoulders, elbows, wrists clearly visible + at least one hip
        const frontUpperChain = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_ELBOW,
          POSE_LANDMARK_INDEX.RIGHT_ELBOW,
          POSE_LANDMARK_INDEX.LEFT_WRIST,
          POSE_LANDMARK_INDEX.RIGHT_WRIST,
        ];
        const frontHipOk =
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.LEFT_HIP], 0.35) ||
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP], 0.35);
        const frontOk =
          frontUpperChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.40)) &&
          frontHipOk;

        if (!leftOk && !rightOk && !frontOk) return { passed: false };
        const leftFull = [
          ...leftUpper,
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE])
            ? POSE_LANDMARK_INDEX.LEFT_KNEE
            : POSE_LANDMARK_INDEX.LEFT_ANKLE,
        ];
        const rightFull = [
          ...rightUpper,
          this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE])
            ? POSE_LANDMARK_INDEX.RIGHT_KNEE
            : POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
        const bestAvg = Math.max(
          leftOk ? avgChainVis(leftFull) : 0,
          rightOk ? avgChainVis(rightFull) : 0,
          frontOk ? avgChainVis(frontUpperChain) : 0
        );
        return { passed: true, sideVisibilityAvg: bestAvg };
      }
      case 'Plank': {
        const leftChain = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_ELBOW,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
        ];
        const rightChain = [
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_ELBOW,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
        const leftOk = leftChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        const rightOk = rightChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        if (!leftOk && !rightOk) return { passed: false };
        const bestAvg = Math.max(
          leftOk ? avgChainVis(leftChain) : 0,
          rightOk ? avgChainVis(rightChain) : 0
        );
        return { passed: true, sideVisibilityAvg: bestAvg };
      }
      case 'Lunges': {
        const leftSide = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
        ];
        const rightSide = [
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
        const leftLeg = [
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
        ];
        const rightLeg = [
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
        const leftNearOk =
          leftSide.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.45)) &&
          rightLeg.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.35));
        const rightNearOk =
          rightSide.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.45)) &&
          leftLeg.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.35));
        // Front-view bilateral lunge visibility: both hips, knees, and ankles visible
        const frontLegs = [...leftLeg, ...rightLeg];
        const frontBilateralOk =
          frontLegs.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.35)) &&
          (this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER], 0.35) ||
            this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER], 0.35));
        if (!leftNearOk && !rightNearOk && !frontBilateralOk) return { passed: false };
        const bestAvg = Math.max(
          leftNearOk ? avgChainVis(leftSide) : 0,
          rightNearOk ? avgChainVis(rightSide) : 0,
          frontBilateralOk ? avgChainVis(frontLegs) : 0
        );
        return { passed: true, sideVisibilityAvg: bestAvg };
      }
      case 'Sit-ups': {
        const leftChain = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
        ];
        const rightChain = [
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
        ];
        const leftOk = leftChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        const rightOk = rightChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        if (!leftOk && !rightOk) return { passed: false };
        const bestAvg = Math.max(
          leftOk ? avgChainVis(leftChain) : 0,
          rightOk ? avgChainVis(rightChain) : 0
        );
        return { passed: true, sideVisibilityAvg: bestAvg };
      }
      case 'High Knees': {
        const bilateralLower = [
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
        ];
        const ok = bilateralLower.every((idx) =>
          this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.40)
        );
        if (!ok) return { passed: false };
        return { passed: true, sideVisibilityAvg: avgChainVis(bilateralLower) };
      }
      case 'Standing Crunches': {
        const bilateralCrunch = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_ELBOW,
          POSE_LANDMARK_INDEX.RIGHT_ELBOW,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
        ];
        const ok = bilateralCrunch.every((idx) =>
          this.isLandmarkVisibleAndInBounds(landmarks[idx], 0.40)
        );
        if (!ok) return { passed: false };
        return { passed: true, sideVisibilityAvg: avgChainVis(bilateralCrunch) };
      }
      case 'Wall Sit': {
        const leftChain = [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.LEFT_ANKLE,
        ];
        const rightChain = [
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_ANKLE,
        ];
        const leftOk = leftChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        const rightOk = rightChain.every((idx) => this.isLandmarkVisibleAndInBounds(landmarks[idx]));
        if (!leftOk && !rightOk) return { passed: false };
        const bestAvg = Math.max(
          leftOk ? avgChainVis(leftChain) : 0,
          rightOk ? avgChainVis(rightChain) : 0
        );
        return { passed: true, sideVisibilityAvg: bestAvg };
      }
      default:
        return { passed: false };
    }
  }

  /**
   * Processes a single frame of 33 MediaPipe Pose landmarks (plus optional 3D worldLandmarks in meters).
   * When landmarks are empty or null, safely reports out-of-frame without incrementing any counter.
   */
  public processFrame(
    landmarks: PoseLandmark[] | null | undefined,
    timestampMs: number = Date.now(),
    worldLandmarks?: PoseLandmark[]
  ): ExerciseAnalysisSnapshot {
    this.framesProcessed += 1;

    if (!landmarks || landmarks.length === 0) {
      this.lastFrameTimestampMs = timestampMs;
      this.resetRepCycleOnTrackingLoss();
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
    const validWorldLandmarks =
      worldLandmarks && worldLandmarks.length >= 29 ? worldLandmarks : undefined;
    let avgVisibility = 0;
    let visibleCount = 0;
    let lowLightVisibleCount = 0;
    let requiredIndices: number[] = [];

    if (hasValidLandmarks) {
      requiredIndices = this.getRequiredIndices();
      let visSum = 0;
      for (const idx of requiredIndices) {
        const lm = landmarks[idx];
        const v = lm?.visibility ?? 0;
        visSum += v;
        if (this.isLandmarkVisibleAndInBounds(lm)) {
          visibleCount += 1;
        }
        if (this.isLandmarkVisibleAndInBounds(lm, 0.15)) {
          lowLightVisibleCount += 1;
        }
      }
      avgVisibility = Math.round((visSum / requiredIndices.length) * 100);
    }

    const sideCheck = hasValidLandmarks
      ? this.checkSideProfileVisibility(landmarks)
      : { passed: false };
    const torsoCoreVisible =
      hasValidLandmarks &&
      (this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER], 0.20) ||
        this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER], 0.20)) &&
      (this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.LEFT_HIP], 0.20) ||
        this.isLandmarkVisibleAndInBounds(landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP], 0.20));
    const hasLowLightFullBody =
      torsoCoreVisible &&
      lowLightVisibleCount >= Math.ceil(requiredIndices.length * 0.625);

    const hasEnoughVisible =
      hasValidLandmarks &&
      (visibleCount >= Math.ceil(requiredIndices.length * 0.65) ||
        sideCheck.passed ||
        hasLowLightFullBody);

    if (
      sideCheck.passed &&
      sideCheck.sideVisibilityAvg !== undefined &&
      sideCheck.sideVisibilityAvg > avgVisibility
    ) {
      avgVisibility = sideCheck.sideVisibilityAvg;
    }

    if (!hasEnoughVisible) {
      this.landmarkLossGraceFrames += 1;
      // 6-frame grace buffer on landmark loss: tolerate momentary indoor lighting/occlusion dips without resetting rep progress
      if (this.landmarkLossGraceFrames <= 6 && this.lastAnalysisSnapshot) {
        return {
          ...this.lastAnalysisSnapshot,
          visibilityScore: avgVisibility,
          feedback: 'Maintaining tracking... stay in view.',
        };
      }

      this.lastFrameTimestampMs = timestampMs;
      this.resetRepCycleOnTrackingLoss();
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

    // Fast-track initial body acquisition: immediately exit 'calibrating' or 'out_of_frame'
    // on the very first frame with visible body landmarks so the user never gets stuck in STANDBY.
    if (this.phase === 'calibrating' || this.phase === 'out_of_frame') {
      this.phase = 'ready';
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
    }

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
        snapshot = this.evaluateSquat(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
      case 'Push-up':
        snapshot = this.evaluatePushUp(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
      case 'Jumping Jack':
        snapshot = this.evaluateJumpingJack(landmarks!, avgVisibility, timestampMs, dtMs);
        break;
      case 'Lunges':
        snapshot = this.evaluateLunges(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
      case 'Plank':
        snapshot = this.evaluatePlank(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
      case 'Sit-ups':
        snapshot = this.evaluateSitUps(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
      case 'High Knees':
        snapshot = this.evaluateHighKnees(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
      case 'Standing Crunches':
        snapshot = this.evaluateStandingCrunches(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs
        );
        break;
      case 'Wall Sit':
        snapshot = this.evaluateWallSit(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
      default:
        snapshot = this.evaluateSquat(
          landmarks!,
          avgVisibility,
          timestampMs,
          dtMs,
          validWorldLandmarks
        );
        break;
    }
    this.lastAnalysisSnapshot = snapshot;
    return snapshot;
  }

  private getRequiredIndices(): number[] {
    switch (this.exerciseType) {
      case 'Squat':
      case 'Lunges':
      case 'Sit-ups':
      case 'High Knees':
      case 'Wall Sit':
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
      case 'Standing Crunches':
        return [
          POSE_LANDMARK_INDEX.LEFT_SHOULDER,
          POSE_LANDMARK_INDEX.RIGHT_SHOULDER,
          POSE_LANDMARK_INDEX.LEFT_ELBOW,
          POSE_LANDMARK_INDEX.RIGHT_ELBOW,
          POSE_LANDMARK_INDEX.LEFT_HIP,
          POSE_LANDMARK_INDEX.RIGHT_HIP,
          POSE_LANDMARK_INDEX.LEFT_KNEE,
          POSE_LANDMARK_INDEX.RIGHT_KNEE,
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
   * Uses 3D worldLandmarks when provided for view-invariant joint angles, falling back to 2D normalized landmarks.
   */
  private getBestSideLandmarks(
    landmarks: PoseLandmark[],
    leftTriplet: [number, number, number],
    rightTriplet: [number, number, number],
    worldLandmarks?: PoseLandmark[]
  ): { angle: number; sideLabel: string } {
    const [lA, lB, lC] = leftTriplet.map((i) => landmarks[i]);
    const [rA, rB, rC] = rightTriplet.map((i) => landmarks[i]);

    const leftVis =
      ((lA.visibility ?? 0) + (lB.visibility ?? 0) + (lC.visibility ?? 0)) / 3;
    const rightVis =
      ((rA.visibility ?? 0) + (rB.visibility ?? 0) + (rC.visibility ?? 0)) / 3;

    const use3D =
      worldLandmarks !== undefined &&
      leftTriplet.every((i) => worldLandmarks[i] !== undefined) &&
      rightTriplet.every((i) => worldLandmarks[i] !== undefined);

    const leftAngle = use3D
      ? calculateJointAngle3D(
          worldLandmarks[leftTriplet[0]],
          worldLandmarks[leftTriplet[1]],
          worldLandmarks[leftTriplet[2]]
        )
      : calculateJointAngle(lA, lB, lC);
    const rightAngle = use3D
      ? calculateJointAngle3D(
          worldLandmarks[rightTriplet[0]],
          worldLandmarks[rightTriplet[1]],
          worldLandmarks[rightTriplet[2]]
        )
      : calculateJointAngle(rA, rB, rC);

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
    dtMs?: number,
    worldLandmarks?: PoseLandmark[]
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
      ],
      worldLandmarks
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
      ],
      worldLandmarks
    );

    const kneeAngle = this.smooth(this.smoothedPrimaryAngle, rawKneeAngle, dtMs);
    const hipAngle = this.smooth(this.smoothedSecondaryMetric, rawHipAngle, dtMs);
    this.smoothedPrimaryAngle = kneeAngle;
    this.smoothedSecondaryMetric = hipAngle;

    const T = EXERCISE_THRESHOLDS.SQUAT;
    const torsoUpright = hipAngle >= T.MIN_TORSO_HIP_ANGLE;
    if (torsoUpright) this.postureValidFrames += 1;

    let feedback = 'Stand upright with feet shoulder-width apart to begin.';

    if (this.hasReachedTarget()) {
      this.reachedBottomInCurrentCycle = false;
      this.phase = 'ready';
      feedback = 'Target reached! Tap Submit to finish.';
    } else if (kneeAngle >= T.STANDING_KNEE_ANGLE_MIN) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `Repetition #${this.repCount} counted! Full squat extension verified.`;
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
    } else {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = `Almost up — lock out your knees (≥${T.STANDING_KNEE_ANGLE_MIN}°) to complete the squat.`;
      } else {
        feedback = `Continue bending your knees below ${T.BOTTOM_KNEE_ANGLE_MAX}° for a full squat.`;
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
    dtMs?: number,
    worldLandmarks?: PoseLandmark[]
  ): ExerciseAnalysisSnapshot {
    const T = EXERCISE_THRESHOLDS.PUSH_UP;
    const hasWorld = worldLandmarks !== undefined && worldLandmarks.length >= 29;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lElbow = landmarks[POSE_LANDMARK_INDEX.LEFT_ELBOW];
    const rElbow = landmarks[POSE_LANDMARK_INDEX.RIGHT_ELBOW];
    const lWrist = landmarks[POSE_LANDMARK_INDEX.LEFT_WRIST];
    const rWrist = landmarks[POSE_LANDMARK_INDEX.RIGHT_WRIST];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
    const lKnee = landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE];
    const rKnee = landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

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
      ],
      worldLandmarks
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
      ],
      worldLandmarks
    );

    // Compute side-profile horizontal span (dx, dy)
    const leftSideVis =
      ((lShoulder.visibility ?? 0) +
        (lHip.visibility ?? 0) +
        Math.max(lKnee?.visibility ?? 0, lAnkle?.visibility ?? 0)) /
      3;
    const rightSideVis =
      ((rShoulder.visibility ?? 0) +
        (rHip.visibility ?? 0) +
        Math.max(rKnee?.visibility ?? 0, rAnkle?.visibility ?? 0)) /
      3;
    const useSingleSide = Math.abs(leftSideVis - rightSideVis) >= 0.15;
    const useLeftSide = leftSideVis >= rightSideVis;

    const midShoulderX = useSingleSide
      ? useLeftSide
        ? lShoulder.x
        : rShoulder.x
      : (lShoulder.x + rShoulder.x) / 2;
    const midShoulderY = useSingleSide
      ? useLeftSide
        ? lShoulder.y
        : rShoulder.y
      : (lShoulder.y + rShoulder.y) / 2;

    let lowerBodyX = useSingleSide
      ? useLeftSide
        ? lHip.x
        : rHip.x
      : (lHip.x + rHip.x) / 2;
    let lowerBodyY = useSingleSide
      ? useLeftSide
        ? lHip.y
        : rHip.y
      : (lHip.y + rHip.y) / 2;

    if (useSingleSide) {
      const sideAnkle = useLeftSide ? lAnkle : rAnkle;
      const sideKnee = useLeftSide ? lKnee : rKnee;
      if (sideAnkle && (sideAnkle.visibility ?? 0) >= 0.35) {
        lowerBodyX = sideAnkle.x;
        lowerBodyY = sideAnkle.y;
      } else if (sideKnee && (sideKnee.visibility ?? 0) >= 0.35) {
        lowerBodyX = sideKnee.x;
        lowerBodyY = sideKnee.y;
      }
    } else if (
      lAnkle &&
      rAnkle &&
      (lAnkle.visibility ?? 0) >= 0.35 &&
      (rAnkle.visibility ?? 0) >= 0.35
    ) {
      lowerBodyX = (lAnkle.x + rAnkle.x) / 2;
      lowerBodyY = (lAnkle.y + rAnkle.y) / 2;
    } else if (
      lKnee &&
      rKnee &&
      (lKnee.visibility ?? 0) >= 0.35 &&
      (rKnee.visibility ?? 0) >= 0.35
    ) {
      lowerBodyX = (lKnee.x + rKnee.x) / 2;
      lowerBodyY = (lKnee.y + rKnee.y) / 2;
    }

    const dx = Math.abs(midShoulderX - lowerBodyX);
    const dy = Math.abs(midShoulderY - lowerBodyY);

    // Detect camera orientation: Front View (facing camera) vs Side/45° View
    const shoulderWidth2D = Math.abs(lShoulder.x - rShoulder.x);
    const bothUpperArmsVisible =
      this.isLandmarkVisibleAndInBounds(lShoulder, 0.35) &&
      this.isLandmarkVisibleAndInBounds(rShoulder, 0.35) &&
      this.isLandmarkVisibleAndInBounds(lElbow, 0.35) &&
      this.isLandmarkVisibleAndInBounds(rElbow, 0.35) &&
      this.isLandmarkVisibleAndInBounds(lWrist, 0.35) &&
      this.isLandmarkVisibleAndInBounds(rWrist, 0.35);

    const isFrontViewOrientation =
      bothUpperArmsVisible &&
      shoulderWidth2D >= T.FRONT_MIN_SHOULDER_WIDTH &&
      shoulderWidth2D >= dx * 0.65;

    // For front view with 3D worldLandmarks, compute bilateral 3D elbow angle directly
    let effectiveRawElbow = rawElbowAngle;
    if (isFrontViewOrientation && hasWorld) {
      const leftElbow3D = calculateJointAngle3D(
        worldLandmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER],
        worldLandmarks[POSE_LANDMARK_INDEX.LEFT_ELBOW],
        worldLandmarks[POSE_LANDMARK_INDEX.LEFT_WRIST]
      );
      const rightElbow3D = calculateJointAngle3D(
        worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER],
        worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_ELBOW],
        worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_WRIST]
      );
      effectiveRawElbow = (leftElbow3D + rightElbow3D) / 2;
    }

    const elbowAngle = this.smooth(this.smoothedPrimaryAngle, effectiveRawElbow, dtMs);
    const bodyLineAngle = this.smooth(this.smoothedSecondaryMetric, rawBodyLineAngle, dtMs);
    this.smoothedPrimaryAngle = elbowAngle;
    this.smoothedSecondaryMetric = bodyLineAngle;

    // =========================================================================
    // FRONT VIEW (Facing the Camera)
    // =========================================================================
    if (isFrontViewOrientation) {
      const meanShoulderY = (lShoulder.y + rShoulder.y) / 2;
      const meanElbowY = (lElbow.y + rElbow.y) / 2;
      const meanWristY = (lWrist.y + rWrist.y) / 2;
      const meanHipY = (lHip.y + rHip.y) / 2;

      const rawArmDropRatio =
        (meanWristY - meanShoulderY) / Math.max(0.08, shoulderWidth2D);
      const armDropRatio = this.smooth(
        this.smoothedFrontArmDropRatio,
        rawArmDropRatio,
        dtMs
      );
      this.smoothedFrontArmDropRatio = armDropRatio;

      // Reject standing upright: verify front-facing push-up/plank stance
      const wristsBelowShoulders = meanWristY > meanShoulderY - 0.02;
      const forearmsWeightBearing = meanWristY >= meanElbowY - 0.04;
      const hipsNearShoulderLine =
        Math.abs(meanHipY - meanShoulderY) <
        shoulderWidth2D * T.FRONT_MAX_HIP_TO_SHOULDER_RATIO;

      let torsoNotVertical3D = true;
      if (hasWorld) {
        const wLS = worldLandmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
        const wRS = worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
        const wLH = worldLandmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
        const wRH = worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
        const wMidShoulderY = (wLS.y + wRS.y) / 2;
        const wMidShoulderX = (wLS.x + wRS.x) / 2;
        const wMidShoulderZ = ((wLS.z ?? 0) + (wRS.z ?? 0)) / 2;
        const wMidHipY = (wLH.y + wRH.y) / 2;
        const wMidHipX = (wLH.x + wRH.x) / 2;
        const wMidHipZ = ((wLH.z ?? 0) + (wRH.z ?? 0)) / 2;
        const wTorsoDY = Math.abs(wMidHipY - wMidShoulderY);
        const wTorsoHoriz = Math.hypot(
          wMidHipX - wMidShoulderX,
          wMidHipZ - wMidShoulderZ
        );
        torsoNotVertical3D = wTorsoHoriz >= wTorsoDY * 0.55 || wTorsoDY < 0.34;
      }

      const kneesVis =
        this.isLandmarkVisibleAndInBounds(lKnee, 0.35) &&
        this.isLandmarkVisibleAndInBounds(rKnee, 0.35);
      const anklesVis =
        this.isLandmarkVisibleAndInBounds(lAnkle, 0.35) &&
        this.isLandmarkVisibleAndInBounds(rAnkle, 0.35);
      const meanKneeY = (lKnee.y + rKnee.y) / 2;
      const meanAnkleY = (lAnkle.y + rAnkle.y) / 2;
      const clearlyStanding2D =
        meanHipY > meanShoulderY + 0.14 &&
        ((kneesVis && meanKneeY > meanHipY + 0.12 && meanWristY < meanKneeY - 0.08) ||
          (anklesVis && meanAnkleY > meanWristY + 0.15));

      const isFrontPlankStance =
        wristsBelowShoulders &&
        forearmsWeightBearing &&
        hipsNearShoulderLine &&
        torsoNotVertical3D &&
        !clearlyStanding2D;

      // Front-view symmetry & alignment
      const shouldersLevel =
        Math.abs(lShoulder.y - rShoulder.y) <=
        shoulderWidth2D * T.FRONT_MAX_SHOULDER_TILT_RATIO;
      const hipsNotSagging2D = meanHipY <= meanWristY + 0.08;
      const hipsNotSagging3D =
        !hasWorld || !kneesVis || bodyLineAngle >= 135;
      const hipsNotSagging = hipsNotSagging2D && hipsNotSagging3D;
      const isFrontAligned = shouldersLevel && hipsNotSagging;
      const isPostureValid = isFrontPlankStance && isFrontAligned;

      if (isPostureValid) this.postureValidFrames += 1;

      if (
        isFrontPlankStance &&
        isFrontAligned &&
        armDropRatio > this.frontPushUpPeakArmDrop &&
        (!hasWorld || elbowAngle >= 138)
      ) {
        this.frontPushUpPeakArmDrop = Math.min(1.8, armDropRatio);
      }

      // Hybrid front-view depth evaluation (3D bilateral elbow angle + vertical armDropRatio)
      const isAtTop = hasWorld
        ? elbowAngle >= T.FRONT_UP_ELBOW_ANGLE_MIN ||
          (armDropRatio >= T.FRONT_TOP_ARM_DROP_RATIO && elbowAngle >= 138)
        : (elbowAngle >= T.FRONT_UP_ELBOW_ANGLE_MIN && armDropRatio >= 0.58) ||
          armDropRatio >= T.FRONT_TOP_ARM_DROP_RATIO;

      const isAtBottom = hasWorld
        ? elbowAngle <= T.BOTTOM_ELBOW_ANGLE_MAX ||
          (armDropRatio <= T.FRONT_BOTTOM_ARM_DROP_RATIO && elbowAngle <= 125) ||
          (this.frontPushUpPeakArmDrop >= 0.65 &&
            armDropRatio <= this.frontPushUpPeakArmDrop * 0.55 &&
            elbowAngle <= 125)
        : elbowAngle <= T.BOTTOM_ELBOW_ANGLE_MAX ||
          armDropRatio <= T.FRONT_BOTTOM_ARM_DROP_RATIO ||
          (this.frontPushUpPeakArmDrop >= 0.65 &&
            armDropRatio <= this.frontPushUpPeakArmDrop * 0.55);

      const isDescendingZone =
        elbowAngle < T.DESCENDING_ELBOW_ANGLE ||
        (this.frontPushUpPeakArmDrop >= 0.65 &&
          armDropRatio < this.frontPushUpPeakArmDrop * 0.78) ||
        (!hasWorld && armDropRatio < 0.60);

      let feedback =
        `Face the camera in high plank position — lower your chest until elbows bend to ≤${T.BOTTOM_ELBOW_ANGLE_MAX}°.`;

      if (this.hasReachedTarget()) {
        this.reachedBottomInCurrentCycle = false;
        this.phase = 'ready';
        feedback = 'Target reached! Tap Submit to finish.';
      } else if (!isFrontPlankStance) {
        this.transitionWithHysteresis('ready', dtMs);
        feedback =
          'Get into a high plank position facing the camera (or horizontally from the side) with hands planted on the floor.';
      } else if (isAtTop) {
        if (
          this.reachedBottomInCurrentCycle &&
          timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
        ) {
          this.repCount = Math.min(this.targetCount, this.repCount + 1);
          this.repTimestampsMs.push(timestampMs);
          this.reachedBottomInCurrentCycle = false;
          this.lastRepTimestampMs = timestampMs;
          this.phase = 'ready';
          feedback = this.hasReachedTarget()
            ? 'Target reached! Tap Submit to finish.'
            : `Push-up #${this.repCount} counted! Full arm extension verified.`;
        } else {
          this.transitionWithHysteresis('ready', dtMs);
          if (!shouldersLevel) {
            feedback = 'Keep both shoulders level before lowering into your push-up.';
          } else if (!hipsNotSagging) {
            feedback = 'Brace your core and lift your hips into a straight high plank.';
          } else {
            feedback = `Face the camera in high plank position — lower your chest until elbows bend to ≤${T.BOTTOM_ELBOW_ANGLE_MAX}°.`;
          }
        }
      } else if (isAtBottom) {
        if (!shouldersLevel) {
          feedback = 'Keep both shoulders even and level as you lower your chest.';
        } else if (!hipsNotSagging) {
          feedback = 'Keep your hips aligned with your shoulders — avoid sagging.';
        } else {
          this.transitionWithHysteresis('bottom', dtMs);
          if (this.phase === 'bottom') {
            this.reachedBottomInCurrentCycle = true;
          }
          feedback = 'Bottom phase reached! Press back up to full elbow extension.';
        }
      } else if (isDescendingZone) {
        if (this.reachedBottomInCurrentCycle) {
          this.transitionWithHysteresis('ascending', dtMs);
          feedback = `Pressing up — extend elbows above ${T.FRONT_UP_ELBOW_ANGLE_MIN}° to complete the rep.`;
        } else {
          this.transitionWithHysteresis('descending', dtMs);
          feedback = 'Lowering — bring your chest closer to your hands.';
        }
      } else {
        if (this.reachedBottomInCurrentCycle) {
          this.transitionWithHysteresis('ascending', dtMs);
          feedback = `Almost up — extend elbows fully (≥${T.FRONT_UP_ELBOW_ANGLE_MIN}°) to finish the push-up.`;
        } else {
          feedback = `Lower your chest until elbows bend to ≤${T.BOTTOM_ELBOW_ANGLE_MAX}°.`;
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
        secondaryMetricLabel: 'Chest Drop',
        secondaryMetricValue: `${Math.max(0, armDropRatio).toFixed(2)}x`,
        feedback,
        formAccuracyPercent: this.getFormAccuracyPercent(),
      };
    }

    // =========================================================================
    // SIDE / 45° VIEW (Sagittal Compatibility)
    // =========================================================================
    const isHorizontalPosture = dx >= dy * 0.30;
    const isAligned = bodyLineAngle >= T.MIN_BODY_LINE_ANGLE;
    const isPostureValid = isAligned && isHorizontalPosture;
    if (isPostureValid) this.postureValidFrames += 1;

    let feedback =
      `Face the camera in high plank position — lower your chest until elbows bend to ≤${T.BOTTOM_ELBOW_ANGLE_MAX}°.`;

    if (this.hasReachedTarget()) {
      this.reachedBottomInCurrentCycle = false;
      this.phase = 'ready';
      feedback = 'Target reached! Tap Submit to finish.';
    } else if (!isHorizontalPosture) {
      this.transitionWithHysteresis('ready', dtMs);
      feedback =
        'Get into a high plank facing the camera or position phone to view your body from the side horizontally.';
    } else if (elbowAngle >= T.UP_ELBOW_ANGLE_MIN) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `Push-up #${this.repCount} counted! Full arm extension verified.`;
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
    } else {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = `Almost up — extend elbows fully (≥${T.UP_ELBOW_ANGLE_MIN}°) to finish the push-up.`;
      } else {
        feedback = `Lower your chest until elbows bend to ≤${T.BOTTOM_ELBOW_ANGLE_MAX}°.`;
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

    const T = EXERCISE_THRESHOLDS.JUMPING_JACK;
    const meanShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const meanHipY = (lHip.y + rHip.y) / 2;
    const meanWristY = (lWrist.y + rWrist.y) / 2;
    const handsOverhead = meanWristY <= meanShoulderY + T.WRIST_ABOVE_SHOULDER_MARGIN;
    const handsDown = meanWristY >= meanShoulderY + 0.06;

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

    if (this.hasReachedTarget()) {
      this.reachedBottomInCurrentCycle = false;
      this.phase = 'ready';
      feedback = 'Target reached! Tap Submit to finish.';
    } else if (isOpenPosition) {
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
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `Jumping Jack #${this.repCount} counted! Great rhythm.`;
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
    dtMs?: number,
    worldLandmarks?: PoseLandmark[]
  ): ExerciseAnalysisSnapshot {
    const hasWorld = worldLandmarks !== undefined && worldLandmarks.length >= 29;

    const rawLeftKneeAngle = hasWorld
      ? calculateJointAngle3D(
          worldLandmarks[POSE_LANDMARK_INDEX.LEFT_HIP],
          worldLandmarks[POSE_LANDMARK_INDEX.LEFT_KNEE],
          worldLandmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE]
        )
      : calculateJointAngle(
          landmarks[POSE_LANDMARK_INDEX.LEFT_HIP],
          landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE],
          landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE]
        );
    const rawRightKneeAngle = hasWorld
      ? calculateJointAngle3D(
          worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_HIP],
          worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE],
          worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]
        )
      : calculateJointAngle(
          landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP],
          landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE],
          landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]
        );

    const leftKneeAngle = this.smooth(this.smoothedLeftKnee, rawLeftKneeAngle, dtMs);
    const rightKneeAngle = this.smooth(this.smoothedRightKnee, rawRightKneeAngle, dtMs);
    this.smoothedLeftKnee = leftKneeAngle;
    this.smoothedRightKnee = rightKneeAngle;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
    const lKnee = landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE];
    const rKnee = landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

    const T = EXERCISE_THRESHOLDS.LUNGES;

    // 1. 3D Z-depth split stance (front view with MediaPipe worldLandmarks)
    const ankleZSep = hasWorld
      ? Math.abs(
          (worldLandmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE].z ?? 0) -
            (worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE].z ?? 0)
        )
      : 0;
    const kneeZSep = hasWorld
      ? Math.abs(
          (worldLandmarks[POSE_LANDMARK_INDEX.LEFT_KNEE].z ?? 0) -
            (worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE].z ?? 0)
        )
      : 0;
    const hasWorldZSplit =
      ankleZSep >= T.FRONT_MIN_ANKLE_Z_SEPARATION ||
      kneeZSep >= T.FRONT_MIN_KNEE_Z_SEPARATION;

    // 2. 2D vertical knee/ankle stagger combined with hip drop (front view 2D fallback)
    const meanShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const meanHipY = (lHip.y + rHip.y) / 2;
    const torsoHeight = Math.max(0.08, Math.abs(meanHipY - meanShoulderY));
    const leftHipToKneeY = Math.abs(lHip.y - lKnee.y);
    const rightHipToKneeY = Math.abs(rHip.y - rKnee.y);
    const minHipToKneeRatio = Math.min(leftHipToKneeY, rightHipToKneeY) / torsoHeight;

    const ankleYStagger = Math.abs(lAnkle.y - rAnkle.y);
    const kneeYStagger = Math.abs(lKnee.y - rKnee.y);
    const hasVerticalStagger =
      ankleYStagger >= T.FRONT_MIN_ANKLE_Y_STAGGER ||
      kneeYStagger >= T.FRONT_MIN_KNEE_Y_STAGGER;
    const hasHipDrop =
      minHipToKneeRatio <= 0.65 ||
      Math.min(leftKneeAngle, rightKneeAngle) < T.DESCENDING_KNEE_ANGLE;
    const hasFront2DSplit = hasVerticalStagger && hasHipDrop;

    // Front-view 2D-only lunge bottom fallback (when worldLandmarks are unavailable)
    const isFront2DBottom =
      !hasWorld &&
      hasVerticalStagger &&
      minHipToKneeRatio <= T.FRONT_HIP_KNEE_COMPRESSION_MAX;

    // 3. Classic 2D ankle separation (side / 45° view)
    const ankleSeparation = calculateDistance2D(lAnkle, rAnkle);
    const hasSplitStance =
      hasWorldZSplit || hasFront2DSplit || ankleSeparation >= T.MIN_KNEE_SEPARATION;

    // Determine lead leg accurately in both front view (Z-closer / lower in Y) and side view (deeper bend)
    let detectedLeadSide: 'left' | 'right';
    if (hasWorld && ankleZSep >= 0.12) {
      detectedLeadSide =
        (worldLandmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE].z ?? 0) <
        (worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE].z ?? 0)
          ? 'left'
          : 'right';
    } else if (hasWorld && kneeZSep >= 0.10) {
      detectedLeadSide =
        (worldLandmarks[POSE_LANDMARK_INDEX.LEFT_KNEE].z ?? 0) <
        (worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE].z ?? 0)
          ? 'left'
          : 'right';
    } else if (Math.abs(leftKneeAngle - rightKneeAngle) >= 8) {
      detectedLeadSide = leftKneeAngle <= rightKneeAngle ? 'left' : 'right';
    } else if (
      Math.abs(lAnkle.x - rAnkle.x) < 0.22 &&
      ankleYStagger >= T.FRONT_MIN_ANKLE_Y_STAGGER
    ) {
      detectedLeadSide = lAnkle.y > rAnkle.y ? 'left' : 'right';
    } else if (
      Math.abs(lAnkle.x - rAnkle.x) < 0.22 &&
      kneeYStagger >= T.FRONT_MIN_KNEE_Y_STAGGER
    ) {
      detectedLeadSide = leftHipToKneeY < rightHipToKneeY ? 'left' : 'right';
    } else {
      detectedLeadSide = leftKneeAngle <= rightKneeAngle ? 'left' : 'right';
    }

    const isLeftLeading = detectedLeadSide === 'left';
    const leadKnee = isLeftLeading ? leftKneeAngle : rightKneeAngle;
    const rearKnee = isLeftLeading ? rightKneeAngle : leftKneeAngle;

    this.smoothedPrimaryAngle = leadKnee;
    this.smoothedSecondaryMetric = rearKnee;

    const isRearKneeBent = rearKnee <= T.BOTTOM_REAR_KNEE_MAX;
    const isStandingUpright =
      !isFront2DBottom &&
      leadKnee >= T.STANDING_KNEE_ANGLE_MIN &&
      rearKnee >= T.STANDING_KNEE_ANGLE_MIN;
    const isBottomCandidate =
      (leadKnee <= T.BOTTOM_LEAD_KNEE_MAX && hasSplitStance) || isFront2DBottom;
    const isPostureValid =
      isStandingUpright ||
      isFront2DBottom ||
      (hasSplitStance && (leadKnee > T.BOTTOM_LEAD_KNEE_MAX || isRearKneeBent));

    if (isPostureValid) {
      this.postureValidFrames += 1;
    }

    let feedback = 'Face the camera, step one foot forward, and lower your hips into a lunge.';

    if (this.hasReachedTarget()) {
      this.reachedBottomInCurrentCycle = false;
      this.currentLungeLeadSide = null;
      this.phase = 'ready';
      feedback = 'Target reached! Tap Submit to finish.';
    } else if (isStandingUpright) {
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
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        const sideLabel = this.currentLungeLeadSide
          ? `${this.currentLungeLeadSide.toUpperCase()} leg`
          : 'Lunge';
        this.reachedBottomInCurrentCycle = false;
        this.currentLungeLeadSide = null;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `Lunge #${this.repCount} counted (${sideLabel})! Returned to full standing stance.`;
      } else {
        this.transitionWithHysteresis('ready', dtMs);
        feedback =
          'Face the camera, step one foot forward, and lower your hips into a lunge.';
      }
    } else if (isBottomCandidate) {
      if (!isFront2DBottom && !isRearKneeBent) {
        feedback = `Bend your trailing knee toward the floor (${Math.round(rearKnee)}° > ${T.BOTTOM_REAR_KNEE_MAX}°).`;
      } else {
        this.transitionWithHysteresis('bottom', dtMs);
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
        }
        // Stable lead-leg assignment: lock in lead leg during descent/bottom cycle
        // Prevent frame-to-frame noise or nearly equal knee angles from fluctuating the classification
        if (this.currentLungeLeadSide === null) {
          this.currentLungeLeadSide = detectedLeadSide;
        } else if (
          hasWorldZSplit ||
          Math.abs(leftKneeAngle - rightKneeAngle) >= 12
        ) {
          this.currentLungeLeadSide = detectedLeadSide;
        }
        feedback = `Good ${this.currentLungeLeadSide} lunge depth! Push through your front heel back to standing.`;
      }
    } else if (leadKnee < T.DESCENDING_KNEE_ANGLE || hasFront2DSplit) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = 'Returning to standing — extend both knees fully.';
      } else {
        this.transitionWithHysteresis('descending', dtMs);
        if (this.currentLungeLeadSide === null && hasSplitStance) {
          this.currentLungeLeadSide = detectedLeadSide;
        }
        feedback = hasSplitStance
          ? 'Lower your hips until your front knee bends to ~90°.'
          : 'Step further apart into a split lunge stance.';
      }
    } else {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = `Almost there — straighten both knees fully (≥${T.STANDING_KNEE_ANGLE_MIN}°) to finish the lunge.`;
      } else {
        feedback = hasSplitStance
          ? `Bend your front knee deeper (≤${T.BOTTOM_LEAD_KNEE_MAX}°) and lower your back knee.`
          : 'Face the camera, step one foot forward, and lower your hips into a lunge.';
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
    dtMs?: number,
    worldLandmarks?: PoseLandmark[]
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
      ],
      worldLandmarks
    );

    const bodyLineAngle = this.smooth(this.smoothedPrimaryAngle, rawBodyLineAngle, dtMs);
    this.smoothedPrimaryAngle = bodyLineAngle;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

    const leftSideVis =
      ((lShoulder.visibility ?? 0) + (lHip.visibility ?? 0) + (lAnkle.visibility ?? 0)) / 3;
    const rightSideVis =
      ((rShoulder.visibility ?? 0) + (rHip.visibility ?? 0) + (rAnkle.visibility ?? 0)) / 3;
    const useSingleSide = Math.abs(leftSideVis - rightSideVis) >= 0.15;
    const useLeftSide = leftSideVis >= rightSideVis;

    const shoulderX = useSingleSide
      ? useLeftSide
        ? lShoulder.x
        : rShoulder.x
      : (lShoulder.x + rShoulder.x) / 2;
    const shoulderY = useSingleSide
      ? useLeftSide
        ? lShoulder.y
        : rShoulder.y
      : (lShoulder.y + rShoulder.y) / 2;
    const hipY = useSingleSide
      ? useLeftSide
        ? lHip.y
        : rHip.y
      : (lHip.y + rHip.y) / 2;
    const ankleX = useSingleSide
      ? useLeftSide
        ? lAnkle.x
        : rAnkle.x
      : (lAnkle.x + rAnkle.x) / 2;
    const ankleY = useSingleSide
      ? useLeftSide
        ? lAnkle.y
        : rAnkle.y
      : (lAnkle.y + rAnkle.y) / 2;

    const dx = Math.abs(shoulderX - ankleX);
    const dy = Math.abs(shoulderY - ankleY);
    // Ensure person is horizontal/inclined rather than standing upright
    const isHorizontalPosture = dx >= dy * 0.55;

    const midLineY = (shoulderY + ankleY) / 2;
    const isHipPiked = hipY < midLineY - 0.04;
    const isHipSagging = hipY > midLineY + 0.04;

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
      } else if (isHipPiked) {
        feedback = 'Timer paused — lower your hips into a straight line with shoulders and ankles.';
      } else if (isHipSagging) {
        feedback = 'Timer paused — lift your core and hips to align with shoulders and ankles.';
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

  private evaluateSitUps(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number,
    worldLandmarks?: PoseLandmark[]
  ): ExerciseAnalysisSnapshot {
    const { angle: rawTorsoAngle } = this.getBestSideLandmarks(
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
      ],
      worldLandmarks
    );

    const { angle: rawKneeBend } = this.getBestSideLandmarks(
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
      ],
      worldLandmarks
    );

    const torsoAngle = this.smooth(this.smoothedPrimaryAngle, rawTorsoAngle, dtMs);
    const kneeBend = this.smooth(this.smoothedSecondaryMetric, rawKneeBend, dtMs);
    this.smoothedPrimaryAngle = torsoAngle;
    this.smoothedSecondaryMetric = kneeBend;

    const T = EXERCISE_THRESHOLDS.SIT_UPS;
    const anklesVisible =
      (landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE]?.visibility ?? 0) >= 0.30 ||
      (landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]?.visibility ?? 0) >= 0.30;
    const kneesBent = !anklesVisible || kneeBend <= T.MIN_KNEE_BEND_MAX;

    if (kneesBent) {
      this.postureValidFrames += 1;
    }

    let feedback = 'Lie on your back from the side with knees bent — curl torso up toward knees.';

    if (this.hasReachedTarget()) {
      this.reachedBottomInCurrentCycle = false;
      this.phase = 'ready';
      feedback = 'Target reached! Tap Submit to finish.';
    } else if (torsoAngle >= T.LYING_HIP_ANGLE_MIN) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `Sit-up #${this.repCount} counted! Full curl and return verified.`;
      } else {
        const wasDescending = this.phase === 'descending';
        this.transitionWithHysteresis('ready', dtMs);
        if (!kneesBent) {
          feedback = `Bend your knees (≤${T.MIN_KNEE_BEND_MAX}°) with feet flat on the floor before curling up.`;
        } else if (wasDescending) {
          feedback = `Incomplete sit-up — curl torso closer to your knees (≤${T.TOP_HIP_ANGLE_MAX}°).`;
        } else {
          feedback = `Lying ready — curl your shoulders up toward your knees (≤${T.TOP_HIP_ANGLE_MAX}°).`;
        }
      }
    } else if (torsoAngle <= T.TOP_HIP_ANGLE_MAX) {
      if (!kneesBent) {
        feedback = `Keep your knees bent (≤${T.MIN_KNEE_BEND_MAX}°) rather than straightening your legs.`;
      } else {
        this.transitionWithHysteresis('bottom', dtMs);
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
        }
        feedback = 'Peak sit-up reached! Lower your shoulders back toward the floor.';
      }
    } else if (torsoAngle < T.CURLING_HIP_ANGLE) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = `Lowering back — open torso past ${T.LYING_HIP_ANGLE_MIN}° to complete the sit-up.`;
      } else {
        this.transitionWithHysteresis('descending', dtMs);
        feedback = `Curling up — bring chest closer to knees (≤${T.TOP_HIP_ANGLE_MAX}°).`;
      }
    } else {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = `Almost down — lower shoulders back past ${T.LYING_HIP_ANGLE_MIN}° to finish the rep.`;
      } else {
        feedback = `Continue curling up until your torso angle reaches ≤${T.TOP_HIP_ANGLE_MAX}°.`;
      }
    }

    return {
      exerciseType: 'Sit-ups',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid: kneesBent,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Torso Angle',
      primaryMetricValue: `${Math.round(torsoAngle)}°`,
      secondaryMetricLabel: 'Knee Bend',
      secondaryMetricValue: `${Math.round(kneeBend)}°`,
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  private evaluateHighKnees(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number,
    worldLandmarks?: PoseLandmark[]
  ): ExerciseAnalysisSnapshot {
    const T = EXERCISE_THRESHOLDS.HIGH_KNEES;
    const hasWorld = worldLandmarks !== undefined && worldLandmarks.length >= 29;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
    const lKnee = landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE];
    const rKnee = landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

    const meanShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const meanHipY = (lHip.y + rHip.y) / 2;
    const isUpright = meanShoulderY < meanHipY - 0.08;

    const rawLeftDelta = lKnee.y - lHip.y;
    const rawRightDelta = rKnee.y - rHip.y;
    const leftLiftDelta = this.smooth(this.smoothedLeftKnee, rawLeftDelta, dtMs);
    const rightLiftDelta = this.smooth(this.smoothedRightKnee, rawRightDelta, dtMs);
    this.smoothedLeftKnee = leftLiftDelta;
    this.smoothedRightKnee = rightLiftDelta;

    const minLiftDelta = Math.min(leftLiftDelta, rightLiftDelta);
    this.smoothedPrimaryAngle = minLiftDelta;

    const leftKneeAngle = hasWorld
      ? calculateJointAngle3D(
          worldLandmarks[POSE_LANDMARK_INDEX.LEFT_HIP],
          worldLandmarks[POSE_LANDMARK_INDEX.LEFT_KNEE],
          worldLandmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE]
        )
      : calculateJointAngle(lHip, lKnee, lAnkle);
    const rightKneeAngle = hasWorld
      ? calculateJointAngle3D(
          worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_HIP],
          worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE],
          worldLandmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]
        )
      : calculateJointAngle(rHip, rKnee, rAnkle);

    // Check knee flexion: in 3D verify angle <= 125°; in 2D front view also accept foreshortened
    // bent knee when shin hangs below the raised knee (ankle.y > knee.y + 0.05)
    const leftFlexed = hasWorld
      ? leftKneeAngle <= T.MIN_KNEE_FLEXION_MAX
      : leftKneeAngle <= T.MIN_KNEE_FLEXION_MAX ||
        (leftLiftDelta <= T.KNEE_LIFT_MARGIN && lAnkle.y >= lKnee.y + 0.05);
    const rightFlexed = hasWorld
      ? rightKneeAngle <= T.MIN_KNEE_FLEXION_MAX
      : rightKneeAngle <= T.MIN_KNEE_FLEXION_MAX ||
        (rightLiftDelta <= T.KNEE_LIFT_MARGIN && rAnkle.y >= rKnee.y + 0.05);

    const leftRaised = leftLiftDelta <= T.KNEE_LIFT_MARGIN && leftFlexed;
    const rightRaised = rightLiftDelta <= T.KNEE_LIFT_MARGIN && rightFlexed;
    const leftLowered = leftLiftDelta >= T.KNEE_DOWN_MARGIN;
    const rightLowered = rightLiftDelta >= T.KNEE_DOWN_MARGIN;
    const bothLowered = leftLowered && rightLowered;

    const raisedSide: 'left' | 'right' | null =
      leftRaised && (!rightRaised || leftLiftDelta <= rightLiftDelta)
        ? 'left'
        : rightRaised
        ? 'right'
        : null;

    const isPostureValid = isUpright;
    if (isPostureValid) {
      this.postureValidFrames += 1;
    }

    let feedback = 'Stand tall facing the camera — drive alternating knees up to hip height.';

    if (this.hasReachedTarget()) {
      this.activeRaisedSide = null;
      this.reachedBottomInCurrentCycle = false;
      this.phase = 'ready';
      feedback = 'Target reached! Tap Submit to finish.';
    } else if (!isUpright) {
      this.transitionWithHysteresis('ready', dtMs);
      feedback = 'Stand upright facing the camera before driving your knees high.';
    } else if (raisedSide !== null) {
      // Opposite knee lifted cleanly before previous foot fully settled: credit previous lift and arm new side
      if (
        this.activeRaisedSide !== null &&
        this.activeRaisedSide !== raisedSide &&
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= T.MIN_REP_INTERVAL_MS_CARDIO
      ) {
        const prevSide = this.activeRaisedSide;
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        this.lastRepTimestampMs = timestampMs;
        this.activeRaisedSide = raisedSide;
        this.phase = 'open';
        this.reachedBottomInCurrentCycle = true;
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `High Knee #${this.repCount} counted (${prevSide.toUpperCase()})!`;
      } else {
        this.transitionWithHysteresis('open', dtMs);
        if (this.phase === 'open') {
          this.reachedBottomInCurrentCycle = true;
          this.activeRaisedSide = raisedSide;
        }
        feedback = `${raisedSide === 'left' ? 'Left' : 'Right'} knee high! Lower foot and drive the opposite knee up.`;
      }
    } else if (
      bothLowered ||
      (this.activeRaisedSide === 'left' && leftLowered) ||
      (this.activeRaisedSide === 'right' && rightLowered)
    ) {
      if (
        this.reachedBottomInCurrentCycle &&
        this.activeRaisedSide !== null &&
        timestampMs - this.lastRepTimestampMs >= T.MIN_REP_INTERVAL_MS_CARDIO
      ) {
        const completedSide = this.activeRaisedSide;
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        this.lastRepTimestampMs = timestampMs;
        this.reachedBottomInCurrentCycle = false;
        this.activeRaisedSide = null;
        this.phase = 'ready';
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `High Knee #${this.repCount} counted (${completedSide.toUpperCase()})!`;
      } else {
        this.transitionWithHysteresis('ready', dtMs);
        feedback = 'Face the camera and drive alternating knees up to hip height.';
      }
    } else {
      feedback = 'Lift your knee higher — bring it all the way up to hip height.';
    }

    const kneeHeightLabel =
      minLiftDelta <= T.KNEE_LIFT_MARGIN
        ? 'High'
        : minLiftDelta < T.KNEE_DOWN_MARGIN
        ? 'Mid'
        : 'Low';
    const activeLegLabel =
      this.activeRaisedSide === 'left'
        ? 'Left'
        : this.activeRaisedSide === 'right'
        ? 'Right'
        : raisedSide === 'left'
        ? 'Left'
        : raisedSide === 'right'
        ? 'Right'
        : 'Ready';

    return {
      exerciseType: 'High Knees',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Knee Height',
      primaryMetricValue: kneeHeightLabel,
      secondaryMetricLabel: 'Active Leg',
      secondaryMetricValue: activeLegLabel,
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  private evaluateStandingCrunches(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    timestampMs: number,
    dtMs?: number
  ): ExerciseAnalysisSnapshot {
    const T = EXERCISE_THRESHOLDS.STANDING_CRUNCHES;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lElbow = landmarks[POSE_LANDMARK_INDEX.LEFT_ELBOW];
    const rElbow = landmarks[POSE_LANDMARK_INDEX.RIGHT_ELBOW];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];
    const lKnee = landmarks[POSE_LANDMARK_INDEX.LEFT_KNEE];
    const rKnee = landmarks[POSE_LANDMARK_INDEX.RIGHT_KNEE];

    const meanShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const meanHipY = (lHip.y + rHip.y) / 2;
    const torsoHeight = Math.max(0.12, Math.abs(meanHipY - meanShoulderY));
    const isUpright = meanShoulderY < meanHipY - 0.08;

    const leftToRight = calculateDistance2D(lElbow, rKnee) / torsoHeight;
    const rightToLeft = calculateDistance2D(rElbow, lKnee) / torsoHeight;
    const isLeftToRight = leftToRight <= rightToLeft;
    const rawMinRatio = Math.min(leftToRight, rightToLeft);

    const crunchRatio = this.smooth(this.smoothedPrimaryAngle, rawMinRatio, dtMs);
    this.smoothedPrimaryAngle = crunchRatio;

    const activeKnee = isLeftToRight ? rKnee : lKnee;
    const activeHip = isLeftToRight ? rHip : lHip;
    const isActiveKneeLifted = activeKnee.y <= activeHip.y + T.KNEE_LIFT_RATIO_MAX;

    const isArmOnlyCrunch =
      crunchRatio <= T.CRUNCH_DISTANCE_RATIO_MAX && !isActiveKneeLifted;
    const isPostureValid = isUpright && !isArmOnlyCrunch;
    if (isPostureValid) {
      this.postureValidFrames += 1;
    }

    const detectedSide: 'L→R' | 'R→L' = isLeftToRight ? 'L→R' : 'R→L';
    let feedback = 'Stand facing the camera — bring opposite elbow and knee together across your core.';

    if (this.hasReachedTarget()) {
      this.reachedBottomInCurrentCycle = false;
      this.activeCrunchSide = null;
      this.phase = 'ready';
      feedback = 'Target reached! Tap Submit to finish.';
    } else if (!isUpright) {
      this.transitionWithHysteresis('ready', dtMs);
      feedback = 'Stand upright facing the camera to perform standing crunches.';
    } else if (crunchRatio >= T.OPEN_DISTANCE_RATIO_MIN) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        const sideLabel = this.activeCrunchSide || detectedSide;
        this.repCount = Math.min(this.targetCount, this.repCount + 1);
        this.repTimestampsMs.push(timestampMs);
        this.reachedBottomInCurrentCycle = false;
        this.activeCrunchSide = null;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = this.hasReachedTarget()
          ? 'Target reached! Tap Submit to finish.'
          : `Standing Crunch #${this.repCount} counted (${sideLabel})!`;
      } else {
        this.transitionWithHysteresis('ready', dtMs);
        feedback = 'Open stance ready — crunch opposite elbow toward your lifted knee.';
      }
    } else if (crunchRatio <= T.CRUNCH_DISTANCE_RATIO_MAX) {
      if (!isActiveKneeLifted) {
        feedback = 'Lift your knee up toward your hip as you crunch — do not bend with arms only.';
      } else {
        this.transitionWithHysteresis('bottom', dtMs);
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
          this.activeCrunchSide = detectedSide;
        }
        feedback = `Good ${isLeftToRight ? 'Left-to-Right' : 'Right-to-Left'} crunch! Return to upright open stance.`;
      }
    } else {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending', dtMs);
        feedback = 'Returning to open stance — lower foot and stand tall to finish the rep.';
      } else {
        this.transitionWithHysteresis('descending', dtMs);
        feedback = 'Drive your opposite knee higher to meet your elbow across your core.';
      }
    }

    return {
      exerciseType: 'Standing Crunches',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Crunch Gap',
      primaryMetricValue: `${crunchRatio.toFixed(2)}x`,
      secondaryMetricLabel: 'Side',
      secondaryMetricValue:
        this.activeCrunchSide ??
        (crunchRatio < T.OPEN_DISTANCE_RATIO_MIN ? detectedSide : 'Ready'),
      feedback,
      formAccuracyPercent: this.getFormAccuracyPercent(),
    };
  }

  private evaluateWallSit(
    landmarks: PoseLandmark[],
    avgVisibility: number,
    _timestampMs: number,
    dtMs?: number,
    worldLandmarks?: PoseLandmark[]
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
      ],
      worldLandmarks
    );

    const { angle: rawTorsoAngle } = this.getBestSideLandmarks(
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
      ],
      worldLandmarks
    );

    const kneeAngle = this.smooth(this.smoothedPrimaryAngle, rawKneeAngle, dtMs);
    const torsoAngle = this.smooth(this.smoothedSecondaryMetric, rawTorsoAngle, dtMs);
    this.smoothedPrimaryAngle = kneeAngle;
    this.smoothedSecondaryMetric = torsoAngle;

    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lHip = landmarks[POSE_LANDMARK_INDEX.LEFT_HIP];
    const rHip = landmarks[POSE_LANDMARK_INDEX.RIGHT_HIP];

    const leftVis = ((lShoulder.visibility ?? 0) + (lHip.visibility ?? 0)) / 2;
    const rightVis = ((rShoulder.visibility ?? 0) + (rHip.visibility ?? 0)) / 2;
    const useSingleSide = Math.abs(leftVis - rightVis) >= 0.15;
    const useLeftSide = leftVis >= rightVis;

    const shoulderY = useSingleSide
      ? useLeftSide
        ? lShoulder.y
        : rShoulder.y
      : (lShoulder.y + rShoulder.y) / 2;
    const hipY = useSingleSide
      ? useLeftSide
        ? lHip.y
        : rHip.y
      : (lHip.y + rHip.y) / 2;

    const T = EXERCISE_THRESHOLDS.WALL_SIT;
    const isKneeInRange =
      kneeAngle >= T.MIN_KNEE_ANGLE && kneeAngle <= T.MAX_KNEE_ANGLE;
    const isTorsoUpright =
      torsoAngle >= T.MIN_TORSO_UPRIGHT_ANGLE &&
      torsoAngle <= T.MAX_TORSO_UPRIGHT_ANGLE &&
      shoulderY < hipY - 0.08;
    const isWallSitValid = isKneeInRange && isTorsoUpright;

    const dtSec =
      dtMs !== undefined
        ? Math.min(T.MAX_DELTA_SEC, Math.max(0, dtMs / 1000))
        : 0;

    let feedback = 'Position back flat against a wall with knees bent near 90°.';

    if (isWallSitValid) {
      this.postureValidFrames += 1;
      this.holdSeconds = Math.min(this.targetCount, this.holdSeconds + dtSec);
      this.phase = 'holding';
      feedback =
        this.holdSeconds >= this.targetCount
          ? 'Target reached! Tap Submit to finish.'
          : 'Valid wall sit posture held — timer is accumulating.';
    } else {
      this.phase = 'paused';
      if (kneeAngle > T.MAX_KNEE_ANGLE) {
        feedback =
          'Timer paused — lower hips until knees are near 90° and keep your back upright.';
      } else if (kneeAngle < T.MIN_KNEE_ANGLE) {
        feedback = 'Timer paused — raise your hips slightly so your knees stay near 90°.';
      } else {
        feedback =
          'Timer paused — keep your back upright against the wall (avoid leaning forward).';
      }
    }

    return {
      exerciseType: 'Wall Sit',
      phase: this.phase,
      repCount: 0,
      holdSeconds: Number(this.holdSeconds.toFixed(1)),
      isPostureValid: isWallSitValid,
      isBodyVisible: true,
      visibilityScore: avgVisibility,
      primaryMetricLabel: 'Knee Angle',
      primaryMetricValue: `${Math.round(kneeAngle)}°`,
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
   * inter-repetition intervals, or timed-hold steadiness.
   */
  public getCadenceScore(): number {
    if (isTimedHoldExercise(this.exerciseType)) {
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
   * Delegated to `calculatePreliminaryScore` so `buildSessionSummary` and `calculateRubricBreakdown`
   * always apply the exact same `minFormThreshold` default (60%) and rounding math.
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
    const cadenceScore = this.getCadenceScore();
    const isTimedHold = isTimedHoldExercise(this.exerciseType);

    const completedSummaryText = isTimedHold
      ? `${this.holdSeconds.toFixed(1)}s valid hold (target ${this.targetCount}s)`
      : `${this.repCount} / ${this.targetCount} repetitions`;

    const primaryMetricSummary =
      this.smoothedPrimaryAngle !== null
        ? this.exerciseType === 'Jumping Jack'
          ? `Peak stance ratio ${this.smoothedPrimaryAngle.toFixed(2)}x`
          : this.exerciseType === 'Lunges'
          ? `Total ${this.repCount} reps (Left: ${this.leftLungeReps}, Right: ${this.rightLungeReps})`
          : this.exerciseType === 'High Knees'
          ? `Total ${this.repCount} high knees completed`
          : this.exerciseType === 'Standing Crunches'
          ? `Last crunch gap ${this.smoothedPrimaryAngle.toFixed(2)}x`
          : `Last joint angle ${Math.round(this.smoothedPrimaryAngle)}°`
        : 'No pose metrics recorded';

    const metrics: ExerciseSessionMetrics = {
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
    };

    const preliminaryScore = calculatePreliminaryScore(metrics, rubric);

    return {
      metrics,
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

  const isTimedHold = isTimedHoldExercise(metrics.exerciseType);
  const achieved = isTimedHold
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

  const isTimedHold = isTimedHoldExercise(metrics.exerciseType);
  const achieved = isTimedHold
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

