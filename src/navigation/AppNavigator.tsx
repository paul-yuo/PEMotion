import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Text,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { COLORS, SPACING } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import {
  UserRole,
  Activity,
  Submission,
  ExerciseSessionMetrics,
  UserProfileRecord,
  ApprovalStatus,
  TeacherClassAccessRequest,
} from '../types';
import { setupSupabaseAuthAppStateListener, checkSupabaseConfig } from '../services/supabaseClient';
import {
  AuthService,
  toStudentProfileView,
  toTeacherProfileView,
  toAdminProfileView,
  parseAuthUrl,
  PENDING_APPROVAL_REGISTRATION_MESSAGE,
  PENDING_APPROVAL_LOGIN_MESSAGE,
  REJECTED_ACCOUNT_LOGIN_MESSAGE,
  evaluateAccountAccess,
} from '../services/authService';
import { CloudAssessmentRepository } from '../services/cloudAssessmentRepository';
import {
  AdminClassModel,
  computeAdminCompletionRatePercent,
  isTeacherAuthorizedForSection,
  resolveRubricForSubmission,
} from '../services/backendMappers';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';
import { StudentDashboardScreen } from '../screens/student/StudentDashboardScreen';
import { StudentActivitiesScreen } from '../screens/student/StudentActivitiesScreen';
import { StudentResultsScreen } from '../screens/student/StudentResultsScreen';
import { StudentProfileScreen } from '../screens/student/StudentProfileScreen';
import { TeacherDashboardScreen } from '../screens/teacher/TeacherDashboardScreen';
import { TeacherActivitiesScreen } from '../screens/teacher/TeacherActivitiesScreen';
import { TeacherSubmissionsScreen } from '../screens/teacher/TeacherSubmissionsScreen';
import { TeacherProfileScreen } from '../screens/teacher/TeacherProfileScreen';
import { AdminDashboardScreen } from '../screens/admin/AdminDashboardScreen';
import { AdminApprovalsScreen } from '../screens/admin/AdminApprovalsScreen';
import { AdminFacultyScreen } from '../screens/admin/AdminFacultyScreen';
import { AdminClassesScreen } from '../screens/admin/AdminClassesScreen';
import { AdminProfileScreen } from '../screens/admin/AdminProfileScreen';
import { BottomTabBar } from '../components/common/BottomTabBar';
import { ScreenTransition } from '../components/common/ScreenTransition';
import { ActivityDetailModal } from '../components/modals/ActivityDetailModal';
import { CreateActivityModal } from '../components/modals/CreateActivityModal';
import { ReviewSubmissionModal } from '../components/modals/ReviewSubmissionModal';
import { CameraAssessmentPreviewModal } from '../components/modals/CameraAssessmentPreviewModal';
import { FacialVerificationModal } from '../components/modals/FacialVerificationModal';
import { FacialEnrollmentModal } from '../components/modals/FacialEnrollmentModal';
import { NotificationsModal } from '../components/modals/NotificationsModal';
import { getStudentDeadlineReminders } from '../utils/deadlineReminder';
import { FacialVerificationEngine } from '../utils/facialVerificationEngine';

type AuthScreenType = 'login' | 'register' | 'forgot_password' | 'reset_password';

function isNetworkFailure(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('offline') ||
    msg.includes('timeout')
  );
}

const getSeenNotificationsKey = (userId: string) =>
  `@pemotion/seen_notifications_v1:${userId}`;

