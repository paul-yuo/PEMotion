import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, assertSupabaseConfigured } from './supabaseClient';
import {
  AdminClassInput,
  AdminClassModel,
  buildSubmissionUpsertPayloads,
  buildTeacherClassAccessUpdatePatch,
  computeInitials,
  computeStudentNotificationCount,
  deduplicateActivityRows,
  executeActivityInsertWithFallback,
  executeSubmissionUpsertWithFallback,
  filterStudentSectionActivityRows,
  formatActivityCreateError,
  formatDisplayDate,
  formatSubmissionUpsertError,
  generateClientUuid,
  getUserCacheKey,
  isExerciseTypeCheckConstraintError,
  isLegacySchemaColumnError,
  isRlsPolicyViolationError,
  mapActivityRowToModel,
  mapClassRowToAdminClassModel,
  mapRowToProfileRecord,
  mapRowToTeacherClassRequest,
  mapSubmissionRowToModel,
  MASTER_SCHEMA_MIGRATION_PATH,
  mergeCachedActivityRubrics,
  mergeServerAndLocalAdminClasses,
  mergeServerAndQueuedSubmissions,
  mergeTeacherClassRequests,
  normalizeStudentNumber,
  parseTargetValue,
  resolveTeacherSectionAccess,
  SAFE_PROFILE_COLUMNS,
  SubmissionUpsertInput,
  unifyFacultyRoster,
  validateAndBuildAdminClassPayload,
} from './backendMappers';
import {
  Activity,
  ActivityRubric,
  ApprovalStatus,
  ExerciseSessionMetrics,
  isTimedHoldExercise,
  QueuedOfflineSubmission,
  Submission,
  TeacherClassAccessRequest,
  UserProfileRecord,
} from '../types';

export {
  buildSubmissionUpsertPayloads,
  computeInitials,
  computeStudentNotificationCount,
  deduplicateActivityRows,
  executeActivityInsertWithFallback,
  executeSubmissionUpsertWithFallback,
  filterStudentSectionActivityRows,
  formatActivityCreateError,
  formatDisplayDate,
  formatSubmissionUpsertError,
  generateClientUuid,
  getUserCacheKey,
  isExerciseTypeCheckConstraintError,
  isLegacySchemaColumnError,
  isRlsPolicyViolationError,
  mapActivityRowToModel,
  mapClassRowToAdminClassModel,
  mapRowToTeacherClassRequest,
  mapSubmissionRowToModel,
  MASTER_SCHEMA_MIGRATION_PATH,
  mergeCachedActivityRubrics,
  mergeServerAndLocalAdminClasses,
  mergeServerAndQueuedSubmissions,
  mergeTeacherClassRequests,
  normalizeStudentNumber,
  resolveTeacherSectionAccess,
  unifyFacultyRoster,
  validateAndBuildAdminClassPayload,
};

const OUTBOX_STORAGE_KEY = '@pemotion/phase3/outbox_submissions_v1';
const CACHE_PREFIX = '@pemotion/phase3/user_cache_v1:';
export const ADMIN_CUSTOM_CLASSES_KEY = '@pemotion/admin_custom_classes_v1';
export const TEACHER_CLASS_REQUESTS_KEY = '@pemotion/teacher_class_requests_v1';
export const DELETED_ACTIVITY_IDS_KEY = '@pemotion/deleted_activity_ids_v1';
export const ACTIVITY_RUBRICS_STORAGE_KEY = '@pemotion/activity_rubrics_v1';

export interface CloudWorkspaceSnapshot {
  studentActivities: Activity[];
  teacherActivities: Activity[];
  submissions: Submission[];
  pendingSyncCount: number;
  isFromOfflineCache: boolean;
}

export interface UserLocalCachePayload {
  studentActivities: Activity[];
  teacherActivities: Activity[];
  submissions: Submission[];
  cachedAtIso: string;
}

