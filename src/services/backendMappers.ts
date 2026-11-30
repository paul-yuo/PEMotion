import { isTimedHoldExercise } from '../types/index.ts';
import { parseActivityDeadline } from '../utils/deadlineReminder.ts';
import type {
  Activity,
  ActivityRubric,
  AdminProfile,
  ApprovalStatus,
  ExerciseSessionMetrics,
  ExerciseType,
  QueuedOfflineSubmission,
  StudentProfile,
  Submission,
  SyncStatus,
  TeacherClassAccessRequest,
  TeacherProfile,
  UserProfileRecord,
  UserRole,
} from '../types/index.ts';

export interface SupabaseConfigStatus {
  isConfigured: boolean;
  url: string;
  anonKey: string;
  errorMessage: string | null;
}

export interface ParsedAuthUrlParams {
  type: 'pkce' | 'token' | null;
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  isRecovery: boolean;
  isConfirmation: boolean;
  rawType?: string;
  error?: string;
  errorCode?: string;
  errorDescription?: string;
}

export type ParsedRecoveryParams = ParsedAuthUrlParams;

/**
 * Extracts authentication callback parameters from incoming deep-link URLs.
 * Supports:
 *  - Email confirmation / signup verification (?code=... or #access_token=...&type=signup)
 *  - Password recovery (?code=... or #access_token=...&type=recovery or /reset-password)
 *  - Supabase error responses (e.g. otp_expired, access_denied)
 */
