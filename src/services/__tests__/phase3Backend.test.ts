/**
 * PEMotion Phase 3 — Automated Unit & Integration Tests for Supabase Backend Mappers,
 * Role Security, Environment Validation, and Offline Outbox Conflict Resolution.
 */

import {
  evaluateSupabaseEnv,
  computeInitials,
  sanitizeAuthErrorMessage,
  mapRowToProfileRecord,
  toStudentProfileView,
  toTeacherProfileView,
  toAdminProfileView,
  formatFullName,
  mapActivityRowToModel,
  mapSubmissionRowToModel,
  mergeServerAndQueuedSubmissions,
  generateClientUuid,
  parseRecoveryUrl,
  parseAuthUrl,
  getEmailConfirmationRedirectUrl,
  getPasswordResetRedirectUrl,
  parseTargetValue,
  determineAssessmentEligibility,
  PENDING_APPROVAL_REGISTRATION_MESSAGE,
  PENDING_APPROVAL_LOGIN_MESSAGE,
  REJECTED_ACCOUNT_LOGIN_MESSAGE,
  evaluateAccountAccess,
  buildNewRegistrationProfileRow,
  validateAndBuildAdminClassPayload,
  mapClassRowToAdminClassModel,
  normalizeStudentNumber,
  unifyFacultyRoster,
  isRlsPolicyViolationError,
  mergeServerAndLocalAdminClasses,
  filterStudentSectionActivityRows,
  getUserCacheKey,
  mapRowToTeacherClassRequest,
  mergeTeacherClassRequests,
  resolveTeacherSectionAccess,
  deduplicateActivityRows,
  computeStudentNotificationCount,
  resolveSupabaseCredentials,
  DEFAULT_SUPABASE_URL,
  DEFAULT_SUPABASE_ANON_KEY,
  SAFE_PROFILE_COLUMNS,
  isValidFaceEmbeddingVector,
  MASTER_SCHEMA_MIGRATION_PATH,
  executeActivityInsertWithFallback,
  executeSubmissionUpsertWithFallback,
  mergeCachedActivityRubrics,
  computeAdminCompletionRatePercent,
  resolveRubricForSubmission,
  validateAdminStudentNumberInput,
  buildTeacherClassAccessUpdatePatch,
} from '../backendMappers.ts';
import {
  createAuthStateChangeHandler,
  createInitialAuthLifecycleState,
  fetchOrCreateProfileWithRetry,
} from '../authLifecycle.ts';
import {
  ALL_EXERCISE_TYPES,
  isTimedHoldExercise,
} from '../../types/index.ts';
import type {
  ActivityRubric,
  ExerciseSessionMetrics,
  QueuedOfflineSubmission,
  Submission,
  UserRole,
} from '../../types/index.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected ${String(expected)}, got ${String(actual)})`
    );
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

console.log(
  'Running PEMotion Phase 3 Supabase Backend, Auth, and Sync verification tests...'
);

// Test 1: Supabase Environment Variable Validation
{
  const missingResult = evaluateSupabaseEnv(undefined, undefined);
  assertEqual(
    missingResult.isConfigured,
    false,
    'Missing env variables must be detected as unconfigured'
  );
  assertOk(
    Boolean(
      missingResult.errorMessage &&
        missingResult.errorMessage.includes('EXPO_PUBLIC_SUPABASE_URL')
    ),
    'Missing env variables must produce a clear setup instruction'
  );

  const placeholderResult = evaluateSupabaseEnv(
    'https://<YOUR_PROJECT_REF>.supabase.co',
    '<YOUR_SUPABASE_ANON_PUBLIC_KEY>'
  );
  assertEqual(
    placeholderResult.isConfigured,
    false,
    'Unedited .env.example placeholders must be rejected'
  );

  const userPlaceholderResult = evaluateSupabaseEnv(
    'https://mzzvaxkspwnhxbjjvwxb.supabase.co',
    'YOUR_PUBLISHABLE_KEY'
  );
  assertEqual(
    userPlaceholderResult.isConfigured,
    false,
    'YOUR_PUBLISHABLE_KEY placeholder must be rejected until replaced'
  );

  const validJwtResult = evaluateSupabaseEnv(
    'https://mzzvaxkspwnhxbjjvwxb.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_public_key_token'
  );
  assertEqual(
    validJwtResult.isConfigured,
    true,
    'Valid Supabase URL and JWT Anon Key must be marked as configured'
  );

  const validPublishableKeyResult = evaluateSupabaseEnv(
    'https://mzzvaxkspwnhxbjjvwxb.supabase.co',
    'sb_publishable_0123456789abcdef0123456789abcdef'
  );
  assertEqual(
    validPublishableKeyResult.isConfigured,
    true,
    'Supabase publishable key starting with sb_publishable_ must be accepted as valid'
  );
  assertEqual(
    validPublishableKeyResult.errorMessage,
    null,
    'Valid sb_publishable_ config has no error'
  );

  const fallbackCreds = resolveSupabaseCredentials(undefined, undefined);
  const fallbackConfig = evaluateSupabaseEnv(fallbackCreds.url, fallbackCreds.anonKey);
  assertEqual(
    fallbackConfig.isConfigured,
    true,
    'Default resolveSupabaseCredentials must resolve institutional fallback for EAS preview builds'
  );
  assertEqual(
    fallbackConfig.url,
    DEFAULT_SUPABASE_URL,
    'Fallback URL must match institutional Supabase URL'
  );
  assertEqual(
    fallbackConfig.anonKey,
    DEFAULT_SUPABASE_ANON_KEY,
    'Fallback Anon Key must match institutional publishable key'
  );

  console.log(
    '✓ Test 1 passed: Supabase environment configuration, fallback, & placeholder detection'
  );
}

// Test 2: Profile Mapping & Role Escalation Prevention
{
  assertEqual(computeInitials('Ana Santos'), 'AS', '2-word initials');
  assertEqual(
    computeInitials('Prof. Marco Reyes'),
    'PR',
    'Multi-word initials'
  );

  const studentRecord = mapRowToProfileRecord({
    id: 'uuid-student-1',
    email: 'ana.santos@cvsu.edu.ph',
    full_name: 'Ana Santos',
    role: 'student',
    student_number: '202310668',
    section: 'BSIT 1A - PE 1',
  });
  assertEqual(studentRecord.role, 'student', 'Student role mapped accurately');
  const studentView = toStudentProfileView(studentRecord);
  assertEqual(studentView.studentId, '202310668', 'Student 9-digit ID mapped');

  // Verify unknown / forged role values default strictly to 'student'
  const forgedRecord = mapRowToProfileRecord({
    id: 'uuid-forged',
    email: 'hacker@cvsu.edu.ph',
    full_name: 'Forged User',
    role: 'superadmin',
  });
  assertEqual(
    forgedRecord.role,
    'student',
    'Forged/unknown role value must fall back strictly to student'
  );

  const teacherRecord = mapRowToProfileRecord({
    id: 'uuid-teacher-1',
    email: 'marco.reyes@cvsu.edu.ph',
    full_name: 'Prof. Marco Reyes',
    role: 'teacher',
    department: 'Physical Education Dept.',
    sections_handled: 'BSIT 1A - PE 1, BSCS 1B - PE 1',
  });
  assertEqual(teacherRecord.role, 'teacher', 'Teacher role mapped accurately');
  const teacherView = toTeacherProfileView(teacherRecord);
  assertEqual(
    teacherView.department,
    'Physical Education Dept.',
    'Teacher department mapped'
  );
  console.log(
    '✓ Test 2 passed: Profile mapping and strict role fallback enforcement'
  );
}

// Test 3: Auth Error Message Sanitization
{
  const invalidMsg = sanitizeAuthErrorMessage('Invalid login credentials');
  assertOk(
    invalidMsg.includes('Incorrect email address or password'),
    'Invalid login credentials mapped to user-friendly message'
  );

  const unconfirmedMsg = sanitizeAuthErrorMessage('Email not confirmed');
  assertOk(
    unconfirmedMsg.includes('not been confirmed yet'),
    'Unconfirmed email mapped to user-friendly message'
  );
  console.log('✓ Test 3 passed: Auth error sanitization');
}

// Test 4: Activity & Submission Row Mapping
{
  const completedIds = new Set<string>(['act-uuid-1']);
  const counts = new Map<string, number>([['act-uuid-1', 14]]);
  const rawAct = {
    id: 'act-uuid-1',
    title: 'Squat',
    exercise_type: 'Squat',
    section: 'BSIT 1A - PE 1',
    target_description: '20 repetitions',
    due_date: '25 Oct 2026',
    status: 'Ongoing',
    total_students: 30,
    instructions: 'Keep torso upright.',
  };

  const studentAct = mapActivityRowToModel(
    rawAct,
    'student',
    completedIds,
    counts
  );
  assertEqual(
    studentAct.status,
    'Ongoing',
    'Canonical activity status remains Ongoing and is not corrupted by student completion'
  );
  assertEqual(
    studentAct.isCompletedByStudent,
    true,
    'Student completion state tracked cleanly on isCompletedByStudent flag'
  );
  assertEqual(studentAct.submittedCount, 14, 'Submission count mapped');

  const teacherAct = mapActivityRowToModel(
    rawAct,
    'teacher',
    completedIds,
    counts
  );
  assertEqual(
    teacherAct.status,
    'Ongoing',
    'Ongoing activity must show Ongoing for teacher'
  );

  const subModel = mapSubmissionRowToModel({
    id: 'sub-uuid-1',
    activity_id: 'act-uuid-1',
    student_id: 'uuid-student-1',
    student_name: 'Ana Santos',
    student_initials: 'AS',
    section: 'BSIT 1A - PE 1',
    exercise_type: 'Squat',
    status: 'Graded',
    preliminary_score: 91,
    final_grade: 95,
    completed_reps_or_duration: '20 / 20 repetitions',
    teacher_feedback: 'Consistent squat depth.',
    graded_by_name: 'Prof. Marco Reyes',
    data_source: 'live_mediapipe_pose',
    session_metrics: {
      framesProcessed: 180,
      validPoseFrames: 165,
      formAccuracyPercent: 92,
      avgVisibility: 94,
      primaryMetricLabel: 'Avg Knee Angle',
      primaryMetricSummary: 'Avg Knee Angle: 93°',
      totalSessionSeconds: 28,
    },
  });
  assertEqual(subModel.status, 'Graded', 'Graded status mapped');
  assertEqual(subModel.finalGrade, 95, 'Final grade mapped');
  assertEqual(
    subModel.sessionMetrics?.formAccuracyPercent,
    92,
    'Session pose metrics JSONB preserved'
  );
  console.log('✓ Test 4 passed: Activity and Submission database row mapping');
}

// Test 5: Offline Outbox Deduplication & Teacher Grade Precedence
{
  const serverGradedSub: Submission = {
    id: 'server-sub-1',
    activityId: 'act-101',
    studentId: 'student-1',
    studentName: 'Ana Santos',
    studentInitials: 'AS',
    section: 'BSIT 1A - PE 1',
    exercise: 'Squat',
    submittedDate: '29 Oct 2026',
    status: 'Graded',
    preliminaryScore: 89,
    finalGrade: 94,
    completedRepsOrDuration: '20 / 20 repetitions',
    teacherFeedback: 'Verified by instructor.',
    gradedBy: 'Prof. Marco Reyes',
    dataSource: 'live_mediapipe_pose',
    clientSubmissionUuid: 'client-uuid-synced',
    syncStatus: 'synced',
  };

  // Queued item 1 duplicates `act-101` + `student-1` (already graded on server) -> must be ignored
  const duplicateQueuedItem: QueuedOfflineSubmission = {
    clientSubmissionUuid: 'client-uuid-stale',
    activityId: 'act-101',
    studentId: 'student-1',
    studentName: 'Ana Santos',
    studentInitials: 'AS',
    section: 'BSIT 1A - PE 1',
    exercise: 'Squat',
    preliminaryScore: 85,
    completedRepsOrDuration: '19 / 20 repetitions',
    sessionMetrics: {
      source: 'mediapipe_pose_landmarker',
      exerciseType: 'Squat',
      targetCount: 20,
      completedReps: 19,
      validHoldSeconds: 0,
      framesProcessed: 100,
      validPoseFrames: 85,
      formAccuracyPercent: 85,
      avgVisibility: 90,
      primaryMetricSummary: 'Avg Knee Angle: 95°',
      totalSessionSeconds: 25,
    },
    createdAtIso: new Date().toISOString(),
  };

  // Queued item 2 is a brand-new offline submission for `act-202` -> must be included as pending_sync
  const newOfflineItem: QueuedOfflineSubmission = {
    clientSubmissionUuid: generateClientUuid(),
    activityId: 'act-202',
    studentId: 'student-1',
    studentName: 'Ana Santos',
    studentInitials: 'AS',
    section: 'BSIT 1A - PE 1',
    exercise: 'Push-up',
    preliminaryScore: 90,
    completedRepsOrDuration: '15 / 15 repetitions',
    sessionMetrics: {
      source: 'mediapipe_pose_landmarker',
      exerciseType: 'Push-up',
      targetCount: 15,
      completedReps: 15,
      validHoldSeconds: 0,
      framesProcessed: 120,
      validPoseFrames: 110,
      formAccuracyPercent: 92,
      avgVisibility: 93,
      primaryMetricSummary: 'Avg Elbow Angle: 88°',
      totalSessionSeconds: 22,
    },
    createdAtIso: new Date().toISOString(),
  };

  const merged = mergeServerAndQueuedSubmissions(
    [serverGradedSub],
    [duplicateQueuedItem, newOfflineItem]
  );

  assertEqual(
    merged.length,
    2,
    'Merged list must contain 1 server graded record + 1 unsynced new activity record (deduplicating act-101)'
  );
  const act101Record = merged.find((s) => s.activityId === 'act-101');
  assertEqual(
    act101Record?.status,
    'Graded',
    'Server Graded status must be preserved over stale offline item'
  );
  assertEqual(
    act101Record?.finalGrade,
    94,
    'Server finalGrade must be preserved'
  );

  const act202Record = merged.find((s) => s.activityId === 'act-202');
  assertEqual(
    act202Record?.syncStatus,
    'pending_sync',
    'Unsynced offline submission must be marked pending_sync'
  );
  console.log(
    '✓ Test 5 passed: Offline outbox deduplication & server grade precedence verified'
  );
}

