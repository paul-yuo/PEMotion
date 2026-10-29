import type {
  Activity,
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
 * Compute 2-letter uppercase initials from a full name.
 */
export function computeInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 'PE';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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
 * Enforces strict role fallback: any role other than `'teacher'` is treated as `'student'`.
 */
export function mapRowToProfileRecord(
  row: Record<string, unknown>
): UserProfileRecord {
  const rawRole = String(row.role || 'student').toLowerCase();
  const safeRole: UserRole = rawRole === 'teacher' ? 'teacher' : 'student';
  const fullName = String(row.full_name || 'PEMotion User');
  const initials = String(row.initials || computeInitials(fullName));

  return {
    id: String(row.id),
    email: String(row.email || ''),
    fullName,
    initials,
    role: safeRole,
    studentNumber: row.student_number ? String(row.student_number) : '2026-00142',
    instructorId: row.instructor_id ? String(row.instructor_id) : 'FAC-2026-019',
    program: row.program
      ? String(row.program)
      : 'BS Information Technology',
    section: String(row.section || 'BSIT 1A - PE 1'),
    department: String(row.department || 'Physical Education Department'),
    campus: String(row.campus || 'CvSU-CCAT Campus'),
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

export function mapActivityRowToModel(
  row: Record<string, unknown>,
  role: 'student' | 'teacher',
  studentCompletedActivityIds: Set<string>,
  submissionCountByActivityId: Map<string, number>
): Activity {
  const id = String(row.id);
  const rawStatus = String(row.status || 'Ongoing');
  let status: Activity['status'];

  if (role === 'student') {
    if (studentCompletedActivityIds.has(id)) {
      status = 'Completed';
    } else if (rawStatus === 'Closed') {
      status = 'Closed';
    } else {
      status = 'Pending';
    }
  } else {
    status = rawStatus === 'Closed' ? 'Closed' : 'Ongoing';
  }

  const exerciseType =
    (row.exercise_type as ExerciseType) ||
    (row.title as ExerciseType) ||
    'Squat';

  return {
    id,
    title: exerciseType,
    exerciseType,
    section: String(row.section || 'BSIT 1A - PE 1'),
    targetDescription: String(row.target_description || '20 repetitions'),
    dueDate: String(row.due_date || '25 Oct 2026'),
    status,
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
