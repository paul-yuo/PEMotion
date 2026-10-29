/**
 * PEMotion Phase 2 — Local Assessment Repository
 *
 * Provides a clean repository abstraction for activities and submissions backed by
 * @react-native-async-storage/async-storage on the physical device.
 *
 * Remote database (Supabase) integration is intentionally excluded in Phase 2.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Activity, Submission } from '../types';
import {
  MOCK_STUDENT_ACTIVITIES,
  MOCK_TEACHER_ACTIVITIES,
  MOCK_SUBMISSIONS,
} from '../constants/mockData';

const STORAGE_KEYS = {
  STUDENT_ACTIVITIES: '@pemotion_phase2_student_activities_v1',
  TEACHER_ACTIVITIES: '@pemotion_phase2_teacher_activities_v1',
  SUBMISSIONS: '@pemotion_phase2_submissions_v1',
} as const;

export interface PersistedAppState {
  studentActivities: Activity[];
  teacherActivities: Activity[];
  submissions: Submission[];
}

export const LocalAssessmentRepository = {
  async loadInitialState(): Promise<PersistedAppState> {
    try {
      const [rawStudentActs, rawTeacherActs, rawSubmissions] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.STUDENT_ACTIVITIES),
        AsyncStorage.getItem(STORAGE_KEYS.TEACHER_ACTIVITIES),
        AsyncStorage.getItem(STORAGE_KEYS.SUBMISSIONS),
      ]);

      return {
        studentActivities: rawStudentActs
          ? (JSON.parse(rawStudentActs) as Activity[])
          : MOCK_STUDENT_ACTIVITIES,
        teacherActivities: rawTeacherActs
          ? (JSON.parse(rawTeacherActs) as Activity[])
          : MOCK_TEACHER_ACTIVITIES,
        submissions: rawSubmissions
          ? (JSON.parse(rawSubmissions) as Submission[])
          : MOCK_SUBMISSIONS,
      };
    } catch {
      return {
        studentActivities: MOCK_STUDENT_ACTIVITIES,
        teacherActivities: MOCK_TEACHER_ACTIVITIES,
        submissions: MOCK_SUBMISSIONS,
      };
    }
  },

  async saveStudentActivities(activities: Activity[]): Promise<void> {
    try {
      await AsyncStorage.setItem(
        STORAGE_KEYS.STUDENT_ACTIVITIES,
        JSON.stringify(activities)
      );
    } catch {
      // Ignore transient local storage write errors
    }
  },

  async saveTeacherActivities(activities: Activity[]): Promise<void> {
    try {
      await AsyncStorage.setItem(
        STORAGE_KEYS.TEACHER_ACTIVITIES,
        JSON.stringify(activities)
      );
    } catch {
      // Ignore transient local storage write errors
    }
  },

  async saveSubmissions(submissions: Submission[]): Promise<void> {
    try {
      await AsyncStorage.setItem(
        STORAGE_KEYS.SUBMISSIONS,
        JSON.stringify(submissions)
      );
    } catch {
      // Ignore transient local storage write errors
    }
  },
};