export function parseAuthUrl(url: string): ParsedAuthUrlParams {
  if (!url) return { type: null, isRecovery: false, isConfirmation: false };

  const queryIdx = url.indexOf('?');
  const hashIdx = url.indexOf('#');

  const queryPart =
    queryIdx !== -1
      ? hashIdx !== -1
        ? url.substring(queryIdx + 1, hashIdx)
        : url.substring(queryIdx + 1)
      : '';
  const hashPart = hashIdx !== -1 ? url.substring(hashIdx + 1) : '';

  const parseParams = (str: string) => {
    const params: Record<string, string> = {};
    str.split('&').forEach((pair) => {
      const [k, v] = pair.split('=');
      if (k && v) {
        try {
          params[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
        } catch {
          params[k] = v;
        }
      }
    });
    return params;
  };

  const queryParams = parseParams(queryPart);
  const hashParams = parseParams(hashPart);

  const error = queryParams['error'] || hashParams['error'];
  const errorCode = queryParams['error_code'] || hashParams['error_code'];
  const errorDescription =
    queryParams['error_description'] || hashParams['error_description'];

  const rawType = queryParams['type'] || hashParams['type'] || '';

  const isRecovery =
    url.includes('reset-password') ||
    rawType === 'recovery' ||
    Boolean(error && (url.includes('reset') || rawType === 'recovery'));

  const isConfirmation =
    !isRecovery &&
    (url.includes('auth/callback') ||
      url.includes('confirm-email') ||
      url.includes('verify') ||
      rawType === 'signup' ||
      rawType === 'email_change' ||
      rawType === 'invite' ||
      Boolean(queryParams['code'] || (hashParams['access_token'] && hashParams['refresh_token'])));

  if (error || errorDescription) {
    return {
      type: null,
      isRecovery,
      isConfirmation,
      rawType,
      error,
      errorCode,
      errorDescription,
    };
  }

  if (queryParams['code']) {
    return {
      type: 'pkce',
      code: queryParams['code'],
      isRecovery,
      isConfirmation,
      rawType,
    };
  }

  if (hashParams['access_token'] && hashParams['refresh_token']) {
    return {
      type: 'token',
      accessToken: hashParams['access_token'],
      refreshToken: hashParams['refresh_token'],
      isRecovery,
      isConfirmation,
      rawType,
    };
  }

  return { type: null, isRecovery, isConfirmation, rawType };
}

/**
 * Backward-compatible alias for parseAuthUrl.
 */
export function parseRecoveryUrl(url: string): ParsedRecoveryParams {
  return parseAuthUrl(url);
}

/**
 * Returns the configured redirect URI for password recovery deep linking.
 */
export function getPasswordResetRedirectUrl(): string {
  if (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_RESET_REDIRECT_URL) {
    return process.env.EXPO_PUBLIC_RESET_REDIRECT_URL;
  }
  return 'pemotion://reset-password';
}

/**
 * Returns the configured redirect URI for email verification/confirmation deep linking.
 */
export function getEmailConfirmationRedirectUrl(): string {
  if (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_CONFIRM_REDIRECT_URL) {
    return process.env.EXPO_PUBLIC_CONFIRM_REDIRECT_URL;
  }
  return 'pemotion://auth/callback';
}

/**
 * Institutional Supabase credentials for CvSU-CCAT PEMotion.
 * Serves as reliable fallback for EAS Build standalone APKs and OTA updates
 * when cloud runners or build environments do not mount gitignored .env.local files.
 */
export const DEFAULT_SUPABASE_URL = 'https://mzzvaxkspwnhxbjjvwxb.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_m-kRFv5QM7lClYfdFojEqA_NswEJA_l';

/**
 * Resolves Supabase credentials with fallback to institutional production values.
 */
export function resolveSupabaseCredentials(
  rawUrl?: string,
  rawAnonKey?: string
): { url: string; anonKey: string } {
  const url = (rawUrl || '').trim();
  const anonKey = (rawAnonKey || '').trim();

  return {
    url: url || DEFAULT_SUPABASE_URL,
    anonKey: anonKey || DEFAULT_SUPABASE_ANON_KEY,
  };
}

/**
 * Explicit safe profile column projection for administrative/faculty roster queries.
 * Intentionally excludes `face_embedding` biometric vectors (data minimization) so
 * raw student biometric embeddings are never pulled into admin/teacher memory.
 */
export const SAFE_PROFILE_COLUMNS =
  'id, email, full_name, initials, role, approval_status, student_number, instructor_id, admin_id, program, section, department, campus, avatar_url, created_at, updated_at';

/**
 * Validates that a facial biometric embedding vector contains only finite numbers
 * within the expected feature-vector dimension range (32..512).
 */
export function isValidFaceEmbeddingVector(embedding: unknown): embedding is number[] {
  if (!Array.isArray(embedding)) return false;
  if (embedding.length < 32 || embedding.length > 512) return false;
  for (let i = 0; i < embedding.length; i++) {
    if (typeof embedding[i] !== 'number' || !Number.isFinite(embedding[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Pure validation helper for Supabase environment variables.
 * Never falls back to hardcoded keys or mock authentication.
 */
export function evaluateSupabaseEnv(
  rawUrl?: string,
  rawAnonKey?: string
): SupabaseConfigStatus {
  const url = (rawUrl || '').trim();
  const anonKey = (rawAnonKey || '').trim();

  const isPlaceholderUrl =
    !url ||
    url.includes('<YOUR_PROJECT_REF>') ||
    url.includes('your-project-ref') ||
    !url.startsWith('https://');

  const isPlaceholderKey =
    !anonKey ||
    anonKey.includes('<YOUR_SUPABASE_ANON_PUBLIC_KEY>') ||
    anonKey.includes('YOUR_SUPABASE_ANON') ||
    anonKey.includes('YOUR_PUBLISHABLE_KEY') ||
    anonKey.includes('your-anon-key') ||
    anonKey.length < 20;

  if (isPlaceholderUrl || isPlaceholderKey) {
    const isUrlPlaceholder = isPlaceholderUrl;
    const isKeyPlaceholder = isPlaceholderKey;
    let detail = 'Please configure .env.local with your Supabase credentials.';
    if (isUrlPlaceholder && isKeyPlaceholder) {
      detail = 'Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (or publishable key starting with sb_publishable_) in .env.local.';
    } else if (isUrlPlaceholder) {
      detail = 'Please set your actual Supabase project URL in EXPO_PUBLIC_SUPABASE_URL in .env.local.';
    } else if (isKeyPlaceholder) {
      detail = 'Please replace the placeholder key in EXPO_PUBLIC_SUPABASE_ANON_KEY in .env.local with your actual publishable key (sb_publishable_...).';
    }

    return {
      isConfigured: false,
      url,
      anonKey,
      errorMessage: detail,
    };
  }

  return {
    isConfigured: true,
    url,
    anonKey,
    errorMessage: null,
  };
}

/**
 * Compute 2-letter uppercase initials from a full name, or first and last name.
 */
export function computeInitials(fullNameOrFirst: string, lastName?: string): string {
  if (lastName !== undefined && lastName !== null) {
    const f = (fullNameOrFirst || '').trim();
    const l = (lastName || '').trim();
    if (!f && !l) return 'PE';
    if (!f) return l.slice(0, 2).toUpperCase();
    if (!l) return f.slice(0, 2).toUpperCase();
    return `${f[0]}${l[0]}`.toUpperCase();
  }

  const parts = (fullNameOrFirst || '')
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 'PE';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Format discrete name parts (First Name, Middle Name, Last Name) into standard full name.
 */
export function formatFullName(
  firstName: string,
  middleName?: string,
  lastName?: string
): string {
  const f = (firstName || '').trim();
  const m = (middleName || '').trim();
  const l = (lastName || '').trim();

  let formattedMiddle = '';
  if (m) {
    formattedMiddle = m.length === 1 ? `${m}.` : m;
  }

  return [f, formattedMiddle, l].filter(Boolean).join(' ');
}

/**
 * Maps raw Supabase Auth / Postgres error strings to safe, user-friendly messages.
 */
export function sanitizeAuthErrorMessage(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email address or password. Please verify your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Your email address has not been confirmed yet. Please check your inbox for the verification link.';
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email address already exists. Please sign in instead.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password must be at least 6 characters long.';
  }
  if (lower.includes('network request failed') || lower.includes('fetch')) {
    return 'Network error: Unable to reach Supabase. Check your internet connection and try again.';
  }
  return rawMessage;
}

/**
 * Normalizes student ID numbers to the 9-digit institutional format (e.g. '202310668').
 * Strips hyphens from legacy formatted student numbers (e.g. '2026-00142' -> '202310668',
 * '2023-10668' -> '202310668') and defaults missing values to '202310668'.
 */
export function normalizeStudentNumber(raw?: unknown): string {
  if (raw === null || raw === undefined) {
    return '202310668';
  }
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '2026-00142' || trimmed === '202600142') {
    return '202310668';
  }
  if (/^\d[\d-]*\d$/.test(trimmed)) {
    return trimmed.replace(/-/g, '');
  }
  return trimmed;
}

/**
 * Maps a raw `public.profiles` row into a strongly-typed `UserProfileRecord`.
 * Enforces strict role fallback: any role other than `'admin'` or `'teacher'` is treated as `'student'`.
 */
export function mapRowToProfileRecord(
  row: Record<string, unknown>
): UserProfileRecord {
  const rawRole = String(row.role || 'student').toLowerCase();
  const safeRole: UserRole =
    rawRole === 'admin' ? 'admin' : rawRole === 'teacher' ? 'teacher' : 'student';
  const fullName = String(row.full_name || 'PEMotion User');
  const initials = String(row.initials || computeInitials(fullName));

  const rawApproval = String(row.approval_status || '').toLowerCase().trim();
  const approvalStatus: ApprovalStatus =
    rawApproval === 'approved'
      ? 'approved'
      : rawApproval === 'rejected' ||
        rawApproval === 'suspended' ||
        rawApproval === 'disabled'
      ? 'rejected'
      : rawApproval === 'pending'
      ? 'pending'
      : 'approved'; // Default legacy rows without explicit 'pending' status to 'approved'

  return {
    id: String(row.id),
    email: String(row.email || ''),
    fullName,
    initials,
    role: safeRole,
    approvalStatus,
    studentNumber: normalizeStudentNumber(row.student_number),
    instructorId: row.instructor_id ? String(row.instructor_id) : 'FAC-2026-019',
    adminId: row.admin_id
      ? String(row.admin_id)
      : safeRole === 'admin'
      ? 'ADM-2026-001'
      : undefined,
    program: row.program
      ? String(row.program)
      : 'BS Information Technology',
    section: String(row.section || 'BSIT 1A - PE 1'),
    department: String(
      row.department ||
        (safeRole === 'admin'
          ? 'Office of the Administrator'
          : 'Physical Education Department')
    ),
    campus: String(row.campus || 'CvSU-CCAT Campus'),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    createdAt: row.created_at ? String(row.created_at) : undefined,
    faceEmbedding: Array.isArray(row.face_embedding)
      ? (row.face_embedding as number[])
      : null,
    faceEnrolledAt: row.face_enrolled_at ? String(row.face_enrolled_at) : null,
    isFaceEnrolled:
      Array.isArray(row.face_embedding) && row.face_embedding.length > 0,
  };
}

export function toStudentProfileView(
  record: UserProfileRecord
): StudentProfile {
  return {
    id: record.id,
    name: record.fullName,
    initials: record.initials,
    email: record.email,
    studentId: normalizeStudentNumber(record.studentNumber),
    program: record.program || 'BS Information Technology',
    section: record.section || 'BSIT 1A - PE 1',
    campus: record.campus || 'CvSU-CCAT Campus',
    avatarUrl: record.avatarUrl || null,
    faceEmbedding: record.faceEmbedding || null,
    faceEnrolledAt: record.faceEnrolledAt || null,
    isFaceEnrolled: Boolean(
      record.isFaceEnrolled ||
        (record.faceEmbedding && record.faceEmbedding.length > 0)
    ),
  };
}

export function toTeacherProfileView(
  record: UserProfileRecord
): TeacherProfile {
  return {
    id: record.id,
    name: record.fullName,
    initials: record.initials,
    email: record.email,
    instructorId: record.instructorId || 'FAC-2026-019',
    department: record.department || 'Physical Education Department',
    campus: record.campus || 'CvSU-CCAT Campus',
    avatarUrl: record.avatarUrl || null,
  };
}

export function toAdminProfileView(
  record: UserProfileRecord
): AdminProfile {
  return {
    id: record.id,
    name: record.fullName,
    initials: record.initials,
    email: record.email,
    adminId: record.adminId || 'ADM-2026-001',
    department: record.department || 'Office of the Administrator',
    campus: record.campus || 'CvSU-CCAT Campus',
    avatarUrl: record.avatarUrl || null,
  };
}

export function formatDisplayDate(isoString?: string | null): string {
  if (!isoString) {
    return new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return String(isoString);
  }
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function generateClientUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function parseTargetValue(
  exerciseType: ExerciseType,
  targetDescription: string
): number {
  const isTimedHold = isTimedHoldExercise(exerciseType);
  if (typeof targetDescription !== 'string') {
    return isTimedHold ? 30 : 15;
  }
  const match = targetDescription.match(/(\d+)/);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (isTimedHold) {
      if (parsed >= 5 && parsed <= 600) return parsed;
    } else {
      if (parsed >= 1 && parsed <= 300) return parsed;
    }
  }
  return isTimedHold ? 30 : 15;
}

export interface AssessmentEligibility {
  canStart: boolean;
  reason:
    | 'available'
    | 'activity_closed'
    | 'past_due'
    | 'already_graded'
    | 'pending_review'
    | 'teacher_preview'
    | 'not_found';
  buttonTitle: string;
  buttonDisabled: boolean;
  statusNotice?: string;
}

/**
 * Pure business rule evaluator decoupling canonical activity availability from student completion state:
 *  1. Ongoing activity + no submission + not past deadline -> permits assessment.
 *  2. Closed activity -> blocks assessment regardless of student state.
 *  3. Student submission exists + Graded -> blocks assessment (immutable grade).
 *  4. Student submission exists + Pending Review -> blocks resubmission while under review.
 *  5. Past-due uncompleted activity -> blocks assessment ("Past Due — Deadline Passed").
 *  6. Teacher/Admin role -> preview only (cannot take student assessments).
 */
export function determineAssessmentEligibility(
  activity: Activity | null,
  studentSubmission?: Submission | null,
  userRole: UserRole = 'student',
  now: Date = new Date()
): AssessmentEligibility {
  if (!activity) {
    return {
      canStart: false,
      reason: 'not_found',
      buttonTitle: 'Unavailable',
      buttonDisabled: true,
      statusNotice: 'Activity not found.',
    };
  }

  if (userRole === 'teacher') {
    return {
      canStart: false,
      reason: 'teacher_preview',
      buttonTitle: 'Teacher Preview',
      buttonDisabled: true,
      statusNotice: 'Teachers can view activity details but cannot submit student assessments.',
    };
  }

  if (userRole === 'admin') {
    return {
      canStart: false,
      reason: 'teacher_preview',
      buttonTitle: 'Admin Preview',
      buttonDisabled: true,
      statusNotice: 'Administrators have review and oversight access but cannot submit student assessments.',
    };
  }

  // 1. Canonical activity status check: Closed activities block all submissions
  if (activity.status === 'Closed') {
    return {
      canStart: false,
      reason: 'activity_closed',
      buttonTitle: 'Activity Closed',
      buttonDisabled: true,
      statusNotice: 'This activity has been closed by your instructor and is no longer accepting submissions.',
    };
  }

  // 2. Student submission state check (decoupled from activity availability)
  if (studentSubmission) {
    if (studentSubmission.status === 'Graded') {
      return {
        canStart: false,
        reason: 'already_graded',
        buttonTitle: 'Graded (Completed)',
        buttonDisabled: true,
        statusNotice: `Your submission has been graded (${studentSubmission.finalGrade ?? studentSubmission.preliminaryScore}%). Graded submissions cannot be overwritten.`,
      };
    }

    if (studentSubmission.status === 'Pending Review') {
      return {
        canStart: false,
        reason: 'pending_review',
        buttonTitle: 'Already Submitted',
        buttonDisabled: true,
        statusNotice: 'Your assessment is currently pending instructor review.',
      };
    }
  }

  // 3. Past-due deadline check for uncompleted activities
  const parsedDeadline = parseActivityDeadline(activity.dueDate);
  if (parsedDeadline && now.getTime() > parsedDeadline.getTime()) {
    return {
      canStart: false,
      reason: 'past_due',
      buttonTitle: 'Past Due — Deadline Passed',
      buttonDisabled: true,
      statusNotice: `The submission deadline (${activity.dueDate}) has passed. Contact your instructor if you need an extension.`,
    };
  }

  // 4. Ongoing activity with no submission and before deadline permits assessment
  return {
    canStart: true,
    reason: 'available',
    buttonTitle: 'Start Assessment',
    buttonDisabled: false,
  };
}

export function mapActivityRowToModel(
  row: Record<string, unknown>,
  role: 'student' | 'teacher' | 'admin',
  studentCompletedActivityIds: Set<string> = new Set(),
  submissionCountByActivityId: Map<string, number> = new Map()
): Activity {
  const id = String(row.id);
  const rawStatus = String(row.status || 'Ongoing');
  const isCompletedByStudent = studentCompletedActivityIds.has(id);

  // Canonical activity status represents whether the assignment is active or closed in the database
  const status: Activity['status'] =
    rawStatus === 'Closed' ? 'Closed' : rawStatus === 'Pending' ? 'Pending' : 'Ongoing';

  const exerciseType =
    (row.exercise_type as ExerciseType) ||
    (row.title as ExerciseType) ||
    'Squat';

  const targetDescription = String(row.target_description || '20 repetitions');
  const rawReps =
    row.target_reps !== null && row.target_reps !== undefined
      ? Number(row.target_reps)
      : row.target_count !== null && row.target_count !== undefined
      ? Number(row.target_count)
      : null;
  const rawDuration =
    row.target_duration_seconds !== null &&
    row.target_duration_seconds !== undefined
      ? Number(row.target_duration_seconds)
      : row.target_count !== null && row.target_count !== undefined
      ? Number(row.target_count)
      : null;

  // Repetition exercises prefer rawReps; timed-hold exercises (Plank, Wall Sit) prefer rawDuration.
  // Avoids contradictory cross-assignment targets.
  let targetValue: number;
  if (isTimedHoldExercise(exerciseType)) {
    targetValue =
      rawDuration !== null && rawDuration > 0
        ? rawDuration
        : parseTargetValue(exerciseType, targetDescription);
  } else {
    targetValue =
      rawReps !== null && rawReps > 0
        ? rawReps
        : parseTargetValue(exerciseType, targetDescription);
  }

  const defaultRubric: ActivityRubric = {
    completionWeight: 70,
    formWeight: 30,
    minFormThreshold: 60,
    presetName: 'Balanced (70/30)',
  };
  const rawRubric = row.rubric as Partial<ActivityRubric> | null | undefined;
  const rubric: ActivityRubric =
    rawRubric && typeof rawRubric === 'object'
      ? {
          completionWeight:
            typeof rawRubric.completionWeight === 'number'
              ? rawRubric.completionWeight
              : 70,
          formWeight:
            typeof rawRubric.formWeight === 'number'
              ? rawRubric.formWeight
              : 30,
          ...(typeof rawRubric.cadenceWeight === 'number'
            ? { cadenceWeight: rawRubric.cadenceWeight }
            : {}),
          minFormThreshold:
            typeof rawRubric.minFormThreshold === 'number'
              ? rawRubric.minFormThreshold
              : 60,
          presetName: rawRubric.presetName || 'Balanced (70/30)',
          ...(Array.isArray(rawRubric.criteria)
            ? { criteria: rawRubric.criteria }
            : {}),
          ...(typeof rawRubric.rubricText === 'string'
            ? { rubricText: rawRubric.rubricText }
            : {}),
        }
      : defaultRubric;

  const activityTitle =
    typeof row.title === 'string' && row.title.trim().length > 0
      ? row.title.trim()
      : exerciseType;

  return {
    id,
    title: activityTitle,
    exerciseType,
    section: String(row.section || 'BSIT 1A - PE 1'),
    targetDescription,
    targetValue,
    targetCount: targetValue,
    rubric,
    dueDate: String(row.due_date || '25 Oct 2026'),
    status,
    isCompletedByStudent,
    submittedCount: submissionCountByActivityId.get(id) ?? 0,
    totalStudents: Number(row.total_students || 30),
    instructions: String(
      row.instructions ||
        'Follow the posture guidelines and maintain steady form.'
    ),
    createdBy: row.created_by ? String(row.created_by) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
    syncStatus: 'synced',
  };
}

export function mapSubmissionRowToModel(
  row: Record<string, unknown>,
  syncStatus: SyncStatus = 'synced'
): Submission {
  const rawSessionMetrics = (row.session_metrics || row.assessment_data) as
    | ExerciseSessionMetrics
    | null
    | undefined;

  return {
    id: String(row.id),
    activityId: String(row.activity_id),
    studentId: row.student_id ? String(row.student_id) : undefined,
    studentName: String(row.student_name || 'Student'),
    studentInitials: String(row.student_initials || 'ST'),
    section: String(row.section || 'BSIT 1A - PE 1'),
    exercise: (row.exercise_type as ExerciseType) || 'Squat',
    submittedDate: formatDisplayDate(
      row.submitted_at ? String(row.submitted_at) : undefined
    ),
    status:
      String(row.status) === 'Graded'
        ? 'Graded'
        : ('Pending Review' as Submission['status']),
    preliminaryScore: Number(row.preliminary_score ?? row.computed_score ?? 0),
    finalGrade:
      row.final_grade !== null && row.final_grade !== undefined
        ? Number(row.final_grade)
        : undefined,
    completedRepsOrDuration: String(
      row.completed_reps_or_duration ||
        rawSessionMetrics?.completedRepsOrDuration ||
        ''
    ),
    teacherFeedback: row.teacher_feedback
      ? String(row.teacher_feedback)
      : undefined,
    gradedBy: row.graded_by_name ? String(row.graded_by_name) : undefined,
    gradedDate: row.graded_at
      ? formatDisplayDate(String(row.graded_at))
      : undefined,
    dataSource:
      row.data_source === 'historical_seed'
        ? 'historical_seed'
        : 'live_mediapipe_pose',
    sessionMetrics: rawSessionMetrics || undefined,
    facialVerificationStatus: row.facial_verification_status
      ? (String(row.facial_verification_status) as any)
      : rawSessionMetrics?.facialVerificationStatus || 'verified',
    facialMatchConfidence:
      row.facial_match_confidence !== null &&
      row.facial_match_confidence !== undefined
        ? Number(row.facial_match_confidence)
        : rawSessionMetrics?.facialMatchConfidence,
    facialVerifiedAt: rawSessionMetrics?.facialVerifiedAt,
    clientSubmissionUuid: row.client_submission_uuid
      ? String(row.client_submission_uuid)
      : undefined,
    syncStatus,
  };
}

/**
 * Pure conflict-resolution function that merges server submissions with any remaining
 * offline outbox items:
 *  - Deduplicates by `clientSubmissionUuid` or `(activityId, studentId)`.
 *  - Server `'Graded'` records ALWAYS take precedence over local queued items.
 */
export function mergeServerAndQueuedSubmissions(
  serverSubmissions: Submission[],
  queuedItems: QueuedOfflineSubmission[]
): Submission[] {
  const merged = [...serverSubmissions];
  const existingClientUuids = new Set(
    serverSubmissions
      .map((s) => s.clientSubmissionUuid)
      .filter((u): u is string => Boolean(u))
  );
  const existingActivityStudentKeys = new Set(
    serverSubmissions.map((s) => `${s.activityId || ''}::${s.studentId || ''}`)
  );

  for (const item of queuedItems) {
    if (existingClientUuids.has(item.clientSubmissionUuid)) {
      continue;
    }
    const key = `${item.activityId}::${item.studentId}`;
    if (existingActivityStudentKeys.has(key)) {
      continue;
    }

    merged.unshift({
      id: `local-${item.clientSubmissionUuid}`,
      activityId: item.activityId,
      studentId: item.studentId,
      studentName: item.studentName,
      studentInitials: item.studentInitials,
      section: item.section,
      exercise: item.exercise,
      submittedDate: formatDisplayDate(item.createdAtIso),
      status: 'Pending Review',
      preliminaryScore: item.preliminaryScore,
      completedRepsOrDuration: item.completedRepsOrDuration,
      dataSource: 'live_mediapipe_pose',
      sessionMetrics: item.sessionMetrics,
      facialVerificationStatus:
        item.facialVerificationStatus ||
        item.sessionMetrics?.facialVerificationStatus ||
        'verified',
      facialMatchConfidence:
        item.facialMatchConfidence ??
        item.sessionMetrics?.facialMatchConfidence,
      facialVerifiedAt:
        item.facialVerifiedAt || item.sessionMetrics?.facialVerifiedAt,
      clientSubmissionUuid: item.clientSubmissionUuid,
      syncStatus: 'pending_sync',
    });
  }

  return merged;
}

export const PENDING_APPROVAL_REGISTRATION_MESSAGE =
  'Your registration has been submitted successfully. Your account is currently pending administrator approval. You will be able to log in once your registration has been approved.';

export const PENDING_APPROVAL_LOGIN_MESSAGE =
  'Account Pending Approval: Your registration has been submitted and is currently pending administrator approval. You will be able to log in once your registration has been approved.';

export const REJECTED_ACCOUNT_LOGIN_MESSAGE =
  'Account Rejected: Your registration request was rejected by the administrator. Please contact the PE Department administration for assistance.';

export interface AccountAccessEvaluation {
  allowed: boolean;
  status: ApprovalStatus;
  message: string | null;
  errorMessage?: string;
}

/**
 * Evaluates whether a user profile is permitted to access the authenticated application.
 * Enforces administrator approval across ALL roles ('student', 'teacher', 'admin').
 */
export function evaluateAccountAccess(
  profile: Partial<UserProfileRecord> | null | undefined
): AccountAccessEvaluation {
  if (!profile) {
    return {
      allowed: false,
      status: 'pending',
      message: PENDING_APPROVAL_LOGIN_MESSAGE,
      errorMessage: PENDING_APPROVAL_LOGIN_MESSAGE,
    };
  }

  if (profile.approvalStatus === 'pending') {
    return {
      allowed: false,
      status: 'pending',
      message: PENDING_APPROVAL_LOGIN_MESSAGE,
      errorMessage: PENDING_APPROVAL_LOGIN_MESSAGE,
    };
  }

  if (profile.approvalStatus === 'rejected') {
    return {
      allowed: false,
      status: 'rejected',
      message: REJECTED_ACCOUNT_LOGIN_MESSAGE,
      errorMessage: REJECTED_ACCOUNT_LOGIN_MESSAGE,
    };
  }

  return {
    allowed: true,
    status: 'approved',
    message: null,
  };
}

/**
 * Builds the initial profile record for a newly registered account.
 * Regardless of requestedRole ('student', 'teacher', or 'admin'), new registrations:
 *  1. Never self-grant administrative or teacher privileges from client input.
 *  2. Always receive `approval_status = 'pending'` until approved by an administrator.
 */
export function buildNewRegistrationProfileRow(input: {
  id?: string;
  userId?: string;
  email: string;
  fullName?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  idNumber?: string | null;
  section?: string | null;
  department?: string | null;
  requestedRole?: UserRole;
  preAuthorizedRole?: UserRole;
}): Record<string, unknown> {
  const safeRole: UserRole =
    input.preAuthorizedRole === 'admin'
      ? 'admin'
      : input.preAuthorizedRole === 'teacher'
      ? 'teacher'
      : 'student';

  const assembledName =
    (input.fullName || '').trim() ||
    formatFullName(input.firstName || '', input.middleName, input.lastName || '') ||
    'Campus User';
  const idNum = (input.idNumber || '').trim() || null;

  return {
    id: input.id || input.userId || '',
    email: (input.email || '').trim().toLowerCase(),
    full_name: assembledName,
    initials: computeInitials(assembledName),
    role: safeRole,
    approval_status: 'pending',
    student_number: safeRole === 'student' ? normalizeStudentNumber(idNum) : null,
    instructor_id: safeRole === 'teacher' ? idNum || 'FAC-2026-019' : null,
    admin_id: safeRole === 'admin' ? idNum || 'ADM-2026-001' : null,
    section: (input.section || '').trim() || 'BSIT 1A - PE 1',
    department:
      (input.department || '').trim() ||
      (safeRole === 'admin'
        ? 'Office of the Administrator'
        : 'Physical Education Department'),
    campus: 'CvSU-CCAT Campus',
  };
}

export interface AdminClassInput {
  code: string;
  name: string;
  section: string;
  department?: string;
  teacherId?: string;
}

export interface AdminClassModel {
  id: string;
  code: string;
  name: string;
  section: string;
  department: string;
  totalStudents: number;
  teacherId?: string;
  createdBy?: string;
  createdAt?: string;
  embeddedClassRequests?: TeacherClassAccessRequest[];
}

export interface AdminClassValidationResult {
  valid: boolean;
  errorMessage?: string;
  payload?: {
    code: string;
    name: string;
    section: string;
    department: string;
    total_students: number;
    created_by: string | null;
    teacher_id: string | null;
    description: string;
  };
}

/**
 * Validates admin authorization, required fields, and duplicate section prevention
 * before inserting a class into `public.classes`.
 */
export function validateAndBuildAdminClassPayload(
  input: AdminClassInput,
  callerProfile?: Partial<UserProfileRecord> | null,
  existingSections: string[] = []
): AdminClassValidationResult {
  if (callerProfile) {
    if (callerProfile.role !== 'admin') {
      return {
        valid: false,
        errorMessage:
          'Unauthorized: Only administrator accounts can create class sections.',
      };
    }
    if (callerProfile.approvalStatus && callerProfile.approvalStatus !== 'approved') {
      return {
        valid: false,
        errorMessage:
          'Unauthorized: Your administrator account must be approved before managing classes.',
      };
    }
  }

  const code = (input.code || '').trim().toUpperCase();
  const name = (input.name || '').trim();
  const section = (input.section || '').trim();
  const department =
    (input.department || '').trim() || 'Physical Education Department';

  if (!code || !name || !section) {
    return {
      valid: false,
      errorMessage:
        'Missing Required Fields: Please provide Course Code, Subject Title, and Section Designation.',
    };
  }

  if (section.length < 2 || name.length < 2) {
    return {
      valid: false,
      errorMessage:
        'Invalid Class Details: Subject Title and Section Designation must be at least 2 characters long.',
    };
  }

  const normalizedSection = section.toLowerCase();
  const isDuplicate = existingSections.some(
    (s) => s.trim().toLowerCase() === normalizedSection
  );
  if (isDuplicate) {
    return {
      valid: false,
      errorMessage: `Duplicate Class Section: Section "${section}" already exists.`,
    };
  }

  const descriptionJson = JSON.stringify({
    code,
    subjectName: name,
    section,
    department,
    totalStudents: 30,
  });

  return {
    valid: true,
    payload: {
      code,
      name,
      section,
      department,
      total_students: 30,
      created_by: callerProfile?.id || null,
      teacher_id: input.teacherId || null,
      description: descriptionJson,
    },
  };
}

/**
 * Maps a raw `public.classes` row (either full schema or legacy description-backed row)
 * into a strongly-typed `AdminClassModel`.
 */
export function mapClassRowToAdminClassModel(
  row: Record<string, unknown>
): AdminClassModel {
  let parsedDesc: {
    code?: string;
    subjectName?: string;
    section?: string;
    department?: string;
    totalStudents?: number;
    teacherId?: string;
    classRequests?: TeacherClassAccessRequest[];
  } | null = null;

  if (typeof row.description === 'string') {
    const trimmedDesc = row.description.trim();
    if (trimmedDesc.startsWith('{')) {
      try {
        parsedDesc = JSON.parse(trimmedDesc);
      } catch {
        parsedDesc = null;
      }
    } else if (trimmedDesc.includes('|')) {
      const parts = trimmedDesc.split('|').map((p) => p.trim());
      parsedDesc = {
        code: parts[0] || undefined,
        subjectName: parts[1] || undefined,
        department: parts[2] || undefined,
      };
    }
  }

  const rawSection =
    typeof row.section === 'string' && row.section.trim()
      ? row.section.trim()
      : parsedDesc?.section || String(row.name || 'BSIT 1A - PE 1');

  const rawName =
    parsedDesc?.subjectName ||
    (typeof row.section === 'string' && row.section.trim()
      ? String(row.name || 'Movement Enhancement')
      : String(row.name || 'Movement Enhancement'));

  const rawCode =
    typeof row.code === 'string' && row.code.trim()
      ? row.code.trim()
      : parsedDesc?.code || 'PE 1';

  const rawDepartment =
    typeof row.department === 'string' && row.department.trim()
      ? row.department.trim()
      : parsedDesc?.department || 'Physical Education Department';

  const rawStudents =
    typeof row.total_students === 'number'
      ? row.total_students
      : parsedDesc?.totalStudents ?? 30;

  const rawTeacherId =
    row.teacher_id
      ? String(row.teacher_id)
      : parsedDesc?.teacherId
      ? String(parsedDesc.teacherId)
      : undefined;

  return {
    id: String(row.id),
    code: rawCode,
    name: rawName,
    section: rawSection,
    department: rawDepartment,
    totalStudents: rawStudents,
    teacherId: rawTeacherId,
    createdBy: row.created_by ? String(row.created_by) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
    embeddedClassRequests: Array.isArray(parsedDesc?.classRequests)
      ? parsedDesc!.classRequests
      : undefined,
  };
}

/**
 * Maps a raw `public.teacher_class_requests` row into a `TeacherClassAccessRequest`.
 */
export function mapRowToTeacherClassRequest(
  row: Record<string, unknown>
): TeacherClassAccessRequest {
  const teacherName = String(row.teacher_name || row.teacherName || 'Instructor');
  const rawStatus = String(row.status || 'pending').toLowerCase().trim();
  const status: ApprovalStatus =
    rawStatus === 'approved'
      ? 'approved'
      : rawStatus === 'rejected'
      ? 'rejected'
      : 'pending';

  return {
    id: String(row.id || generateClientUuid()),
    teacherId: String(row.teacher_id || row.teacherId || ''),
    teacherName,
    teacherEmail: String(row.teacher_email || row.teacherEmail || '')
      .trim()
      .toLowerCase(),
    teacherInitials: String(
      row.teacher_initials || row.teacherInitials || computeInitials(teacherName)
    ),
    instructorId: row.instructor_id
      ? String(row.instructor_id)
      : row.instructorId
      ? String(row.instructorId)
      : 'FAC-2026-019',
    department: row.department
      ? String(row.department)
      : 'Physical Education Department',
    section: String(row.section || '').trim(),
    classId: row.class_id
      ? String(row.class_id)
      : row.classId
      ? String(row.classId)
      : null,
    status,
    requestedAt: String(
      row.requested_at || row.requestedAt || new Date().toISOString()
    ),
    reviewedAt: row.reviewed_at
      ? String(row.reviewed_at)
      : row.reviewedAt
      ? String(row.reviewedAt)
      : null,
    reviewedBy: row.reviewed_by
      ? String(row.reviewed_by)
      : row.reviewedBy
      ? String(row.reviewedBy)
      : null,
  };
}

/**
 * Merges server and local teacher class access requests, deduplicating by
 * `(teacherEmail || teacherId, section)` and preferring the most recently reviewed/updated record.
 */
export function mergeTeacherClassRequests(
  serverRequests: TeacherClassAccessRequest[],
  localRequests: TeacherClassAccessRequest[] = []
): TeacherClassAccessRequest[] {
  const map = new Map<string, TeacherClassAccessRequest>();

  const makeKey = (req: TeacherClassAccessRequest) => {
    const teacherKey =
      (req.teacherEmail || '').trim().toLowerCase() ||
      (req.teacherId || '').trim();
    const secKey = (req.section || '').trim().toLowerCase();
    return `${teacherKey}::${secKey}`;
  };

  for (const sReq of serverRequests) {
    const k = makeKey(sReq);
    if (!k) continue;
    map.set(k, sReq);
  }

  for (const lReq of localRequests) {
    const k = makeKey(lReq);
    if (!k) continue;
    const existing = map.get(k);
    if (!existing) {
      map.set(k, lReq);
    } else {
      const existingTime = new Date(
        existing.reviewedAt || existing.requestedAt || 0
      ).getTime();
      const localTime = new Date(
        lReq.reviewedAt || lReq.requestedAt || 0
      ).getTime();
      if (localTime >= existingTime) {
        map.set(k, lReq);
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()
  );
}

export interface TeacherSectionAccessEvaluation {
  canSelect: boolean;
  status: 'assigned' | 'pending' | 'rejected' | 'unassigned';
  request?: TeacherClassAccessRequest;
}

/**
 * Evaluates whether a teacher has approved access to select and publish activities
 * for a given class `section`.
 * A teacher can only select `section` if:
 *  1. An approved `TeacherClassAccessRequest` exists for `(teacher, section)`, OR
 *  2. The `AdminClassModel` for `section` has `teacherId === teacherProfile.id`.
 * Otherwise, the section is disabled (`canSelect: false`) and requires requesting admin approval.
 */
export function resolveTeacherSectionAccess(
  section: string,
  teacherProfile: Partial<UserProfileRecord> | null | undefined,
  adminClasses: AdminClassModel[] = [],
  classRequests: TeacherClassAccessRequest[] = []
): TeacherSectionAccessEvaluation {
  const normalizedSec = (section || '').trim().toLowerCase();
  if (!normalizedSec || !teacherProfile) {
    return { canSelect: false, status: 'unassigned' };
  }

  const teacherId = (teacherProfile.id || '').trim();
  const teacherEmail = (teacherProfile.email || '').trim().toLowerCase();

  const matchingReq = classRequests.find((req) => {
    const reqSec = (req.section || '').trim().toLowerCase();
    if (reqSec !== normalizedSec) return false;
    const sameId = Boolean(teacherId && req.teacherId === teacherId);
    const sameEmail = Boolean(
      teacherEmail && req.teacherEmail.trim().toLowerCase() === teacherEmail
    );
    return sameId || sameEmail;
  });

  if (matchingReq) {
    if (matchingReq.status === 'approved') {
      return { canSelect: true, status: 'assigned', request: matchingReq };
    }
    if (matchingReq.status === 'pending') {
      return { canSelect: false, status: 'pending', request: matchingReq };
    }
    if (matchingReq.status === 'rejected') {
      return { canSelect: false, status: 'rejected', request: matchingReq };
    }
  }

  const matchingClass = adminClasses.find(
    (c) => c.section.trim().toLowerCase() === normalizedSec
  );
  if (
    matchingClass &&
    matchingClass.teacherId &&
    teacherId &&
    matchingClass.teacherId === teacherId
  ) {
    return { canSelect: true, status: 'assigned' };
  }

  return { canSelect: false, status: 'unassigned' };
}

/**
 * Unifies registered teacher profiles (`public.profiles`) with pre-authorized
 * faculty email records (`public.authorized_teacher_emails`).
 * Also promotes any registered profile whose email matches `authorized_teacher_emails`
 * even if its `role` column was still `'student'`.
 */
export function unifyFacultyRoster(
  profileRows: Record<string, unknown>[],
  authorizedEmailRows: Record<string, unknown>[] = []
): UserProfileRecord[] {
  const authorizedMap = new Map<string, Record<string, unknown>>();
  for (const authRow of authorizedEmailRows) {
    const email = String(authRow.email || '')
      .trim()
      .toLowerCase();
    if (email) {
      authorizedMap.set(email, authRow);
    }
  }

  const matchedEmails = new Set<string>();
  const unified: UserProfileRecord[] = [];

  for (const row of profileRows) {
    const mapped = mapRowToProfileRecord(row);
    const emailKey = mapped.email.trim().toLowerCase();
    const authMatch = emailKey ? authorizedMap.get(emailKey) : undefined;

    if (mapped.role === 'teacher' || authMatch) {
      if (emailKey) {
        matchedEmails.add(emailKey);
      }
      unified.push({
        ...mapped,
        role: 'teacher',
        instructorId:
          authMatch?.instructor_id && (!row.instructor_id || mapped.instructorId === 'FAC-2026-019')
            ? String(authMatch.instructor_id)
            : mapped.instructorId || 'FAC-2026-019',
        department:
          authMatch?.department && !row.department
            ? String(authMatch.department)
            : mapped.department || 'Physical Education Department',
      });
    }
  }

  for (const [emailKey, authRow] of authorizedMap.entries()) {
    if (matchedEmails.has(emailKey)) continue;

    const rawName = authRow.full_name ? String(authRow.full_name).trim() : '';
    const derivedName =
      rawName ||
      emailKey
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (l) => l.toUpperCase());

    unified.push({
      id: String(authRow.id || `preauth-${emailKey}`),
      email: emailKey,
      fullName: derivedName,
      initials: computeInitials(derivedName),
      role: 'teacher',
      approvalStatus: 'pending',
      instructorId: authRow.instructor_id
        ? String(authRow.instructor_id)
        : 'FAC-2026-019',
      section: 'BSIT 1A - PE 1',
      department: authRow.department
        ? String(authRow.department)
        : 'Physical Education Department',
      campus: 'CvSU-CCAT Campus',
      avatarUrl: null,
      createdAt: authRow.added_at
        ? String(authRow.added_at)
        : authRow.created_at
        ? String(authRow.created_at)
        : undefined,
    });
  }

  return unified.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/**
 * Checks whether a database error represents a PostgreSQL Row-Level Security (RLS)
 * policy violation (`42501` or `"new row violates row-level security policy"`).
 */
export function isRlsPolicyViolationError(
  errorMessage?: unknown,
  errorCode?: string | null
): boolean {
  if (errorCode === '42501') return true;
  if (!errorMessage) return false;
  const lower = String(errorMessage).toLowerCase();
  return (
    lower.includes('row-level security') ||
    lower.includes('violates row-level security policy') ||
    lower.includes('permission denied')
  );
}

/**
 * Merges server-fetched class sections with locally persisted custom admin classes
 * (`@pemotion/admin_custom_classes_v1`), deduplicating by `id` and case-insensitive `section`.
 */
export function mergeServerAndLocalAdminClasses(
  serverClasses: AdminClassModel[],
  localClasses: AdminClassModel[] = []
): AdminClassModel[] {
  const bySection = new Map<string, AdminClassModel>();
  const byId = new Set<string>();

  for (const sClass of serverClasses) {
    const key = sClass.section.trim().toLowerCase();
    if (!key) continue;
    bySection.set(key, sClass);
    byId.add(sClass.id);
  }

  for (const lClass of localClasses) {
    const key = lClass.section.trim().toLowerCase();
    if (!key) continue;
    if (!bySection.has(key) && !byId.has(lClass.id)) {
      bySection.set(key, lClass);
      byId.add(lClass.id);
    } else if (byId.has(lClass.id)) {
      // Local edit of an existing class overrides stale server attributes
      for (const [secKey, existing] of bySection.entries()) {
        if (existing.id === lClass.id && secKey !== key) {
          bySection.delete(secKey);
        }
      }
      bySection.set(key, lClass);
    }
  }

  return Array.from(bySection.values());
}

/**
 * Defense-in-depth client-side section filter for student activity rows.
 * Ensures a student only sees activities matching their current assigned `profile.section`
 * (case-insensitive trimmed match), preventing stale `class_memberships` rows from leaking
 * activities from previous sections.
 */
export function filterStudentSectionActivityRows<
  T extends Record<string, unknown>
>(rows: T[], studentSection?: string | null): T[] {
  const normalizedTarget = (studentSection || 'BSIT 1A - PE 1')
    .trim()
    .toLowerCase();
  return rows.filter((row) => {
    const rowSection = String(row.section || 'BSIT 1A - PE 1')
      .trim()
      .toLowerCase();
    return rowSection === normalizedTarget;
  });
}

/**
 * Returns the AsyncStorage cache key for a given user ID.
 */
export function getUserCacheKey(userId: string): string {
  return `@pemotion/phase3/user_cache_v1:${userId}`;
}

export interface DeduplicatedActivityRowsResult<
  T extends Record<string, unknown>
> {
  uniqueRows: T[];
  duplicateIds: string[];
}

/**
 * Deduplicates raw `public.activities` rows (assumed ordered by `created_at` descending)
 * by `(lower(trim(section)), lower(trim(exercise_type)), lower(trim(title)))` and filters
 * out any locally deleted activity IDs.
 * Keeps the row that has student submissions (if any) or the newest row, and returns
 * `duplicateIds` so duplicate rows can also be removed from Supabase `public.activities`.
 */
export function deduplicateActivityRows<T extends Record<string, unknown>>(
  rows: T[],
  activityIdsWithSubmissions: Set<string> = new Set(),
  deletedActivityIds: Set<string> = new Set()
): DeduplicatedActivityRowsResult<T> {
  const seenByKey = new Map<string, { index: number; row: T }>();
  const uniqueRows: T[] = [];
  const duplicateIds: string[] = [];

  for (const row of rows) {
    const rowId = String(row.id || '').trim();
    if (rowId && deletedActivityIds.has(rowId)) {
      continue;
    }

    const sectionKey = String(row.section || 'BSIT 1A - PE 1')
      .trim()
      .toLowerCase();
    const exerciseKey = String(row.exercise_type || row.title || '')
      .trim()
      .toLowerCase();
    const titleKey = String(row.title || exerciseKey)
      .trim()
      .toLowerCase();
    const compositeKey = `${sectionKey}::${exerciseKey}::${titleKey}`;

    const existing = seenByKey.get(compositeKey);
    if (!existing) {
      seenByKey.set(compositeKey, { index: uniqueRows.length, row });
      uniqueRows.push(row);
    } else {
      const existingId = String(existing.row.id || '').trim();
      const existingHasSubs = Boolean(
        existingId && activityIdsWithSubmissions.has(existingId)
      );
      const currentHasSubs = Boolean(
        rowId && activityIdsWithSubmissions.has(rowId)
      );

      if (currentHasSubs && !existingHasSubs) {
        // Prefer the row that has student submissions and mark the unsubmitted duplicate for cleanup
        if (existingId) {
          duplicateIds.push(existingId);
        }
        uniqueRows[existing.index] = row;
        seenByKey.set(compositeKey, { index: existing.index, row });
      } else {
        if (rowId) {
          duplicateIds.push(rowId);
        }
      }
    }
  }

  return { uniqueRows, duplicateIds };
}

/**
 * Computes the accurate student notification count without double-counting
 * pending activities that also fall within the 2–3 day deadline reminder window.
 */
export function computeStudentNotificationCount(
  pendingActivities: Pick<Activity, 'id'>[],
  gradedSubmissions: Pick<Submission, 'id'>[] = []
): number {
  const uniquePendingIds = new Set(pendingActivities.map((a) => a.id));
  const uniqueGradedIds = new Set(gradedSubmissions.map((s) => s.id));
  return uniquePendingIds.size + uniqueGradedIds.size;
}

export const MASTER_SCHEMA_MIGRATION_PATH =
  'supabase/migrations/20261128000001_sync_all_schema_columns_and_exercises.sql';

export interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

/**
 * Returns true when a Supabase/PostgREST error indicates a missing column or stale schema cache.
 */
export function isLegacySchemaColumnError(
  error: SupabaseErrorLike | null | undefined
): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

/**
 * Returns true when a PostgreSQL error is a CHECK constraint violation (e.g., outdated exercise_type constraint).
 */
export function isExerciseTypeCheckConstraintError(
  error: SupabaseErrorLike | null | undefined
): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '23514' ||
    msg.includes('activities_exercise_type_check') ||
    msg.includes('submissions_exercise_type_check') ||
    msg.includes('check constraint')
  );
}

/**
 * Builds the final user-facing Error for activity creation failures.
 * Never masks a fallback insert error with an earlier missing-column error.
 */
export function formatActivityCreateError(
  primaryError: SupabaseErrorLike | null | undefined,
  fallbackError?: SupabaseErrorLike | null | undefined
): Error {
  const effectiveError = fallbackError ?? primaryError;
  if (isExerciseTypeCheckConstraintError(effectiveError)) {
    return new Error(
      `Database schema is outdated for this exercise type (PostgreSQL check constraint violation). Please run ${MASTER_SCHEMA_MIGRATION_PATH} in the Supabase SQL Editor to enable all 9 exercises and refresh the schema cache.`
    );
  }
  return new Error(
    `Could not create activity: ${effectiveError?.message || 'Unknown database error'}`
  );
}

/**
 * Builds the final user-facing Error for submission upsert failures without masking fallback errors.
 */
export function formatSubmissionUpsertError(
  primaryError: SupabaseErrorLike | null | undefined,
  fallbackError?: SupabaseErrorLike | null | undefined
): Error {
  const effectiveError = fallbackError ?? primaryError;
  if (isExerciseTypeCheckConstraintError(effectiveError)) {
    return new Error(
      `Database schema is outdated for this exercise submission (PostgreSQL check constraint violation). Please run ${MASTER_SCHEMA_MIGRATION_PATH} in the Supabase SQL Editor to enable all 9 exercises and refresh the schema cache.`
    );
  }
  return new Error(
    effectiveError?.message || 'Failed to save submission to cloud.'
  );
}

/**
 * Merges locally persisted custom rubrics into fetched activity rows whenever the
 * remote database row has a null/undefined `rubric` column (legacy schema fallback).
 */
export function mergeCachedActivityRubrics<T extends Record<string, unknown>>(
  rows: T[],
  cachedRubrics: Record<string, ActivityRubric>
): T[] {
  if (!cachedRubrics || Object.keys(cachedRubrics).length === 0) {
    return rows;
  }
  return rows.map((row) => {
    if (row.rubric !== null && row.rubric !== undefined) {
      return row;
    }
    const id = row.id ? String(row.id) : '';
    const cached = id ? cachedRubrics[id] : undefined;
    if (!cached) {
      return row;
    }
    return {
      ...row,
      rubric: cached,
    };
  });
}

export interface ActivityInsertFallbackResult {
  data: Record<string, unknown> | null;
  error: SupabaseErrorLike | null;
}

/**
 * Executes activity creation with legacy-column fallback while ensuring:
 *  1. Fallback errors are NEVER masked by the earlier missing-column error.
 *  2. Check constraint violations (23514) return actionable migration guidance.
 *  3. Successful fallback inserts invoke `onFallbackSuccess` so custom rubrics are cached locally.
 */
export async function executeActivityInsertWithFallback(options: {
  rubricToSave: ActivityRubric;
  targetReps: number | null;
  targetDurationSeconds: number | null;
  primaryInsert: () => Promise<ActivityInsertFallbackResult>;
  fallbackInsert: () => Promise<ActivityInsertFallbackResult>;
  onFallbackSuccess?: (
    activityId: string,
    rubric: ActivityRubric
  ) => Promise<void> | void;
}): Promise<Activity> {
  const {
    rubricToSave,
    targetReps,
    targetDurationSeconds,
    primaryInsert,
    fallbackInsert,
    onFallbackSuccess,
  } = options;

  const { data, error } = await primaryInsert();

  if (!error && data) {
    return mapActivityRowToModel(data, 'teacher', new Set(), new Map());
  }

  if (isLegacySchemaColumnError(error)) {
    const fallbackResult = await fallbackInsert();

    if (!fallbackResult.error && fallbackResult.data) {
      const createdId = fallbackResult.data.id
        ? String(fallbackResult.data.id)
        : '';
      if (createdId && onFallbackSuccess) {
        await onFallbackSuccess(createdId, rubricToSave);
      }

      return mapActivityRowToModel(
        {
          ...fallbackResult.data,
          rubric: rubricToSave,
          target_reps: targetReps,
          target_duration_seconds: targetDurationSeconds,
        },
        'teacher',
        new Set(),
        new Map()
      );
    }

    throw formatActivityCreateError(error, fallbackResult.error);
  }

  throw formatActivityCreateError(error);
}

export interface SubmissionUpsertInput {
  clientSubmissionUuid: string;
  activityId: string;
  studentId: string;
  studentName: string;
  studentInitials: string;
  section: string;
  exerciseType: ExerciseType;
  completedRepsOrDuration: string;
  preliminaryScore: number;
  sessionMetrics: ExerciseSessionMetrics;
  submittedAtIso: string;
  facialVerificationStatus?: 'verified' | 'failed' | 'bypassed_review';
  facialMatchConfidence?: number | null;
}

export interface SubmissionUpsertPayloads {
  fullPayload: Record<string, unknown>;
  phase3Payload: Record<string, unknown>;
  minimalBaselinePayload: Record<string, unknown>;
}

/**
 * Builds full and legacy-safe Supabase upsert payloads for `public.submissions`.
 * Preserves biometric verification metadata and completion summary inside `session_metrics`
 * JSONB so zero data is lost even when newer top-level columns are absent from the remote schema.
 */
export function buildSubmissionUpsertPayloads(
  input: SubmissionUpsertInput
): SubmissionUpsertPayloads {
  const facialVerificationStatus =
    input.facialVerificationStatus ||
    input.sessionMetrics.facialVerificationStatus ||
    'verified';
  const facialMatchConfidence =
    input.facialMatchConfidence ??
    input.sessionMetrics.facialMatchConfidence ??
    null;

  const targetCompletionPercentage = Math.min(
    100,
    Math.round(
      (isTimedHoldExercise(input.sessionMetrics.exerciseType)
        ? input.sessionMetrics.validHoldSeconds /
          Math.max(1, input.sessionMetrics.targetCount)
        : input.sessionMetrics.completedReps /
          Math.max(1, input.sessionMetrics.targetCount)) * 100
    )
  );

  const enrichedSessionMetrics: ExerciseSessionMetrics = {
    ...input.sessionMetrics,
    facialVerificationStatus,
    ...(facialMatchConfidence !== null
      ? { facialMatchConfidence }
      : {}),
    completedRepsOrDuration: input.completedRepsOrDuration,
  };

  const minimalBaselinePayload: Record<string, unknown> = {
    client_submission_uuid: input.clientSubmissionUuid,
    activity_id: input.activityId,
    student_id: input.studentId,
    student_name: input.studentName,
    student_initials: input.studentInitials,
    section: input.section,
    exercise_type: input.exerciseType,
    reps_completed: input.sessionMetrics.completedReps,
    hold_duration_seconds: input.sessionMetrics.validHoldSeconds,
    target_completion_percentage: targetCompletionPercentage,
    form_accuracy_percentage: input.sessionMetrics.formAccuracyPercent,
    preliminary_score: input.preliminaryScore,
    data_source: 'live_mediapipe_pose',
    session_metrics: enrichedSessionMetrics,
    status: 'Pending Review',
    submitted_at: input.submittedAtIso,
  };

  const phase3Payload: Record<string, unknown> = {
    ...minimalBaselinePayload,
    completed_reps_or_duration: input.completedRepsOrDuration,
  };

  const fullPayload: Record<string, unknown> = {
    ...phase3Payload,
    computed_score: input.preliminaryScore,
    facial_verification_status: facialVerificationStatus,
    facial_match_confidence: facialMatchConfidence,
    assessment_data: enrichedSessionMetrics,
  };

  return {
    fullPayload,
    phase3Payload,
    minimalBaselinePayload,
  };
}

export interface SubmissionUpsertExecutionResult {
  data: Record<string, unknown> | null;
  error: SupabaseErrorLike | null;
  formattedError: Error | null;
  usedFallback: boolean;
}

/**
 * Executes a `public.submissions` upsert with automatic schema-cache / missing-column fallback.
 * Shared by both direct submission persistence and offline outbox sync.
 */
export async function executeSubmissionUpsertWithFallback(
  input: SubmissionUpsertInput,
  runUpsert: (
    payload: Record<string, unknown>
  ) => Promise<{
    data: Record<string, unknown> | null;
    error: SupabaseErrorLike | null;
  }>
): Promise<SubmissionUpsertExecutionResult> {
  const { fullPayload, phase3Payload, minimalBaselinePayload } =
    buildSubmissionUpsertPayloads(input);

  const primaryResult = await runUpsert(fullPayload);
  if (!primaryResult.error) {
    return {
      data: primaryResult.data,
      error: null,
      formattedError: null,
      usedFallback: false,
    };
  }

  if (!isLegacySchemaColumnError(primaryResult.error)) {
    return {
      data: null,
      error: primaryResult.error,
      formattedError: formatSubmissionUpsertError(primaryResult.error),
      usedFallback: false,
    };
  }

  const primaryMsg = String(primaryResult.error.message || '').toLowerCase();
  const skipPhase3 = primaryMsg.includes('completed_reps_or_duration');

  let fallbackResult = skipPhase3
    ? await runUpsert(minimalBaselinePayload)
    : await runUpsert(phase3Payload);

  if (
    !skipPhase3 &&
    fallbackResult.error &&
    isLegacySchemaColumnError(fallbackResult.error)
  ) {
    fallbackResult = await runUpsert(minimalBaselinePayload);
  }

  if (!fallbackResult.error) {
    return {
      data: fallbackResult.data,
      error: null,
      formattedError: null,
      usedFallback: true,
    };
  }

  return {
    data: null,
    error: fallbackResult.error,
    formattedError: formatSubmissionUpsertError(
      primaryResult.error,
      fallbackResult.error
    ),
    usedFallback: true,
  };
}

/**
 * Strictly validates an admin-entered student number BEFORE normalization.
 * Strips hyphens and spaces, then requires exactly 9 numeric digits (e.g. '202310668').
 */
export function validateAdminStudentNumberInput(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const cleaned = String(raw || '').trim().replace(/[-\s]/g, '');
  if (!/^\d{9}$/.test(cleaned)) {
    return {
      valid: false,
      normalized: '',
      error: 'Student Number must be exactly 9 numeric digits (e.g. 202310668).',
    };
  }
  return {
    valid: true,
    normalized: cleaned,
  };
}

/**
 * Computes institutional completion/grading rate percentage for the Admin Dashboard.
 * Returns 0 when there are no submissions (never a fabricated default like 88%).
 */
export function computeAdminCompletionRatePercent(
  submissions: Submission[]
): number {
  if (!submissions || submissions.length === 0) {
    return 0;
  }
  const gradedCount = submissions.filter((s) => s.status === 'Graded').length;
  return Math.round((gradedCount / submissions.length) * 100);
}

/**
 * Two-pass rubric resolution for a submission:
 *  1. Exact match on `activity.id === submission.activityId` first.
 *  2. Fallback to matching `exerciseType === submission.exercise && section === submission.section`.
 */
export function resolveRubricForSubmission(
  submission: Submission | null | undefined,
  activities: Activity[]
): ActivityRubric | undefined {
  if (!submission || !activities || activities.length === 0) {
    return undefined;
  }
  const exactMatch = activities.find((a) => a.id === submission.activityId);
  if (exactMatch?.rubric) {
    return exactMatch.rubric;
  }
  const fallbackMatch = activities.find(
    (a) =>
      a.exerciseType === submission.exercise && a.section === submission.section
  );
  return fallbackMatch?.rubric;
}

/**
 * Checks whether a teacher is currently authorized to manage a given class section.
 */
export function isTeacherAuthorizedForSection(
  section: string,
  teacherProfile: UserProfileRecord | null | undefined,
  adminClasses: AdminClassModel[],
  teacherClassRequests: TeacherClassAccessRequest[]
): boolean {
  return resolveTeacherSectionAccess(
    section,
    teacherProfile,
    adminClasses,
    teacherClassRequests
  ).canSelect;
}

/**
 * Computes the Supabase `public.classes` update payload when an Admin approves or revokes
 * a teacher's class section access request.
 * Ensures revoking (`status === 'rejected'`) explicitly clears `teacher_id: null` when the
 * revoked teacher is currently assigned to that class.
 */
export function buildTeacherClassAccessUpdatePatch(
  mappedClass: AdminClassModel,
  updatedReq: TeacherClassAccessRequest,
  status: ApprovalStatus
): {
  description: string;
  teacher_id?: string | null;
} {
  const mergedEmbedded = mergeTeacherClassRequests(
    mappedClass.embeddedClassRequests || [],
    [updatedReq]
  );
  const isRevokingAssignedTeacher =
    status === 'rejected' &&
    Boolean(mappedClass.teacherId) &&
    mappedClass.teacherId === updatedReq.teacherId;

  const nextTeacherId =
    status === 'approved'
      ? updatedReq.teacherId
      : isRevokingAssignedTeacher
      ? undefined
      : mappedClass.teacherId;

  const description = JSON.stringify({
    code: mappedClass.code,
    subjectName: mappedClass.name,
    section: mappedClass.section,
    department: mappedClass.department,
    totalStudents: mappedClass.totalStudents,
    ...(nextTeacherId ? { teacherId: nextTeacherId } : {}),
    classRequests: mergedEmbedded,
  });

  if (status === 'approved' && updatedReq.teacherId) {
    return { description, teacher_id: updatedReq.teacherId };
  }
  if (isRevokingAssignedTeacher) {
    return { description, teacher_id: null };
  }
  return { description };
}