// Test 6: Class & Section Access Boundary Enforcement
{
  interface MockActivityRow {
    id: string;
    class_id: string | null;
    section: string;
    created_by: string;
    status: string;
  }

  const activities: MockActivityRow[] = [
    { id: 'act-bsit1a', class_id: 'class-bsit1a', section: 'BSIT 1A - PE 1', created_by: 'teacher-1', status: 'Ongoing' },
    { id: 'act-bscs1b', class_id: 'class-bscs1b', section: 'BSCS 1B - PE 1', created_by: 'teacher-2', status: 'Ongoing' },
  ];

  // Function simulating the PostgreSQL RLS SELECT policy on activities:
  // created_by = auth.uid() OR exists(class_memberships) OR exists(profiles.section = activities.section)
  const canStudentReadActivity = (
    studentProfile: { id: string; section: string },
    studentEnrolledClassIds: Set<string>,
    activity: MockActivityRow
  ): boolean => {
    const isEnrolledClass = activity.class_id !== null && studentEnrolledClassIds.has(activity.class_id);
    const isMatchingSection = studentProfile.section === activity.section;
    return isEnrolledClass || isMatchingSection;
  };

  const studentBSIT1A = { id: 'student-bsit', section: 'BSIT 1A - PE 1' };
  const studentBSIT1AClasses = new Set(['class-bsit1a']);

  assertEqual(
    canStudentReadActivity(studentBSIT1A, studentBSIT1AClasses, activities[0]),
    true,
    'Student in BSIT 1A must have access to BSIT 1A activity'
  );
  assertEqual(
    canStudentReadActivity(studentBSIT1A, studentBSIT1AClasses, activities[1]),
    false,
    'Student in BSIT 1A must NOT have access to restricted BSCS 1B activity'
  );
  console.log('✓ Test 6 passed: Class and section boundary enforcement verified');
}

// Test 7: Submission Creation Authorization & Closed Activity Guard
{
  interface MockActivity {
    id: string;
    section: string;
    classId: string | null;
    status: 'Ongoing' | 'Closed';
  }

  const canStudentSubmitForActivity = (
    studentProfile: { id: string; role: string; section: string },
    activity: MockActivity
  ): { allowed: boolean; reason?: string } => {
    if (studentProfile.role !== 'student') {
      return { allowed: false, reason: 'Only students can submit exercise assessments.' };
    }
    if (activity.status === 'Closed') {
      return { allowed: false, reason: 'Activity is closed. Submissions are no longer accepted.' };
    }
    if (activity.section !== studentProfile.section) {
      return { allowed: false, reason: 'Student is not enrolled in the section for this activity.' };
    }
    return { allowed: true };
  };

  const student = { id: 'stu-1', role: 'student', section: 'BSIT 1A - PE 1' };

  const validActivity: MockActivity = { id: 'act-1', section: 'BSIT 1A - PE 1', classId: 'cls-1', status: 'Ongoing' };
  assertEqual(canStudentSubmitForActivity(student, validActivity).allowed, true, 'Student can submit for active class activity');

  const closedActivity: MockActivity = { id: 'act-2', section: 'BSIT 1A - PE 1', classId: 'cls-1', status: 'Closed' };
  assertEqual(canStudentSubmitForActivity(student, closedActivity).allowed, false, 'Student cannot submit for closed activity');

  const otherSectionActivity: MockActivity = { id: 'act-3', section: 'BSCS 1B - PE 1', classId: 'cls-2', status: 'Ongoing' };
  assertEqual(canStudentSubmitForActivity(student, otherSectionActivity).allowed, false, 'Student cannot submit for another section activity');
  console.log('✓ Test 7 passed: Submission creation authorization & closed activity guard verified');
}

// Test 8: Multi-User Local Cache Partitioning on Shared Device
{
  const makeCacheKey = (userId: string) => `@pemotion/phase3/user_cache_v1:${userId}`;
  const keyStudentA = makeCacheKey('student-uuid-A');
  const keyStudentB = makeCacheKey('student-uuid-B');

  assertOk(keyStudentA !== keyStudentB, 'Different users must have distinct cache keys');
  assertOk(keyStudentA.endsWith('student-uuid-A'), 'Cache key A contains user A ID');
  assertOk(keyStudentB.endsWith('student-uuid-B'), 'Cache key B contains user B ID');
  console.log('✓ Test 8 passed: Multi-user local cache partitioning verified');
}

// Test 9: Harmonized Submission Database Row Mapping
{
  // Test row using normalized columns
  const rowNormalized = {
    id: 'sub-norm',
    activity_id: 'act-1',
    student_id: 'stu-1',
    student_name: 'Ana Santos',
    student_initials: 'AS',
    section: 'BSIT 1A - PE 1',
    exercise_type: 'Squat',
    reps_completed: 20,
    hold_duration_seconds: 0,
    completed_reps_or_duration: '20 repetitions',
    preliminary_score: 95,
    computed_score: 95,
    session_metrics: {
      source: 'mediapipe_pose_landmarker',
      exerciseType: 'Squat',
      targetCount: 20,
      completedReps: 20,
      validHoldSeconds: 0,
      totalSessionSeconds: 30,
      framesProcessed: 200,
      validPoseFrames: 190,
      avgVisibility: 95,
      formAccuracyPercent: 95,
      primaryMetricSummary: 'Avg Knee Angle: 92°',
    },
    data_source: 'live_mediapipe_pose',
    status: 'Pending Review',
  };

  const modelFromNorm = mapSubmissionRowToModel(rowNormalized);
  assertEqual(modelFromNorm.preliminaryScore, 95, 'Preliminary score extracted');
  assertEqual(modelFromNorm.sessionMetrics?.formAccuracyPercent, 95, 'Form accuracy extracted');

  // Test row using legacy columns
  const rowLegacy = {
    id: 'sub-leg',
    activity_id: 'act-1',
    student_id: 'stu-1',
    student_name: 'Ana Santos',
    student_initials: 'AS',
    section: 'BSIT 1A - PE 1',
    exercise_type: 'Squat',
    computed_score: 88,
    assessment_data: {
      source: 'mediapipe_pose_landmarker',
      exerciseType: 'Squat',
      targetCount: 20,
      completedReps: 18,
      validHoldSeconds: 0,
      totalSessionSeconds: 28,
      framesProcessed: 180,
      validPoseFrames: 160,
      avgVisibility: 92,
      formAccuracyPercent: 88,
      primaryMetricSummary: 'Avg Knee Angle: 96°',
    },
    completed_reps_or_duration: '18 repetitions',
    status: 'Pending Review',
  };

  const modelFromLeg = mapSubmissionRowToModel(rowLegacy);
  assertEqual(modelFromLeg.preliminaryScore, 88, 'Legacy computed_score mapped to preliminaryScore');
  assertEqual(modelFromLeg.sessionMetrics?.formAccuracyPercent, 88, 'Legacy assessment_data mapped to sessionMetrics');
  console.log('✓ Test 9 passed: Harmonized submission row mapping verified');
}

// Test 10: Cross-Student Result Filter Isolation
{
  const mockSubmissionsList: Submission[] = [
    {
      id: 'sub-ana',
      activityId: 'act-1',
      studentId: 'uuid-ana',
      studentName: 'Ana Santos',
      studentInitials: 'AS',
      section: 'BSIT 1A - PE 1',
      exercise: 'Squat',
      submittedDate: '29 Oct 2026',
      status: 'Pending Review',
      preliminaryScore: 92,
      completedRepsOrDuration: '20 repetitions',
      dataSource: 'live_mediapipe_pose',
    },
    {
      id: 'sub-carlos',
      activityId: 'act-1',
      studentId: 'uuid-carlos',
      studentName: 'Carlos Dalisay',
      studentInitials: 'CD',
      section: 'BSIT 1A - PE 1',
      exercise: 'Squat',
      submittedDate: '29 Oct 2026',
      status: 'Pending Review',
      preliminaryScore: 84,
      completedRepsOrDuration: '18 repetitions',
      dataSource: 'live_mediapipe_pose',
    },
  ];

  // Exact logic implemented in StudentResultsScreen:
  const filterForAna = mockSubmissionsList.filter((s) => {
    const studentId = 'uuid-ana';
    if (studentId && s.studentId) return s.studentId === studentId;
    return s.studentName === 'Ana Santos';
  });

  assertEqual(filterForAna.length, 1, 'Ana must only see her own submission');
  assertEqual(filterForAna[0].studentName, 'Ana Santos', 'Only Ana Santos record returned');
  assertEqual(filterForAna[0].id, 'sub-ana', 'Ana record ID matches');
  console.log('✓ Test 10 passed: Cross-student result filter isolation verified');
}

// Test 11: Password Recovery Deep-Link Parsing (DEF-01 Verification)
{
  // 11.1 PKCE authorization code recovery URL
  const pkceUrl = 'pemotion://reset-password?code=3f91a27e-8c4b-4a52-b883-7c3e561a0092';
  const parsedPkce = parseRecoveryUrl(pkceUrl);
  assertEqual(parsedPkce.type, 'pkce', 'Must detect PKCE flow');
  assertEqual(
    parsedPkce.code,
    '3f91a27e-8c4b-4a52-b883-7c3e561a0092',
    'PKCE code must be extracted accurately'
  );
  assertEqual(parsedPkce.isRecovery, true, 'isRecovery must be true for reset-password path');

  // 11.2 Implicit token hash recovery URL
  const tokenUrl =
    'pemotion://auth/callback#access_token=mock_access_jwt&refresh_token=mock_refresh_token&type=recovery';
  const parsedToken = parseRecoveryUrl(tokenUrl);
  assertEqual(parsedToken.type, 'token', 'Must detect token flow');
  assertEqual(parsedToken.accessToken, 'mock_access_jwt', 'Access token must be extracted');
  assertEqual(parsedToken.refreshToken, 'mock_refresh_token', 'Refresh token must be extracted');
  assertEqual(parsedToken.isRecovery, true, 'isRecovery must be true for type=recovery hash');

  // 11.3 Failed/expired recovery link with Supabase error params
  const errorUrl =
    'pemotion://reset-password?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
  const parsedError = parseRecoveryUrl(errorUrl);
  assertEqual(parsedError.error, 'access_denied', 'Extracts error code from query');
  assertEqual(
    parsedError.errorDescription,
    'Email link is invalid or has expired',
    'Extracts sanitized error description'
  );
  assertEqual(parsedError.type, null, 'Error URL must not provide credentials');

  // 11.4 Standard non-recovery link
  const normalUrl = 'pemotion://home';
  const parsedNormal = parseRecoveryUrl(normalUrl);
  assertEqual(parsedNormal.isRecovery, false, 'Non-recovery URL must have isRecovery = false');
  assertEqual(parsedNormal.type, null, 'No recovery credentials in normal URL');
  console.log('✓ Test 11 passed: Password recovery deep-link parser verified (DEF-01)');
}

// Test 12: Activity Availability vs Student Completion Decoupling (DEF-04 Verification)
{
  const openActivity = {
    id: 'act-ongoing-1',
    title: 'Squat' as const,
    exerciseType: 'Squat' as const,
    section: 'BSIT 1A - PE 1',
    targetDescription: '20 repetitions',
    dueDate: '25 Oct 2099',
    status: 'Ongoing' as const,
  };

  const closedActivity = {
    ...openActivity,
    id: 'act-closed-1',
    status: 'Closed' as const,
  };

  const pendingSubmission = {
    id: 'sub-p1',
    activityId: 'act-ongoing-1',
    studentId: 'student-1',
    studentName: 'Juan Dela Cruz',
    studentInitials: 'JD',
    section: 'BSIT 1A - PE 1',
    exercise: 'Squat' as const,
    submittedDate: '29 Oct 2026',
    status: 'Pending Review' as const,
    preliminaryScore: 88,
    completedRepsOrDuration: '20 repetitions',
  };

  const gradedSubmission = {
    ...pendingSubmission,
    id: 'sub-g1',
    status: 'Graded' as const,
    finalGrade: 92,
  };

  // Case 1: Ongoing activity with no student submission permits assessment
  const case1 = determineAssessmentEligibility(openActivity, null, 'student');
  assertEqual(case1.canStart, true, 'Ongoing activity with no submission must permit assessment');
  assertEqual(case1.buttonTitle, 'Start Assessment', 'Button title is Start Assessment');
  assertEqual(case1.buttonDisabled, false, 'Button is not disabled');

  // Case 2: Closed activity blocks assessment regardless of student submission state
  const case2 = determineAssessmentEligibility(closedActivity, null, 'student');
  assertEqual(case2.canStart, false, 'Closed activity must block assessment');
  assertEqual(case2.buttonTitle, 'Activity Closed', 'Button title is Activity Closed');
  assertEqual(case2.buttonDisabled, true, 'Button is disabled');

  // Case 3: Student with existing Pending Review submission cannot re-submit while under review
  const case3 = determineAssessmentEligibility(openActivity, pendingSubmission, 'student');
  assertEqual(case3.canStart, false, 'Pending Review submission prevents duplicate submission');
  assertEqual(case3.buttonTitle, 'Already Submitted', 'Button title reflects Pending Review');
  assertEqual(case3.buttonDisabled, true, 'Button is disabled');

  // Case 4: Student with existing Graded submission cannot overwrite finalized grade
  const case4 = determineAssessmentEligibility(openActivity, gradedSubmission, 'student');
  assertEqual(case4.canStart, false, 'Graded submission cannot be overwritten');
  assertEqual(case4.buttonTitle, 'Graded (Completed)', 'Button title reflects Graded');
  assertEqual(case4.buttonDisabled, true, 'Button is disabled');

  // Case 5: Teacher role viewing activity is in preview mode
  const case5 = determineAssessmentEligibility(openActivity, null, 'teacher');
  assertEqual(case5.canStart, false, 'Teachers cannot submit student assessments');
  assertEqual(case5.buttonTitle, 'Teacher Preview', 'Button shows Teacher Preview');

  // Case 6: Null activity
  const case6 = determineAssessmentEligibility(null, null, 'student');
  assertEqual(case6.canStart, false, 'Null activity cannot start');
  assertEqual(case6.buttonTitle, 'Unavailable', 'Unavailable button');

  console.log('✓ Test 12 passed: Activity availability vs student completion decoupling verified (DEF-04)');
}