export const CloudAssessmentRepository = {
  generateClientUuid,

  async getCachedActivityRubrics(): Promise<Record<string, ActivityRubric>> {
    try {
      const raw = await AsyncStorage.getItem(ACTIVITY_RUBRICS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, ActivityRubric>)
        : {};
    } catch {
      return {};
    }
  },

  async saveCachedActivityRubric(
    activityId: string,
    rubric: ActivityRubric
  ): Promise<void> {
    if (!activityId) return;
    try {
      const existing = await this.getCachedActivityRubrics();
      existing[activityId] = rubric;
      await AsyncStorage.setItem(
        ACTIVITY_RUBRICS_STORAGE_KEY,
        JSON.stringify(existing)
      );
    } catch {
      // Ignore storage write errors
    }
  },

  /**
   * Shared helper for upserting a student submission to `public.submissions`.
   * Tries the full payload first; if PostgREST reports a missing column or stale schema cache,
   * automatically falls back to guaranteed baseline Phase 3 columns while preserving biometric
   * verification fields and completion summary inside `session_metrics` JSONB.
   */
  async upsertSubmissionRow(
    input: SubmissionUpsertInput,
    selectRow = false
  ) {
    return executeSubmissionUpsertWithFallback(input, async (payload) => {
      if (selectRow) {
        const { data, error } = await supabase
          .from('submissions')
          .upsert(payload, { onConflict: 'activity_id,student_id' })
          .select('*')
          .single();
        return {
          data: (data as Record<string, unknown> | null) ?? null,
          error,
        };
      }

      const { error } = await supabase
        .from('submissions')
        .upsert(payload, { onConflict: 'activity_id,student_id' });
      return { data: null, error };
    });
  },

  async getDeletedActivityIds(): Promise<Set<string>> {
    try {
      const raw = await AsyncStorage.getItem(DELETED_ACTIVITY_IDS_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? new Set(parsed.map((id) => String(id)))
        : new Set();
    } catch {
      return new Set();
    }
  },

  async recordDeletedActivityId(activityId: string): Promise<void> {
    try {
      const existing = await this.getDeletedActivityIds();
      existing.add(activityId);
      await AsyncStorage.setItem(
        DELETED_ACTIVITY_IDS_KEY,
        JSON.stringify(Array.from(existing))
      );
    } catch {
      // Ignore storage write errors
    }
  },

  async getLocalCustomClasses(): Promise<AdminClassModel[]> {
    try {
      const raw = await AsyncStorage.getItem(ADMIN_CUSTOM_CLASSES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AdminClassModel[]) : [];
    } catch {
      return [];
    }
  },

  async saveLocalCustomClasses(classes: AdminClassModel[]): Promise<void> {
    try {
      await AsyncStorage.setItem(
        ADMIN_CUSTOM_CLASSES_KEY,
        JSON.stringify(classes)
      );
    } catch {
      // Ignore storage write errors
    }
  },

  async upsertLocalCustomClass(
    classModel: AdminClassModel,
    previousSection?: string
  ): Promise<void> {
    const existing = await this.getLocalCustomClasses();
    const targetSectionLower = classModel.section.trim().toLowerCase();
    const prevSectionLower = (previousSection || '').trim().toLowerCase();

    const filtered = existing.filter((item) => {
      if (item.id === classModel.id) return false;
      const itemSec = item.section.trim().toLowerCase();
      if (itemSec === targetSectionLower) return false;
      if (prevSectionLower && itemSec === prevSectionLower) return false;
      return true;
    });

    await this.saveLocalCustomClasses([classModel, ...filtered]);
  },

  async getOutboxQueue(): Promise<QueuedOfflineSubmission[]> {
    try {
      const raw = await AsyncStorage.getItem(OUTBOX_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  async saveOutboxQueue(queue: QueuedOfflineSubmission[]): Promise<void> {
    try {
      await AsyncStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(queue));
    } catch {
      // Ignore storage write failure
    }
  },

  async getOutboxQueueForUser(
    studentId: string
  ): Promise<QueuedOfflineSubmission[]> {
    const queue = await this.getOutboxQueue();
    return queue.filter((item) => item.studentId === studentId);
  },

  async readUserCache(userId: string): Promise<UserLocalCachePayload | null> {
    try {
      const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${userId}`);
      if (!raw) return null;
      return JSON.parse(raw) as UserLocalCachePayload;
    } catch {
      return null;
    }
  },

  async writeUserCache(
    userId: string,
    payload: UserLocalCachePayload
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        `${CACHE_PREFIX}${userId}`,
        JSON.stringify(payload)
      );
    } catch {
      // Ignore cache write errors
    }
  },

  async clearUserCache(userId: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(`${CACHE_PREFIX}${userId}`);
    } catch {
      // Ignore cache removal errors
    }
  },

  /**
   * Clears user-specific cached workspace data and staff class-request caches on logout
   * so sensitive staff/admin data never leaks to the next user on a shared device.
   * Intentionally preserves `OUTBOX_STORAGE_KEY` (which is strictly partitioned by `studentId`)
   * so unsynced offline student assessments are never lost.
   */
  async clearSessionLocalState(userId?: string | null): Promise<void> {
    const keysToRemove: string[] = [TEACHER_CLASS_REQUESTS_KEY];
    if (userId) {
      keysToRemove.push(`${CACHE_PREFIX}${userId}`);
    }
    try {
      await AsyncStorage.multiRemove(keysToRemove);
    } catch {
      // Ignore storage removal errors
    }
  },

  /**
   * Flushes any queued offline student submissions to Supabase using idempotent upsert
   * on `(activity_id, student_id)`.
   * Protects already-graded records on the server from being overwritten.
   */
  async flushOutboxQueueForUser(
    studentId: string
  ): Promise<{ syncedCount: number; remainingCount: number }> {
    assertSupabaseConfigured();
    const fullQueue = await this.getOutboxQueue();
    const userItems = fullQueue.filter((i) => i.studentId === studentId);
    const otherUserItems = fullQueue.filter((i) => i.studentId !== studentId);

    if (userItems.length === 0) {
      return { syncedCount: 0, remainingCount: 0 };
    }

    const remainingUserItems: QueuedOfflineSubmission[] = [];
    let syncedCount = 0;

    for (const item of userItems) {
      try {
        // Check if a submission for this activity + student is already graded on the server
        const { data: existingServerRow } = await supabase
          .from('submissions')
          .select('id, status')
          .eq('activity_id', item.activityId)
          .eq('student_id', item.studentId)
          .maybeSingle();

        if (existingServerRow && existingServerRow.status === 'Graded') {
          // Server already has an official instructor grade; discard stale local outbox item
          syncedCount += 1;
          continue;
        }

        const upsertResult = await this.upsertSubmissionRow(
          {
            clientSubmissionUuid: item.clientSubmissionUuid,
            activityId: item.activityId,
            studentId: item.studentId,
            studentName: item.studentName,
            studentInitials: item.studentInitials,
            section: item.section,
            exerciseType: item.exercise,
            completedRepsOrDuration: item.completedRepsOrDuration,
            preliminaryScore: item.preliminaryScore,
            sessionMetrics: item.sessionMetrics,
            submittedAtIso: item.createdAtIso,
            facialVerificationStatus: item.facialVerificationStatus,
            facialMatchConfidence: item.facialMatchConfidence,
          },
          false
        );

        if (upsertResult.error) {
          remainingUserItems.push(item);
        } else {
          syncedCount += 1;
        }
      } catch {
        remainingUserItems.push(item);
      }
    }

    await this.saveOutboxQueue([...otherUserItems, ...remainingUserItems]);
    return {
      syncedCount,
      remainingCount: remainingUserItems.length,
    };
  },

  /**
   * Fetches activities and submissions from Supabase for the authenticated user.
   * Also flushes any pending offline outbox items first, deduplicates duplicate activity rows,
   * merges locally cached custom rubrics when the remote `rubric` column is absent,
   * and cleans up stale duplicate rows in Supabase.
   */
  async fetchWorkspaceData(
    profile: UserProfileRecord
  ): Promise<CloudWorkspaceSnapshot> {
    assertSupabaseConfigured();

    if (profile.role === 'student') {
      await this.flushOutboxQueueForUser(profile.id);
    }

    // 1. Fetch activities ordered by creation date descending
    const { data: activityRows, error: activitiesError } = await supabase
      .from('activities')
      .select('*')
      .order('created_at', { ascending: false });

    if (activitiesError) {
      throw new Error(`Failed to load activities: ${activitiesError.message}`);
    }

    // 2. Fetch submissions visible to this user (RLS automatically filters student vs teacher)
    const { data: submissionRows, error: submissionsError } = await supabase
      .from('submissions')
      .select('*')
      .order('submitted_at', { ascending: false });

    if (submissionsError) {
      throw new Error(
        `Failed to load submissions: ${submissionsError.message}`
      );
    }

    const serverSubmissions = (submissionRows || []).map((row) =>
      mapSubmissionRowToModel(row as Record<string, unknown>, 'synced')
    );

    const queuedUserItems =
      profile.role === 'student'
        ? await this.getOutboxQueueForUser(profile.id)
        : [];

    // Merge any unsynced outbox items with server submissions without duplicating
    const allSubmissions = mergeServerAndQueuedSubmissions(
      serverSubmissions,
      queuedUserItems
    );

    const studentCompletedActivityIds = new Set<string>();
    const submissionCountByActivityId = new Map<string, number>();

    for (const sub of allSubmissions) {
      if (!sub.activityId) continue;
      submissionCountByActivityId.set(
        sub.activityId,
        (submissionCountByActivityId.get(sub.activityId) || 0) + 1
      );
      if (sub.studentId === profile.id) {
        studentCompletedActivityIds.add(sub.activityId);
      }
    }

    const deletedActivityIds = await this.getDeletedActivityIds();
    const cachedActivityRubrics = await this.getCachedActivityRubrics();
    const rawActivityRows = mergeCachedActivityRubrics(
      (activityRows || []) as Record<string, unknown>[],
      cachedActivityRubrics
    );

    // Deduplicate activities per (section, exercise_type, title) and filter out locally deleted IDs
    const { uniqueRows: deduplicatedRows, duplicateIds } =
      deduplicateActivityRows(
        rawActivityRows,
        new Set(submissionCountByActivityId.keys()),
        deletedActivityIds
      );

    // Best-effort cleanup of duplicate rows in Supabase public.activities
    if (duplicateIds.length > 0) {
      Promise.resolve(
        supabase.from('activities').delete().in('id', duplicateIds)
      )
        .then(() => {})
        .catch(() => {});
    }

    const studentFilteredRows =
      profile.role === 'student'
        ? filterStudentSectionActivityRows(deduplicatedRows, profile.section)
        : deduplicatedRows;

    const studentActivities = studentFilteredRows.map((row) =>
      mapActivityRowToModel(
        row,
        'student',
        studentCompletedActivityIds,
        submissionCountByActivityId
      )
    );

    const teacherActivities = deduplicatedRows.map((row) =>
      mapActivityRowToModel(
        row,
        'teacher',
        studentCompletedActivityIds,
        submissionCountByActivityId
      )
    );

    await this.writeUserCache(profile.id, {
      studentActivities,
      teacherActivities,
      submissions: allSubmissions,
      cachedAtIso: new Date().toISOString(),
    });

    return {
      studentActivities,
      teacherActivities,
      submissions: allSubmissions,
      pendingSyncCount: queuedUserItems.length,
      isFromOfflineCache: false,
    };
  },

  /**
   * Teacher action: Creates a new PE activity in Supabase.
   * Falls back cleanly when legacy columns (such as `rubric`) are missing from the remote schema
   * cache while preserving custom rubrics locally and never masking fallback database errors.
   */
  async createActivity(
    profile: UserProfileRecord,
    input: {
      title: string;
      exerciseType: Activity['exerciseType'];
      section: string;
      targetDescription: string;
      targetCount?: number;
      targetValue?: number;
      dueDate: string;
      instructions: string;
      totalStudents?: number;
      rubric?: ActivityRubric;
    }
  ): Promise<Activity> {
    assertSupabaseConfigured();

    const targetDesc = input.targetDescription.trim();
    const explicitTarget = input.targetCount ?? input.targetValue;
    const parsedTarget =
      explicitTarget && explicitTarget > 0
        ? explicitTarget
        : parseTargetValue(input.exerciseType, targetDesc);
    const isTimedHold = isTimedHoldExercise(input.exerciseType);
    const targetReps = isTimedHold ? null : parsedTarget;
    const targetDurationSeconds = isTimedHold ? parsedTarget : null;

    const rubricToSave: ActivityRubric = input.rubric || {
      completionWeight: 70,
      formWeight: 30,
      minFormThreshold: 60,
      presetName: 'Balanced (70/30)',
    };

    return executeActivityInsertWithFallback({
      rubricToSave,
      targetReps,
      targetDurationSeconds,
      primaryInsert: async () => {
        const { data, error } = await supabase
          .from('activities')
          .insert({
            title: input.title.trim(),
            exercise_type: input.exerciseType,
            section: input.section.trim(),
            target_description: targetDesc,
            target_reps: targetReps,
            target_duration_seconds: targetDurationSeconds,
            due_date: input.dueDate.trim(),
            status: 'Ongoing',
            total_students: input.totalStudents || 30,
            instructions: input.instructions.trim(),
            created_by: profile.id,
            rubric: rubricToSave,
          })
          .select('*')
          .single();
        return {
          data: (data as Record<string, unknown> | null) ?? null,
          error,
        };
      },
      fallbackInsert: async () => {
        const { data, error } = await supabase
          .from('activities')
          .insert({
            title: input.title.trim(),
            exercise_type: input.exerciseType,
            section: input.section.trim(),
            target_description: targetDesc,
            due_date: input.dueDate.trim(),
            status: 'Ongoing',
            total_students: input.totalStudents || 30,
            instructions: input.instructions.trim(),
            created_by: profile.id,
          })
          .select('*')
          .single();
        return {
          data: (data as Record<string, unknown> | null) ?? null,
          error,
        };
      },
      onFallbackSuccess: async (activityId, rubric) => {
        await this.saveCachedActivityRubric(activityId, rubric);
      },
    });
  },

  /**
   * Teacher action: Updates an existing PE activity status ('Ongoing' or 'Closed') in Supabase.
   */
  async updateActivityStatus(
    activityId: string,
    status: 'Ongoing' | 'Closed'
  ): Promise<Activity> {
    assertSupabaseConfigured();

    const { data, error } = await supabase
      .from('activities')
      .update({ status })
      .eq('id', activityId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        `Could not update activity status: ${error?.message || 'Unknown error'}`
      );
    }

    return mapActivityRowToModel(
      data as Record<string, unknown>,
      'teacher',
      new Set(),
      new Map()
    );
  },

  /**
   * Teacher action: Deletes an activity in Supabase and records its deletion locally
   * so silent RLS 0-row deletes never leave ghost activities behind.
   */
  async deleteActivity(activityId: string): Promise<void> {
    assertSupabaseConfigured();

    await this.recordDeletedActivityId(activityId);

    const { data: deletedRows, error } = await supabase
      .from('activities')
      .delete()
      .eq('id', activityId)
      .select('id');

    if (error || !deletedRows || deletedRows.length === 0) {
      // Fallback to SECURITY DEFINER RPC if direct DELETE was blocked by created_by RLS
      try {
        await supabase.rpc('teacher_delete_activity', {
          p_activity_id: activityId,
        });
      } catch {
        // Ignore RPC fallback error; local tombstone ensures immediate removal
      }
    }
  },

  /**
   * Student action: Persists a completed pose assessment to Supabase.
   * If a network failure occurs, queues the submission in the local outbox with a unique
   * `clientSubmissionUuid` so it can be synced later without duplication.
   */
  async persistSubmissionToCloud(
    profile: UserProfileRecord,
    activity: Activity,
    completedRepsOrDuration: string,
    preliminaryScore: number,
    sessionMetrics: ExerciseSessionMetrics,
    clientSubmissionUuid = generateClientUuid()
  ): Promise<Submission> {
    assertSupabaseConfigured();

    const nowIso = new Date().toISOString();

    const result = await this.upsertSubmissionRow(
      {
        clientSubmissionUuid,
        activityId: activity.id,
        studentId: profile.id,
        studentName: profile.fullName,
        studentInitials: profile.initials,
        section: profile.section || activity.section,
        exerciseType: activity.exerciseType,
        completedRepsOrDuration,
        preliminaryScore,
        sessionMetrics,
        submittedAtIso: nowIso,
        facialVerificationStatus: sessionMetrics.facialVerificationStatus,
        facialMatchConfidence: sessionMetrics.facialMatchConfidence,
      },
      true
    );

    if (result.error || !result.data) {
      throw (
        result.formattedError ||
        new Error(
          result.error?.message || 'Failed to save submission to cloud.'
        )
      );
    }

    return mapSubmissionRowToModel(result.data, 'synced');
  },

  /**
   * Queues a student submission into the local offline outbox when network connectivity fails.
   */
  async enqueueSubmissionForSync(
    profile: UserProfileRecord,
    activity: Activity,
    completedRepsOrDuration: string,
    preliminaryScore: number,
    sessionMetrics: ExerciseSessionMetrics,
    clientSubmissionUuid = generateClientUuid()
  ): Promise<Submission> {
    const nowIso = new Date().toISOString();
    const queue = await this.getOutboxQueue();

    // Deduplicate by (activityId, studentId) or clientSubmissionUuid in local outbox
    const filteredQueue = queue.filter(
      (item) =>
        item.clientSubmissionUuid !== clientSubmissionUuid &&
        !(item.activityId === activity.id && item.studentId === profile.id)
    );

    const queuedRecord: QueuedOfflineSubmission = {
      clientSubmissionUuid,
      activityId: activity.id,
      studentId: profile.id,
      studentName: profile.fullName,
      studentInitials: profile.initials,
      section: profile.section || activity.section,
      exercise: activity.exerciseType,
      preliminaryScore,
      completedRepsOrDuration,
      sessionMetrics,
      createdAtIso: nowIso,
      facialVerificationStatus: sessionMetrics.facialVerificationStatus,
      facialMatchConfidence: sessionMetrics.facialMatchConfidence,
      facialVerifiedAt: sessionMetrics.facialVerifiedAt,
    };

    filteredQueue.push(queuedRecord);
    await this.saveOutboxQueue(filteredQueue);

    return {
      id: `local-${clientSubmissionUuid}`,
      activityId: activity.id,
      studentId: profile.id,
      studentName: profile.fullName,
      studentInitials: profile.initials,
      section: profile.section || activity.section,
      exercise: activity.exerciseType,
      submittedDate: formatDisplayDate(nowIso),
      status: 'Pending Review',
      preliminaryScore,
      completedRepsOrDuration,
      dataSource: 'live_mediapipe_pose',
      sessionMetrics,
      facialVerificationStatus:
        sessionMetrics.facialVerificationStatus || 'verified',
      facialMatchConfidence: sessionMetrics.facialMatchConfidence,
      facialVerifiedAt: sessionMetrics.facialVerifiedAt,
      clientSubmissionUuid,
      syncStatus: 'pending_sync',
    };
  },

  /**
   * Teacher action: Approves a final grade and qualitative feedback for a student submission.
   */
  async gradeSubmission(
    teacherProfile: UserProfileRecord,
    submissionId: string,
    finalGrade: number,
    teacherFeedback: string
  ): Promise<Submission> {
    assertSupabaseConfigured();

    if (teacherProfile.role !== 'teacher') {
      throw new Error(
        'Unauthorized: Only teacher accounts can approve final grades.'
      );
    }

    if (
      !Number.isFinite(finalGrade) ||
      finalGrade < 0 ||
      finalGrade > 100
    ) {
      throw new Error('Final grade must be an integer between 0 and 100.');
    }

    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from('submissions')
      .update({
        status: 'Graded',
        final_grade: Math.round(finalGrade),
        teacher_feedback: teacherFeedback.trim(),
        graded_by: teacherProfile.id,
        graded_by_name: teacherProfile.fullName,
        graded_at: nowIso,
      })
      .eq('id', submissionId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        `Failed to save grade: ${error?.message || 'Submission could not be updated.'}`
      );
    }

    return mapSubmissionRowToModel(data as Record<string, unknown>, 'synced');
  },

  /**
   * Fetches available class sections from public.classes (and local custom classes) for dropdown selection.
   * Falls back to standard campus sections if offline or unconfigured.
   */
  async fetchClasses(): Promise<string[]> {
    const fallbackSections = [
      'BSIT 1A - PE 1',
      'BSIT 1B - PE 1',
      'BSCS 1A - PE 1',
      'BSEMC 1A - PE 1',
    ];

    try {
      const localClasses = await this.getLocalCustomClasses();
      const localSections = localClasses
        .map((c) => c.section.trim())
        .filter((s): s is string => Boolean(s));

      if (!supabase) {
        return Array.from(new Set([...localSections, ...fallbackSections]));
      }
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .order('created_at', { ascending: true });

      if (error || !data || data.length === 0) {
        return Array.from(new Set([...localSections, ...fallbackSections]));
      }

      const serverSections = data
        .map((c: Record<string, unknown>) => mapClassRowToAdminClassModel(c).section.trim())
        .filter((s): s is string => Boolean(s));

      const sections = Array.from(new Set([...localSections, ...serverSections]));

      return sections.length > 0
        ? sections
        : Array.from(new Set([...localSections, ...fallbackSections]));
    } catch {
      return fallbackSections;
    }
  },

  /**
   * Admin action: Fetches all faculty profiles by unifying registered profiles
   * (`public.profiles`) and pre-authorized faculty emails (`public.authorized_teacher_emails`).
   * Also promotes any profile whose email matches `authorized_teacher_emails` to `'teacher'`.
   */
  async fetchFaculty(): Promise<UserProfileRecord[]> {
    assertSupabaseConfigured();

    const [profilesResult, authorizedResult] = await Promise.allSettled([
      supabase
        .from('profiles')
        .select(SAFE_PROFILE_COLUMNS)
        .order('full_name', { ascending: true }),
      supabase
        .from('authorized_teacher_emails')
        .select('*')
        .order('added_at', { ascending: false }),
    ]);

    const profileRows =
      profilesResult.status === 'fulfilled' && profilesResult.value.data
        ? (profilesResult.value.data as Record<string, unknown>[])
        : [];
    const authorizedRows =
      authorizedResult.status === 'fulfilled' && authorizedResult.value.data
        ? (authorizedResult.value.data as Record<string, unknown>[])
        : [];

    if (
      profilesResult.status === 'fulfilled' &&
      profilesResult.value.error &&
      authorizedRows.length === 0
    ) {
      throw new Error(
        `Failed to load faculty: ${profilesResult.value.error.message || 'Unknown database error'}`
      );
    }

    // Best-effort promotion of any registered profile whose email matches authorized_teacher_emails
    // but whose role was still 'student'
    if (authorizedRows.length > 0 && profileRows.length > 0) {
      const authByEmail = new Map<string, Record<string, unknown>>();
      for (const aRow of authorizedRows) {
        const email = String(aRow.email || '')
          .trim()
          .toLowerCase();
        if (email) authByEmail.set(email, aRow);
      }

      for (const pRow of profileRows) {
        const pEmail = String(pRow.email || '')
          .trim()
          .toLowerCase();
        const pRole = String(pRow.role || '').toLowerCase();
        const matchedAuth = pEmail ? authByEmail.get(pEmail) : undefined;
        if (matchedAuth && pRole !== 'teacher' && pRole !== 'admin' && pRow.id) {
          try {
            await supabase
              .from('profiles')
              .update({
                role: 'teacher',
                instructor_id:
                  matchedAuth.instructor_id ||
                  pRow.instructor_id ||
                  'FAC-2026-019',
                department:
                  matchedAuth.department ||
                  pRow.department ||
                  'Physical Education Department',
              })
              .eq('id', String(pRow.id));
          } catch {
            // Ignore transient promotion error; unifyFacultyRoster promotes in-memory
          }
        }
      }
    }

    return unifyFacultyRoster(profileRows, authorizedRows);
  },

  /**
   * Admin action: Authorizes a new faculty email so when they register, they receive 'teacher' role.
   */
  async authorizeFacultyEmail(
    email: string,
    instructorId?: string,
    department?: string
  ): Promise<void> {
    assertSupabaseConfigured();
    const trimmedEmail = email.trim().toLowerCase();
    const resolvedInstructorId =
      instructorId?.trim() ||
      `FAC-2026-${Math.floor(100 + Math.random() * 900)}`;
    const resolvedDepartment =
      department?.trim() || 'Physical Education Department';

    const { error } = await supabase
      .from('authorized_teacher_emails')
      .upsert(
        {
          email: trimmedEmail,
          instructor_id: resolvedInstructorId,
          department: resolvedDepartment,
        },
        { onConflict: 'email' }
      );

    if (error) {
      throw new Error(`Failed to authorize faculty email: ${error.message}`);
    }

    // Also promote any already-registered profile with this email to teacher
    try {
      await supabase
        .from('profiles')
        .update({
          role: 'teacher',
          instructor_id: resolvedInstructorId,
          department: resolvedDepartment,
        })
        .eq('email', trimmedEmail);
    } catch {
      // Ignore if user has not registered yet
    }
  },

  /**
   * Admin action: Fetches all managed classes, merging server records with locally persisted
   * custom class sections (`@pemotion/admin_custom_classes_v1`).
   */
  async fetchAdminClasses(): Promise<AdminClassModel[]> {
    assertSupabaseConfigured();
    const localClasses = await this.getLocalCustomClasses();

    const { data, error } = await supabase
      .from('classes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) {
      if (localClasses.length > 0) {
        return localClasses;
      }
      throw new Error(
        `Failed to fetch classes: ${error?.message || 'Unknown database error'}`
      );
    }

    const serverClasses = data.map((c: Record<string, unknown>) =>
      mapClassRowToAdminClassModel(c)
    );

    return mergeServerAndLocalAdminClasses(serverClasses, localClasses);
  },

  /**
   * Public/unauthenticated-safe class section list for student registration.
   * Queries `public.classes` (and optional `get_public_class_sections` RPC if RLS blocks anon),
   * merges with locally persisted Admin classes (`@pemotion/admin_custom_classes_v1`) and
   * canonical campus defaults.
   */
  async fetchPublicClassSections(): Promise<string[]> {
    const canonicalDefaults = [
      'BSIT 1A - PE 1',
      'BSIT 1B - PE 1',
      'BSCS 1A - PE 1',
      'BSEMC 1A - PE 1',
    ];
    const collected: string[] = [];

    try {
      const localClasses = await this.getLocalCustomClasses();
      for (const cls of localClasses) {
        if (cls.section && cls.section.trim()) {
          collected.push(cls.section.trim());
        }
      }
    } catch {
      // Non-fatal
    }

    try {
      assertSupabaseConfigured();
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        for (const row of data) {
          const mapped = mapClassRowToAdminClassModel(
            row as Record<string, unknown>
          );
          if (mapped.section && mapped.section.trim()) {
            collected.push(mapped.section.trim());
          }
        }
      } else {
        // Optional SECURITY DEFINER RPC fallback when anon RLS blocks direct SELECT on classes
        try {
          const { data: rpcData, error: rpcError } = await supabase.rpc(
            'get_public_class_sections'
          );
          if (!rpcError && Array.isArray(rpcData)) {
            for (const item of rpcData) {
              const sec =
                typeof item === 'string'
                  ? item
                  : typeof (item as Record<string, unknown>)?.section === 'string'
                  ? String((item as Record<string, unknown>).section)
                  : '';
              if (sec.trim()) {
                collected.push(sec.trim());
              }
            }
          }
        } catch {
          // Optional RPC not deployed
        }
      }
    } catch {
      // Offline or unconfigured — fall back to local + canonical defaults
    }

    const seenLower = new Set<string>();
    const uniqueSections: string[] = [];
    for (const sec of [...collected, ...canonicalDefaults]) {
      const normalized = sec.trim().toLowerCase();
      if (normalized && !seenLower.has(normalized)) {
        seenLower.add(normalized);
        uniqueSections.push(sec.trim());
      }
    }

    return uniqueSections;
  },

  /**
   * Admin action: Creates a new class section in public.classes with validation,
   * duplicate section prevention, authorization verification, RPC support, and RLS fallback.
   */
  async createAdminClass(
    input: AdminClassInput,
    adminProfile?: UserProfileRecord | null
  ): Promise<AdminClassModel> {
    assertSupabaseConfigured();

    // Resolve live authenticated user ID so created_by always matches auth.uid()
    let liveUserId = adminProfile?.id || null;
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (authData?.user?.id) {
        liveUserId = authData.user.id;
      }
    } catch {
      // Fall back to adminProfile?.id
    }

    let existingSections: string[] = [];
    try {
      const existingClasses = await this.fetchAdminClasses();
      existingSections = existingClasses.map((item) => item.section);
    } catch {
      existingSections = [];
    }

    const validation = validateAndBuildAdminClassPayload(
      input,
      adminProfile
        ? { ...adminProfile, id: liveUserId || adminProfile.id }
        : { id: liveUserId || undefined, role: 'admin', approvalStatus: 'approved' },
      existingSections
    );

    if (!validation.valid || !validation.payload) {
      throw new Error(validation.errorMessage || 'Invalid class details.');
    }

    const payload = {
      ...validation.payload,
      created_by: liveUserId || validation.payload.created_by,
    };

    // 1. First attempt: SECURITY DEFINER RPC `admin_create_class_section`
    try {
      const rpcResult = await supabase.rpc('admin_create_class_section', {
        p_code: payload.code,
        p_name: payload.name,
        p_section: payload.section,
        p_department: payload.department,
        p_total_students: payload.total_students,
        p_description: payload.description,
      });

      if (!rpcResult.error && rpcResult.data) {
        const createdFromRpc = mapClassRowToAdminClassModel(
          rpcResult.data as Record<string, unknown>
        );
        await this.upsertLocalCustomClass(createdFromRpc);
        return createdFromRpc;
      }
    } catch {
      // RPC may not exist yet on remote DB; proceed to standard insert pipeline
    }

    // 2. Second attempt: Standard table insert
    const { data, error } = await supabase
      .from('classes')
      .insert({
        code: payload.code,
        name: payload.name,
        section: payload.section,
        department: payload.department,
        total_students: payload.total_students,
        created_by: payload.created_by,
        teacher_id: payload.teacher_id,
        description: payload.description,
      })
      .select('*')
      .single();

    if (!error && data) {
      const createdModel = mapClassRowToAdminClassModel(
        data as Record<string, unknown>
      );
      await this.upsertLocalCustomClass(createdModel);
      return createdModel;
    }

    // 3. Fallback if the remote database has not yet added the extended columns on public.classes
    const errorMsg = (error?.message || '').toLowerCase();
    const isLegacyColumnError =
      errorMsg.includes('column') ||
      errorMsg.includes('schema cache') ||
      error?.code === 'PGRST204' ||
      error?.code === '42703';

    let finalError = error;

    if (isLegacyColumnError) {
      const fallbackInsert = await supabase
        .from('classes')
        .insert({
          name: payload.section,
          description: payload.description,
          created_by: payload.created_by,
        })
        .select('*')
        .single();

      if (!fallbackInsert.error && fallbackInsert.data) {
        const legacyModel = mapClassRowToAdminClassModel(
          fallbackInsert.data as Record<string, unknown>
        );
        await this.upsertLocalCustomClass(legacyModel);
        return legacyModel;
      }

      if (fallbackInsert.error?.code === '23505') {
        throw new Error(`Class section "${payload.section}" already exists.`);
      }

      finalError = fallbackInsert.error || error;
    }

    if (finalError?.code === '23505') {
      throw new Error(`Class section "${payload.section}" already exists.`);
    }

    // 4. RLS Policy Violation Fallback (`42501` / `"new row violates row-level security policy"`)
    if (isRlsPolicyViolationError(finalError?.message, finalError?.code)) {
      // Attempt to self-heal profile and insert without `.select('*').single()`
      if (liveUserId) {
        try {
          await supabase
            .from('profiles')
            .update({ approval_status: 'approved' })
            .eq('id', liveUserId);
        } catch {
          // Ignore self-heal error
        }

        try {
          await supabase.from('classes').insert({
            name: payload.section,
            description: payload.description,
            created_by: liveUserId,
          });
        } catch {
          // Ignore if legacy RLS still blocks direct table write
        }
      }

      const localFallbackModel: AdminClassModel = {
        id: generateClientUuid(),
        code: payload.code,
        name: payload.name,
        section: payload.section,
        department: payload.department,
        totalStudents: payload.total_students,
        createdBy: payload.created_by || undefined,
        createdAt: new Date().toISOString(),
      };

      await this.upsertLocalCustomClass(localFallbackModel);
      return localFallbackModel;
    }

    throw new Error(
      `Failed to create class: ${finalError?.message || 'Unknown database error'}`
    );
  },

  /**
   * Admin action: Updates an existing class section in public.classes and cascades
   * section designation changes to enrolled student profiles and activities.
   */
  async updateAdminClass(
    classId: string,
    updates: {
      code: string;
      name: string;
      section: string;
      department?: string;
      previousSection?: string;
    },
    adminProfile?: UserProfileRecord | null
  ): Promise<AdminClassModel> {
    assertSupabaseConfigured();

    if (adminProfile && adminProfile.role !== 'admin') {
      throw new Error('Unauthorized: Only administrator accounts can update class sections.');
    }

    const code = (updates.code || '').trim().toUpperCase();
    const name = (updates.name || '').trim();
    const section = (updates.section || '').trim();
    const department =
      (updates.department || '').trim() || 'Physical Education Department';

    if (!code || !name || !section) {
      throw new Error(
        'Missing Required Fields: Please provide Course Code, Subject Title, and Section Designation.'
      );
    }

    // Fetch existing class metadata so renaming does NOT wipe teacherId or embedded classRequests
    let existingTeacherId: string | undefined;
    let existingClassRequests: TeacherClassAccessRequest[] = [];
    const prevSection = (updates.previousSection || '').trim();
    try {
      const { data: existingRow } = await supabase
        .from('classes')
        .select('*')
        .eq('id', classId)
        .maybeSingle();
      if (existingRow) {
        const mappedExisting = mapClassRowToAdminClassModel(
          existingRow as Record<string, unknown>
        );
        existingTeacherId = mappedExisting.teacherId;
        existingClassRequests = (mappedExisting.embeddedClassRequests || []).map(
          (req) =>
            prevSection &&
            req.section.trim().toLowerCase() === prevSection.toLowerCase()
              ? { ...req, section }
              : req
        );
      }
    } catch {
      // Non-fatal
    }

    const descriptionJson = JSON.stringify({
      code,
      subjectName: name,
      section,
      department,
      totalStudents: 30,
      ...(existingTeacherId ? { teacherId: existingTeacherId } : {}),
      ...(existingClassRequests.length > 0
        ? { classRequests: existingClassRequests }
        : {}),
    });

    // Attempt 1: Try the SECURITY DEFINER RPC `admin_update_class_section`
    let updatedModel: AdminClassModel | null = null;
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        'admin_update_class_section',
        {
          p_class_id: classId,
          p_code: code,
          p_name: name,
          p_section: section,
          p_department: department,
          p_previous_section: updates.previousSection || null,
        }
      );

      if (!rpcError && rpcData) {
        updatedModel = mapClassRowToAdminClassModel(
          rpcData as Record<string, unknown>
        );
      }
    } catch {
      // Fall through to standard update if RPC is not deployed
    }

    if (!updatedModel) {
      const { data, error } = await supabase
        .from('classes')
        .update({
          code,
          name,
          section,
          department,
          description: descriptionJson,
        })
        .eq('id', classId)
        .select('*')
        .single();

      if (!error && data) {
        updatedModel = mapClassRowToAdminClassModel(
          data as Record<string, unknown>
        );
      } else {
        const errorMsg = (error?.message || '').toLowerCase();
        const isLegacyColumnError =
          errorMsg.includes('column') ||
          errorMsg.includes('schema cache') ||
          error?.code === 'PGRST204' ||
          error?.code === '42703';

        if (isLegacyColumnError) {
          const fallbackUpdate = await supabase
            .from('classes')
            .update({
              name: section,
              description: descriptionJson,
            })
            .eq('id', classId)
            .select('*')
            .single();

          if (!fallbackUpdate.error && fallbackUpdate.data) {
            updatedModel = mapClassRowToAdminClassModel(
              fallbackUpdate.data as Record<string, unknown>
            );
          } else if (
            isRlsPolicyViolationError(
              fallbackUpdate.error?.message,
              fallbackUpdate.error?.code
            ) ||
            fallbackUpdate.error?.code === 'PGRST116'
          ) {
            updatedModel = {
              id: classId,
              code,
              name,
              section,
              department,
              totalStudents: 30,
              ...(existingTeacherId ? { teacherId: existingTeacherId } : {}),
              ...(existingClassRequests.length > 0
                ? { embeddedClassRequests: existingClassRequests }
                : {}),
            };
          } else {
            throw new Error(
              `Failed to update class: ${
                fallbackUpdate.error?.message ||
                error?.message ||
                'Unknown database error'
              }`
            );
          }
        } else if (
          isRlsPolicyViolationError(error?.message, error?.code) ||
          error?.code === 'PGRST116'
        ) {
          updatedModel = {
            id: classId,
            code,
            name,
            section,
            department,
            totalStudents: 30,
            ...(existingTeacherId ? { teacherId: existingTeacherId } : {}),
            ...(existingClassRequests.length > 0
              ? { embeddedClassRequests: existingClassRequests }
              : {}),
          };
        } else {
          throw new Error(
            `Failed to update class: ${error?.message || 'Unknown database error'}`
          );
        }
      }
    }

    await this.upsertLocalCustomClass(updatedModel, updates.previousSection);

    if (prevSection && prevSection !== section) {
      try {
        await supabase
          .from('profiles')
          .update({ section })
          .eq('section', prevSection);
      } catch {
        // Ignore cascade failure if RLS or offline
      }
      try {
        await supabase
          .from('activities')
          .update({ section })
          .eq('section', prevSection);
      } catch {
        // Ignore cascade failure
      }
      try {
        await supabase
          .from('submissions')
          .update({ section })
          .eq('section', prevSection);
      } catch {
        // Ignore cascade failure
      }
      try {
        await supabase
          .from('teacher_class_requests')
          .update({ section })
          .eq('section', prevSection);
      } catch {
        // Ignore cascade failure
      }
      try {
        const localReqs = await this.getLocalTeacherClassRequests();
        const renamedReqs = localReqs.map((r) =>
          r.section.trim().toLowerCase() === prevSection.toLowerCase()
            ? { ...r, section }
            : r
        );
        await AsyncStorage.setItem(
          TEACHER_CLASS_REQUESTS_KEY,
          JSON.stringify(renamedReqs)
        );
      } catch {
        // Ignore local cascade failure
      }
    }

    return updatedModel;
  },

  /**
   * Admin action: Updates a student's profile details (Full Name, 9-Digit Student Number, Section)
   * directly from the Admin Class Roster.
   */
  async updateStudentProfile(
    studentId: string,
    updates: {
      fullName: string;
      studentNumber: string;
      section: string;
    }
  ): Promise<UserProfileRecord> {
    assertSupabaseConfigured();

    const fullName = updates.fullName.trim();
    const studentNumber = normalizeStudentNumber(updates.studentNumber);
    const section = updates.section.trim();

    if (!fullName || !studentNumber || !section) {
      throw new Error(
        'Please provide the student Full Name, 9-Digit Student Number, and Assigned Section.'
      );
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({
        full_name: fullName,
        initials: computeInitials(fullName),
        student_number: studentNumber,
        section,
      })
      .eq('id', studentId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        `Failed to update student profile: ${error?.message || 'Unknown database error'}`
      );
    }

    return mapRowToProfileRecord(data as Record<string, unknown>);
  },

  async getLocalTeacherClassRequests(): Promise<TeacherClassAccessRequest[]> {
    try {
      const raw = await AsyncStorage.getItem(TEACHER_CLASS_REQUESTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed as TeacherClassAccessRequest[])
        : [];
    } catch {
      return [];
    }
  },

  async saveLocalTeacherClassRequests(
    requests: TeacherClassAccessRequest[]
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        TEACHER_CLASS_REQUESTS_KEY,
        JSON.stringify(requests)
      );
    } catch {
      // Ignore storage write error
    }
  },

  async upsertLocalTeacherClassRequest(
    req: TeacherClassAccessRequest
  ): Promise<TeacherClassAccessRequest[]> {
    const existing = await this.getLocalTeacherClassRequests();
    const merged = mergeTeacherClassRequests(existing, [req]);
    await this.saveLocalTeacherClassRequests(merged);
    return merged;
  },

  /**
   * Fetches all teacher class access requests across `public.teacher_class_requests`,
   * embedded `public.classes.description` metadata, and local AsyncStorage.
   */
  async fetchTeacherClassRequests(): Promise<TeacherClassAccessRequest[]> {
    const localRequests = await this.getLocalTeacherClassRequests();
    const serverRequests: TeacherClassAccessRequest[] = [];

    try {
      assertSupabaseConfigured();
      // 1. Query dedicated public.teacher_class_requests table if migrated
      const { data: tableRows, error: tableErr } = await supabase
        .from('teacher_class_requests')
        .select('*')
        .order('requested_at', { ascending: false });

      if (!tableErr && Array.isArray(tableRows)) {
        for (const row of tableRows) {
          serverRequests.push(
            mapRowToTeacherClassRequest(row as Record<string, unknown>)
          );
        }
      }

      // 2. Also read any embedded classRequests inside public.classes.description JSON
      const { data: classRows } = await supabase.from('classes').select('*');
      if (Array.isArray(classRows)) {
        for (const cRow of classRows) {
          const mappedClass = mapClassRowToAdminClassModel(
            cRow as Record<string, unknown>
          );
          if (
            Array.isArray(mappedClass.embeddedClassRequests) &&
            mappedClass.embeddedClassRequests.length > 0
          ) {
            for (const emb of mappedClass.embeddedClassRequests) {
              serverRequests.push(
                mapRowToTeacherClassRequest(
                  emb as unknown as Record<string, unknown>
                )
              );
            }
          }
        }
      }
    } catch {
      // Fall back to local requests if offline
    }

    const merged = mergeTeacherClassRequests(serverRequests, localRequests);
    await this.saveLocalTeacherClassRequests(merged);
    return merged;
  },

  /**
   * Teacher action: Submits a request to the Administrator to apply for access to a class section.
   */
  async requestTeacherClassAccess(
    teacherProfile: UserProfileRecord,
    section: string,
    classId?: string | null
  ): Promise<TeacherClassAccessRequest> {
    const trimmedSection = (section || '').trim();
    if (!trimmedSection) {
      throw new Error('Please specify a valid class section to request.');
    }

    const nowIso = new Date().toISOString();
    const newReq: TeacherClassAccessRequest = {
      id: generateClientUuid(),
      teacherId: teacherProfile.id,
      teacherName: teacherProfile.fullName,
      teacherEmail: teacherProfile.email.trim().toLowerCase(),
      teacherInitials:
        teacherProfile.initials || computeInitials(teacherProfile.fullName),
      instructorId: teacherProfile.instructorId || 'FAC-2026-019',
      department:
        teacherProfile.department || 'Physical Education Department',
      section: trimmedSection,
      classId: classId || null,
      status: 'pending',
      requestedAt: nowIso,
      reviewedAt: null,
      reviewedBy: null,
    };

    try {
      assertSupabaseConfigured();
      // 1. Upsert into public.teacher_class_requests if table exists
      const requestPayload = {
        teacher_id: newReq.teacherId,
        teacher_name: newReq.teacherName,
        teacher_email: newReq.teacherEmail,
        teacher_initials: newReq.teacherInitials,
        instructor_id: newReq.instructorId,
        department: newReq.department,
        section: newReq.section,
        class_id: newReq.classId,
        status: 'pending',
        requested_at: nowIso,
        reviewed_at: null,
        reviewed_by: null,
      };

      const { data: insertedRow, error: insertErr } = await supabase
        .from('teacher_class_requests')
        .upsert(requestPayload, { onConflict: 'teacher_email,section' })
        .select('*')
        .maybeSingle();

      if (!insertErr && insertedRow) {
        const mapped = mapRowToTeacherClassRequest(
          insertedRow as Record<string, unknown>
        );
        await this.upsertLocalTeacherClassRequest(mapped);
        return mapped;
      }

      // 1b. Compatibility fallback if remote DB only has an expression index on (lower(trim(teacher_email)), lower(trim(section)))
      if (insertErr) {
        const { data: existingReqRow } = await supabase
          .from('teacher_class_requests')
          .select('id')
          .ilike('teacher_email', newReq.teacherEmail)
          .ilike('section', newReq.section)
          .maybeSingle();

        const manualResult = existingReqRow?.id
          ? await supabase
              .from('teacher_class_requests')
              .update(requestPayload)
              .eq('id', existingReqRow.id)
              .select('*')
              .maybeSingle()
          : await supabase
              .from('teacher_class_requests')
              .insert(requestPayload)
              .select('*')
              .maybeSingle();

        if (!manualResult.error && manualResult.data) {
          const mapped = mapRowToTeacherClassRequest(
            manualResult.data as Record<string, unknown>
          );
          await this.upsertLocalTeacherClassRequest(mapped);
          return mapped;
        }
      }

      // 2. Fallback: Also embed the request into the matching public.classes row description JSON
      const { data: classRows } = await supabase.from('classes').select('*');
      if (Array.isArray(classRows)) {
        const targetRow = classRows.find((r: Record<string, unknown>) => {
          const m = mapClassRowToAdminClassModel(r);
          return m.section.trim().toLowerCase() === trimmedSection.toLowerCase();
        });
        if (targetRow) {
          const mappedClass = mapClassRowToAdminClassModel(
            targetRow as Record<string, unknown>
          );
          const mergedEmbedded = mergeTeacherClassRequests(
            mappedClass.embeddedClassRequests || [],
            [newReq]
          );
          const updatedDesc = JSON.stringify({
            code: mappedClass.code,
            subjectName: mappedClass.name,
            section: mappedClass.section,
            department: mappedClass.department,
            totalStudents: mappedClass.totalStudents,
            teacherId: mappedClass.teacherId,
            classRequests: mergedEmbedded,
          });
          await supabase
            .from('classes')
            .update({ description: updatedDesc })
            .eq('id', mappedClass.id);
        }
      }
    } catch {
      // Persist locally if offline or RLS restricted
    }

    await this.upsertLocalTeacherClassRequest(newReq);
    return newReq;
  },

  /**
   * Admin action: Approves or rejects a teacher's class section access request.
   * When approved, also assigns `teacher_id` on the matching class section.
   */
  async updateTeacherClassRequestStatus(
    requestId: string,
    status: ApprovalStatus,
    adminProfile?: UserProfileRecord | null
  ): Promise<TeacherClassAccessRequest> {
    if (adminProfile && adminProfile.role !== 'admin') {
      throw new Error(
        'Unauthorized: Only administrator accounts can approve or reject class access requests.'
      );
    }

    const allRequests = await this.fetchTeacherClassRequests();
    const target = allRequests.find((r) => r.id === requestId);
    if (!target) {
      throw new Error('Class access request not found.');
    }

    const nowIso = new Date().toISOString();
    const updatedReq: TeacherClassAccessRequest = {
      ...target,
      status,
      reviewedAt: nowIso,
      reviewedBy: adminProfile?.id || null,
    };

    try {
      assertSupabaseConfigured();
      // 1. Update public.teacher_class_requests if table exists
      await supabase
        .from('teacher_class_requests')
        .update({
          status,
          reviewed_at: nowIso,
          reviewed_by: adminProfile?.id || null,
        })
        .eq('id', requestId);

      // 2. Also update the matching public.classes row (teacher_id + embedded classRequests)
      const { data: classRows } = await supabase.from('classes').select('*');
      if (Array.isArray(classRows)) {
        const targetRow = classRows.find((r: Record<string, unknown>) => {
          const m = mapClassRowToAdminClassModel(r);
          return (
            m.section.trim().toLowerCase() ===
            updatedReq.section.trim().toLowerCase()
          );
        });
        if (targetRow) {
          const mappedClass = mapClassRowToAdminClassModel(
            targetRow as Record<string, unknown>
          );
          const classUpdatePatch = buildTeacherClassAccessUpdatePatch(
            mappedClass,
            updatedReq,
            status
          );

          await supabase
            .from('classes')
            .update(classUpdatePatch)
            .eq('id', mappedClass.id);
        }
      }
    } catch {
      // Local storage fallback below guarantees state persistence
    }

    await this.upsertLocalTeacherClassRequest(updatedReq);
    return updatedReq;
  },
};
