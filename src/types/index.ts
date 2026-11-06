export type UserRole = 'student' | 'teacher' | 'admin';

export type ExerciseType = 'Squat' | 'Push-up' | 'Jumping Jack' | 'Lunges' | 'Plank';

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
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface ActivityRubric {
  completionWeight: number; // e.g. 70 (0 to 100)
  formWeight: number;       // e.g. 30 (0 to 100)
  minFormThreshold: number; // e.g. 60 (minimum form accuracy % required)
  presetName?: string;
}

export interface Activity {
  id: string;
  classId?: string | null;
  createdBy?: string | null;
  createdAt?: string;
  title: ExerciseType;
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
}