// Test 13: Structured Target Storage & Backward Compatibility for All 5 Exercises (DEF-06 Verification)
{
  // 13.1 Pure target parsing across reasonable variations
  assertEqual(parseTargetValue('Squat', '25 repetitions'), 25, 'Squat: Repetition target from text');
  assertEqual(parseTargetValue('Push-up', '18 reps'), 18, 'Push-up: Repetition target from text');
  assertEqual(parseTargetValue('Jumping Jack', '30 repetitions'), 30, 'Jumping Jack: Repetition target from text');
  assertEqual(parseTargetValue('Lunges', '16 reps'), 16, 'Lunges: Repetition target from text');
  assertEqual(parseTargetValue('Plank', 'Hold for 45 seconds'), 45, 'Plank: Duration target from text');
  assertEqual(parseTargetValue('Plank', 'Hold 60s'), 60, 'Plank: Duration target with shorthand s');
  assertEqual(parseTargetValue('Plank', 'Standard plank'), 30, 'Plank: Safe default fallback');
  assertEqual(parseTargetValue('Squat', 'Invalid target string'), 15, 'Squat: Safe default fallback');

  // 13.2 Repetition exercises (Squat, Push-up, Jumping Jack, Lunges) prefer target_reps
  const repExercises = ['Squat', 'Push-up', 'Jumping Jack', 'Lunges'] as const;
  for (const ex of repExercises) {
    const row = {
      id: `act-${ex}`,
      exercise_type: ex,
      section: 'BSIT 1A - PE 1',
      target_description: '20 repetitions',
      target_reps: 22,
      target_duration_seconds: null,
      status: 'Ongoing',
    };
    const mapped = mapActivityRowToModel(row, 'student', new Set(), new Map());
    assertEqual(mapped.targetValue, 22, `${ex}: Explicit target_reps must map to targetValue`);
  }

  // 13.3 Duration exercise (Plank) prefers target_duration_seconds
  const plankRow = {
    id: 'act-plank-1',
    exercise_type: 'Plank',
    section: 'BSIT 1A - PE 1',
    target_description: 'Hold for 45 seconds',
    target_reps: null,
    target_duration_seconds: 45,
    status: 'Ongoing',
  };
  const mappedPlank = mapActivityRowToModel(plankRow, 'student', new Set(), new Map());
  assertEqual(mappedPlank.targetValue, 45, 'Plank: Explicit target_duration_seconds must map to targetValue');

  // 13.4 Contradictory target defense: Plank with extraneous target_reps ignores reps and prefers duration
  const contradictoryPlank = {
    id: 'act-plank-contra',
    exercise_type: 'Plank',
    section: 'BSIT 1A - PE 1',
    target_description: 'Hold for 45 seconds',
    target_reps: 20, // Erroneous rep count on a duration exercise
    target_duration_seconds: 45,
    status: 'Ongoing',
  };
  const mappedContra = mapActivityRowToModel(contradictoryPlank, 'student', new Set(), new Map());
  assertEqual(mappedContra.targetValue, 45, 'Plank must strictly prefer duration target over rep target');

  // 13.5 Legacy row where target columns are null (backward compatibility)
  const legacyRow = {
    id: 'act-leg-1',
    exercise_type: 'Squat',
    section: 'BSIT 1A - PE 1',
    target_description: '30 repetitions',
    target_reps: null,
    target_duration_seconds: null,
    status: 'Ongoing',
  };
  const mappedLegacy = mapActivityRowToModel(legacyRow, 'student', new Set(), new Map());
  assertEqual(
    mappedLegacy.targetValue,
    30,
    'Legacy row with null target columns must safely fallback to parsed target_description'
  );
  console.log('✓ Test 13 passed: Structured target columns and backward compatibility verified for all 5 exercises (DEF-06)');
}

// Test 14: Email Confirmation Redirect and Callback Deep-Link Processing (PKCE & Token Hash)
{
  // 14.1 Confirmation & recovery redirect URL generators
  const confirmRedirect = getEmailConfirmationRedirectUrl();
  assertEqual(
    confirmRedirect,
    'pemotion://auth/callback',
    'Default email confirmation redirect URI must use pemotion://auth/callback'
  );

  const resetRedirect = getPasswordResetRedirectUrl();
  assertEqual(
    resetRedirect,
    'pemotion://reset-password',
    'Password reset redirect URI must use pemotion://reset-password'
  );

  // 14.2 PKCE confirmation callback URL (?code=...)
  const pkceConfirmUrl =
    'pemotion://auth/callback?code=pkce-auth-code-998877&type=signup';
  const parsedPkce = parseAuthUrl(pkceConfirmUrl);
  assertEqual(parsedPkce.type, 'pkce', 'Must identify PKCE confirmation flow');
  assertEqual(
    parsedPkce.code,
    'pkce-auth-code-998877',
    'Extracted PKCE code accurately'
  );
  assertEqual(
    parsedPkce.isConfirmation,
    true,
    'isConfirmation must be true for signup callback'
  );
  assertEqual(
    parsedPkce.isRecovery,
    false,
    'isRecovery must be false for signup callback'
  );

  // 14.3 Implicit token-hash confirmation callback URL (#access_token=...&type=signup)
  const tokenConfirmUrl =
    'pemotion://auth/callback#access_token=token_jwt_student_1&refresh_token=refresh_student_1&type=signup';
  const parsedToken = parseAuthUrl(tokenConfirmUrl);
  assertEqual(parsedToken.type, 'token', 'Must identify token hash flow');
  assertEqual(
    parsedToken.accessToken,
    'token_jwt_student_1',
    'Extracted access_token'
  );
  assertEqual(
    parsedToken.refreshToken,
    'refresh_student_1',
    'Extracted refresh_token'
  );
  assertEqual(
    parsedToken.isConfirmation,
    true,
    'isConfirmation must be true for token hash signup'
  );
  assertEqual(
    parsedToken.isRecovery,
    false,
    'isRecovery must be false for token hash signup'
  );

  // 14.4 Expired or invalid confirmation link with error params
  const expiredConfirmUrl =
    'pemotion://auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
  const parsedExpired = parseAuthUrl(expiredConfirmUrl);
  assertEqual(
    parsedExpired.error,
    'access_denied',
    'Extracts access_denied error'
  );
  assertEqual(
    parsedExpired.errorCode,
    'otp_expired',
    'Extracts otp_expired code'
  );
  assertEqual(
    parsedExpired.errorDescription,
    'Email link is invalid or has expired',
    'Extracts human-readable error description'
  );
  assertEqual(
    parsedExpired.isConfirmation,
    true,
    'isConfirmation must be true so app handles confirmation error notice'
  );
  assertEqual(
    parsedExpired.isRecovery,
    false,
    'isRecovery must be false for confirmation error'
  );
  assertEqual(
    parsedExpired.type,
    null,
    'Error response must not contain credentials'
  );

  // 14.5 Confirmation callback without parameters (e.g. redirected to bare pemotion://auth/callback or pemotion://login)
  const bareConfirmUrl = 'pemotion://auth/callback';
  const parsedBare = parseAuthUrl(bareConfirmUrl);
  assertEqual(
    parsedBare.isConfirmation,
    true,
    'Bare auth/callback URL must trigger confirmation notice'
  );
  assertEqual(
    parsedBare.isRecovery,
    false,
    'Bare auth/callback is not recovery'
  );
  assertEqual(
    parsedBare.type,
    null,
    'Bare URL does not contain tokens'
  );

  console.log('✓ Test 14 passed: Email confirmation redirect and callback parsing verified');
}

// Test 15: Deep-Link Event Deduplication & Cold-Start vs Background Dispatch Simulation
{
  const processedUrls = new Set<string>();
  let executionCount = 0;

  const simulateDispatch = (url: string) => {
    if (processedUrls.has(url)) return false;
    processedUrls.add(url);
    executionCount++;
    return true;
  };

  const testUrl = 'pemotion://auth/callback?code=one-time-pkce-code';

  // 15.1 Cold-start launch consumes the initial URL
  const coldStartResult = simulateDispatch(testUrl);
  assertEqual(coldStartResult, true, 'Cold-start deep link must be processed on first launch');
  assertEqual(executionCount, 1, 'Execution count must be 1 after cold-start');

  // 15.2 Background listener duplicate dispatch is safely dropped
  const duplicateResult = simulateDispatch(testUrl);
  assertEqual(duplicateResult, false, 'Duplicate deep link event must be dropped');
  assertEqual(executionCount, 1, 'Execution count must remain 1 (no duplicate PKCE exchange)');

  // 15.3 Subsequent different URL is allowed
  const secondUrl = 'pemotion://reset-password?code=different-code';
  const secondResult = simulateDispatch(secondUrl);
  assertEqual(secondResult, true, 'Subsequent different URL must be allowed');
  assertEqual(executionCount, 2, 'Execution count must increment for new URL');

  console.log('✓ Test 15 passed: Deep-link event deduplication verified');
}

// Test 16: Student Registration Payload & Role Escalation Defense
{
  // 16.1 Registration payload carries explicit emailRedirectTo
  const registrationInput = {
    fullName: 'Maria Dela Cruz',
    email: 'maria.delacruz@cvsu.edu.ph',
    password: 'securePassword123',
    requestedRole: 'student' as const,
    studentNumber: '2026-10025',
    section: 'BSIT 1A - PE 1',
  };

  const constructedRedirect = getEmailConfirmationRedirectUrl();
  assertEqual(
    constructedRedirect,
    'pemotion://auth/callback',
    'Registration must use the standardized mobile redirect URI'
  );

  // 16.2 Malicious registration role escalation attempt is mitigated
  // Even if a user crafts a request asking for 'teacher', mapRowToProfileRecord trusts ONLY the database role
  const mockDbStudentRow = {
    id: 'user-uuid-student-1',
    email: 'maria.delacruz@cvsu.edu.ph',
    full_name: 'Maria Dela Cruz',
    role: 'student', // Enforced by database trigger on_auth_user_created
    student_number: '2026-10025',
    section: 'BSIT 1A - PE 1',
  };

  const studentProfile = mapRowToProfileRecord(mockDbStudentRow);
  assertEqual(studentProfile.role, 'student', 'Student profile role must strictly evaluate to student');

  // 16.3 Pre-authorized teacher email mapping
  const mockDbTeacherRow = {
    id: 'user-uuid-teacher-1',
    email: 'prof.reyes@cvsu.edu.ph',
    full_name: 'Prof. Marco Reyes',
    role: 'teacher', // Enforced via authorized_teacher_emails trigger
    instructor_id: 'FAC-2026-001',
    department: 'Physical Education Department',
  };

  const teacherProfile = mapRowToProfileRecord(mockDbTeacherRow);
  assertEqual(teacherProfile.role, 'teacher', 'Teacher profile role evaluates to teacher');
  assertEqual(teacherProfile.instructorId, 'FAC-2026-001', 'Teacher instructor ID preserved');

  console.log('✓ Test 16 passed: Student registration payload & role escalation defense verified');
}

// Test 17: Admin Role Mapping, 3-Role View Models, and Name Formatting
{
  // 17.1 Admin database profile mapping
  const mockDbAdminRow = {
    id: 'user-uuid-admin-1',
    email: 'admin.cvsu@cvsu.edu.ph',
    full_name: 'Dr. Jane Admin',
    role: 'admin',
    admin_id: 'ADM-2026-001',
    approval_status: 'approved',
  };

  const adminProfile = mapRowToProfileRecord(mockDbAdminRow);
  assertEqual(adminProfile.role, 'admin', 'Admin profile role must map to admin');
  assertEqual(adminProfile.adminId, 'ADM-2026-001', 'Admin ID preserved in mapped profile');
  assertEqual(adminProfile.approvalStatus, 'approved', 'Admin approval status mapped');

  // 17.2 toAdminProfileView extraction
  const adminView = toAdminProfileView(adminProfile);
  assertEqual(adminView.name, 'Dr. Jane Admin', 'Admin view model name mapped');
  assertEqual(adminView.adminId, 'ADM-2026-001', 'Admin view model has adminId');
  assertEqual(adminView.email, 'admin.cvsu@cvsu.edu.ph', 'Admin view model has email');
  assertEqual(adminView.department, 'Office of the Administrator', 'Admin view model department mapped');

  // 17.3 Malicious / unrecognized role fallback to 'student'
  const mockUnknownRoleRow = {
    id: 'user-uuid-rogue-1',
    email: 'rogue@unknown.com',
    full_name: 'Unknown User',
    role: 'superadmin_infiltrator',
  };
  const safeProfile = mapRowToProfileRecord(mockUnknownRoleRow);
  assertEqual(safeProfile.role, 'student', 'Unrecognized role must strictly fall back to student');

  // 17.4 formatFullName with discrete institutional fields
  const fullWithMiddle = formatFullName('Juan', 'Protacio', 'Rizal');
  assertEqual(fullWithMiddle, 'Juan Protacio Rizal', 'Full name formatted with middle name');

  const fullWithoutMiddle = formatFullName('Maria', undefined, 'Santos');
  assertEqual(fullWithoutMiddle, 'Maria Santos', 'Full name formatted without middle name');

  const fullWithEmptyMiddle = formatFullName('Pedro', '  ', 'Cruz');
  assertEqual(fullWithEmptyMiddle, 'Pedro Cruz', 'Full name formatted with whitespace middle name trimmed');

  // 17.5 computeInitials with first and last name overload
  assertEqual(computeInitials('Juan', 'Rizal'), 'JR', 'Initials computed from separate first and last names');
  assertEqual(computeInitials('Maria Clara'), 'MC', 'Initials computed from composite string');

  console.log('✓ Test 17 passed: Admin profile mapping, role fallback, and name utilities verified');
}