export const AppNavigator: React.FC = () => {
  const { colors, isDark } = useTheme();

  // Authentication & Session State
  const [isRestoringSession, setIsRestoringSession] = useState(
    () => checkSupabaseConfig().isConfigured
  );
  const [authenticatedProfile, setAuthenticatedProfile] =
    useState<UserProfileRecord | null>(null);
  const [authScreen, setAuthScreen] = useState<AuthScreenType>('login');
  const [loginRolePreference, setLoginRolePreference] =
    useState<UserRole>('student');
  const [isRecoveryFlow, setIsRecoveryFlow] = useState(false);

  // Tab & Deep Navigation State
  const [studentTab, setStudentTab] = useState('home');
  const [studentActivitiesFilter, setStudentActivitiesFilter] = useState<
    string | undefined
  >(undefined);
  const [teacherTab, setTeacherTab] = useState('home');
  const [adminTab, setAdminTab] = useState<
    'dashboard' | 'approvals' | 'faculty' | 'classes' | 'profile'
  >('dashboard');
  const [adminApprovalsInitialCategory, setAdminApprovalsInitialCategory] =
    useState<'accounts' | 'class_requests' | undefined>(undefined);

  // Admin & Teacher Class Access Data State
  const [adminProfilesList, setAdminProfilesList] = useState<UserProfileRecord[]>([]);
  const [adminFacultyList, setAdminFacultyList] = useState<UserProfileRecord[]>([]);
  const [adminClassesList, setAdminClassesList] = useState<AdminClassModel[]>([]);
  const [teacherClassRequests, setTeacherClassRequests] = useState<
    TeacherClassAccessRequest[]
  >([]);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);

  // Cloud & Cache Workspace State
  const [studentActivities, setStudentActivities] = useState<Activity[]>([]);
  const [teacherActivities, setTeacherActivities] = useState<Activity[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isOfflineCached, setIsOfflineCached] = useState(false);

  // Notification Seen State
  const [seenNotificationIds, setSeenNotificationIds] = useState<Set<string>>(
    new Set()
  );

  // Modal States
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(
    null
  );
  const [isCreateActivityOpen, setIsCreateActivityOpen] = useState(false);
  const [createActivityInitialSection, setCreateActivityInitialSection] =
    useState<string | undefined>(undefined);
  const [selectedSubmission, setSelectedSubmission] =
    useState<Submission | null>(null);
  const [assessmentActivity, setAssessmentActivity] = useState<Activity | null>(
    null
  );
  const [verifyingActivity, setVerifyingActivity] = useState<Activity | null>(
    null
  );
  const [pendingAssessmentActivity, setPendingAssessmentActivity] =
    useState<Activity | null>(null);
  const [isEnrollmentGateOpen, setIsEnrollmentGateOpen] = useState(false);
  const [activeVerificationMetrics, setActiveVerificationMetrics] = useState<{
    status: 'verified' | 'failed' | 'bypassed_review';
    confidence?: number;
    verifiedAt?: string;
  }>({ status: 'verified' });
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  // Track processed deep link URLs & codes to prevent duplicate callback executions
  const processedDeepLinksRef = useRef<Set<string>>(new Set());
  // Track current auth screen to prevent duplicate alerts when user is on login screen
  const authScreenRef = useRef(authScreen);
  // Guard against stale SIGNED_OUT events arriving while a new account sign-in is in flight
  const isLoggingInRef = useRef(false);
  // Mirror latest authenticatedProfile for synchronous reads inside onAuthStateChange
  const authenticatedProfileRef = useRef<UserProfileRecord | null>(authenticatedProfile);

  useEffect(() => {
    authScreenRef.current = authScreen;
  }, [authScreen]);

  useEffect(() => {
    authenticatedProfileRef.current = authenticatedProfile;
  }, [authenticatedProfile]);

  // Synchronize workspace data with Supabase Cloud (or explicit offline user cache)
  const syncWorkspaceWithCloud = useCallback(
    async (profile: UserProfileRecord) => {
      setIsSyncing(true);
      setSyncError(null);
      try {
        const snapshot = await CloudAssessmentRepository.fetchWorkspaceData(
          profile
        );
        setStudentActivities(snapshot.studentActivities);
        setTeacherActivities(snapshot.teacherActivities);
        setSubmissions(snapshot.submissions);
        setPendingSyncCount(snapshot.pendingSyncCount);
        setIsOfflineCached(false);

        // Fetch section list for dropdowns
        CloudAssessmentRepository.fetchClasses()
          .then(setAvailableClasses)
          .catch(() => {});

        // Fetch class metadata & teacher class access requests for teacher role
        // (Admin fetches these in the dedicated admin batch below to avoid duplicate requests)
        if (profile.role === 'teacher') {
          Promise.allSettled([
            CloudAssessmentRepository.fetchAdminClasses(),
            CloudAssessmentRepository.fetchTeacherClassRequests(),
          ]).then(([classesRes, reqsRes]) => {
            if (classesRes.status === 'fulfilled') {
              setAdminClassesList(classesRes.value);
            }
            if (reqsRes.status === 'fulfilled') {
              setTeacherClassRequests(reqsRes.value);
            }
          });
        }

        // Fetch admin-exclusive datasets if authenticated as admin (isolated so one failure never blocks others)
        if (profile.role === 'admin') {
          const [profilesResult, facultyResult, classesResult, classReqsResult] =
            await Promise.allSettled([
              AuthService.fetchProfilesForApproval(),
              CloudAssessmentRepository.fetchFaculty(),
              CloudAssessmentRepository.fetchAdminClasses(),
              CloudAssessmentRepository.fetchTeacherClassRequests(),
            ]);

          const fetchedProfiles =
            profilesResult.status === 'fulfilled' ? profilesResult.value : [];
          const fetchedFaculty =
            facultyResult.status === 'fulfilled' ? facultyResult.value : [];
          const fetchedClasses =
            classesResult.status === 'fulfilled' ? classesResult.value : [];

          if (profilesResult.status === 'fulfilled') {
            setAdminProfilesList(fetchedProfiles);
          }
          if (classesResult.status === 'fulfilled') {
            setAdminClassesList(fetchedClasses);
          }
          if (classReqsResult.status === 'fulfilled') {
            setTeacherClassRequests(classReqsResult.value);
          }

          const teacherProfilesFallback = fetchedProfiles.filter(
            (p) => p.role === 'teacher'
          );
          const combinedFacultyMap = new Map<string, UserProfileRecord>();
          for (const t of teacherProfilesFallback) {
            combinedFacultyMap.set(t.email.trim().toLowerCase() || t.id, t);
          }
          for (const f of fetchedFaculty) {
            combinedFacultyMap.set(f.email.trim().toLowerCase() || f.id, f);
          }
          if (
            facultyResult.status === 'fulfilled' ||
            profilesResult.status === 'fulfilled'
          ) {
            setAdminFacultyList(
              Array.from(combinedFacultyMap.values()).sort((a, b) =>
                a.fullName.localeCompare(b.fullName)
              )
            );
          }
        }
      } catch (err) {
        const errorText =
          err instanceof Error
            ? err.message
            : 'Unable to reach Supabase cloud backend.';
        const cached = await CloudAssessmentRepository.readUserCache(profile.id);
        const queued = await CloudAssessmentRepository.getOutboxQueueForUser(
          profile.id
        );
        setPendingSyncCount(queued.length);

        if (cached) {
          setStudentActivities(cached.studentActivities);
          setTeacherActivities(cached.teacherActivities);
          setSubmissions(cached.submissions);
          setIsOfflineCached(true);
          setSyncError(
            `${errorText} Showing last synced data from ${new Date(
              cached.cachedAtIso
            ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
          );
        } else {
          setIsOfflineCached(false);
          setSyncError(errorText);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  // Hydrate locally cached facial biometric embedding & retry cloud sync in background
  const hydrateLocalBiometrics = useCallback(
    async (profile: UserProfileRecord) => {
      if (!profile.id || profile.role !== 'student') return;
      if (profile.isFaceEnrolled && profile.faceEmbedding && profile.faceEmbedding.length > 0) {
        return;
      }
      try {
        const localEmb = await FacialVerificationEngine.getLocalEnrolledEmbedding(
          profile.id
        );
        if (localEmb && localEmb.length > 0) {
          setAuthenticatedProfile((prev) =>
            prev && prev.id === profile.id
              ? {
                  ...prev,
                  faceEmbedding: localEmb,
                  isFaceEnrolled: true,
                }
              : prev
          );
          AuthService.updateFaceBiometrics(profile.id, localEmb).catch(() => {
            // Will retry on next session if offline
          });
        }
      } catch {
        // Non-fatal
      }
    },
    []
  );

  // Load persisted seen notification IDs when authenticated user changes
  useEffect(() => {
    let active = true;
    const userId = authenticatedProfile?.id;
    if (!userId) {
      return;
    }
    AsyncStorage.getItem(getSeenNotificationsKey(userId))
      .then((raw) => {
        if (!active) return;
        if (!raw) {
          setSeenNotificationIds(new Set());
          return;
        }
        const parsed = JSON.parse(raw);
        setSeenNotificationIds(
          Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set()
        );
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [authenticatedProfile?.id]);

  // Refresh public class sections whenever navigating to RegisterScreen
  useEffect(() => {
    if (authScreen === 'register') {
      CloudAssessmentRepository.fetchPublicClassSections()
        .then(setAvailableClasses)
        .catch(() => {});
    }
  }, [authScreen]);

  // Auth Handler (declared before startup effect so deep-link callback references a stable function)
  const handleAuthenticated = useCallback(
    (profile: UserProfileRecord) => {
      const access = evaluateAccountAccess(profile);
      if (!access.allowed) {
        setAuthenticatedProfile(null);
        return;
      }
      setAuthenticatedProfile(profile);
      hydrateLocalBiometrics(profile);
      setLoginRolePreference(profile.role);
      if (profile.role === 'student') {
        setStudentTab('home');
      } else if (profile.role === 'teacher') {
        setTeacherTab('home');
      } else {
        setAdminTab('dashboard');
      }
      syncWorkspaceWithCloud(profile);
    },
    [hydrateLocalBiometrics, syncWorkspaceWithCloud]
  );

  // Restore Supabase session & attach AppState listener on startup
  useEffect(() => {
    let mounted = true;
    setupSupabaseAuthAppStateListener();

    // Preload public class sections for RegisterScreen picker
    CloudAssessmentRepository.fetchPublicClassSections()
      .then((sections) => {
        if (mounted && sections.length > 0) {
          setAvailableClasses(sections);
        }
      })
      .catch(() => {});

    const configStatus = checkSupabaseConfig();
    if (!configStatus.isConfigured) {
      return;
    }

    AuthService.restoreSession()
      .then((profile) => {
        if (!mounted) return;
        if (profile && evaluateAccountAccess(profile).allowed) {
          setAuthenticatedProfile(profile);
          hydrateLocalBiometrics(profile);
          syncWorkspaceWithCloud(profile);
        } else {
          setAuthenticatedProfile(null);
        }
      })
      .catch(() => {
        if (!mounted) return;
        setAuthenticatedProfile(null);
      })
      .finally(() => {
        if (mounted) {
          setIsRestoringSession(false);
        }
      });

    const unsubscribe = AuthService.onAuthStateChange((profile) => {
      if (!mounted) return;
      if (!profile) {
        if (isLoggingInRef.current) {
          return;
        }
        setAuthenticatedProfile(null);
        setStudentActivities([]);
        setTeacherActivities([]);
        setSubmissions([]);
        setAdminProfilesList([]);
        setAdminFacultyList([]);
        setAdminClassesList([]);
        setTeacherClassRequests([]);
        setSelectedActivity(null);
        setSelectedSubmission(null);
        setAssessmentActivity(null);
        setVerifyingActivity(null);
        setPendingAssessmentActivity(null);
        setIsCreateActivityOpen(false);
        setIsEnrollmentGateOpen(false);
        setIsNotificationsOpen(false);
        setActiveVerificationMetrics({ status: 'verified' });
        setPendingSyncCount(0);
        setSyncError(null);
        setSeenNotificationIds(new Set());
        return;
      }

      const access = evaluateAccountAccess(profile);
      if (!access.allowed) {
        if (authScreenRef.current !== 'login' && authScreenRef.current !== 'register') {
          Alert.alert(
            access.status === 'pending' ? 'Account Pending Approval' : 'Account Notice',
            access.errorMessage ||
              (access.status === 'pending'
                ? PENDING_APPROVAL_LOGIN_MESSAGE
                : REJECTED_ACCOUNT_LOGIN_MESSAGE)
          );
        }
        setAuthenticatedProfile(null);
        return;
      }

      const currentProfile = authenticatedProfileRef.current;
      if (
        currentProfile &&
        currentProfile.id === profile.id &&
        currentProfile.role === profile.role &&
        currentProfile.approvalStatus === profile.approvalStatus
      ) {
        // Smoothly merge refreshed profile fields without triggering a redundant workspace reset
        setAuthenticatedProfile((prev) =>
          prev && prev.id === profile.id ? { ...prev, ...profile } : profile
        );
        return;
      }

      setAuthenticatedProfile(profile);
    });

    // Deep-link listener for mobile password reset links and email confirmations
    const handleDeepLink = async (urlEvent: { url: string } | null) => {
      const rawUrl = urlEvent?.url?.trim();
      if (!rawUrl) return;

      // Deduplicate rapid repeat events (e.g. initial URL + listener event)
      if (processedDeepLinksRef.current.has(rawUrl)) return;
      processedDeepLinksRef.current.add(rawUrl);

      const parsed = parseAuthUrl(rawUrl);

      // Prevent duplicate PKCE code exchange attempts
      if (parsed.code) {
        const codeKey = `code:${parsed.code}`;
        if (processedDeepLinksRef.current.has(codeKey)) return;
        processedDeepLinksRef.current.add(codeKey);
      }

      if (parsed.error || parsed.errorDescription) {
        const title = parsed.isRecovery
          ? 'Password Recovery Error'
          : 'Email Verification Error';
        Alert.alert(
          title,
          parsed.errorDescription ||
            parsed.error ||
            (parsed.isRecovery
              ? 'The password recovery link is invalid or has expired. Please request a new link.'
              : 'The email verification link is invalid or has expired. Please sign in or request a new confirmation email.')
        );
        if (!parsed.isRecovery && mounted) {
          setAuthScreen('login');
        }
        return;
      }

      // Flow 1: Password Recovery
      if (parsed.isRecovery) {
        if (parsed.code || (parsed.accessToken && parsed.refreshToken)) {
          setIsRestoringSession(true);
          try {
            const ok = await AuthService.establishRecoverySession(parsed);
            if (ok && mounted) {
              setIsRecoveryFlow(true);
              setAuthScreen('reset_password');
            }
          } catch (err) {
            Alert.alert(
              'Password Recovery Error',
              err instanceof Error
                ? err.message
                : 'Unable to restore password recovery session. The link may have expired.'
            );
          } finally {
            if (mounted) {
              setIsRestoringSession(false);
            }
          }
        } else {
          Alert.alert(
            'Incomplete Recovery Link',
            'The password recovery link does not contain valid security tokens. Please request a new password reset.'
          );
        }
        return;
      }

      // Flow 2: Email Confirmation & Authentication Callback
      if (parsed.isConfirmation) {
        if (parsed.code || (parsed.accessToken && parsed.refreshToken)) {
          setIsRestoringSession(true);
          try {
            const profile = await AuthService.establishAuthSession(parsed);
            if (profile && evaluateAccountAccess(profile).allowed && mounted) {
              handleAuthenticated(profile);
              Alert.alert(
                'Email Verified Successfully',
                `Welcome to PEMotion, ${profile.fullName}! Your campus email has been confirmed.`
              );
            } else if (mounted) {
              setAuthScreen('login');
              Alert.alert(
                'Email Confirmed',
                PENDING_APPROVAL_REGISTRATION_MESSAGE
              );
            }
          } catch (err) {
            if (mounted) {
              setAuthScreen('login');
              Alert.alert(
                'Email Verification Notice',
                err instanceof Error
                  ? err.message
                  : PENDING_APPROVAL_REGISTRATION_MESSAGE
              );
            }
          } finally {
            if (mounted) {
              setIsRestoringSession(false);
            }
          }
        } else {
          if (mounted) {
            setAuthScreen('login');
            Alert.alert(
              'Email Verified',
              PENDING_APPROVAL_REGISTRATION_MESSAGE
            );
          }
        }
      }
    };

    Linking.getInitialURL().then((initialUrl) => {
      if (initialUrl && mounted) {
        handleDeepLink({ url: initialUrl });
      }
    });

    const linkingSub = Linking.addEventListener('url', handleDeepLink);

    return () => {
      mounted = false;
      unsubscribe();
      linkingSub.remove();
    };
  }, [syncWorkspaceWithCloud, hydrateLocalBiometrics, handleAuthenticated]);

  const handleLoginSubmit = async (params: {
    email: string;
    password: string;
    expectedRole?: UserRole;
  }) => {
    isLoggingInRef.current = true;
    try {
      const profile = await AuthService.signInWithPassword(
        params.email,
        params.password,
        params.expectedRole
      );
      handleAuthenticated(profile);
    } catch (err) {
      // Let the caught error propagate directly to LoginScreen for inline display
      throw err;
    } finally {
      isLoggingInRef.current = false;
    }
  };

  const handleRegisterSubmit = async (params: {
    fullName: string;
    firstName?: string;
    middleName?: string;
    lastName?: string;
    idNumber?: string;
    section?: string;
    email: string;
    password: string;
    requestedRole?: UserRole;
  }): Promise<{ requiresEmailConfirmation: boolean; roleNotice?: string }> => {
    const result = await AuthService.registerAccount({
      fullName: params.fullName,
      firstName: params.firstName,
      middleName: params.middleName,
      lastName: params.lastName,
      idNumber: params.idNumber,
      section: params.section,
      email: params.email,
      password: params.password,
      requestedRole: params.requestedRole || 'student',
    });

    // Newly registered accounts must NEVER automatically enter the application.
    // All newly registered accounts remain pending administrator approval.
    setAuthenticatedProfile(null);

    return {
      requiresEmailConfirmation: Boolean(result.requiresEmailConfirmation),
      roleNotice: PENDING_APPROVAL_REGISTRATION_MESSAGE,
    };
  };

  // Administrator Actions
  const handleUpdateApproval = async (
    profileId: string,
    status: ApprovalStatus
  ) => {
    const updated = await AuthService.updateProfileApproval(profileId, status);
    setAdminProfilesList((prev) =>
      prev.map((p) => (p.id === profileId ? updated : p))
    );
    Alert.alert(
      'Approval Status Updated',
      `"${updated.fullName}" account status is now marked as "${status}".`
    );
  };

  const handleUpdateClassRequest = async (
    requestId: string,
    status: ApprovalStatus
  ) => {
    const updatedReq =
      await CloudAssessmentRepository.updateTeacherClassRequestStatus(
        requestId,
        status,
        authenticatedProfile
      );
    setTeacherClassRequests((prev) => {
      const filtered = prev.filter(
        (r) =>
          r.id !== requestId &&
          !(
            r.teacherId === updatedReq.teacherId &&
            r.section.toLowerCase() === updatedReq.section.toLowerCase()
          )
      );
      return [updatedReq, ...filtered];
    });
    CloudAssessmentRepository.fetchAdminClasses()
      .then(setAdminClassesList)
      .catch(() => {});
    Alert.alert(
      status === 'approved'
        ? 'Class Access Approved'
        : 'Class Access Updated',
      status === 'approved'
        ? `${updatedReq.teacherName} now has access to assign PE activities to "${updatedReq.section}".`
        : `${updatedReq.teacherName}'s class request for "${updatedReq.section}" is now marked as "${status}".`
    );
  };

  const handleRequestClassAccess = async (
    section: string
  ): Promise<TeacherClassAccessRequest> => {
    if (!authenticatedProfile || authenticatedProfile.role !== 'teacher') {
      throw new Error('Only authenticated instructors can request class access.');
    }
    const createdReq =
      await CloudAssessmentRepository.requestTeacherClassAccess(
        authenticatedProfile,
        section
      );
    setTeacherClassRequests((prev) => {
      const filtered = prev.filter(
        (r) =>
          r.id !== createdReq.id &&
          !(
            r.teacherId === createdReq.teacherId &&
            r.section.toLowerCase() === createdReq.section.toLowerCase()
          )
      );
      return [createdReq, ...filtered];
    });
    return createdReq;
  };

  const handleAuthorizeFaculty = async (
    email: string,
    instructorId?: string,
    department?: string
  ) => {
    await CloudAssessmentRepository.authorizeFacultyEmail(
      email,
      instructorId,
      department
    );
    if (authenticatedProfile) {
      const [facultyRes, profilesRes] = await Promise.allSettled([
        CloudAssessmentRepository.fetchFaculty(),
        AuthService.fetchProfilesForApproval(),
      ]);
      if (facultyRes.status === 'fulfilled') {
        setAdminFacultyList(facultyRes.value);
      }
      if (profilesRes.status === 'fulfilled') {
        setAdminProfilesList(profilesRes.value);
      }
    }
  };

  const handleCreateAdminClass = async (input: {
    code: string;
    name: string;
    section: string;
    department?: string;
  }) => {
    const created = await CloudAssessmentRepository.createAdminClass(
      input,
      authenticatedProfile
    );
    setAdminClassesList((prev) => [
      created,
      ...prev.filter((item) => item.id !== created.id),
    ]);
    setAvailableClasses((prev) =>
      Array.from(new Set([created.section, ...prev]))
    );
  };

  const handleUpdateAdminClass = async (
    classId: string,
    updates: {
      code: string;
      name: string;
      section: string;
      department?: string;
      previousSection?: string;
    }
  ) => {
    const updated = await CloudAssessmentRepository.updateAdminClass(
      classId,
      updates,
      authenticatedProfile
    );
    setAdminClassesList((prev) =>
      prev.map((item) => (item.id === classId ? updated : item))
    );
    setAvailableClasses((prev) => {
      const next = prev.map((s) =>
        updates.previousSection && s === updates.previousSection
          ? updated.section
          : s
      );
      return Array.from(new Set([updated.section, ...next]));
    });
    if (
      updates.previousSection &&
      updates.previousSection.trim() !== updated.section.trim()
    ) {
      const prevSec = updates.previousSection.trim();
      setAdminProfilesList((prev) =>
        prev.map((p) =>
          (p.section || '').trim() === prevSec
            ? { ...p, section: updated.section }
            : p
        )
      );
      setTeacherActivities((prev) =>
        prev.map((a) =>
          a.section.trim() === prevSec ? { ...a, section: updated.section } : a
        )
      );
      setStudentActivities((prev) =>
        prev.map((a) =>
          a.section.trim() === prevSec ? { ...a, section: updated.section } : a
        )
      );
      setSubmissions((prev) =>
        prev.map((s) =>
          s.section.trim() === prevSec ? { ...s, section: updated.section } : s
        )
      );
      setTeacherClassRequests((prev) =>
        prev.map((r) =>
          r.section.trim() === prevSec ? { ...r, section: updated.section } : r
        )
      );
    }
  };

  const handleUpdateStudentProfile = async (
    studentId: string,
    updates: {
      fullName: string;
      studentNumber: string;
      section: string;
    }
  ) => {
    const updatedProfile = await CloudAssessmentRepository.updateStudentProfile(
      studentId,
      updates
    );
    setAdminProfilesList((prev) =>
      prev.map((p) => (p.id === studentId ? updatedProfile : p))
    );
  };

  const handleForgotPasswordSubmit = async (email: string) => {
    await AuthService.sendPasswordResetEmail(email);
  };

  const handleUpdateRecoveryPassword = async (newPassword: string) => {
    await AuthService.updatePassword(newPassword);
    setIsRecoveryFlow(false);
    try {
      await AuthService.signOut();
    } catch {}
    setAuthenticatedProfile(null);
    setAuthScreen('login');
    Alert.alert(
      'Password Updated',
      'Your password has been changed successfully. Please sign in with your new credentials.'
    );
  };

  const handleCancelRecovery = async () => {
    setIsRecoveryFlow(false);
    try {
      await AuthService.signOut();
    } catch {}
    setAuthenticatedProfile(null);
    setAuthScreen('login');
  };

  const handleLogout = async () => {
    const currentUserId = authenticatedProfile?.id;
    try {
      await AuthService.signOut();
    } catch (err) {
      Alert.alert(
        'Sign Out Notice',
        err instanceof Error
          ? err.message
          : 'Cleared local session state.'
      );
    } finally {
      await CloudAssessmentRepository.clearSessionLocalState(currentUserId);
      setAuthenticatedProfile(null);
      setLoginRolePreference('student');
      setStudentActivities([]);
      setTeacherActivities([]);
      setSubmissions([]);
      setAdminProfilesList([]);
      setAdminFacultyList([]);
      setAdminClassesList([]);
      setTeacherClassRequests([]);
      setSelectedActivity(null);
      setSelectedSubmission(null);
      setAssessmentActivity(null);
      setVerifyingActivity(null);
      setIsCreateActivityOpen(false);
      setIsEnrollmentGateOpen(false);
      setIsNotificationsOpen(false);
      setActiveVerificationMetrics({ status: 'verified' });
      setPendingSyncCount(0);
      setSyncError(null);
      setPendingAssessmentActivity(null);
      setAuthScreen('login');
    }
  };

  const handleOpenNotifications = () => {
    setIsNotificationsOpen(true);
  };

  const checkTeacherSectionPermission = (section: string): boolean => {
    if (!authenticatedProfile || authenticatedProfile.role !== 'teacher') {
      return false;
    }
    if (adminClassesList.length === 0 && teacherClassRequests.length === 0) {
      return true;
    }
    return isTeacherAuthorizedForSection(
      section,
      authenticatedProfile,
      adminClassesList,
      teacherClassRequests
    );
  };

  // Teacher Activity Management Handlers
  const handleCreateActivity = async (newAct: Activity): Promise<boolean> => {
    if (!authenticatedProfile || authenticatedProfile.role !== 'teacher') {
      Alert.alert('Access Denied', 'Only instructors can create activities.');
      return false;
    }

    try {
      const created = await CloudAssessmentRepository.createActivity(
        authenticatedProfile,
        {
          title: newAct.title,
          exerciseType: newAct.exerciseType,
          section: newAct.section,
          targetDescription: newAct.targetDescription,
          targetCount: newAct.targetCount,
          targetValue: newAct.targetValue,
          dueDate: newAct.dueDate,
          instructions:
            newAct.instructions ||
            'Follow the posture guidelines and maintain steady form.',
          totalStudents: newAct.totalStudents || 30,
          rubric: newAct.rubric,
        }
      );

      const updatedTeacherActivities = [created, ...teacherActivities];
      setTeacherActivities(updatedTeacherActivities);
      await CloudAssessmentRepository.writeUserCache(authenticatedProfile.id, {
        studentActivities,
        teacherActivities: updatedTeacherActivities,
        submissions,
        cachedAtIso: new Date().toISOString(),
      });

      Alert.alert(
        'Activity Published',
        `"${created.title}" has been saved to Supabase and assigned to ${created.section}.`
      );
      return true;
    } catch (err) {
      Alert.alert(
        'Failed to Create Activity',
        err instanceof Error
          ? err.message
          : 'Could not save activity to Supabase.'
      );
      return false;
    }
  };

  const handleToggleActivityStatus = async (activity: Activity) => {
    if (!authenticatedProfile || authenticatedProfile.role !== 'teacher') {
      return;
    }
    if (!checkTeacherSectionPermission(activity.section)) {
      Alert.alert(
        'Section Access Required',
        `You are no longer assigned to "${activity.section}" and cannot modify its activities.`
      );
      return;
    }
    const nextStatus = activity.status === 'Closed' ? 'Ongoing' : 'Closed';
    try {
      const updatedAct = await CloudAssessmentRepository.updateActivityStatus(
        activity.id,
        nextStatus
      );
      const mergedAct: Activity = {
        ...activity,
        ...updatedAct,
        submittedCount: activity.submittedCount,
        totalStudents: activity.totalStudents,
        rubric: updatedAct.rubric || activity.rubric,
      };
      setTeacherActivities((prev) => {
        const updatedList = prev.map((a) =>
          a.id === activity.id ? mergedAct : a
        );
        CloudAssessmentRepository.writeUserCache(authenticatedProfile.id, {
          studentActivities,
          teacherActivities: updatedList,
          submissions,
          cachedAtIso: new Date().toISOString(),
        });
        return updatedList;
      });
      Alert.alert(
        'Activity Updated',
        `"${activity.title}" is now marked as ${nextStatus}.`
      );
    } catch (err) {
      Alert.alert(
        'Update Failed',
        err instanceof Error
          ? err.message
          : 'Could not update activity status in Supabase.'
      );
    }
  };

  const handleDeleteActivity = async (activity: Activity) => {
    if (!authenticatedProfile || authenticatedProfile.role !== 'teacher') {
      return;
    }
    if (!checkTeacherSectionPermission(activity.section)) {
      Alert.alert(
        'Section Access Required',
        `You are no longer assigned to "${activity.section}" and cannot delete its activities.`
      );
      return;
    }
    try {
      await CloudAssessmentRepository.deleteActivity(activity.id);
      setTeacherActivities((prev) => {
        const updatedList = prev.filter((a) => a.id !== activity.id);
        CloudAssessmentRepository.writeUserCache(authenticatedProfile.id, {
          studentActivities,
          teacherActivities: updatedList,
          submissions,
          cachedAtIso: new Date().toISOString(),
        });
        return updatedList;
      });
      setStudentActivities((prev) => prev.filter((a) => a.id !== activity.id));
      Alert.alert(
        'Activity Deleted',
        `"${activity.title}" was removed from Supabase.`
      );
    } catch (err) {
      Alert.alert(
        'Delete Failed',
        err instanceof Error
          ? err.message
          : 'Could not delete activity from Supabase.'
      );
    }
  };

  // Student Assessment Handlers & Biometric Gate
  const handleUpdateFaceBiometrics = (embedding: number[]) => {
    if (!authenticatedProfile) return;
    const updated: UserProfileRecord = {
      ...authenticatedProfile,
      faceEmbedding: embedding,
      faceEnrolledAt: new Date().toISOString(),
      isFaceEnrolled: true,
    };
    setAuthenticatedProfile(updated);
  };

  const handleStartAssessment = async (activity: Activity) => {
    setSelectedActivity(null);
    let isEnrolled = Boolean(
      authenticatedProfile?.isFaceEnrolled ||
        (authenticatedProfile?.faceEmbedding &&
          authenticatedProfile.faceEmbedding.length > 0)
    );

    // Offline-first check: fall back to locally cached biometric embedding if cloud profile has not synced yet
    if (!isEnrolled && authenticatedProfile?.id) {
      const localEmbedding =
        await FacialVerificationEngine.getLocalEnrolledEmbedding(
          authenticatedProfile.id
        );
      if (localEmbedding && localEmbedding.length > 0) {
        isEnrolled = true;
        setAuthenticatedProfile((prev) =>
          prev
            ? {
                ...prev,
                faceEmbedding: localEmbedding,
                isFaceEnrolled: true,
              }
            : prev
        );
      }
    }

    if (!isEnrolled) {
      Alert.alert(
        'Facial Biometric Enrollment Required',
        'To ensure verified institutional grading and prevent academic dishonesty, PEMotion requires 1:1 facial biometric enrollment before accessing exercise assessments.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Enroll Now',
            onPress: () => {
              setPendingAssessmentActivity(activity);
              setIsEnrollmentGateOpen(true);
            },
          },
        ]
      );
      return;
    }

    // Enrolled student: open pre-assessment verification gate
    setVerifyingActivity(activity);
  };

  const handleVerificationSuccess = (confidencePercent: number) => {
    setActiveVerificationMetrics({
      status: 'verified',
      confidence: confidencePercent,
      verifiedAt: new Date().toISOString(),
    });
    const target = verifyingActivity;
    setVerifyingActivity(null);
    setAssessmentActivity(target);
  };

  const handleBypassVerification = () => {
    setActiveVerificationMetrics({
      status: 'bypassed_review',
      confidence: 0,
      verifiedAt: new Date().toISOString(),
    });
    const target = verifyingActivity;
    setVerifyingActivity(null);
    setAssessmentActivity(target);
  };

  const handleCompleteAssessment = async (
    activityId: string,
    repsOrDuration: string,
    score: number,
    sessionMetrics: ExerciseSessionMetrics
  ): Promise<boolean> => {
    if (!authenticatedProfile) return false;

    const act = studentActivities.find((a) => a.id === activityId);
    if (!act) return false;

    const clientSubmissionUuid =
      CloudAssessmentRepository.generateClientUuid();

    try {
      const savedSub = await CloudAssessmentRepository.persistSubmissionToCloud(
        authenticatedProfile,
        act,
        repsOrDuration,
        score,
        sessionMetrics,
        clientSubmissionUuid
      );

      const updatedActivities = studentActivities.map((item) =>
        item.id === activityId
          ? { ...item, status: 'Completed' as const, isCompletedByStudent: true }
          : item
      );
      const updatedSubmissions = [
        savedSub,
        ...submissions.filter((s) => s.activityId !== activityId),
      ];

      setStudentActivities(updatedActivities);
      setSubmissions(updatedSubmissions);

      await CloudAssessmentRepository.writeUserCache(authenticatedProfile.id, {
        studentActivities: updatedActivities,
        teacherActivities,
        submissions: updatedSubmissions,
        cachedAtIso: new Date().toISOString(),
      });

      Alert.alert(
        'Assessment Synced to Cloud',
        `Completed: ${repsOrDuration}\nPreliminary Score: ${score}/100 (Form Accuracy: ${sessionMetrics.formAccuracyPercent}%)\n\nSaved to Supabase and submitted for instructor grading.`
      );
      return true;
    } catch (err) {
      if (isNetworkFailure(err)) {
        const queuedSub =
          await CloudAssessmentRepository.enqueueSubmissionForSync(
            authenticatedProfile,
            act,
            repsOrDuration,
            score,
            sessionMetrics,
            clientSubmissionUuid
          );

        const updatedActivities = studentActivities.map((item) =>
          item.id === activityId
            ? { ...item, status: 'Completed' as const, isCompletedByStudent: true }
            : item
        );
        const updatedSubmissions = [
          queuedSub,
          ...submissions.filter((s) => s.activityId !== activityId),
        ];

        setStudentActivities(updatedActivities);
        setSubmissions(updatedSubmissions);
        setPendingSyncCount((c) => c + 1);

        await CloudAssessmentRepository.writeUserCache(
          authenticatedProfile.id,
          {
            studentActivities: updatedActivities,
            teacherActivities,
            submissions: updatedSubmissions,
            cachedAtIso: new Date().toISOString(),
          }
        );

        Alert.alert(
          'Saved to Offline Sync Queue',
          `Completed: ${repsOrDuration}\nPreliminary Score: ${score}/100\n\nNetwork connection was unavailable. Your assessment is safely queued on this device and will upload automatically when you reconnect.`
        );
        return true;
      } else {
        Alert.alert(
          'Submission Error',
          err instanceof Error
            ? err.message
            : 'Could not save your exercise submission to Supabase.'
        );
        return false;
      }
    }
  };

  // Teacher Submission Grading Handler
  const handleApproveGrade = async (
    submissionId: string,
    finalGrade: number,
    feedback: string
  ) => {
    if (!authenticatedProfile || authenticatedProfile.role !== 'teacher') {
      throw new Error('Only instructors can approve final grades.');
    }

    const targetSub = submissions.find((s) => s.id === submissionId);
    if (targetSub && !checkTeacherSectionPermission(targetSub.section)) {
      throw new Error(
        `You are no longer assigned to "${targetSub.section}" and cannot grade its submissions.`
      );
    }

    const graded = await CloudAssessmentRepository.gradeSubmission(
      authenticatedProfile,
      submissionId,
      finalGrade,
      feedback
    );

    const updatedSubmissions = submissions.map((sub) =>
      sub.id === submissionId ? graded : sub
    );
    setSubmissions(updatedSubmissions);
    await CloudAssessmentRepository.writeUserCache(authenticatedProfile.id, {
      studentActivities,
      teacherActivities,
      submissions: updatedSubmissions,
      cachedAtIso: new Date().toISOString(),
    });

    Alert.alert(
      'Grade Approved',
      `Official final grade of ${finalGrade}/100 saved to Supabase.`
    );
  };

  // Render Startup Session Restore Screen
  if (isRestoringSession) {
    return (
      <SafeAreaView style={[styles.loadingScreen, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Restoring PEMotion session...</Text>
      </SafeAreaView>
    );
  }

  // Render Authentication Flow
  const supabaseConfig = checkSupabaseConfig();

  if (isRecoveryFlow || authScreen === 'reset_password') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ScreenTransition transitionKey="reset_password">
          <ResetPasswordScreen
            onUpdatePassword={handleUpdateRecoveryPassword}
            onCancel={handleCancelRecovery}
          />
        </ScreenTransition>
      </SafeAreaView>
    );
  }

  if (!authenticatedProfile) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ScreenTransition transitionKey={authScreen}>
          {authScreen === 'register' ? (
            <RegisterScreen
              isSupabaseConfigured={supabaseConfig.isConfigured}
              availableClasses={availableClasses}
              onRegister={handleRegisterSubmit}
              onNavigateLogin={() => setAuthScreen('login')}
            />
          ) : authScreen === 'forgot_password' ? (
            <ForgotPasswordScreen
              isSupabaseConfigured={supabaseConfig.isConfigured}
              onRequestPasswordReset={handleForgotPasswordSubmit}
              onBackToLogin={() => setAuthScreen('login')}
            />
          ) : (
            <LoginScreen
              initialRole={loginRolePreference}
              isSupabaseConfigured={supabaseConfig.isConfigured}
              configErrorMessage={supabaseConfig.errorMessage}
              onLogin={handleLoginSubmit}
              onNavigateRegister={() => setAuthScreen('register')}
              onNavigateForgotPassword={() => setAuthScreen('forgot_password')}
            />
          )}
        </ScreenTransition>
      </SafeAreaView>
    );
  }

  const activeRole: UserRole = authenticatedProfile.role;
  const studentProfileView = toStudentProfileView(authenticatedProfile);
  const teacherProfileView = toTeacherProfileView(authenticatedProfile);

  const handleUpdateAvatar = (newAvatarUrl: string | null) => {
    if (authenticatedProfile) {
      setAuthenticatedProfile({
        ...authenticatedProfile,
        avatarUrl: newAvatarUrl,
      });
      setAdminProfilesList((prev) =>
        prev.map((p) =>
          p.id === authenticatedProfile.id ? { ...p, avatarUrl: newAvatarUrl } : p
        )
      );
      setAdminFacultyList((prev) =>
        prev.map((f) =>
          f.id === authenticatedProfile.id ||
          f.email.toLowerCase() === authenticatedProfile.email.toLowerCase()
            ? { ...f, avatarUrl: newAvatarUrl }
            : f
        )
      );
    }
  };

  // Approved sections for Teacher role
  const allKnownSections = Array.from(
    new Set([
      ...availableClasses,
      ...adminClassesList.map((c) => c.section),
      ...teacherClassRequests.map((r) => r.section),
    ].filter(Boolean))
  );

  const approvedTeacherSections =
    activeRole === 'teacher'
      ? allKnownSections.filter((sec) =>
          isTeacherAuthorizedForSection(
            sec,
            authenticatedProfile,
            adminClassesList,
            teacherClassRequests
          )
        )
      : [];

  const hasTeacherSectionMetadata =
    adminClassesList.length > 0 || teacherClassRequests.length > 0;

  const scopedTeacherActivities =
    activeRole === 'teacher' && hasTeacherSectionMetadata
      ? teacherActivities.filter((a) =>
          isTeacherAuthorizedForSection(
            a.section,
            authenticatedProfile,
            adminClassesList,
            teacherClassRequests
          )
        )
      : teacherActivities;

  const scopedTeacherSubmissions =
    activeRole === 'teacher' && hasTeacherSectionMetadata
      ? submissions.filter((s) =>
          isTeacherAuthorizedForSection(
            s.section,
            authenticatedProfile,
            adminClassesList,
            teacherClassRequests
          )
        )
      : submissions;

  // Notification Counts & Categorized Subsets (with persisted seen tracking)
  const studentPendingActivities = studentActivities.filter(
    (a) => !a.isCompletedByStudent && a.status !== 'Closed'
  );

  const studentDeadlineReminders = getStudentDeadlineReminders(
    studentPendingActivities
  );

  const studentGradedSubmissions = submissions.filter(
    (s) =>
      s.status === 'Graded' &&
      (!authenticatedProfile.id || s.studentId === authenticatedProfile.id)
  );

  const studentNotificationItemIds = [
    ...studentPendingActivities.map((a) => `stu-act:${a.id}`),
    ...studentGradedSubmissions.map((s) => `stu-grade:${s.id}:${s.finalGrade ?? s.preliminaryScore}`),
  ];

  const studentNotificationCount = studentNotificationItemIds.filter(
    (id) => !seenNotificationIds.has(id)
  ).length;

  const teacherPendingReviews = scopedTeacherSubmissions.filter(
    (s) => s.status === 'Pending Review'
  );

  const myTeacherClassRequests = teacherClassRequests.filter(
    (req) =>
      req.teacherId === authenticatedProfile.id ||
      (authenticatedProfile.email &&
        req.teacherEmail.trim().toLowerCase() ===
          authenticatedProfile.email.trim().toLowerCase())
  );

  const teacherNotificationItemIds = [
    ...teacherPendingReviews.map((s) => `tch-sub:${s.id}`),
    ...myTeacherClassRequests.map((r) => `tch-req:${r.id}:${r.status}`),
  ];

  const teacherNotificationCount = teacherNotificationItemIds.filter(
    (id) => !seenNotificationIds.has(id)
  ).length;

  const activeNotificationItemIds =
    activeRole === 'student'
      ? studentNotificationItemIds
      : activeRole === 'teacher'
      ? teacherNotificationItemIds
      : [];

  const handleMarkAllNotificationsRead = () => {
    if (!authenticatedProfile?.id || activeNotificationItemIds.length === 0) {
      return;
    }
    const nextSeen = new Set([
      ...Array.from(seenNotificationIds),
      ...activeNotificationItemIds,
    ]);
    setSeenNotificationIds(nextSeen);
    AsyncStorage.setItem(
      getSeenNotificationsKey(authenticatedProfile.id),
      JSON.stringify(Array.from(nextSeen))
    ).catch(() => {
      // Non-fatal
    });
  };

  const pendingAdminClassRequestsCount = teacherClassRequests.filter(
    (req) => req.status === 'pending'
  ).length;

  // Render Authenticated Student Screens
  const renderStudentScreen = () => {
    switch (studentTab) {
      case 'activities':
        return (
          <StudentActivitiesScreen
            activities={studentActivities}
            loading={isSyncing}
            initialFilter={studentActivitiesFilter}
            onFilterConsumed={() => setStudentActivitiesFilter(undefined)}
            onSelectActivity={(act) => setSelectedActivity(act)}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
          />
        );
      case 'results':
        return (
          <StudentResultsScreen
            submissions={submissions}
            studentId={authenticatedProfile.id}
            studentName={authenticatedProfile.fullName}
            loading={isSyncing}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
          />
        );
      case 'profile':
        return (
          <StudentProfileScreen
            profile={studentProfileView}
            onLogout={handleLogout}
            onChangePassword={(newPass) => AuthService.updatePassword(newPass)}
            onUpdateAvatar={handleUpdateAvatar}
            onUpdateFaceBiometrics={handleUpdateFaceBiometrics}
          />
        );
      case 'home':
      default:
        return (
          <StudentDashboardScreen
            profile={studentProfileView}
            activities={studentActivities}
            loading={isSyncing}
            errorMessage={syncError}
            isOfflineCached={isOfflineCached}
            pendingSyncCount={pendingSyncCount}
            notificationCount={studentNotificationCount}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
            onSelectActivity={(act) => setSelectedActivity(act)}
            onNavigateTab={(tab, filter) => {
              if (filter) setStudentActivitiesFilter(filter);
              setStudentTab(tab);
            }}
            onOpenNotifications={handleOpenNotifications}
          />
        );
    }
  };

  // Render Authenticated Teacher Screens
  const renderTeacherScreen = () => {
    switch (teacherTab) {
      case 'activities':
        return (
          <TeacherActivitiesScreen
            activities={scopedTeacherActivities}
            loading={isSyncing}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
            onCreateActivityPress={() => {
              setCreateActivityInitialSection(undefined);
              setIsCreateActivityOpen(true);
            }}
            onSelectActivity={(act) => setSelectedActivity(act)}
            onToggleActivityStatus={handleToggleActivityStatus}
            onDeleteActivity={handleDeleteActivity}
          />
        );
      case 'submissions':
        return (
          <TeacherSubmissionsScreen
            submissions={scopedTeacherSubmissions}
            activities={scopedTeacherActivities}
            approvedSections={approvedTeacherSections}
            loading={isSyncing}
            onReviewSubmission={(sub) => setSelectedSubmission(sub)}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
          />
        );
      case 'profile':
        return (
          <TeacherProfileScreen
            profile={teacherProfileView}
            onLogout={handleLogout}
            onChangePassword={(newPass) => AuthService.updatePassword(newPass)}
            onUpdateAvatar={handleUpdateAvatar}
          />
        );
      case 'home':
      default:
        return (
          <TeacherDashboardScreen
            profile={teacherProfileView}
            activities={scopedTeacherActivities}
            submissions={scopedTeacherSubmissions}
            approvedClassCount={approvedTeacherSections.length}
            loading={isSyncing}
            errorMessage={syncError}
            isOfflineCached={isOfflineCached}
            notificationCount={teacherNotificationCount}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
            onCreateActivityPress={() => {
              setCreateActivityInitialSection(undefined);
              setIsCreateActivityOpen(true);
            }}
            onSelectActivity={(act) => setSelectedActivity(act)}
            onReviewSubmission={(sub) => setSelectedSubmission(sub)}
            onNavigateTab={setTeacherTab}
            onOpenNotifications={handleOpenNotifications}
          />
        );
    }
  };

  // Render Authenticated Administrator Screens
  const renderAdminScreen = () => {
    const adminProfileView = toAdminProfileView(authenticatedProfile);
    const pendingAccountApprovalsCount = adminProfilesList.filter(
      (p) => p.approvalStatus === 'pending'
    ).length;
    const pendingCount =
      pendingAccountApprovalsCount + pendingAdminClassRequestsCount;
    const approvedStudentProfiles = adminProfilesList.filter(
      (p) => p.role === 'student' && (p.approvalStatus || 'approved') === 'approved'
    );
    const facultyMergedMap = new Map<string, UserProfileRecord>();
    for (const t of adminProfilesList.filter((p) => p.role === 'teacher')) {
      facultyMergedMap.set(t.email.trim().toLowerCase() || t.id, t);
    }
    for (const f of adminFacultyList) {
      const key = f.email.trim().toLowerCase() || f.id;
      const existing = facultyMergedMap.get(key);
      facultyMergedMap.set(
        key,
        existing
          ? {
              ...f,
              avatarUrl: f.avatarUrl || existing.avatarUrl,
              fullName: existing.fullName || f.fullName,
              initials: existing.initials || f.initials,
            }
          : f
      );
    }
    const effectiveFacultyList = Array.from(facultyMergedMap.values()).sort(
      (a, b) => a.fullName.localeCompare(b.fullName)
    );

    switch (adminTab) {
      case 'approvals':
        return (
          <AdminApprovalsScreen
            profiles={adminProfilesList}
            classRequests={teacherClassRequests}
            currentAdminId={authenticatedProfile.id}
            initialCategory={adminApprovalsInitialCategory}
            onCategoryConsumed={() => setAdminApprovalsInitialCategory(undefined)}
            loading={isSyncing}
            onUpdateApproval={handleUpdateApproval}
            onUpdateClassRequest={handleUpdateClassRequest}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
          />
        );
      case 'faculty':
        return (
          <AdminFacultyScreen
            facultyList={effectiveFacultyList}
            loading={isSyncing}
            onAuthorizeFaculty={handleAuthorizeFaculty}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
          />
        );
      case 'classes':
        return (
          <AdminClassesScreen
            classes={adminClassesList}
            students={approvedStudentProfiles}
            loading={isSyncing}
            onCreateClass={handleCreateAdminClass}
            onUpdateClass={handleUpdateAdminClass}
            onUpdateStudentProfile={handleUpdateStudentProfile}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
          />
        );
      case 'profile':
        return (
          <AdminProfileScreen
            adminProfile={adminProfileView}
            isConfigured={checkSupabaseConfig().isConfigured}
            isOffline={isOfflineCached}
            onLogout={handleLogout}
            onChangePassword={(newPass) => AuthService.updatePassword(newPass)}
            onUpdateAvatar={handleUpdateAvatar}
          />
        );
      case 'dashboard':
      default:
        return (
          <AdminDashboardScreen
            adminProfile={adminProfileView}
            pendingApprovalsCount={pendingCount}
            pendingAccountApprovalsCount={pendingAccountApprovalsCount}
            pendingClassRequestsCount={pendingAdminClassRequestsCount}
            totalStudentsCount={approvedStudentProfiles.length}
            totalFacultyCount={effectiveFacultyList.length}
            totalClassesCount={adminClassesList.length}
            totalSubmissionsCount={submissions.length}
            completionRatePercent={computeAdminCompletionRatePercent(submissions)}
            loading={isSyncing}
            errorMessage={syncError}
            isOfflineCached={isOfflineCached}
            onRefresh={() => syncWorkspaceWithCloud(authenticatedProfile)}
            onNavigateTab={(tab, category) => {
              if (category) setAdminApprovalsInitialCategory(category);
              setAdminTab(tab);
            }}
          />
        );
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Screen Body (Strictly Enforced by Authenticated Database Role) */}
      <ScreenTransition
        transitionKey={
          activeRole === 'student'
            ? `student:${studentTab}`
            : activeRole === 'teacher'
            ? `teacher:${teacherTab}`
            : `admin:${adminTab}`
        }
        style={styles.screenContainer}
      >
        {activeRole === 'student'
          ? renderStudentScreen()
          : activeRole === 'teacher'
          ? renderTeacherScreen()
          : renderAdminScreen()}
      </ScreenTransition>

      {/* Persistent Bottom Tab Navigation */}
      <BottomTabBar
        role={activeRole}
        activeTab={
          activeRole === 'student'
            ? studentTab
            : activeRole === 'teacher'
            ? teacherTab
            : adminTab
        }
        badgeCount={
          activeRole === 'admin'
            ? adminProfilesList.filter((p) => p.approvalStatus === 'pending').length +
              pendingAdminClassRequestsCount
            : 0
        }
        onSelectTab={(tabKey: string) => {
          if (activeRole === 'student') {
            setStudentTab(tabKey);
          } else if (activeRole === 'teacher') {
            setTeacherTab(tabKey);
          } else {
            setAdminTab(tabKey as any);
          }
        }}
      />

      {/* Global Interactive Modals */}
      <ActivityDetailModal
        visible={!!selectedActivity}
        activity={selectedActivity}
        studentSubmission={
          selectedActivity
            ? submissions.find(
                (s) =>
                  s.activityId === selectedActivity.id &&
                  (!authenticatedProfile.id ||
                    s.studentId === authenticatedProfile.id)
              ) || null
            : null
        }
        userRole={authenticatedProfile?.role}
        onClose={() => setSelectedActivity(null)}
        onStartAssessment={handleStartAssessment}
      />

      <CreateActivityModal
        visible={isCreateActivityOpen}
        availableClasses={availableClasses}
        initialSection={createActivityInitialSection}
        teacherProfile={authenticatedProfile}
        adminClasses={adminClassesList}
        teacherClassRequests={myTeacherClassRequests}
        onRequestClassAccess={handleRequestClassAccess}
        onClose={() => {
          setIsCreateActivityOpen(false);
          setCreateActivityInitialSection(undefined);
        }}
        onCreateActivity={handleCreateActivity}
      />

      <ReviewSubmissionModal
        visible={!!selectedSubmission}
        submission={selectedSubmission}
        rubric={resolveRubricForSubmission(
          selectedSubmission,
          scopedTeacherActivities
        )}
        onClose={() => setSelectedSubmission(null)}
        onApproveGrade={handleApproveGrade}
      />

      <CameraAssessmentPreviewModal
        visible={!!assessmentActivity}
        activity={assessmentActivity}
        facialVerificationStatus={activeVerificationMetrics.status}
        facialMatchConfidence={activeVerificationMetrics.confidence}
        facialVerifiedAt={activeVerificationMetrics.verifiedAt}
        onClose={() => {
          setAssessmentActivity(null);
          setActiveVerificationMetrics({ status: 'verified' });
        }}
        onCompleteAssessment={handleCompleteAssessment}
      />

      <FacialVerificationModal
        visible={!!verifyingActivity}
        activity={verifyingActivity}
        userId={authenticatedProfile?.id || ''}
        userName={authenticatedProfile?.fullName || 'Student'}
        enrolledEmbedding={authenticatedProfile?.faceEmbedding}
        onClose={() => setVerifyingActivity(null)}
        onVerificationSuccess={handleVerificationSuccess}
        onBypassVerification={handleBypassVerification}
        onEnrollFaceNow={() => {
          if (verifyingActivity) {
            setPendingAssessmentActivity(verifyingActivity);
          }
          setIsEnrollmentGateOpen(true);
        }}
      />

      <FacialEnrollmentModal
        visible={isEnrollmentGateOpen}
        userId={authenticatedProfile?.id || ''}
        userName={authenticatedProfile?.fullName || 'Student'}
        onClose={() => {
          setIsEnrollmentGateOpen(false);
          setPendingAssessmentActivity(null);
        }}
        onEnrollmentSuccess={(embedding) => {
          handleUpdateFaceBiometrics(embedding);
          const nextActivity = pendingAssessmentActivity;
          setPendingAssessmentActivity(null);
          if (nextActivity) {
            setVerifyingActivity(nextActivity);
          } else {
            Alert.alert(
              'Biometrics Enrolled',
              'Your facial biometric baseline has been enrolled. You can now start your exercise assessment.'
            );
          }
        }}
      />

      <NotificationsModal
        visible={isNotificationsOpen}
        role={activeRole}
        pendingActivities={studentPendingActivities}
        deadlineReminders={studentDeadlineReminders}
        gradedSubmissions={studentGradedSubmissions}
        pendingReviews={teacherPendingReviews}
        teacherClassRequests={myTeacherClassRequests}
        unreadCount={
          activeRole === 'student'
            ? studentNotificationCount
            : activeRole === 'teacher'
            ? teacherNotificationCount
            : 0
        }
        onMarkAllRead={handleMarkAllNotificationsRead}
        onClose={() => setIsNotificationsOpen(false)}
        onSelectActivity={(act) => {
          setIsNotificationsOpen(false);
          setSelectedActivity(act);
        }}
        onReviewSubmission={(sub) => {
          setIsNotificationsOpen(false);
          setSelectedSubmission(sub);
        }}
        onNavigateTab={(tab) => {
          setIsNotificationsOpen(false);
          if (activeRole === 'student') setStudentTab(tab);
          else if (activeRole === 'teacher') setTeacherTab(tab);
          else if (activeRole === 'admin') setAdminTab(tab as any);
        }}
        onOpenCreateActivity={(section) => {
          setIsNotificationsOpen(false);
          setCreateActivityInitialSection(section);
          setIsCreateActivityOpen(true);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  screenContainer: {
    flex: 1,
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  loadingText: {
    marginTop: SPACING.md,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
