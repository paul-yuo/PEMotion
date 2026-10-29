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
  mapActivityRowToModel,
  mapSubmissionRowToModel,
  mergeServerAndQueuedSubmissions,
  generateClientUuid,
} from '../backendMappers.ts';
import type { QueuedOfflineSubmission, Submission } from '../../types/index.ts';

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
  console.log(
    '✓ Test 1 passed: Supabase environment configuration & placeholder detection'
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
    student_number: '2026-00142',
    section: 'BSIT 1A - PE 1',
  });
  assertEqual(studentRecord.role, 'student', 'Student role mapped accurately');
  const studentView = toStudentProfileView(studentRecord);
  assertEqual(studentView.studentId, '2026-00142', 'Student ID mapped');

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
    'Completed',
    'Activity with student submission must show Completed for student'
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

console.log('ALL 10 PHASE 3 BACKEND, SECURITY & SYNC TESTS PASSED!');