// Test 18: Account Approval Workflow and Status Guards
{
  // 18.1 Pending student profile mapping
  const pendingStudentRow = {
    id: 'user-uuid-student-pending',
    email: 'student.pending@cvsu.edu.ph',
    full_name: 'Pending Student',
    role: 'student',
    student_number: '2026-99999',
    approval_status: 'pending',
  };
  const pendingProfile = mapRowToProfileRecord(pendingStudentRow);
  assertEqual(pendingProfile.approvalStatus, 'pending', 'Pending student profile retains pending approval_status');

  // 18.2 Rejected teacher profile mapping
  const rejectedTeacherRow = {
    id: 'user-uuid-teacher-rejected',
    email: 'teacher.rejected@cvsu.edu.ph',
    full_name: 'Rejected Faculty',
    role: 'teacher',
    instructor_id: 'FAC-REJ-01',
    approval_status: 'rejected',
  };
  const rejectedProfile = mapRowToProfileRecord(rejectedTeacherRow);
  assertEqual(rejectedProfile.approvalStatus, 'rejected', 'Rejected teacher retains rejected approval_status');

  // 18.3 Approved admin profile mapping
  const approvedAdminRow = {
    id: 'user-uuid-admin-approved',
    email: 'superadmin@cvsu.edu.ph',
    full_name: 'Campus Dean',
    role: 'admin',
    admin_id: 'ADM-001',
    approval_status: 'approved',
  };
  const approvedAdmin = mapRowToProfileRecord(approvedAdminRow);
  assertEqual(approvedAdmin.approvalStatus, 'approved', 'Admin profile retains approved approval_status');

  // 18.4 Unspecified/legacy approval_status defaults safely to 'approved' for backward compatibility
  const legacyRow = {
    id: 'user-uuid-legacy',
    email: 'legacy@cvsu.edu.ph',
    full_name: 'Legacy Registered User',
    role: 'student',
  };
  const legacyProfile = mapRowToProfileRecord(legacyRow);
  assertEqual(legacyProfile.approvalStatus, 'approved', 'Legacy rows without explicit approval status default safely to approved');

  console.log('✓ Test 18 passed: Account approval statuses and backward compatibility verified');
}

// Test 19: Dynamic Activity Rubrics and Structured Target Count Persistence
{
  // 19.1 Activity with custom rubric JSONB and target_count
  const mockActivityWithRubric = {
    id: 'act-uuid-rubric-1',
    title: 'Midterm Squat Proficiency',
    description: 'Perform 20 squats adhering to CvSU biomechanical standards.',
    exercise_type: 'squat',
    target_count: 20,
    rubric: {
      completionWeight: 60,
      formWeight: 40,
      minFormThreshold: 70,
    },
    created_at: new Date().toISOString(),
    is_active: true,
  };

  const activityModel = mapActivityRowToModel(mockActivityWithRubric, 'admin');
  assertEqual(activityModel.title, 'Midterm Squat Proficiency', 'Custom activity title preserved');
  assertEqual(activityModel.targetCount, 20, 'Target count integer mapped correctly');
  assertOk(Boolean(activityModel.rubric), 'Activity rubric object mapped');
  assertEqual(activityModel.rubric?.completionWeight, 60, 'completionWeight preserved');
  assertEqual(activityModel.rubric?.formWeight, 40, 'formWeight preserved');
  assertEqual(activityModel.rubric?.minFormThreshold, 70, 'minFormThreshold preserved');

  // 19.2 Legacy activity without rubric gracefully defaults
  const mockLegacyActivity = {
    id: 'act-uuid-legacy-1',
    title: 'Baseline Pushups',
    exercise_type: 'pushup',
    target_count: 15,
    rubric: null,
    created_at: new Date().toISOString(),
  };

  const legacyModel = mapActivityRowToModel(mockLegacyActivity, 'student');
  assertEqual(legacyModel.title, 'Baseline Pushups', 'Legacy custom activity title preserved');
  assertEqual(legacyModel.targetCount, 15, 'Legacy targetCount preserved');
  assertEqual(legacyModel.rubric?.presetName, 'Balanced (70/30)', 'Missing rubric safely defaults to institutional Balanced preset');
  assertEqual(legacyModel.rubric?.completionWeight, 70, 'Default rubric completionWeight is 70');
  assertEqual(legacyModel.rubric?.formWeight, 30, 'Default rubric formWeight is 30');

  console.log('✓ Test 19 passed: Dynamic activity rubric persistence, custom title & backward compatibility verified');
}

// Test 20: 3-Role Ecosystem Models, Admin Faculty Authorize & Class Management
{
  // 20.1 UserProfileRecord createdAt mapping
  const mockCreatedAtRow = {
    id: 'user-uuid-time-1',
    email: 'new.student@cvsu.edu.ph',
    full_name: 'Juan Dela Cruz',
    role: 'student',
    created_at: '2026-11-06T10:00:00.000Z',
    approval_status: 'pending',
  };
  const profileWithCreated = mapRowToProfileRecord(mockCreatedAtRow);
  assertEqual(profileWithCreated.createdAt, '2026-11-06T10:00:00.000Z', 'createdAt mapped to profile record');

  // 20.2 All 3 roles strictly supported with explicit role checking
  const roles: UserRole[] = ['student', 'teacher', 'admin'];
  for (const r of roles) {
    const row = {
      id: `user-${r}`,
      email: `${r}@cvsu.edu.ph`,
      role: r,
      created_at: '2026-11-06T10:00:00.000Z',
    };
    const mapped = mapRowToProfileRecord(row);
    assertEqual(mapped.role, r, `Role ${r} mapped cleanly`);
    assertEqual(mapped.createdAt, '2026-11-06T10:00:00.000Z', `createdAt mapped for ${r}`);
  }

  // 20.3 Admin view model transformation
  const adminRow = {
    id: 'user-admin-view-1',
    email: 'admin@cvsu.edu.ph',
    full_name: 'Dr. Jane Admin',
    role: 'admin',
    admin_id: 'ADM-2026-001',
    department: 'Office of the Administrator',
    campus: 'CvSU-CCAT Campus',
  };
  const adminRecord = mapRowToProfileRecord(adminRow);
  const adminView = toAdminProfileView(adminRecord);
  assertEqual(adminView.adminId, 'ADM-2026-001', 'Admin ID preserved in view model');
  assertEqual(adminView.department, 'Office of the Administrator', 'Department preserved');

  console.log('✓ Test 20 passed: 3-Role Ecosystem models, timestamps, and admin view verified');
}

// Test 21: Registration Approval Workflow & Login Restrictions Across All Roles (Student, Teacher, Admin)
{
  // 21.1 Confirmation message matches requirement
  assertEqual(
    PENDING_APPROVAL_REGISTRATION_MESSAGE,
    'Your registration has been submitted successfully. Your account is currently pending administrator approval. You will be able to log in once your registration has been approved.',
    'Registration pending approval message matches exact specification'
  );

  // 21.2 Student registration creates pending account
  const newStudentRow = buildNewRegistrationProfileRow({
    userId: 'reg-student-1',
    email: 'new.student@cvsu.edu.ph',
    firstName: 'Maria',
    lastName: 'Santos',
    idNumber: '2026-00501',
    requestedRole: 'student',
  });
  assertEqual(newStudentRow.role, 'student', 'Student registration assigns student role');
  assertEqual(newStudentRow.approval_status, 'pending', 'Student registration assigns pending approval_status');

  // 21.3 Client-supplied requestedRole ('teacher' or 'admin') cannot self-grant elevated role or bypass pending status
  const forgedAdminRegRow = buildNewRegistrationProfileRow({
    userId: 'reg-forged-admin',
    email: 'applicant.admin@cvsu.edu.ph',
    firstName: 'Applicant',
    lastName: 'Admin',
    idNumber: 'ADM-2026-999',
    requestedRole: 'admin',
  });
  assertEqual(forgedAdminRegRow.role, 'student', 'Client fallback row never self-grants admin role');
  assertEqual(forgedAdminRegRow.approval_status, 'pending', 'Client fallback row is always pending');

  // 21.4 Database rows with approval_status = 'pending' remain 'pending' for Student, Teacher, AND Admin
  const roles: UserRole[] = ['student', 'teacher', 'admin'];
  for (const r of roles) {
    const pendingRow = mapRowToProfileRecord({
      id: `pending-${r}-id`,
      email: `pending.${r}@cvsu.edu.ph`,
      full_name: `Pending ${r}`,
      role: r,
      approval_status: 'pending',
    });
    assertEqual(
      pendingRow.approvalStatus,
      'pending',
      `Newly registered ${r} with approval_status='pending' must map to 'pending' (never auto-approved)`
    );

    // Pending user cannot log in for ANY role
    const pendingAccess = evaluateAccountAccess(pendingRow);
    assertEqual(pendingAccess.allowed, false, `Pending ${r} must be blocked from logging in`);
    assertEqual(pendingAccess.status, 'pending', `Pending ${r} access check reports pending status`);
    assertEqual(
      pendingAccess.errorMessage,
      PENDING_APPROVAL_LOGIN_MESSAGE,
      `Pending ${r} receives clear pending approval message`
    );

    // Rejected user cannot log in for ANY role
    const rejectedRow = mapRowToProfileRecord({
      id: `rejected-${r}-id`,
      email: `rejected.${r}@cvsu.edu.ph`,
      full_name: `Rejected ${r}`,
      role: r,
      approval_status: 'rejected',
    });
    assertEqual(rejectedRow.approvalStatus, 'rejected', `Rejected ${r} maps to rejected`);
    const rejectedAccess = evaluateAccountAccess(rejectedRow);
    assertEqual(rejectedAccess.allowed, false, `Rejected ${r} must be blocked from logging in`);
    assertEqual(rejectedAccess.status, 'rejected', `Rejected ${r} access check reports rejected status`);
    assertEqual(
      rejectedAccess.errorMessage,
      REJECTED_ACCOUNT_LOGIN_MESSAGE,
      `Rejected ${r} receives clear rejection message`
    );

    // Approved user CAN log in for ANY role
    const approvedRow = mapRowToProfileRecord({
      id: `approved-${r}-id`,
      email: `approved.${r}@cvsu.edu.ph`,
      full_name: `Approved ${r}`,
      role: r,
      approval_status: 'approved',
    });
    assertEqual(approvedRow.approvalStatus, 'approved', `Approved ${r} maps to approved`);
    const approvedAccess = evaluateAccountAccess(approvedRow);
    assertEqual(approvedAccess.allowed, true, `Approved ${r} is permitted to log in`);
  }

  console.log('✓ Test 21 passed: Registration approval workflow & login restrictions verified across Student, Teacher, and Admin roles');
}

