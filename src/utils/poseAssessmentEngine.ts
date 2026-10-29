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

import type { ExerciseType, PoseLandmark, ExerciseSessionMetrics } from '../types/index.ts';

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
    BOTTOM_KNEE_ANGLE_MAX: 112,     // Valid squat depth threshold
    MIN_TORSO_HIP_ANGLE: 45,        // Guard against excessive forward collapse
  },

  PUSH_UP: {
    UP_ELBOW_ANGLE_MIN: 152,        // Plank extension at top of push-up
    DESCENDING_ELBOW_ANGLE: 135,    // Entering push-up descent
    BOTTOM_ELBOW_ANGLE_MAX: 102,    // Valid chest-down elbow flexion
    MIN_BODY_LINE_ANGLE: 145,       // Shoulder-hip-ankle collinearity check
  },

  JUMPING_JACK: {
    OPEN_ANKLE_RATIO_MIN: 1.28,     // Ankle spread relative to shoulder width (open)
    CLOSED_ANKLE_RATIO_MAX: 0.98,   // Feet together relative to shoulder width (closed)
    WRIST_ABOVE_SHOULDER_MARGIN: 0.02, // Wrists higher than shoulders in normalized Y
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

  // Session telemetry
  private sessionStartMs: number = Date.now();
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
    this.sessionStartMs = Date.now();
    this.framesProcessed = 0;
    this.validPoseFrames = 0;
    this.postureValidFrames = 0;
    this.visibilityAccumulator = 0;
  }

  private smooth(prev: number | null, next: number): number {
    if (prev === null || Number.isNaN(prev)) return next;
    const alpha = EXERCISE_THRESHOLDS.EMA_SMOOTHING_ALPHA;
    return alpha * next + (1 - alpha) * prev;
  }

  private transitionWithHysteresis(nextPhase: MovementPhase): boolean {
    if (this.phase === nextPhase) {
      this.candidatePhase = null;
      this.candidateFrameCount = 0;
      return true;
    }
    if (this.candidatePhase === nextPhase) {
      this.candidateFrameCount += 1;
    } else {
      this.candidatePhase = nextPhase;
      this.candidateFrameCount = 1;
    }
    if (
      this.candidateFrameCount >=
      EXERCISE_THRESHOLDS.MIN_PHASE_CONFIRMATION_FRAMES
    ) {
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

    if (!landmarks || landmarks.length < 29) {
      this.lastFrameTimestampMs = timestampMs;
      this.phase = 'out_of_frame';
      return {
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
    }

    // Check required body landmarks visibility
    const requiredIndices = this.getRequiredIndices();
    let visSum = 0;
    let visibleCount = 0;

    for (const idx of requiredIndices) {
      const lm = landmarks[idx];
      const v = lm?.visibility ?? 0;
      visSum += v;
      const inBounds = lm && lm.x >= -0.05 && lm.x <= 1.05 && lm.y >= -0.05 && lm.y <= 1.05;
      if (v >= EXERCISE_THRESHOLDS.MIN_LANDMARK_VISIBILITY && inBounds) {
        visibleCount += 1;
      }
    }

    const avgVisibility = Math.round((visSum / requiredIndices.length) * 100);
    const hasEnoughVisible = visibleCount >= Math.ceil(requiredIndices.length * 0.65);

    if (!hasEnoughVisible) {
      this.lastFrameTimestampMs = timestampMs;
      this.phase = 'out_of_frame';
      return {
        exerciseType: this.exerciseType,
        phase: 'out_of_frame',
        repCount: this.repCount,
        holdSeconds: Number(this.holdSeconds.toFixed(1)),
        isPostureValid: false,
        isBodyVisible: false,
        visibilityScore: avgVisibility,
        primaryMetricLabel: 'Visibility',
        primaryMetricValue: `${avgVisibility}%`,
        secondaryMetricLabel: 'Key Joints',
        secondaryMetricValue: `${visibleCount}/${requiredIndices.length}`,
        feedback: 'Key joints partially occluded — ensure shoulders, hips, knees, and ankles are visible.',
        formAccuracyPercent: this.getFormAccuracyPercent(),
      };
    }

    this.validPoseFrames += 1;
    this.visibilityAccumulator += avgVisibility;

    switch (this.exerciseType) {
      case 'Squat':
        return this.evaluateSquat(landmarks, avgVisibility, timestampMs);
      case 'Push-up':
        return this.evaluatePushUp(landmarks, avgVisibility, timestampMs);
      case 'Jumping Jack':
        return this.evaluateJumpingJack(landmarks, avgVisibility, timestampMs);
      case 'Lunges':
        return this.evaluateLunges(landmarks, avgVisibility, timestampMs);
      case 'Plank':
        return this.evaluatePlank(landmarks, avgVisibility, timestampMs);
    }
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
    timestampMs: number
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

    const kneeAngle = this.smooth(this.smoothedPrimaryAngle, rawKneeAngle);
    const hipAngle = this.smooth(this.smoothedSecondaryMetric, rawHipAngle);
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
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Repetition #${this.repCount} counted! Full squat extension verified.`;
      } else {
        this.transitionWithHysteresis('ready');
        feedback =
          this.phase === 'descending'
            ? 'Incomplete squat depth — lower hips until knees reach ≤112°.'
            : 'Standing ready — lower your hips into a controlled squat.';
      }
    } else if (kneeAngle <= T.BOTTOM_KNEE_ANGLE_MAX) {
      if (!torsoUpright) {
        feedback = 'Keep your chest upright — avoid leaning your torso too far forward.';
      } else {
        this.transitionWithHysteresis('bottom');
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
          feedback = 'Good squat depth reached! Drive upward to full standing extension.';
        }
      }
    } else if (kneeAngle < T.DESCENDING_KNEE_ANGLE) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending');
        feedback = 'Ascending — extend knees fully (>158°) to complete repetition.';
      } else {
        this.transitionWithHysteresis('descending');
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
    timestampMs: number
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

    const elbowAngle = this.smooth(this.smoothedPrimaryAngle, rawElbowAngle);
    const bodyLineAngle = this.smooth(this.smoothedSecondaryMetric, rawBodyLineAngle);
    this.smoothedPrimaryAngle = elbowAngle;
    this.smoothedSecondaryMetric = bodyLineAngle;

    const T = EXERCISE_THRESHOLDS.PUSH_UP;
    const isAligned = bodyLineAngle >= T.MIN_BODY_LINE_ANGLE;
    if (isAligned) this.postureValidFrames += 1;

    let feedback = 'Hold high plank position with arms extended.';

    if (elbowAngle >= T.UP_ELBOW_ANGLE_MIN) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount += 1;
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Push-up #${this.repCount} counted! Full arm extension verified.`;
      } else {
        this.transitionWithHysteresis('ready');
        feedback = isAligned
          ? 'Plank position ready — lower your chest by bending elbows to ≤102°.'
          : 'Straighten your torso and hips before lowering.';
      }
    } else if (elbowAngle <= T.BOTTOM_ELBOW_ANGLE_MAX) {
      if (!isAligned) {
        feedback = 'Keep your hips aligned with your shoulders — avoid sagging.';
      } else {
        this.transitionWithHysteresis('bottom');
        if (this.phase === 'bottom') {
          this.reachedBottomInCurrentCycle = true;
          feedback = 'Bottom phase reached! Press back up to full elbow extension.';
        }
      }
    } else if (elbowAngle < T.DESCENDING_ELBOW_ANGLE) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending');
        feedback = 'Pressing up — lock elbows above 152° to complete the rep.';
      } else {
        this.transitionWithHysteresis('descending');
        feedback = 'Lowering — bend elbows deeper toward 90°.';
      }
    }

    return {
      exerciseType: 'Push-up',
      phase: this.phase,
      repCount: this.repCount,
      holdSeconds: 0,
      isPostureValid: isAligned,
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
    timestampMs: number
  ): ExerciseAnalysisSnapshot {
    const lShoulder = landmarks[POSE_LANDMARK_INDEX.LEFT_SHOULDER];
    const rShoulder = landmarks[POSE_LANDMARK_INDEX.RIGHT_SHOULDER];
    const lWrist = landmarks[POSE_LANDMARK_INDEX.LEFT_WRIST];
    const rWrist = landmarks[POSE_LANDMARK_INDEX.RIGHT_WRIST];
    const lAnkle = landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE];
    const rAnkle = landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE];

    const shoulderWidth = Math.max(0.05, calculateDistance2D(lShoulder, rShoulder));
    const ankleSpread = calculateDistance2D(lAnkle, rAnkle);
    const rawSpreadRatio = ankleSpread / shoulderWidth;

    const spreadRatio = this.smooth(this.smoothedPrimaryAngle, rawSpreadRatio);
    this.smoothedPrimaryAngle = spreadRatio;

    const meanShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const meanWristY = (lWrist.y + rWrist.y) / 2;
    const handsOverhead =
      meanWristY < meanShoulderY - EXERCISE_THRESHOLDS.JUMPING_JACK.WRIST_ABOVE_SHOULDER_MARGIN;
    const handsDown = meanWristY > meanShoulderY + 0.04;

    const T = EXERCISE_THRESHOLDS.JUMPING_JACK;
    const isOpenPosition = handsOverhead && spreadRatio >= T.OPEN_ANKLE_RATIO_MIN;
    const isClosedPosition = handsDown && spreadRatio <= T.CLOSED_ANKLE_RATIO_MAX;

    this.postureValidFrames += 1;
    let feedback = 'Start with feet together and arms at your sides.';

    if (isOpenPosition) {
      this.transitionWithHysteresis('open');
      if (this.phase === 'open') {
        this.reachedBottomInCurrentCycle = true;
        feedback = 'Open position detected! Jump feet back together and lower arms.';
      }
    } else if (isClosedPosition) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount += 1;
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Jumping Jack #${this.repCount} counted! Great rhythm.`;
      } else {
        this.transitionWithHysteresis('ready');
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
      isPostureValid: true,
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
    timestampMs: number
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

    const rawLeadKnee = Math.min(leftKneeAngle, rightKneeAngle);
    const rawRearKnee = Math.max(leftKneeAngle, rightKneeAngle);

    const leadKnee = this.smooth(this.smoothedPrimaryAngle, rawLeadKnee);
    const rearKnee = this.smooth(this.smoothedSecondaryMetric, rawRearKnee);
    this.smoothedPrimaryAngle = leadKnee;
    this.smoothedSecondaryMetric = rearKnee;

    const ankleSeparation = calculateDistance2D(
      landmarks[POSE_LANDMARK_INDEX.LEFT_ANKLE],
      landmarks[POSE_LANDMARK_INDEX.RIGHT_ANKLE]
    );

    const T = EXERCISE_THRESHOLDS.LUNGES;
    const hasSplitStance = ankleSeparation >= T.MIN_KNEE_SEPARATION;
    this.postureValidFrames += 1;

    let feedback = 'Stand tall, then step one leg forward into a lunge.';

    if (
      leadKnee >= T.STANDING_KNEE_ANGLE_MIN &&
      rearKnee >= T.STANDING_KNEE_ANGLE_MIN
    ) {
      if (
        this.reachedBottomInCurrentCycle &&
        timestampMs - this.lastRepTimestampMs >= EXERCISE_THRESHOLDS.MIN_REP_INTERVAL_MS
      ) {
        this.repCount += 1;
        this.reachedBottomInCurrentCycle = false;
        this.lastRepTimestampMs = timestampMs;
        this.phase = 'ready';
        feedback = `Lunge #${this.repCount} counted! Returned to full standing stance.`;
      } else {
        this.transitionWithHysteresis('ready');
        feedback = 'Standing ready — step forward and bend lead knee to ≤112°.';
      }
    } else if (leadKnee <= T.BOTTOM_LEAD_KNEE_MAX && hasSplitStance) {
      this.transitionWithHysteresis('bottom');
      if (this.phase === 'bottom') {
        this.reachedBottomInCurrentCycle = true;
        feedback = 'Good lunge depth! Push through your front heel back to standing.';
      }
    } else if (leadKnee < T.DESCENDING_KNEE_ANGLE) {
      if (this.reachedBottomInCurrentCycle) {
        this.transitionWithHysteresis('ascending');
        feedback = 'Returning to standing — extend both knees fully.';
      } else {
        this.transitionWithHysteresis('descending');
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
      isPostureValid: true,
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
    timestampMs: number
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

    const bodyLineAngle = this.smooth(this.smoothedPrimaryAngle, rawBodyLineAngle);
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
      this.lastFrameTimestampMs !== null
        ? Math.min(
            T.MAX_DELTA_SEC,
            Math.max(0, (timestampMs - this.lastFrameTimestampMs) / 1000)
          )
        : 0;
    this.lastFrameTimestampMs = timestampMs;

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
   * Computes final session metrics and an objective preliminary score (0..100)
   * derived strictly from actual completed reps/hold duration and pose form accuracy.
   * Never fabricates a random score.
   */
  public buildSessionSummary(): {
    metrics: ExerciseSessionMetrics;
    preliminaryScore: number;
    completedSummaryText: string;
  } {
    const totalSessionSeconds = Math.max(
      1,
      Math.round((Date.now() - this.sessionStartMs) / 1000)
    );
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

    // 75% weight on target completion, 25% weight on form accuracy (only if movement was performed)
    const rawScore =
      achievedValue === 0
        ? 0
        : Math.round(completionRatio * 75 + (formAccuracyPercent / 100) * 25);
    const preliminaryScore = Math.max(0, Math.min(100, rawScore));

    const completedSummaryText = isPlank
      ? `${this.holdSeconds.toFixed(1)}s valid hold (target ${this.targetCount}s)`
      : `${this.repCount} / ${this.targetCount} repetitions`;

    const primaryMetricSummary =
      this.smoothedPrimaryAngle !== null
        ? this.exerciseType === 'Jumping Jack'
          ? `Peak stance ratio ${this.smoothedPrimaryAngle.toFixed(2)}x`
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
        primaryMetricSummary,
      },
      preliminaryScore,
      completedSummaryText,
    };
  }
}
