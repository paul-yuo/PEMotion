export type UserRole = 'student' | 'teacher' | 'admin';

export type ExerciseType =
  | 'Squat'
  | 'Push-up'
  | 'Jumping Jack'
  | 'Lunges'
  | 'Plank'
  | 'Sit-ups'
  | 'High Knees'
  | 'Standing Crunches'
  | 'Wall Sit';

export const ALL_EXERCISE_TYPES: ExerciseType[] = [
  'Squat',
  'Push-up',
  'Jumping Jack',
  'Lunges',
  'Plank',
  'Sit-ups',
  'High Knees',
  'Standing Crunches',
  'Wall Sit',
];

export function isTimedHoldExercise(exerciseType: ExerciseType): boolean {
  return exerciseType === 'Plank' || exerciseType === 'Wall Sit';
}

export type ActivityStatus = 'Pending' | 'Completed' | 'Ongoing' | 'Closed';

export type SubmissionStatus = 'Pending Review' | 'Graded';

export type SubmissionSource = 'live_mediapipe_pose' | 'historical_seed';

export type SyncStatus = 'synced' | 'pending_sync' | 'cached_only';

export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export type PoseWorldLandmark = PoseLandmark;

export interface PoseFrameResult {
  landmarks: PoseLandmark[];
  worldLandmarks?: PoseWorldLandmark[];
  timestampMs: number;
}

export interface ExerciseSessionMetrics {
  source: 'mediapipe_pose_landmarker';
  exerciseType: ExerciseType;
  targetCount: number;
  completedReps: number;
  validHoldSeconds: number;
  totalSessionSeconds: number;
  framesProcessed: number;
  validPoseFrames: number;
  avgVisibility: number; // 0 to 100%
  formAccuracyPercent: number; // 0 to 100%
  primaryMetricSummary: string;
  leftLungeReps?: number;
  rightLungeReps?: number;
  cadenceScore?: number; // 0 to 100%
  facialVerificationStatus?: 'verified' | 'failed' | 'bypassed_review';
  facialMatchConfidence?: number; // 0 to 100%
  facialVerifiedAt?: string;
  completedRepsOrDuration?: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface RubricCriterion {
  id: string;
  name: string;             // e.g. "Repetition Target", "Posture & Form", "Tempo/Rhythm"
  weight: number;           // Percentage (0-100), all criteria sum to 100%
  description?: string;     // Guidance for students
  minThreshold?: number;    // Minimum score required to pass this criterion
}

export interface ActivityRubric {
  presetName?: string;
  completionWeight: number; // e.g. 60%
  formWeight: number;       // e.g. 30%
  cadenceWeight?: number;   // e.g. 10%
  minFormThreshold: number; // e.g. 60%
  criteria?: RubricCriterion[];
  rubricText?: string;      // Raw pasted rubric text from instructor
}

export interface Activity {
  id: string;
  classId?: string | null;
  createdBy?: string | null;
  createdAt?: string;
  title: ExerciseType | string;
  exerciseType: ExerciseType;
  section: string;
  targetDescription: string;
  targetValue?: number;
  targetCount?: number;
  rubric?: ActivityRubric;
  dueDate: string;
  status: ActivityStatus;
  submittedCount?: number;
  totalStudents?: number;
  instructions?: string;
  syncStatus?: SyncStatus;
  isCompletedByStudent?: boolean;
  studentSubmissionStatus?: SubmissionStatus;
}

export interface Submission {
  id: string;
  clientSubmissionUuid?: string;
  activityId?: string;
  studentId?: string;
  studentName: string;
  studentInitials: string;
  section: string;
  exercise: ExerciseType;
  submittedDate: string;
  status: SubmissionStatus;
  preliminaryScore: number;
  finalGrade?: number;
  completedRepsOrDuration: string;
  teacherFeedback?: string;
  gradedBy?: string;
  gradedDate?: string;
  dataSource?: SubmissionSource;
  syncStatus?: SyncStatus;
  sessionMetrics?: ExerciseSessionMetrics;
  facialVerificationStatus?: 'verified' | 'failed' | 'bypassed_review';
  facialMatchConfidence?: number;
  facialVerifiedAt?: string;
}

export interface QueuedOfflineSubmission {
  clientSubmissionUuid: string;
  activityId: string;
  studentId: string;
  studentName: string;
  studentInitials: string;
  section: string;
  exercise: ExerciseType;
  preliminaryScore: number;
  completedRepsOrDuration: string;
  sessionMetrics: ExerciseSessionMetrics;
  createdAtIso: string;
  facialVerificationStatus?: 'verified' | 'failed' | 'bypassed_review';
  facialMatchConfidence?: number;
  facialVerifiedAt?: string;
}

export interface StudentProfile {
  id?: string;
  name: string;
  initials: string;
  studentId: string;
  program: string;
  section: string;
  email: string;
  campus: string;
  avatarUrl?: string | null;
  faceEmbedding?: number[] | null;
  faceEnrolledAt?: string | null;
  isFaceEnrolled?: boolean;
}

export interface TeacherProfile {
  id?: string;
  name: string;
  initials: string;
  instructorId: string;
  department: string;
  campus: string;
  email: string;
  avatarUrl?: string | null;
}

export interface AdminProfile {
  id?: string;
  name: string;
  initials: string;
  adminId: string;
  department: string;
  campus: string;
  email: string;
  avatarUrl?: string | null;
}

export interface UserProfileRecord {
  id: string;
  email: string;
  fullName: string;
  initials: string;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  studentNumber?: string | null;
  instructorId?: string | null;
  adminId?: string | null;
  program?: string | null;
  section: string;
  department?: string | null;
  campus: string;
  avatarUrl?: string | null;
  createdAt?: string;
  faceEmbedding?: number[] | null;
  faceEnrolledAt?: string | null;
  isFaceEnrolled?: boolean;
}

export interface TeacherClassAccessRequest {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  teacherInitials: string;
  instructorId?: string;
  department?: string;
  section: string;
  classId?: string | null;
  status: ApprovalStatus;
  requestedAt: string;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
}