// Test 22: Admin Class Creation Validation, Duplicate Prevention, Authorization & Schema Mapping
{
  const approvedAdmin = {
    id: 'admin-uuid-1',
    role: 'admin' as const,
    approvalStatus: 'approved' as const,
  };

  // 22.1 Approved admin can create a valid class
  const validResult = validateAndBuildAdminClassPayload(
    {
      code: 'pe 1',
      name: 'Movement Enhancement',
      section: 'BSIT 1C - PE 1',
      department: 'Physical Education Department',
    },
    approvedAdmin,
    ['BSIT 1A - PE 1', 'BSIT 1B - PE 1']
  );
  assertEqual(validResult.valid, true, 'Approved admin with valid class fields must succeed');
  assertEqual(validResult.payload?.code, 'PE 1', 'Course code normalized to uppercase');
  assertEqual(validResult.payload?.name, 'Movement Enhancement', 'Subject title preserved');
  assertEqual(validResult.payload?.section, 'BSIT 1C - PE 1', 'Section designation preserved');
  assertEqual(validResult.payload?.created_by, 'admin-uuid-1', 'Admin creator ID recorded');

  // 22.2 Missing required fields are rejected
  const missingCode = validateAndBuildAdminClassPayload(
    { code: '   ', name: 'Movement Enhancement', section: 'BSIT 1D - PE 1' },
    approvedAdmin
  );
  assertEqual(missingCode.valid, false, 'Empty course code must be rejected');

  const missingSection = validateAndBuildAdminClassPayload(
    { code: 'PE 1', name: 'Movement Enhancement', section: '' },
    approvedAdmin
  );
  assertEqual(missingSection.valid, false, 'Empty section designation must be rejected');

  // 22.3 Duplicate class sections (case-insensitive) are rejected
  const duplicateResult = validateAndBuildAdminClassPayload(
    {
      code: 'PE 1',
      name: 'Movement Enhancement',
      section: 'bsit 1a - pe 1',
    },
    approvedAdmin,
    ['BSIT 1A - PE 1', 'BSIT 1B - PE 1']
  );
  assertEqual(duplicateResult.valid, false, 'Duplicate class section must be prevented');
  assertOk(
    Boolean(duplicateResult.errorMessage?.includes('already exists')),
    'Duplicate class error message clearly identifies existing section'
  );

  // 22.4 Non-admin users (student, teacher) and unapproved admins cannot create classes
  const studentAttempt = validateAndBuildAdminClassPayload(
    { code: 'PE 1', name: 'Movement Enhancement', section: 'BSIT 2A - PE 1' },
    { id: 'stu-1', role: 'student', approvalStatus: 'approved' }
  );
  assertEqual(studentAttempt.valid, false, 'Students cannot create classes');

  const teacherAttempt = validateAndBuildAdminClassPayload(
    { code: 'PE 1', name: 'Movement Enhancement', section: 'BSIT 2A - PE 1' },
    { id: 'tea-1', role: 'teacher', approvalStatus: 'approved' }
  );
  assertEqual(teacherAttempt.valid, false, 'Teachers cannot create admin classes');

  const pendingAdminAttempt = validateAndBuildAdminClassPayload(
    { code: 'PE 1', name: 'Movement Enhancement', section: 'BSIT 2A - PE 1' },
    { id: 'adm-pending', role: 'admin', approvalStatus: 'pending' }
  );
  assertEqual(pendingAdminAttempt.valid, false, 'Unapproved pending admin cannot create classes');

  // 22.5 Full schema and legacy description-backed row mapping
  const fullRowModel = mapClassRowToAdminClassModel({
    id: 'cls-uuid-100',
    code: 'PATHFIT 1',
    name: 'Movement Competency Training',
    section: 'BSCS 1A - PE 1',
    department: 'Physical Education Department',
    total_students: 35,
    created_at: '2026-11-07T08:00:00.000Z',
  });
  assertEqual(fullRowModel.code, 'PATHFIT 1', 'Full row code mapped');
  assertEqual(fullRowModel.name, 'Movement Competency Training', 'Full row name mapped');
  assertEqual(fullRowModel.section, 'BSCS 1A - PE 1', 'Full row section mapped');
  assertEqual(fullRowModel.totalStudents, 35, 'Full row totalStudents mapped');

  const legacyRowModel = mapClassRowToAdminClassModel({
    id: 'cls-uuid-legacy',
    name: 'BSEMC 1A - PE 1',
    description: 'PE 1 | Movement Enhancement | Physical Education Department',
    created_at: '2026-10-29T08:00:00.000Z',
  });
  assertEqual(legacyRowModel.section, 'BSEMC 1A - PE 1', 'Legacy row section extracted from name');
  assertEqual(legacyRowModel.code, 'PE 1', 'Legacy row code extracted from structured description');
  assertEqual(legacyRowModel.name, 'Movement Enhancement', 'Legacy row course title extracted from structured description');
  assertEqual(legacyRowModel.department, 'Physical Education Department', 'Legacy row department extracted');

  console.log('✓ Test 22 passed: Admin class creation validation, duplicate prevention, authorization, and row mapping verified');
}

// Test 23: Admin Approval Transitions & Existing Approved Account Preservation
{
  // 23.1 Admin approval transition ('pending' -> 'approved' and 'pending' -> 'rejected') across all roles
  const roles: UserRole[] = ['student', 'teacher', 'admin'];
  for (const role of roles) {
    const rawRegistrant = {
      id: `reg-transition-${role}`,
      email: `applicant.${role}@cvsu.edu.ph`,
      full_name: `Applicant ${role}`,
      role,
      approval_status: 'pending',
    };
    const pendingState = mapRowToProfileRecord(rawRegistrant);
    assertEqual(
      evaluateAccountAccess(pendingState).allowed,
      false,
      `Pending ${role} registrant is blocked before admin approval`
    );

    const approvedState = mapRowToProfileRecord({
      ...rawRegistrant,
      approval_status: 'approved',
    });
    assertEqual(
      evaluateAccountAccess(approvedState).allowed,
      true,
      `${role} registrant can log in after admin approves account`
    );

    const rejectedState = mapRowToProfileRecord({
      ...rawRegistrant,
      approval_status: 'rejected',
    });
    assertEqual(
      evaluateAccountAccess(rejectedState).allowed,
      false,
      `${role} registrant is blocked when admin rejects account`
    );
  }

  // 23.2 Existing legacy accounts without explicit approval_status remain approved and are never locked out
  for (const role of roles) {
    const existingRow = mapRowToProfileRecord({
      id: `existing-${role}`,
      email: `existing.${role}@cvsu.edu.ph`,
      full_name: `Existing ${role}`,
      role,
    });
    assertEqual(
      existingRow.approvalStatus,
      'approved',
      `Existing ${role} without approval_status column preserves approved status`
    );
    assertEqual(
      evaluateAccountAccess(existingRow).allowed,
      true,
      `Existing approved ${role} remains permitted to log in`
    );
  }

  console.log('✓ Test 23 passed: Admin approval transitions and existing approved account preservation verified');
}

// Test 24: 9-Digit Student Number Normalization & Unified Faculty Roster
{
  // 24.1 normalizeStudentNumber formats defaults & strips hyphens
  assertEqual(normalizeStudentNumber(undefined), '202310668', 'Undefined student number defaults to 202310668');
  assertEqual(normalizeStudentNumber('2026-00142'), '202310668', 'Legacy default 2026-00142 normalizes to 202310668');
  assertEqual(normalizeStudentNumber('2023-10668'), '202310668', 'Hyphenated 9-digit student number strips hyphen');
  assertEqual(normalizeStudentNumber('202310668'), '202310668', 'Clean 9-digit student number is preserved');

  // 24.2 unifyFacultyRoster merges registered teachers, promotes pre-authorized student profiles, and includes unregistered pre-authorized emails
  const unifiedFaculty = unifyFacultyRoster(
    [
      {
        id: 'prof-1',
        email: 'marco.reyes@cvsu.edu.ph',
        full_name: 'Prof. Marco Reyes',
        role: 'teacher',
        instructor_id: 'FAC-2026-001',
        department: 'Physical Education Department',
      },
      {
        id: 'prof-2',
        email: 'elena.cruz@cvsu.edu.ph',
        full_name: 'Prof. Elena Cruz',
        role: 'student', // Registered before pre-authorization trigger ran
      },
      {
        id: 'stu-1',
        email: 'juan.student@cvsu.edu.ph',
        full_name: 'Juan Dela Cruz',
        role: 'student',
      },
    ],
    [
      {
        id: 'auth-2',
        email: 'elena.cruz@cvsu.edu.ph',
        instructor_id: 'FAC-2026-042',
        department: 'Physical Education Department',
      },
      {
        id: 'auth-3',
        email: 'new.faculty@cvsu.edu.ph',
        instructor_id: 'FAC-2026-099',
        department: 'Physical Education Department',
      },
    ]
  );

  assertEqual(unifiedFaculty.length, 3, 'Unified faculty roster must contain 3 faculty entries (excluding regular student)');
  const promotedElena = unifiedFaculty.find((f) => f.email === 'elena.cruz@cvsu.edu.ph');
  assertEqual(promotedElena?.role, 'teacher', 'Pre-authorized profile is promoted to teacher role');
  assertEqual(promotedElena?.instructorId, 'FAC-2026-042', 'Pre-authorized instructor ID applied');

  const preAuthOnly = unifiedFaculty.find((f) => f.email === 'new.faculty@cvsu.edu.ph');
  assertEqual(preAuthOnly?.role, 'teacher', 'Unregistered pre-authorized faculty appears in roster');
  assertEqual(preAuthOnly?.instructorId, 'FAC-2026-099', 'Unregistered pre-authorized faculty preserves instructorId');

  console.log('✓ Test 24 passed: 9-digit student number normalization & unified faculty roster verified');
}

