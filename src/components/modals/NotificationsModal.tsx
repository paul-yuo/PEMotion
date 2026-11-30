import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import {
  Activity,
  isTimedHoldExercise,
  Submission,
  TeacherClassAccessRequest,
  UserRole,
} from '../../types';
import {
  DeadlineReminder,
  evaluateDeadlineReminder,
  getStudentDeadlineReminders,
} from '../../utils/deadlineReminder';

interface NotificationsModalProps {
  visible: boolean;
  role: UserRole;
  pendingActivities?: Activity[];
  deadlineReminders?: DeadlineReminder[];
  gradedSubmissions?: Submission[];
  pendingReviews?: Submission[];
  teacherClassRequests?: TeacherClassAccessRequest[];
  unreadCount?: number;
  onMarkAllRead?: () => void;
  onClose: () => void;
  onSelectActivity: (activity: Activity) => void;
  onReviewSubmission?: (submission: Submission) => void;
  onNavigateTab: (tabKey: string) => void;
  onOpenCreateActivity?: (section?: string) => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  visible,
  role,
  pendingActivities = [],
  deadlineReminders,
  gradedSubmissions = [],
  pendingReviews = [],
  teacherClassRequests = [],
  unreadCount,
  onMarkAllRead,
  onClose,
  onSelectActivity,
  onReviewSubmission,
  onNavigateTab,
  onOpenCreateActivity,
}) => {
  const { colors, isDark } = useTheme();

  const isStudent = role === 'student';
  const isTeacher = role === 'teacher';

  const activeDeadlineReminders =
    deadlineReminders ?? getStudentDeadlineReminders(pendingActivities);

  const reminderActivityIds = new Set(
    activeDeadlineReminders.map((rem) => rem.activity.id)
  );
  const regularPendingActivities = pendingActivities.filter(
    (act) => !reminderActivityIds.has(act.id)
  );

  const totalStudentNotifications =
    activeDeadlineReminders.length +
    regularPendingActivities.length +
    gradedSubmissions.length;
  const totalTeacherNotifications =
    pendingReviews.length + teacherClassRequests.length;
  const hasAnyNotifications =
    (isStudent && totalStudentNotifications > 0) ||
    (isTeacher && totalTeacherNotifications > 0);
  const showMarkAllRead =
    Boolean(onMarkAllRead) &&
    hasAnyNotifications &&
    (unreadCount === undefined || unreadCount > 0);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <View style={[styles.modalContainer, { backgroundColor: colors.surface }]}>
          {/* Header */}
          <View
            style={[
              styles.header,
              { borderBottomColor: colors.borderLight },
            ]}
          >
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Feather
                  name="bell"
                  size={18}
                  color={colors.primary}
                  style={{ marginRight: 8 }}
                />
                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  Notifications
                </Text>
                {hasAnyNotifications ? (
                  <View
                    style={[
                      styles.counterBadge,
                      { backgroundColor: colors.primarySoft },
                    ]}
                  >
                    <Text
                      style={[
                        styles.counterBadgeText,
                        { color: colors.primary },
                      ]}
                    >
                      {isStudent
                        ? totalStudentNotifications
                        : totalTeacherNotifications}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {isStudent
                  ? 'Your deadline reminders, active assignments, and grade announcements'
                  : isTeacher
                  ? 'Class access approvals and student submissions requiring instructor attention'
                  : 'Institutional updates and administrative alerts'}
              </Text>
              {showMarkAllRead ? (
                <TouchableOpacity
                  onPress={onMarkAllRead}
                  activeOpacity={0.75}
                  style={{
                    alignSelf: 'flex-start',
                    flexDirection: 'row',
                    alignItems: 'center',
                    marginTop: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: RADIUS.sm,
                    backgroundColor: colors.primarySoft,
                    borderWidth: 1,
                    borderColor: colors.primaryBorder,
                  }}
                >
                  <Feather name="check-circle" size={12} color={colors.primary} style={{ marginRight: 5 }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>
                    Mark all as read
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceSubtle },
              ]}
              activeOpacity={0.7}
            >
              <Feather name="x" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Scrollable Content */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {/* STUDENT VIEW */}
            {isStudent ? (
              <>
                {/* Section 0: 2-3 Days Before Deadline Reminder Notifications */}
                {activeDeadlineReminders.length > 0 ? (
                  <View style={styles.sectionContainer}>
                    <View style={styles.sectionHeader}>
                      <Feather
                        name="alert-circle"
                        size={15}
                        color={colors.warning}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.sectionTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Upcoming Deadline Reminders ({activeDeadlineReminders.length})
                      </Text>
                    </View>

                    {activeDeadlineReminders.map((rem) => (
                      <View
                        key={`reminder-${rem.activity.id}`}
                        style={[
                          styles.card,
                          {
                            backgroundColor: isDark
                              ? 'rgba(217, 119, 6, 0.12)'
                              : '#FFFBEB',
                            borderColor: isDark
                              ? 'rgba(217, 119, 6, 0.45)'
                              : '#FCD34D',
                          },
                        ]}
                      >
                        <View style={styles.cardHeader}>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[
                                styles.cardTitle,
                                { color: colors.textPrimary },
                              ]}
                            >
                              {rem.activity.title}
                            </Text>
                            <Text
                              style={[
                                styles.cardSection,
                                { color: colors.textSecondary },
                              ]}
                            >
                              {rem.activity.section}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.targetBadge,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(217, 119, 6, 0.25)'
                                  : '#FEF3C7',
                                borderColor: isDark
                                  ? 'rgba(217, 119, 6, 0.5)'
                                  : '#F59E0B',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.targetBadgeText,
                                {
                                  color: isDark ? '#FBBF24' : '#B45309',
                                },
                              ]}
                            >
                              {rem.shortLabel}
                            </Text>
                          </View>
                        </View>

                        <View
                          style={[
                            styles.feedbackBox,
                            {
                              backgroundColor: colors.surface,
                              borderColor: isDark
                                ? 'rgba(217, 119, 6, 0.35)'
                                : '#FDE68A',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.feedbackLabel,
                              { color: isDark ? '#FBBF24' : '#B45309' },
                            ]}
                          >
                            2–3 Day Deadline Reminder
                          </Text>
                          <Text
                            style={[
                              styles.feedbackText,
                              {
                                color: colors.textPrimary,
                                fontStyle: 'normal',
                              },
                            ]}
                          >
                            {rem.reminderMessage}
                          </Text>
                        </View>

                        <View style={styles.cardFooter}>
                          <View style={styles.dueRow}>
                            <Feather
                              name="clock"
                              size={13}
                              color={isDark ? '#FBBF24' : '#B45309'}
                              style={{ marginRight: 4 }}
                            />
                            <Text
                              style={[
                                styles.dueText,
                                {
                                  color: isDark ? '#FBBF24' : '#B45309',
                                  fontWeight: '700',
                                },
                              ]}
                            >
                              Due: {rem.dueDateDisplay}
                            </Text>
                          </View>

                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              { backgroundColor: colors.primary },
                            ]}
                            onPress={() => onSelectActivity(rem.activity)}
                            activeOpacity={0.8}
                          >
                            <Feather
                              name="play"
                              size={12}
                              color="#FFFFFF"
                              style={{ marginRight: 4 }}
                            />
                            <Text style={styles.actionBtnText}>
                              Start Assessment
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}

                {/* Section 1: Pending Activities */}
                {regularPendingActivities.length > 0 ? (
                  <View style={styles.sectionContainer}>
                    <View style={styles.sectionHeader}>
                      <Feather
                        name="clock"
                        size={15}
                        color={colors.primary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.sectionTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Pending Activities to Complete ({regularPendingActivities.length})
                      </Text>
                    </View>

                    {regularPendingActivities.map((act) => {
                      const rem = evaluateDeadlineReminder(act);
                      return (
                        <View
                          key={act.id}
                          style={[
                            styles.card,
                            {
                              backgroundColor: colors.surfaceSubtle,
                              borderColor: colors.borderLight,
                            },
                          ]}
                        >
                          <View style={styles.cardHeader}>
                            <View style={{ flex: 1 }}>
                              <Text
                                style={[
                                  styles.cardTitle,
                                  { color: colors.textPrimary },
                                ]}
                              >
                                {act.title}
                              </Text>
                              <Text
                                style={[
                                  styles.cardSection,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                {act.section}
                              </Text>
                            </View>

                            <View
                              style={[
                                styles.targetBadge,
                                {
                                  backgroundColor: colors.primarySoft,
                                  borderColor: colors.primaryBorder,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.targetBadgeText,
                                  { color: colors.primary },
                                ]}
                              >
                                {act.targetCount
                                  ? `${act.targetCount} ${
                                      isTimedHoldExercise(act.exerciseType)
                                        ? 'sec'
                                        : 'reps'
                                    }`
                                  : act.targetDescription}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.cardFooter}>
                            <View style={styles.dueRow}>
                              <Feather
                                name="calendar"
                                size={13}
                                color={
                                  rem?.isWithinReminderWindow
                                    ? colors.warning
                                    : colors.textSecondary
                                }
                                style={{ marginRight: 4 }}
                              />
                              <Text
                                style={[
                                  styles.dueText,
                                  {
                                    color: rem?.isWithinReminderWindow
                                      ? colors.warning
                                      : colors.textSecondary,
                                    fontWeight: rem?.isWithinReminderWindow
                                      ? '700'
                                      : '400',
                                  },
                                ]}
                              >
                                Due: {act.dueDate}
                                {rem?.isWithinReminderWindow
                                  ? ` (${rem.shortLabel})`
                                  : ''}
                              </Text>
                            </View>

                            <TouchableOpacity
                              style={[
                                styles.actionBtn,
                                { backgroundColor: colors.primary },
                              ]}
                              onPress={() => onSelectActivity(act)}
                              activeOpacity={0.8}
                            >
                              <Feather
                                name="play"
                                size={12}
                                color="#FFFFFF"
                                style={{ marginRight: 4 }}
                              />
                              <Text style={styles.actionBtnText}>
                                Start Assessment
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {/* Section 2: Recent Verified Grades */}
                {gradedSubmissions.length > 0 ? (
                  <View style={styles.sectionContainer}>
                    <View style={styles.sectionHeader}>
                      <Feather
                        name="check-circle"
                        size={15}
                        color={colors.primary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.sectionTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Recent Verified Grades ({gradedSubmissions.length})
                      </Text>
                    </View>

                    {gradedSubmissions.map((sub) => (
                      <View
                        key={sub.id}
                        style={[
                          styles.card,
                          {
                            backgroundColor: colors.surfaceSubtle,
                            borderColor: colors.borderLight,
                          },
                        ]}
                      >
                        <View style={styles.cardHeader}>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[
                                styles.cardTitle,
                                { color: colors.textPrimary },
                              ]}
                            >
                              {sub.exercise}
                            </Text>
                            <Text
                              style={[
                                styles.cardSection,
                                { color: colors.textSecondary },
                              ]}
                            >
                              Submitted: {sub.submittedDate}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.gradeBadge,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(16, 185, 129, 0.15)'
                                  : '#ECFDF5',
                                borderColor: isDark
                                  ? 'rgba(16, 185, 129, 0.4)'
                                  : '#A7F3D0',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.gradeBadgeText,
                                {
                                  color: isDark ? '#34D399' : '#065F46',
                                },
                              ]}
                            >
                              {sub.finalGrade ?? sub.preliminaryScore}/100
                            </Text>
                          </View>
                        </View>

                        {sub.teacherFeedback ? (
                          <View
                            style={[
                              styles.feedbackBox,
                              {
                                backgroundColor: colors.surface,
                                borderColor: colors.borderLight,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.feedbackLabel,
                                { color: colors.textMuted },
                              ]}
                            >
                              Instructor Feedback:
                            </Text>
                            <Text
                              style={[
                                styles.feedbackText,
                                { color: colors.textPrimary },
                              ]}
                              numberOfLines={2}
                            >
                              {`"${sub.teacherFeedback}"`}
                            </Text>
                          </View>
                        ) : null}

                        <View style={styles.cardFooter}>
                          <Text
                            style={[
                              styles.dueText,
                              { color: colors.textSecondary },
                            ]}
                          >
                            Completed: {sub.completedRepsOrDuration}
                          </Text>

                          <TouchableOpacity
                            style={[
                              styles.outlineBtn,
                              {
                                borderColor: colors.primaryBorder,
                                backgroundColor: colors.primarySoft,
                              },
                            ]}
                            onPress={() => onNavigateTab('results')}
                            activeOpacity={0.8}
                          >
                            <Feather
                              name="bar-chart-2"
                              size={12}
                              color={colors.primary}
                              style={{ marginRight: 4 }}
                            />
                            <Text
                              style={[
                                styles.outlineBtnText,
                                { color: colors.primary },
                              ]}
                            >
                              View in Results
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}

                {/* Empty State */}
                {pendingActivities.length === 0 &&
                gradedSubmissions.length === 0 ? (
                  <View style={styles.emptyContainer}>
                    <View
                      style={[
                        styles.emptyIconWrap,
                        {
                          backgroundColor: colors.primarySoft,
                          borderColor: colors.primaryBorder,
                        },
                      ]}
                    >
                      <Feather
                        name="check-circle"
                        size={36}
                        color={colors.primary}
                      />
                    </View>
                    <Text
                      style={[
                        styles.emptyTitle,
                        { color: colors.textPrimary },
                      ]}
                    >
                      All caught up!
                    </Text>
                    <Text
                      style={[
                        styles.emptySubtitle,
                        { color: colors.textSecondary },
                      ]}
                    >
                      You have completed all assigned PE activities. Check back later for new course assignments.
                    </Text>
                  </View>
                ) : null}
              </>
            ) : isTeacher ? (
              /* TEACHER VIEW */
              <>
                {/* Section 1: Teacher Class Section Access Requests */}
                {teacherClassRequests.length > 0 ? (
                  <View style={styles.sectionContainer}>
                    <View style={styles.sectionHeader}>
                      <Feather
                        name="layers"
                        size={15}
                        color={colors.primary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.sectionTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Class Section Access Requests ({teacherClassRequests.length})
                      </Text>
                    </View>

                    {teacherClassRequests.map((req) => {
                      const isApproved = req.status === 'approved';
                      const isRejected = req.status === 'rejected';
                      return (
                        <View
                          key={`class-req-${req.id}`}
                          style={[
                            styles.card,
                            {
                              backgroundColor: isApproved
                                ? isDark
                                  ? 'rgba(16, 185, 129, 0.12)'
                                  : '#ECFDF5'
                                : isRejected
                                ? isDark
                                  ? 'rgba(239, 68, 68, 0.12)'
                                  : '#FEF2F2'
                                : isDark
                                ? 'rgba(217, 119, 6, 0.12)'
                                : '#FFFBEB',
                              borderColor: isApproved
                                ? isDark
                                  ? 'rgba(16, 185, 129, 0.4)'
                                  : '#A7F3D0'
                                : isRejected
                                ? isDark
                                  ? 'rgba(239, 68, 68, 0.4)'
                                  : '#FECACA'
                                : isDark
                                ? 'rgba(217, 119, 6, 0.4)'
                                : '#FCD34D',
                            },
                          ]}
                        >
                          <View style={styles.cardHeader}>
                            <View style={{ flex: 1 }}>
                              <Text
                                style={[
                                  styles.cardTitle,
                                  { color: colors.textPrimary },
                                ]}
                              >
                                {req.section}
                              </Text>
                              <Text
                                style={[
                                  styles.cardSection,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                {req.department || 'Class Section Permission'}
                              </Text>
                            </View>

                            <View
                              style={[
                                styles.gradeBadge,
                                {
                                  backgroundColor: isApproved
                                    ? isDark
                                      ? 'rgba(16, 185, 129, 0.22)'
                                      : '#D1FAE5'
                                    : isRejected
                                    ? isDark
                                      ? 'rgba(239, 68, 68, 0.22)'
                                      : '#FEE2E2'
                                    : isDark
                                    ? 'rgba(217, 119, 6, 0.22)'
                                    : '#FEF3C7',
                                  borderColor: isApproved
                                    ? isDark
                                      ? 'rgba(16, 185, 129, 0.5)'
                                      : '#34D399'
                                    : isRejected
                                    ? isDark
                                      ? 'rgba(239, 68, 68, 0.5)'
                                      : '#F87171'
                                    : isDark
                                    ? 'rgba(217, 119, 6, 0.5)'
                                    : '#F59E0B',
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.gradeBadgeText,
                                  {
                                    color: isApproved
                                      ? isDark
                                        ? '#34D399'
                                        : '#065F46'
                                      : isRejected
                                      ? isDark
                                        ? '#F87171'
                                        : '#991B1B'
                                      : isDark
                                      ? '#FBBF24'
                                      : '#B45309',
                                  },
                                ]}
                              >
                                {isApproved
                                  ? 'Approved'
                                  : isRejected
                                  ? 'Declined'
                                  : 'Pending'}
                              </Text>
                            </View>
                          </View>

                          <View
                            style={[
                              styles.feedbackBox,
                              {
                                backgroundColor: colors.surface,
                                borderColor: colors.borderLight,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.feedbackLabel,
                                {
                                  color: isApproved
                                    ? isDark
                                      ? '#34D399'
                                      : '#065F46'
                                    : isRejected
                                    ? isDark
                                      ? '#F87171'
                                      : '#991B1B'
                                    : isDark
                                    ? '#FBBF24'
                                    : '#B45309',
                                },
                              ]}
                            >
                              {isApproved
                                ? 'Admin Approval Granted'
                                : isRejected
                                ? 'Class Application Status'
                                : 'Awaiting Administrator Review'}
                            </Text>
                            <Text
                              style={[
                                styles.feedbackText,
                                {
                                  color: colors.textPrimary,
                                  fontStyle: 'normal',
                                },
                              ]}
                            >
                              {isApproved
                                ? `Your request to apply for "${req.section}" was approved by the Administrator. You now have full access to assign and publish PE activities to this class.`
                                : isRejected
                                ? `Your request to apply for "${req.section}" was declined by the Administrator. You can submit a new request from the Create Activity modal if needed.`
                                : `Your application for "${req.section}" has been sent to the Administrator and is currently pending approval.`}
                            </Text>
                          </View>

                          <View style={styles.cardFooter}>
                            <Text
                              style={[
                                styles.dueText,
                                { color: colors.textSecondary },
                              ]}
                            >
                              Updated:{' '}
                              {new Date(
                                req.reviewedAt || req.requestedAt
                              ).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </Text>

                            {isApproved && (
                              <TouchableOpacity
                                style={[
                                  styles.actionBtn,
                                  { backgroundColor: colors.primary },
                                ]}
                                onPress={() => {
                                  if (onOpenCreateActivity) {
                                    onOpenCreateActivity(req.section);
                                  } else {
                                    onNavigateTab('activities');
                                  }
                                }}
                                activeOpacity={0.8}
                              >
                                <Feather
                                  name="plus-circle"
                                  size={12}
                                  color="#FFFFFF"
                                  style={{ marginRight: 4 }}
                                />
                                <Text style={styles.actionBtnText}>
                                  Create Activity
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {/* Section 2: Submissions Awaiting Grading */}
                {pendingReviews.length > 0 ? (
                  <View style={styles.sectionContainer}>
                    <View style={styles.sectionHeader}>
                      <Feather
                        name="check-square"
                        size={15}
                        color={colors.primary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.sectionTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Submissions Awaiting Grading ({pendingReviews.length})
                      </Text>
                    </View>

                    {pendingReviews.map((sub) => (
                      <View
                        key={sub.id}
                        style={[
                          styles.card,
                          {
                            backgroundColor: colors.surfaceSubtle,
                            borderColor: colors.borderLight,
                          },
                        ]}
                      >
                        <View style={styles.cardHeader}>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[
                                styles.cardTitle,
                                { color: colors.textPrimary },
                              ]}
                            >
                              {sub.studentName}
                            </Text>
                            <Text
                              style={[
                                styles.cardSection,
                                { color: colors.textSecondary },
                              ]}
                            >
                              {sub.section} • {sub.exercise}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.gradeBadge,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(217, 119, 6, 0.15)'
                                  : '#FFFBEB',
                                borderColor: isDark
                                  ? 'rgba(217, 119, 6, 0.4)'
                                  : '#FCD34D',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.gradeBadgeText,
                                {
                                  color: isDark ? '#FBBF24' : '#B45309',
                                },
                              ]}
                            >
                              Prelim: {sub.preliminaryScore}/100
                            </Text>
                          </View>
                        </View>

                        <View style={styles.cardFooter}>
                          <Text
                            style={[
                              styles.dueText,
                              { color: colors.textSecondary },
                            ]}
                          >
                            Logged: {sub.completedRepsOrDuration}
                          </Text>

                          <TouchableOpacity
                            style={[
                              styles.actionBtn,
                              { backgroundColor: colors.primary },
                            ]}
                            onPress={() => {
                              if (onReviewSubmission) {
                                onReviewSubmission(sub);
                              } else {
                                onNavigateTab('submissions');
                              }
                            }}
                            activeOpacity={0.8}
                          >
                            <Feather
                              name="check"
                              size={12}
                              color="#FFFFFF"
                              style={{ marginRight: 4 }}
                            />
                            <Text style={styles.actionBtnText}>
                              Review Submission
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}

                {pendingReviews.length === 0 &&
                teacherClassRequests.length === 0 ? (
                  <View style={styles.emptyContainer}>
                    <View
                      style={[
                        styles.emptyIconWrap,
                        {
                          backgroundColor: colors.primarySoft,
                          borderColor: colors.primaryBorder,
                        },
                      ]}
                    >
                      <Feather
                        name="check-circle"
                        size={36}
                        color={colors.primary}
                      />
                    </View>
                    <Text
                      style={[
                        styles.emptyTitle,
                        { color: colors.textPrimary },
                      ]}
                    >
                      All caught up!
                    </Text>
                    <Text
                      style={[
                        styles.emptySubtitle,
                        { color: colors.textSecondary },
                      ]}
                    >
                      No student submissions or class access updates are currently awaiting your attention.
                    </Text>
                  </View>
                ) : null}
              </>
            ) : (
              /* ADMIN VIEW */
              <View style={styles.emptyContainer}>
                <View
                  style={[
                    styles.emptyIconWrap,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primaryBorder,
                    },
                  ]}
                >
                  <Feather
                    name="shield"
                    size={36}
                    color={colors.primary}
                  />
                </View>
                <Text
                  style={[
                    styles.emptyTitle,
                    { color: colors.textPrimary },
                  ]}
                >
                  Administrator Notifications
                </Text>
                <Text
                  style={[
                    styles.emptySubtitle,
                    { color: colors.textSecondary },
                  ]}
                >
                  All institutional systems and student approval workflows are running normally.
                </Text>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContainer: {
    maxHeight: '85%',
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingTop: SPACING.md,
    ...SHADOWS.modal,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
  },
  counterBadge: {
    marginLeft: 8,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: RADIUS.full,
  },
  counterBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.sm,
  },
  body: {
    paddingHorizontal: SPACING.lg,
  },
  bodyContent: {
    paddingVertical: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  sectionContainer: {
    marginBottom: SPACING.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.xs,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  cardSection: {
    fontSize: 12,
    marginTop: 2,
  },
  targetBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  targetBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  gradeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  gradeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  feedbackBox: {
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    marginVertical: SPACING.xs,
  },
  feedbackLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  feedbackText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.xs,
  },
  dueRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dueText: {
    fontSize: 12,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  outlineBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
  },
  emptyIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: SPACING.xs,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
