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
      : rawApproval === 'rejected'
      ? 'rejected'
      : rawApproval === 'pending'
      ? (safeRole === 'admin' ? 'approved' : 'pending')
      : 'approved'; // Default legacy rows without explicit 'pending' status to 'approved'

  return {
    id: String(row.id),
    email: String(row.email || ''),
    fullName,
    initials,
    role: safeRole,
    approvalStatus,
    studentNumber: row.student_number ? String(row.student_number) : '2026-00142',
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
    studentId: record.studentNumber || '2026-00142',
    program: record.program || 'BS Information Technology',
    section: record.section || 'BSIT 1A - PE 1',
    campus: record.campus || 'CvSU-CCAT Campus',
    avatarUrl: record.avatarUrl || null,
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
  if (typeof targetDescription !== 'string') {
    return exerciseType === 'Plank' ? 30 : 15;
  }
  const match = targetDescription.match(/(\d+)/);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (exerciseType === 'Plank') {
      if (parsed >= 5 && parsed <= 600) return parsed;
    } else {
      if (parsed >= 1 && parsed <= 300) return parsed;
    }
  }
  return exerciseType === 'Plank' ? 30 : 15;
}

export interface AssessmentEligibility {
  canStart: boolean;
  reason:
    | 'available'
    | 'activity_closed'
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
 *  1. Ongoing activity + no submission -> permits assessment.
 *  2. Closed activity -> blocks assessment regardless of student state.
 *  3. Student submission exists + Graded -> blocks assessment (immutable grade).
 *  4. Student submission exists + Pending Review -> blocks resubmission while under review.
 *  5. Teacher role -> preview only (teachers do not take student assessments).
 */
export function determineAssessmentEligibility(
  activity: Activity | null,
  studentSubmission?: Submission | null,
  userRole: UserRole = 'student'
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

  // 3. Ongoing activity with no submission permits assessment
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

  // Repetition exercises (Squat, Push-up, Jumping Jack, Lunges) prefer rawReps;
  // Duration exercises (Plank) prefer rawDuration. Avoids contradictory cross-assignment targets.
  let targetValue: number;
  if (exerciseType === 'Plank') {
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

  return {
    id,
    title: exerciseType,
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
    completedRepsOrDuration: String(row.completed_reps_or_duration || ''),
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
      clientSubmissionUuid: item.clientSubmissionUuid,
      syncStatus: 'pending_sync',
    });
  }

  return merged;
}