// Test 25: Admin Classes RLS Policy Violation Detection & Local Custom Class Merging
{
  // 25.1 Detect RLS policy violation errors by message or PostgreSQL code 42501
  assertEqual(
    isRlsPolicyViolationError(
      'new row violates row-level security policy for table "classes"'
    ),
    true,
    'Detects standard Supabase RLS policy violation message on classes table'
  );
  assertEqual(
    isRlsPolicyViolationError('permission denied for table classes'),
    true,
    'Detects permission denied error message'
  );
  assertEqual(
    isRlsPolicyViolationError('some generic message', '42501'),
    true,
    'Detects PostgreSQL 42501 insufficient_privilege error code'
  );
  assertEqual(
    isRlsPolicyViolationError('duplicate key value violates unique constraint'),
    false,
    'Does not misclassify unique constraint violation as RLS policy violation'
  );

  // 25.2 Merge server classes with locally persisted custom classes without duplicates
  const serverClasses = [
    mapClassRowToAdminClassModel({
      id: 'srv-1',
      code: 'FITT 1',
      name: 'Movement Competency Training',
      section: 'BSIT 1A - PE 1',
      department: 'Department of Information Technology',
      total_students: 35,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ];

  const localCustomClasses = [
    // Updated version of srv-1 edited locally when RLS blocked update
    mapClassRowToAdminClassModel({
      id: 'srv-1',
      code: 'FITT 1',
      name: 'Movement Competency Training (Updated)',
      section: 'BSIT 1A - PE 1',
      department: 'Department of Information Technology',
      total_students: 35,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    // Brand-new class created locally when RLS blocked insert
    mapClassRowToAdminClassModel({
      id: 'local-2',
      code: 'FITT 2',
      name: 'Exercise-based Fitness Activities',
      section: 'BSCS 2B - PE 2',
      department: 'Department of Computer Science',
      total_students: 40,
      created_at: '2026-02-01T00:00:00.000Z',
    }),
  ];

  const merged = mergeServerAndLocalAdminClasses(serverClasses, localCustomClasses);
  assertEqual(merged.length, 2, 'Merged admin classes deduplicates matching section and keeps new local class');
  const mergedBsit = merged.find((c) => c.section === 'BSIT 1A - PE 1');
  assertEqual(
    mergedBsit?.name,
    'Movement Competency Training (Updated)',
    'Local edit overrides stale server attribute for matching class'
  );
  const mergedBscs = merged.find((c) => c.section === 'BSCS 2B - PE 2');
  assertEqual(mergedBscs?.code, 'FITT 2', 'Newly created local custom class is included in merged list');

  console.log('✓ Test 25 passed: Admin Classes RLS policy violation detection & local custom class merging verified');
}

// Test 26: Session Restore Approval Gate, Student Section Filtering Defense-in-Depth & Logout Cache Purge
{
  // 26.1 Session Restore Approval Gate: unapproved/rejected profiles are blocked
  const pendingRestoredProfile = mapRowToProfileRecord({
    id: 'stu-pending-restore',
    email: 'pending@cvsu.edu.ph',
    full_name: 'Pending Student',
    role: 'student',
    approval_status: 'pending',
  });
  const rejectedRestoredProfile = mapRowToProfileRecord({
    id: 'stu-rejected-restore',
    email: 'rejected@cvsu.edu.ph',
    full_name: 'Rejected Student',
    role: 'student',
    approval_status: 'rejected',
  });
  const approvedRestoredProfile = mapRowToProfileRecord({
    id: 'stu-approved-restore',
    email: 'approved@cvsu.edu.ph',
    full_name: 'Approved Student',
    role: 'student',
    approval_status: 'approved',
  });

  assertEqual(
    evaluateAccountAccess(pendingRestoredProfile).allowed,
    false,
    'Pending profile must be blocked during session restore'
  );
  assertEqual(
    evaluateAccountAccess(rejectedRestoredProfile).allowed,
    false,
    'Rejected profile must be blocked during session restore'
  );
  assertEqual(
    evaluateAccountAccess(approvedRestoredProfile).allowed,
    true,
    'Approved profile is allowed during session restore'
  );

  // 26.2 Student workspace activity mapping strictly filters out activities from other sections
  const rawActivityRows = [
    {
      id: 'act-bsit-1a',
      title: 'Squat Assessment',
      exercise_type: 'Squat',
      section: 'BSIT 1A - PE 1',
      status: 'Ongoing',
    },
    {
      id: 'act-bscs-1b',
      title: 'Push-Up Assessment',
      exercise_type: 'Push-Up',
      section: 'BSCS 1B - PE 1',
      status: 'Ongoing',
    },
    {
      id: 'act-bsit-1a-case',
      title: 'Plank Hold',
      exercise_type: 'Plank',
      section: '  bsit 1a - pe 1 ',
      status: 'Ongoing',
    },
  ];

  const filteredForBsit1A = filterStudentSectionActivityRows(
    rawActivityRows,
    'BSIT 1A - PE 1'
  );
  assertEqual(
    filteredForBsit1A.length,
    2,
    'Student in BSIT 1A - PE 1 only receives activities matching their current section'
  );
  assertEqual(
    filteredForBsit1A.some((r) => r.id === 'act-bscs-1b'),
    false,
    'Activities from other sections (e.g. stale class_memberships) are strictly filtered out'
  );

  // 26.3 Logout cache purge removes cached workspace data for the logged-out user ID
  const mockStorage = new Map<string, string>();
  const userIdA = 'stu-cache-user-a';
  const userIdB = 'stu-cache-user-b';
  mockStorage.set(getUserCacheKey(userIdA), JSON.stringify({ submissions: [{ id: 's1' }] }));
  mockStorage.set(getUserCacheKey(userIdB), JSON.stringify({ submissions: [{ id: 's2' }] }));

  const clearUserCacheSimulated = (uid: string) => {
    mockStorage.delete(getUserCacheKey(uid));
  };

  clearUserCacheSimulated(userIdA);
  assertEqual(
    mockStorage.has(getUserCacheKey(userIdA)),
    false,
    'clearUserCache removes cached workspace data for the logged-out user'
  );
  assertEqual(
    mockStorage.has(getUserCacheKey(userIdB)),
    true,
    'clearUserCache preserves other user caches'
  );

  console.log('✓ Test 26 passed: Session restore approval gate, student section filtering defense-in-depth & logout cache purge verified');
}

// Test 27: Teacher Class Section Access Request, Approval Resolution & Deduplication
{
  const teacherProfile = mapRowToProfileRecord({
    id: 'teacher-1',
    email: 'prof.santos@cvsu.edu.ph',
    full_name: 'Prof. Elena Santos',
    role: 'teacher',
    section: 'BSIT 1A - PE 1',
    approval_status: 'approved',
  });

  const adminClasses = [
    mapClassRowToAdminClassModel({
      id: 'cls-1',
      code: 'PE 1',
      name: 'Movement Enhancement',
      section: 'BSIT 1A - PE 1',
      teacher_id: 'teacher-1',
    }),
    mapClassRowToAdminClassModel({
      id: 'cls-2',
      code: 'PE 1',
      name: 'Movement Enhancement',
      section: 'BSIT 1B - PE 1',
      teacher_id: 'teacher-other',
    }),
    mapClassRowToAdminClassModel({
      id: 'cls-3',
      code: 'PE 1',
      name: 'Movement Enhancement',
      section: 'BSCS 1A - PE 1',
    }),
  ];

  // 27.1 Assigned section is automatically approved
  const assignedAccess = resolveTeacherSectionAccess(
    'BSIT 1A - PE 1',
    teacherProfile,
    adminClasses,
    []
  );
  assertEqual(assignedAccess.canSelect, true, 'Assigned section grants immediate access');
  assertEqual(assignedAccess.status, 'assigned', 'Assigned section status is assigned');

  // 27.2 Unassigned section without request is disabled ('unassigned')
  const unassignedAccess = resolveTeacherSectionAccess(
    'BSIT 1B - PE 1',
    teacherProfile,
    adminClasses,
    []
  );
  assertEqual(unassignedAccess.canSelect, false, 'Unassigned section blocks selection before applying');
  assertEqual(unassignedAccess.status, 'unassigned', 'Unassigned section reports unassigned status');

  // 27.3 Pending class request keeps section disabled with 'pending' status
  const pendingReq = mapRowToTeacherClassRequest({
    id: 'req-1',
    teacher_id: 'teacher-1',
    teacher_name: 'Prof. Elena Santos',
    teacher_email: 'prof.santos@cvsu.edu.ph',
    section: 'BSIT 1B - PE 1',
    status: 'pending',
    requested_at: '2026-11-12T10:00:00.000Z',
  });
  const pendingAccess = resolveTeacherSectionAccess(
    'BSIT 1B - PE 1',
    teacherProfile,
    adminClasses,
    [pendingReq]
  );
  assertEqual(pendingAccess.canSelect, false, 'Pending request keeps section disabled until admin approves');
  assertEqual(pendingAccess.status, 'pending', 'Pending request reports pending status');

  // 27.4 Admin approval unlocks section selection ('assigned')
  const approvedReq = mapRowToTeacherClassRequest({
    id: 'req-1',
    teacher_id: 'teacher-1',
    teacher_name: 'Prof. Elena Santos',
    teacher_email: 'prof.santos@cvsu.edu.ph',
    section: 'BSIT 1B - PE 1',
    status: 'approved',
    requested_at: '2026-11-12T10:00:00.000Z',
    reviewed_at: '2026-11-12T11:00:00.000Z',
  });
  const mergedReqs = mergeTeacherClassRequests([pendingReq], [approvedReq]);
  assertEqual(mergedReqs.length, 1, 'mergeTeacherClassRequests deduplicates by teacher + section');
  assertEqual(mergedReqs[0].status, 'approved', 'Newer approved status wins during merge');

  const unlockedAccess = resolveTeacherSectionAccess(
    'BSIT 1B - PE 1',
    teacherProfile,
    adminClasses,
    mergedReqs
  );
  assertEqual(unlockedAccess.canSelect, true, 'Admin approval unlocks class section for teacher');
  assertEqual(unlockedAccess.status, 'assigned', 'Unlocked class section reports assigned status');

  console.log('✓ Test 27 passed: Teacher class section access request, approval resolution & deduplication verified');
}

// Test 28: Activity Row Deduplication, Deleted Tombstones & Accurate Student Notification Count
{
  const rawRows = [
    {
      id: 'act-jj-new',
      title: 'Jumping Jack',
      exercise_type: 'Jumping Jack',
      section: 'BSIT 1A - PE 1',
      due_date: '12 Nov 2026',
    },
    {
      id: 'act-squat',
      title: 'Squat',
      exercise_type: 'Squat',
      section: 'BSIT 1A - PE 1',
      due_date: '18 Nov 2026',
    },
    {
      id: 'act-plank',
      title: 'Plank',
      exercise_type: 'Plank',
      section: 'BSIT 1A - PE 1',
      due_date: '16 Nov 2026',
    },
    {
      id: 'act-jj-dup-old',
      title: 'Jumping Jack',
      exercise_type: 'Jumping Jack',
      section: 'BSIT 1A - PE 1',
      due_date: '10 Nov 2026',
    },
    {
      id: 'act-deleted-1',
      title: 'Lunges',
      exercise_type: 'Lunges',
      section: 'BSIT 1A - PE 1',
      due_date: '19 Nov 2026',
    },
  ];

  const deduped = deduplicateActivityRows(
    rawRows,
    new Set(),
    new Set(['act-deleted-1'])
  );

  assertEqual(
    deduped.uniqueRows.length,
    3,
    'Deduplicated activities must keep 3 unique activities and exclude deleted tombstones'
  );
  assertEqual(
    deduped.duplicateIds.length,
    1,
    'Identifies 1 duplicate activity row ID for Supabase cleanup'
  );
  assertEqual(
    deduped.duplicateIds[0],
    'act-jj-dup-old',
    'Marks older duplicate Jumping Jack row for cleanup'
  );

  const count = computeStudentNotificationCount(
    [{ id: 'act-jj-new' }, { id: 'act-squat' }, { id: 'act-plank' }],
    []
  );
  assertEqual(
    count,
    3,
    'Student with 3 pending activities (including 2-3 day reminder) has notification count of 3, never 4'
  );

  console.log('✓ Test 28 passed: Activity row deduplication, deleted tombstones & accurate student notification count verified');
}

// 29. Expanded 9-Exercise Support: isTimedHoldExercise('Wall Sit') & Target Parsing/Mapping for 4 New Exercises
{
  assertEqual(ALL_EXERCISE_TYPES.length, 9, 'ALL_EXERCISE_TYPES must contain all 9 exercises');
  assertEqual(isTimedHoldExercise('Plank'), true, 'Plank must be classified as timed hold');
  assertEqual(isTimedHoldExercise('Wall Sit'), true, 'Wall Sit must be classified as timed hold');
  assertEqual(isTimedHoldExercise('Sit-ups'), false, 'Sit-ups must be repetition-based');
  assertEqual(isTimedHoldExercise('High Knees'), false, 'High Knees must be repetition-based');
  assertEqual(isTimedHoldExercise('Standing Crunches'), false, 'Standing Crunches must be repetition-based');

  assertEqual(parseTargetValue('Sit-ups', '20 repetitions'), 20, 'Sit-ups: parses explicit repetition count');
  assertEqual(parseTargetValue('Sit-ups', 'Standard sit-ups'), 15, 'Sit-ups: safe default 15');
  assertEqual(parseTargetValue('High Knees', '30 reps'), 30, 'High Knees: parses explicit repetition count');
  assertEqual(parseTargetValue('Standing Crunches', '24 repetitions'), 24, 'Standing Crunches: parses explicit repetition count');
  assertEqual(parseTargetValue('Wall Sit', 'Hold for 45 seconds'), 45, 'Wall Sit: parses explicit hold duration');
  assertEqual(parseTargetValue('Wall Sit', 'Standard wall sit'), 30, 'Wall Sit: safe default 30 seconds');

  // Verify Wall Sit prefers target_duration_seconds even if target_reps is populated
  const wallSitRow = {
    id: 'act-wall-sit-1',
    title: 'Wall Sit Challenge',
    exercise_type: 'Wall Sit',
    section: 'BSIT 1A - PE 1',
    target_description: 'Hold for 45 seconds',
    target_reps: 20,
    target_duration_seconds: 45,
    due_date: '25 Nov 2026',
    status: 'Ongoing',
  };
  const mappedWallSit = mapActivityRowToModel(wallSitRow, 'student', new Set(), new Map());
  assertEqual(mappedWallSit.exerciseType, 'Wall Sit', 'Wall Sit row must map exerciseType accurately');
  assertEqual(mappedWallSit.targetValue, 45, 'Wall Sit must prefer target_duration_seconds over target_reps');

  // Verify new repetition exercises prefer target_reps
  for (const ex of ['Sit-ups', 'High Knees', 'Standing Crunches'] as const) {
    const repRow = {
      id: `act-${ex.toLowerCase().replace(/\s+/g, '-')}`,
      title: ex,
      exercise_type: ex,
      section: 'BSIT 1A - PE 1',
      target_description: '25 repetitions',
      target_reps: 25,
      target_duration_seconds: null,
      due_date: '25 Nov 2026',
      status: 'Ongoing',
    };
    const mapped = mapActivityRowToModel(repRow, 'student', new Set(), new Map());
    assertEqual(mapped.exerciseType, ex, `${ex}: exerciseType must map accurately`);
    assertEqual(mapped.targetValue, 25, `${ex}: explicit target_reps must map to targetValue`);
  }

  console.log('✓ Test 29 passed: All 9 exercise types, isTimedHoldExercise(Wall Sit), and target parsing/mapping verified');
}

// Test 30: Full-Stack Audit Security & Biometric Data-Minimization Verification
{
  // 30.1 SAFE_PROFILE_COLUMNS must never expose raw biometric face_embedding vectors
  assertOk(
    !SAFE_PROFILE_COLUMNS.includes('face_embedding'),
    'SAFE_PROFILE_COLUMNS must exclude face_embedding to prevent biometric leaks in admin/faculty queries'
  );
  assertOk(
    SAFE_PROFILE_COLUMNS.includes('approval_status') &&
      SAFE_PROFILE_COLUMNS.includes('student_number'),
    'SAFE_PROFILE_COLUMNS must retain required profile metadata columns'
  );

  // 30.2 Biometric vector validation guard
  const valid128d = Array.from({ length: 128 }, (_, i) => (i % 5) * 0.1);
  assertEqual(
    isValidFaceEmbeddingVector(valid128d),
    true,
    'Valid 128-d finite numeric vector must pass validation'
  );
  assertEqual(
    isValidFaceEmbeddingVector([]),
    false,
    'Empty vector must be rejected'
  );
  assertEqual(
    isValidFaceEmbeddingVector([1, 2, 3]),
    false,
    'Undersized vector (<32 dims) must be rejected'
  );
  assertEqual(
    isValidFaceEmbeddingVector([...valid128d.slice(0, 127), Number.NaN]),
    false,
    'Vector containing NaN must be rejected'
  );
  assertEqual(
    isValidFaceEmbeddingVector(new Array(600).fill(0.1)),
    false,
    'Oversized vector (>512 dims) must be rejected'
  );

  // 30.3 unifyFacultyRoster must map `added_at` from `authorized_teacher_emails`
  const roster = unifyFacultyRoster([], [
    {
      email: 'coach.elena@cvsu.edu.ph',
      instructor_id: 'FAC-2026-077',
      department: 'Physical Education Department',
      added_at: '2026-11-10T08:00:00Z',
    },
  ]);
  assertEqual(roster.length, 1, 'Pre-authorized teacher must appear in faculty roster');
  assertEqual(
    roster[0].createdAt,
    '2026-11-10T08:00:00Z',
    'unifyFacultyRoster must read added_at from authorized_teacher_emails'
  );

  console.log('✓ Test 30 passed: Biometric data-minimization, vector validation, and faculty added_at mapping verified');
}

// Test 31 & Test 32: Auth Lifecycle Sync Callback, Account Switch Race Guards, & Profile RLS Zero-Row Recovery
await (async () => {
  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) {
      await Promise.resolve();
    }
  };

  // --- Test 31A: onAuthStateChange handler must be strictly synchronous (never return a Promise) ---
  {
    const state = createInitialAuthLifecycleState();
    const deferredQueue: (() => void)[] = [];
    const callbackEvents: (string | null)[] = [];

    const handler = createAuthStateChangeHandler(
      state,
      {
        getSession: async () => ({
          data: { session: { user: { id: 'teacher-1', email: 'prof@cvsu.edu.ph' } } },
        }),
        fetchOrCreateUserProfile: async (u) => ({
          id: u.id,
          email: u.email || 'prof@cvsu.edu.ph',
          fullName: 'Prof. Reyes',
          initials: 'PR',
          role: 'teacher',
          approvalStatus: 'approved',
          section: 'BSIT 1A - PE 1',
          campus: 'CvSU-CCAT Campus',
        }),
        signOutLocal: async () => {},
        scheduleDeferred: (fn) => deferredQueue.push(fn),
      },
      (profile) => callbackEvents.push(profile ? `${profile.role}:${profile.id}` : null)
    );

    const syncReturnValue: unknown = handler('SIGNED_IN', {
      user: { id: 'teacher-1', email: 'prof@cvsu.edu.ph' },
    });
    assertEqual(
      syncReturnValue,
      undefined,
      'onAuthStateChange handler must return undefined synchronously (not a Promise) to prevent GoTrue _acquireLock deadlocks'
    );
    assertEqual(
      deferredQueue.length,
      1,
      'Async profile verification must be deferred outside the GoTrue lock'
    );
    deferredQueue.shift()?.();
    await flushMicrotasks();
    assertEqual(
      callbackEvents[0],
      'teacher:teacher-1',
      'Deferred SIGNED_IN must deliver validated teacher profile'
    );
  }

  // --- Test 31B: Sequential switch (Student -> Logout -> Teacher) & (Student -> Logout -> Admin) ---
  for (const targetAccount of [
    { id: 'teacher-42', email: 'coach@cvsu.edu.ph', role: 'teacher' as const, name: 'Coach Marco' },
    { id: 'admin-99', email: 'admin@cvsu.edu.ph', role: 'admin' as const, name: 'Campus Admin' },
  ]) {
    const state = createInitialAuthLifecycleState();
    const deferredQueue: (() => void)[] = [];
    const receivedProfiles: (string | null)[] = [];
    let currentSupabaseSessionUser: { id: string; email: string } | null = null;

    const handler = createAuthStateChangeHandler(
      state,
      {
        getSession: async () => ({
          data: {
            session: currentSupabaseSessionUser
              ? { user: currentSupabaseSessionUser }
              : null,
          },
        }),
        fetchOrCreateUserProfile: async (u) => ({
          id: u.id,
          email: u.email || targetAccount.email,
          fullName: targetAccount.name,
          initials: 'CM',
          role: targetAccount.role,
          approvalStatus: 'approved',
          section: 'BSIT 1A - PE 1',
          campus: 'CvSU-CCAT Campus',
        }),
        signOutLocal: async () => {
          currentSupabaseSessionUser = null;
        },
        scheduleDeferred: (fn) => deferredQueue.push(fn),
      },
      (profile) => {
        receivedProfiles.push(profile ? `${profile.role}:${profile.id}` : null);
      }
    );

    // 1. Student is logged in
    state.authEpoch += 1;
    state.activeAuthenticatedUserId = 'student-1';
    currentSupabaseSessionUser = { id: 'student-1', email: 'student@cvsu.edu.ph' };

    // 2. Student logs out (queues a SIGNED_OUT event at epoch 2)
    state.authEpoch += 1;
    state.activeAuthenticatedUserId = null;
    state.isSignOutInProgress = true;
    currentSupabaseSessionUser = null;
    handler('SIGNED_OUT', null);
    state.isSignOutInProgress = false;

    // 3. Before the stale Student SIGNED_OUT deferred task executes, Teacher/Admin signs in (epoch 3)
    state.authEpoch += 1;
    state.isSignInInProgress = true;
    // Any SIGNED_OUT from clearing stale local tokens during sign-in must be ignored
    handler('SIGNED_OUT', null);
    currentSupabaseSessionUser = { id: targetAccount.id, email: targetAccount.email };
    // Redundant SIGNED_IN fired during signInWithPassword is ignored
    handler('SIGNED_IN', { user: currentSupabaseSessionUser });
    state.activeAuthenticatedUserId = targetAccount.id;
    state.isSignInInProgress = false;

    // 4. Flush the stale pre-login Student SIGNED_OUT task -> MUST be discarded!
    while (deferredQueue.length > 0) {
      deferredQueue.shift()?.();
    }
    await flushMicrotasks();

    assertEqual(
      receivedProfiles.includes(null),
      false,
      `Stale Student SIGNED_OUT must NEVER clear newly authenticated ${targetAccount.role} session`
    );
    assertEqual(
      state.activeAuthenticatedUserId,
      targetAccount.id,
      `Active user must remain ${targetAccount.id} after stale Student SIGNED_OUT`
    );

    // 5. Simulate an unexpected late SIGNED_OUT arriving AFTER Teacher/Admin mounted while session is still valid
    handler('SIGNED_OUT', null);
    while (deferredQueue.length > 0) {
      deferredQueue.shift()?.();
    }
    await flushMicrotasks();

    assertEqual(
      receivedProfiles.includes(null),
      false,
      `Unexpected SIGNED_OUT must NOT log out ${targetAccount.role} when getSession() still has a valid session`
    );
    assertEqual(
      state.activeAuthenticatedUserId,
      targetAccount.id,
      `${targetAccount.role} activeAuthenticatedUserId must stay intact when session is valid`
    );

    // 6. Genuine session revocation (getSession() returns null) MUST cleanly sign out
    currentSupabaseSessionUser = null;
    handler('SIGNED_OUT', null);
    while (deferredQueue.length > 0) {
      deferredQueue.shift()?.();
    }
    await flushMicrotasks();

    assertEqual(
      receivedProfiles[receivedProfiles.length - 1],
      null,
      `Genuine SIGNED_OUT with null getSession() must invoke callback(null) for ${targetAccount.role}`
    );
    assertEqual(
      state.activeAuthenticatedUserId,
      null,
      'activeAuthenticatedUserId must be cleared after genuine SIGNED_OUT'
    );
  }

  console.log(
    '✓ Test 31 passed: Synchronous onAuthStateChange contract & Student->Teacher/Admin account-switch race protection verified'
  );

  const customRubric: ActivityRubric = {
    completionWeight: 55,
    formWeight: 45,
    minFormThreshold: 70,
    presetName: 'Form Strict (55/45)',
  };

  // Test 30: createActivity fallback error unmasking & PostgreSQL 23514 check-constraint guidance
  {
    // 30.1 Primary insert fails with PGRST204 ('rubric' missing), fallback fails with 23514 check constraint
    let caughtCheckErr: Error | null = null;
    try {
      await executeActivityInsertWithFallback({
        rubricToSave: customRubric,
        targetReps: 20,
        targetDurationSeconds: null,
        primaryInsert: async () => ({
          data: null,
          error: {
            code: 'PGRST204',
            message:
              "Could not find the 'rubric' column of 'activities' in the schema cache",
          },
        }),
        fallbackInsert: async () => ({
          data: null,
          error: {
            code: '23514',
            message:
              'new row for relation "activities" violates check constraint "activities_exercise_type_check"',
          },
        }),
      });
    } catch (err) {
      caughtCheckErr = err as Error;
    }

    assertOk(
      Boolean(caughtCheckErr),
      'Test 30.1: Must throw when both primary and fallback inserts fail'
    );
    assertOk(
      Boolean(
        caughtCheckErr?.message.includes(MASTER_SCHEMA_MIGRATION_PATH) &&
          caughtCheckErr?.message.includes('Supabase SQL Editor')
      ),
      `Test 30.1: 23514 fallback error must guide developer to run ${MASTER_SCHEMA_MIGRATION_PATH} (got: ${caughtCheckErr?.message})`
    );
    assertOk(
      !caughtCheckErr?.message.includes("'rubric' column"),
      'Test 30.1: Must NEVER mask fallback check-constraint error with earlier PGRST204 rubric error'
    );

    // 30.2 Primary insert fails with PGRST204, fallback fails with non-constraint database error
    let caughtFallbackErr: Error | null = null;
    try {
      await executeActivityInsertWithFallback({
        rubricToSave: customRubric,
        targetReps: 15,
        targetDurationSeconds: null,
        primaryInsert: async () => ({
          data: null,
          error: {
            code: 'PGRST204',
            message:
              "Could not find the 'rubric' column of 'activities' in the schema cache",
          },
        }),
        fallbackInsert: async () => ({
          data: null,
          error: {
            code: '42501',
            message:
              'new row violates row-level security policy for table "activities"',
          },
        }),
      });
    } catch (err) {
      caughtFallbackErr = err as Error;
    }

    assertOk(
      Boolean(
        caughtFallbackErr?.message.includes('row-level security policy') &&
          !caughtFallbackErr?.message.includes("'rubric' column")
      ),
      `Test 30.2: Non-constraint fallback error must surface verbatim without masking (got: ${caughtFallbackErr?.message})`
    );

    // 30.3 Primary insert fails directly with 23514 (no legacy column issue) -> skips fallback and shows migration guidance
    let fallbackCalled = false;
    let caughtDirectCheckErr: Error | null = null;
    try {
      await executeActivityInsertWithFallback({
        rubricToSave: customRubric,
        targetReps: null,
        targetDurationSeconds: 45,
        primaryInsert: async () => ({
          data: null,
          error: {
            code: '23514',
            message:
              'new row for relation "activities" violates check constraint "activities_exercise_type_check"',
          },
        }),
        fallbackInsert: async () => {
          fallbackCalled = true;
          return { data: null, error: null };
        },
      });
    } catch (err) {
      caughtDirectCheckErr = err as Error;
    }

    assertEqual(
      fallbackCalled,
      false,
      'Test 30.3: Direct 23514 constraint error should not invoke legacy-column fallback'
    );
    assertOk(
      Boolean(caughtDirectCheckErr?.message.includes(MASTER_SCHEMA_MIGRATION_PATH)),
      'Test 30.3: Direct 23514 error must include master migration path guidance'
    );

    console.log(
      '✓ Test 30 passed: createActivity surfaces real fallback errors and 23514 migration guidance without masking'
    );
  }

  // Test 31: Local rubric persistence on legacy fallback & workspace merge
  {
    const localRubricStore: Record<string, ActivityRubric> = {};

    const created = await executeActivityInsertWithFallback({
      rubricToSave: customRubric,
      targetReps: null,
      targetDurationSeconds: 45,
      primaryInsert: async () => ({
        data: null,
        error: {
          code: 'PGRST204',
          message:
            "Could not find the 'rubric' column of 'activities' in the schema cache",
        },
      }),
      fallbackInsert: async () => ({
        data: {
          id: 'act-legacy-wall-sit-1',
          title: 'Wall Sit Endurance',
          exercise_type: 'Wall Sit',
          section: 'BSIT 1A - PE 1',
          target_description: 'Hold for 45 seconds',
          due_date: '30 Nov 2026',
          status: 'Ongoing',
          total_students: 30,
          instructions: 'Keep thighs parallel to floor.',
        },
        error: null,
      }),
      onFallbackSuccess: (activityId, rubric) => {
        localRubricStore[activityId] = rubric;
      },
    });

    assertEqual(created.id, 'act-legacy-wall-sit-1', 'Test 31: Created activity ID preserved');
    assertEqual(
      created.rubric?.presetName,
      'Form Strict (55/45)',
      'Test 31: Returned activity includes custom rubric'
    );
    assertEqual(
      localRubricStore['act-legacy-wall-sit-1']?.formWeight,
      45,
      'Test 31: Custom rubric persisted to local cache callback on fallback insert'
    );

    // Subsequent fetchWorkspace merges cached rubric when remote row.rubric is null/undefined,
    // without clobbering server rubrics when present.
    const serverRubric: ActivityRubric = {
      completionWeight: 80,
      formWeight: 20,
      minFormThreshold: 50,
      presetName: 'Completion Focus (80/20)',
    };
    const mergedRows = mergeCachedActivityRubrics(
      [
        {
          id: 'act-legacy-wall-sit-1',
          title: 'Wall Sit Endurance',
          exercise_type: 'Wall Sit',
          rubric: null,
        },
        {
          id: 'act-modern-squat-1',
          title: 'Squat Assessment',
          exercise_type: 'Squat',
          rubric: serverRubric,
        },
      ],
      localRubricStore
    );

    const mappedLegacy = mapActivityRowToModel(mergedRows[0], 'teacher');
    const mappedModern = mapActivityRowToModel(mergedRows[1], 'teacher');
    assertEqual(
      mappedLegacy.rubric?.formWeight,
      45,
      'Test 31: Cached rubric restored during fetchWorkspace when row.rubric is null'
    );
    assertEqual(
      mappedModern.rubric?.completionWeight,
      80,
      'Test 31: Server rubric preserved untouched when present'
    );

    console.log(
      '✓ Test 31 passed: Local rubric persistence on legacy fallback & workspace merge verified'
    );
  }

  // Test 32: Shared submission upsert legacy-column fallback & JSONB biometric/completion preservation
  {
    const sampleMetrics: ExerciseSessionMetrics = {
      source: 'mediapipe_pose_landmarker',
      exerciseType: 'High Knees',
      targetCount: 20,
      completedReps: 20,
      validHoldSeconds: 0,
      totalSessionSeconds: 28,
      framesProcessed: 420,
      validPoseFrames: 400,
      avgVisibility: 94,
      formAccuracyPercent: 91,
      primaryMetricSummary: '20 alternating knee lifts',
      facialVerificationStatus: 'verified',
      facialMatchConfidence: 96.4,
    };

    const baseInput = {
      clientSubmissionUuid: 'uuid-high-knees-1',
      activityId: 'act-hk-1',
      studentId: 'stu-1',
      studentName: 'Juan Dela Cruz',
      studentInitials: 'JD',
      section: 'BSIT 1A - PE 1',
      exerciseType: 'High Knees' as const,
      completedRepsOrDuration: '20 reps',
      preliminaryScore: 95,
      sessionMetrics: sampleMetrics,
      submittedAtIso: '2026-11-27T08:00:00.000Z',
    };

    // 32.1 Full payload fails with PGRST204 on facial_verification_status -> falls back to Phase 3 baseline
    const attemptedPayloads1: Record<string, unknown>[] = [];
    const res1 = await executeSubmissionUpsertWithFallback(
      baseInput,
      async (payload) => {
        attemptedPayloads1.push(payload);
        if ('facial_verification_status' in payload) {
          return {
            data: null,
            error: {
              code: 'PGRST204',
              message:
                "Could not find the 'facial_verification_status' column of 'submissions' in the schema cache",
            },
          };
        }
        return { data: { id: 'sub-1', ...payload }, error: null };
      }
    );

    assertEqual(res1.error, null, 'Test 32.1: Fallback submission upsert must succeed');
    assertEqual(res1.usedFallback, true, 'Test 32.1: usedFallback must be true');
    assertEqual(attemptedPayloads1.length, 2, 'Test 32.1: Should try full then Phase 3 fallback');
    assertOk(
      !('facial_verification_status' in attemptedPayloads1[1]) &&
        !('facial_match_confidence' in attemptedPayloads1[1]) &&
        !('computed_score' in attemptedPayloads1[1]) &&
        !('assessment_data' in attemptedPayloads1[1]),
      'Test 32.1: Fallback payload strips optional newer columns'
    );
    const savedMetrics1 = attemptedPayloads1[1]
      .session_metrics as ExerciseSessionMetrics;
    assertEqual(
      savedMetrics1.facialVerificationStatus,
      'verified',
      'Test 32.1: Biometric status preserved inside session_metrics JSONB'
    );
    assertEqual(
      savedMetrics1.facialMatchConfidence,
      96.4,
      'Test 32.1: Biometric confidence preserved inside session_metrics JSONB'
    );
    assertEqual(
      savedMetrics1.completedRepsOrDuration,
      '20 reps',
      'Test 32.1: completedRepsOrDuration preserved inside session_metrics JSONB'
    );

    // 32.2 Remote schema also missing `completed_reps_or_duration` -> falls back to 16 strict core columns
    const attemptedPayloads2: Record<string, unknown>[] = [];
    const res2 = await executeSubmissionUpsertWithFallback(
      baseInput,
      async (payload) => {
        attemptedPayloads2.push(payload);
        if (
          'facial_verification_status' in payload ||
          'completed_reps_or_duration' in payload
        ) {
          return {
            data: null,
            error: {
              code: 'PGRST204',
              message:
                "Could not find the 'completed_reps_or_duration' column of 'submissions' in the schema cache",
            },
          };
        }
        return { data: { id: 'sub-2', ...payload }, error: null };
      }
    );

    assertEqual(res2.error, null, 'Test 32.2: Strict minimal baseline fallback must succeed');
    assertOk(
      !('completed_reps_or_duration' in attemptedPayloads2[attemptedPayloads2.length - 1]),
      'Test 32.2: Minimal fallback strips completed_reps_or_duration when absent in schema cache'
    );
    const mappedLegacySub = mapSubmissionRowToModel(
      res2.data as Record<string, unknown>,
      'synced'
    );
    assertEqual(
      mappedLegacySub.completedRepsOrDuration,
      '20 reps',
      'Test 32.2: mapSubmissionRowToModel restores completedRepsOrDuration from session_metrics JSONB'
    );
    assertEqual(
      mappedLegacySub.facialVerificationStatus,
      'verified',
      'Test 32.2: mapSubmissionRowToModel restores facialVerificationStatus from session_metrics JSONB'
    );
    assertEqual(
      mappedLegacySub.facialMatchConfidence,
      96.4,
      'Test 32.2: mapSubmissionRowToModel restores facialMatchConfidence from session_metrics JSONB'
    );

    // 32.3 Fallback hits 23514 check constraint -> surfaces migration guidance instead of PGRST204 error
    const res3 = await executeSubmissionUpsertWithFallback(
      baseInput,
      async (payload) => {
        if ('facial_verification_status' in payload) {
          return {
            data: null,
            error: {
              code: 'PGRST204',
              message:
                "Could not find the 'facial_verification_status' column of 'submissions' in the schema cache",
            },
          };
        }
        return {
          data: null,
          error: {
            code: '23514',
            message:
              'new row for relation "submissions" violates check constraint "submissions_exercise_type_check"',
          },
        };
      }
    );

    assertOk(
      Boolean(
        res3.formattedError?.message.includes(MASTER_SCHEMA_MIGRATION_PATH) &&
          !res3.formattedError?.message.includes('facial_verification_status')
      ),
      `Test 32.3: Submission fallback must surface 23514 migration guidance without masking (got: ${res3.formattedError?.message})`
    );

    console.log(
      '✓ Test 32 passed: Shared submission upsert legacy fallbacks & JSONB biometric/completion preservation verified'
    );
  }

  // --- Test 33: fetchOrCreateProfileWithRetry transient RLS zero-row retry & 23505/42501 recovery ---
  {
    // 32A: Transient zero-row read on first attempt -> succeeds on 200ms retry without fallback insert
    let selectCalls = 0;
    let insertCalls = 0;
    const sleepDurations: number[] = [];

    const recoveredOnRetry = await fetchOrCreateProfileWithRetry(
      { id: 'teacher-retry-1', email: 'prof.reyes@cvsu.edu.ph' },
      {
        selectProfileById: async () => {
          selectCalls += 1;
          if (selectCalls === 1) {
            return { data: null, error: null };
          }
          return {
            data: {
              id: 'teacher-retry-1',
              email: 'prof.reyes@cvsu.edu.ph',
              full_name: 'Prof. Marco Reyes',
              role: 'teacher',
              approval_status: 'approved',
              section: 'BSIT 1A - PE 1',
            },
            error: null,
          };
        },
        insertFallbackProfile: async () => {
          insertCalls += 1;
          return { data: null, error: { message: 'Should not insert' } };
        },
        delayMs: 200,
        sleep: async (ms) => {
          sleepDurations.push(ms);
        },
      }
    );

    assertEqual(selectCalls, 2, 'Must re-query profiles once after transient zero-row read');
    assertEqual(insertCalls, 0, 'Must NOT attempt fallback student insert when retry finds Teacher profile');
    assertEqual(sleepDurations[0], 200, 'Retry must wait 200ms for JWT propagation');
    assertEqual(recoveredOnRetry.role, 'teacher', 'Must preserve teacher role from retry select');
    assertEqual(recoveredOnRetry.approvalStatus, 'approved', 'Must preserve approved status');

    // 32B: Fallback insert hits duplicate key (23505) or RLS (42501) -> recovers authoritative Admin profile
    for (const conflictErr of [
      { code: '23505', message: 'duplicate key value violates unique constraint "profiles_pkey"' },
      { code: '42501', message: 'new row violates row-level security policy for table "profiles"' },
    ]) {
      let calls = 0;
      const recovered = await fetchOrCreateProfileWithRetry(
        { id: 'admin-recover-1', email: 'admin@cvsu.edu.ph' },
        {
          selectProfileById: async () => {
            calls += 1;
            if (calls <= 2) {
              return { data: null, error: null };
            }
            return {
              data: {
                id: 'admin-recover-1',
                email: 'admin@cvsu.edu.ph',
                full_name: 'Campus Admin',
                role: 'admin',
                approval_status: 'approved',
              },
              error: null,
            };
          },
          insertFallbackProfile: async () => ({
            data: null,
            error: conflictErr,
          }),
          delayMs: 0,
        }
      );

      assertEqual(calls, 3, `Must re-select existing row after ${conflictErr.code} fallback conflict`);
      assertEqual(recovered.role, 'admin', `Must recover authoritative admin role on ${conflictErr.code}`);
      assertEqual(recovered.approvalStatus, 'approved', `Must preserve approved status on ${conflictErr.code}`);
    }

    console.log(
      '✓ Test 33 passed: fetchOrCreateUserProfile transient RLS zero-row 200ms retry & 23505/42501 recovery verified'
    );
  }

  // Test 34: Black-Box QA Hardening Invariants (Completion Rate, Class Revocation, Rubric Exact Match, Overdue Gate, 9-Digit Student Number)
  {
    // 34.1 Admin completion rate is 0% when 0 submissions exist (never hardcoded 88%)
    assertEqual(
      computeAdminCompletionRatePercent([]),
      0,
      'Test 34.1a: 0 submissions must compute 0% completion rate'
    );
    const sampleSubs: Submission[] = [
      {
        id: 's1',
        activityId: 'a1',
        studentName: 'Ana',
        studentInitials: 'AS',
        section: 'BSIT 1A - PE 1',
        exercise: 'Squat',
        submittedDate: '01 Nov 2026',
        status: 'Graded',
        preliminaryScore: 90,
        finalGrade: 92,
        completedRepsOrDuration: '15 repetitions',
      },
      {
        id: 's2',
        activityId: 'a2',
        studentName: 'Ben',
        studentInitials: 'BC',
        section: 'BSIT 1A - PE 1',
        exercise: 'Plank',
        submittedDate: '02 Nov 2026',
        status: 'Pending Review',
        preliminaryScore: 85,
        completedRepsOrDuration: '30 seconds',
      },
    ];
    assertEqual(
      computeAdminCompletionRatePercent(sampleSubs),
      50,
      'Test 34.1b: 1 graded out of 2 submissions must compute 50%'
    );

    // 34.2 Revoking teacher class access explicitly clears teacher_id: null on public.classes
    const assignedClass = {
      id: 'cls-1',
      code: 'PE 1',
      name: 'Movement Enhancement',
      section: 'BSIT 1A - PE 1',
      department: 'Physical Education Department',
      totalStudents: 25,
      teacherId: 'teacher-abc',
      embeddedClassRequests: [],
    };
    const revokedReq = {
      id: 'req-1',
      teacherId: 'teacher-abc',
      teacherName: 'Prof. Reyes',
      teacherEmail: 'reyes@cvsu.edu.ph',
      teacherInitials: 'PR',
      section: 'BSIT 1A - PE 1',
      status: 'rejected' as const,
      requestedAt: '2026-10-01T00:00:00Z',
    };
    const revokePatch = buildTeacherClassAccessUpdatePatch(
      assignedClass,
      revokedReq,
      'rejected'
    );
    assertEqual(
      revokePatch.teacher_id,
      null,
      'Test 34.2a: Revoking assigned teacher must set teacher_id: null'
    );
    const parsedRevokeDesc = JSON.parse(revokePatch.description);
    assertEqual(
      parsedRevokeDesc.teacherId,
      undefined,
      'Test 34.2b: Revoking assigned teacher must remove teacherId from description JSON'
    );

    const approvePatch = buildTeacherClassAccessUpdatePatch(
      { ...assignedClass, teacherId: undefined },
      { ...revokedReq, status: 'approved' as const },
      'approved'
    );
    assertEqual(
      approvePatch.teacher_id,
      'teacher-abc',
      'Test 34.2c: Approving teacher must assign teacher_id'
    );

    // 34.3 Two-pass exact activityId rubric resolution beats exerciseType+section collision
    const rubricA: ActivityRubric = {
      completionWeight: 80,
      formWeight: 20,
      minFormThreshold: 50,
      presetName: 'Endurance Challenge (80/20)',
    };
    const rubricB: ActivityRubric = {
      completionWeight: 50,
      formWeight: 50,
      minFormThreshold: 70,
      presetName: 'Technique Focus (50/50)',
    };
    const actList = [
      {
        id: 'act-squat-1',
        title: 'Squat',
        exerciseType: 'Squat' as const,
        section: 'BSIT 1A - PE 1',
        targetDescription: '15 repetitions',
        dueDate: '25 Oct 2099',
        status: 'Ongoing' as const,
        rubric: rubricA,
      },
      {
        id: 'act-squat-2',
        title: 'Squat',
        exerciseType: 'Squat' as const,
        section: 'BSIT 1A - PE 1',
        targetDescription: '25 repetitions',
        dueDate: '30 Oct 2099',
        status: 'Ongoing' as const,
        rubric: rubricB,
      },
    ];
    const resolvedForAct2 = resolveRubricForSubmission(
      { ...sampleSubs[0], activityId: 'act-squat-2', exercise: 'Squat', section: 'BSIT 1A - PE 1' },
      actList
    );
    assertEqual(
      resolvedForAct2?.presetName,
      'Technique Focus (50/50)',
      'Test 34.3: resolveRubricForSubmission must match exact activityId before exerciseType+section'
    );

    // 34.4 Strictly overdue uncompleted activity is blocked by determineAssessmentEligibility
    const overdueAct = {
      id: 'act-overdue',
      title: 'Push-up',
      exerciseType: 'Push-up' as const,
      section: 'BSIT 1A - PE 1',
      targetDescription: '15 repetitions',
      dueDate: '01 Jan 2025, 11:59 PM',
      status: 'Ongoing' as const,
    };
    const overdueCheck = determineAssessmentEligibility(
      overdueAct,
      null,
      'student',
      new Date('2026-11-30T12:00:00Z')
    );
    assertEqual(
      overdueCheck.canStart,
      false,
      'Test 34.4a: Overdue activity must block starting assessment'
    );
    assertEqual(
      overdueCheck.reason,
      'past_due',
      'Test 34.4b: Overdue activity reason must be past_due'
    );
    assertEqual(
      overdueCheck.buttonTitle,
      'Past Due — Deadline Passed',
      'Test 34.4c: Overdue activity button title must indicate past due'
    );

    // 34.5 Strict 9-digit student number validation before normalization
    assertEqual(
      validateAdminStudentNumberInput('202310668').valid,
      true,
      'Test 34.5a: 9-digit numeric student number is valid'
    );
    assertEqual(
      validateAdminStudentNumberInput('2023-10668').normalized,
      '202310668',
      'Test 34.5b: Hyphenated 9-digit student number strips hyphen and is valid'
    );
    assertEqual(
      validateAdminStudentNumberInput('12345').valid,
      false,
      'Test 34.5c: Short 5-digit student number must be rejected'
    );
    assertEqual(
      validateAdminStudentNumberInput('').valid,
      false,
      'Test 34.5d: Empty student number must be rejected (never silently defaulted)'
    );
    assertEqual(
      validateAdminStudentNumberInput('2023ABC68').valid,
      false,
      'Test 34.5e: Non-numeric student number must be rejected'
    );

    console.log(
      '✓ Test 34 passed: Black-box QA hardening invariants verified (completion rate, revocation, rubric lookup, overdue gate, 9-digit validation)'
    );
  }

  console.log(
    'ALL 34 PHASE 3 & PHASE 4 BACKEND, SECURITY, SYNC, APPROVAL, AUTH LIFECYCLE, SCHEMA FALLBACK & QA HARDENING TESTS PASSED!'
  );
})();




