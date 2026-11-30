import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Activity, StudentProfile } from '../../types';
import {
  evaluateDeadlineReminder,
  getStudentDeadlineReminders,
} from '../../utils/deadlineReminder';
import { Header } from '../../components/common/Header';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { PressableScale } from '../../components/common/ScreenTransition';

interface StudentDashboardScreenProps {
  profile: StudentProfile;
  activities: Activity[];
  loading?: boolean;
  errorMessage?: string | null;
  isOfflineCached?: boolean;
  pendingSyncCount?: number;
  notificationCount?: number;
  onRefresh?: () => void;
  onSelectActivity: (activity: Activity) => void;
  onNavigateTab: (tabKey: string, initialFilter?: string) => void;
  onOpenNotifications: () => void;
}

export const StudentDashboardScreen: React.FC<StudentDashboardScreenProps> = ({
  profile,
  activities,
  loading = false,
  errorMessage = null,
  isOfflineCached = false,
  pendingSyncCount = 0,
  notificationCount,
  onRefresh,
  onSelectActivity,
  onNavigateTab,
  onOpenNotifications,
}) => {
  const { colors, isDark } = useTheme();
  const assignedCount = activities.length;
  const completedCount = activities.filter(
    (a) => a.isCompletedByStudent || a.status === 'Completed'
  ).length;
  const pendingCount = activities.filter(
    (a) => !a.isCompletedByStudent && a.status !== 'Closed'
  ).length;
  const closedUncompletedCount = activities.filter(
    (a) => !a.isCompletedByStudent && a.status === 'Closed'
  ).length;
  const deadlineReminders = getStudentDeadlineReminders(activities);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Header */}
      <Header
        initials={profile.initials}
        avatarUrl={profile.avatarUrl}
        subtitle={`Student • ${profile.section.split(' - ')[0]}`}
        title={`Hi, ${profile.name.split(' ')[0]}!`}
        notificationCount={
          notificationCount !== undefined ? notificationCount : pendingCount
        }
        onPressNotification={onOpenNotifications}
        onPressAvatar={() => onNavigateTab('profile')}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={loading}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          ) : undefined
        }
      >
        {/* Sync Error / Offline Cache Banner */}
        {errorMessage ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.errorLight,
                borderColor: colors.errorBorder,
              },
            ]}
          >
            <Feather
              name="wifi-off"
              size={16}
              color={colors.error}
              style={{ marginRight: SPACING.sm }}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.errorBannerTitle, { color: colors.error }]}>
                {isOfflineCached ? 'Offline Mode (Cached Data)' : 'Sync Error'}
              </Text>
              <Text style={[styles.errorBannerText, { color: colors.textSecondary }]}>
                {errorMessage}
              </Text>
            </View>
            {onRefresh ? (
              <TouchableOpacity
                style={[
                  styles.retryChip,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.errorBorder,
                  },
                ]}
                onPress={onRefresh}
                disabled={loading}
              >
                <Text style={[styles.retryChipText, { color: colors.error }]}>
                  {loading ? '...' : 'Retry'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* 2-3 Days Before Deadline Student Reminder Banner */}
        {deadlineReminders.length > 0 ? (
          <PressableScale
            scaleTo={0.985}
            style={[
              styles.errorBanner,
              {
                backgroundColor: isDark
                  ? 'rgba(217, 119, 6, 0.14)'
                  : '#FFFBEB',
                borderColor: isDark
                  ? 'rgba(217, 119, 6, 0.45)'
                  : '#FCD34D',
              },
            ]}
            onPress={() => onSelectActivity(deadlineReminders[0].activity)}
          >
            <Feather
              name="bell"
              size={18}
              color={isDark ? '#FBBF24' : '#B45309'}
              style={{ marginRight: SPACING.sm }}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.errorBannerTitle,
                  { color: isDark ? '#FBBF24' : '#B45309' },
                ]}
              >
                {deadlineReminders.length === 1
                  ? `Deadline Reminder (${deadlineReminders[0].shortLabel})`
                  : `${deadlineReminders.length} Activities Due Within 2–3 Days`}
              </Text>
              <Text
                style={[
                  styles.errorBannerText,
                  { color: colors.textPrimary, fontWeight: '500' },
                ]}
              >
                {deadlineReminders[0].reminderMessage}
              </Text>
            </View>
            <View
              style={[
                styles.retryChip,
                {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary,
                },
              ]}
            >
              <Text style={[styles.retryChipText, { color: '#FFFFFF' }]}>
                Start
              </Text>
            </View>
          </PressableScale>
        ) : null}

        {/* Your Progress Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Your progress</Text>
          {onRefresh ? (
            <TouchableOpacity
              style={[
                styles.refreshBtn,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primaryBorder,
                },
              ]}
              onPress={onRefresh}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <>
                  <Feather name="refresh-cw" size={12} color={colors.primary} />
                  <Text style={[styles.refreshBtnText, { color: colors.primary }]}>Refresh</Text>
                </>
              )}
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={[styles.progressRow, closedUncompletedCount > 0 ? { marginBottom: SPACING.xs } : undefined]}>
          <PressableScale
            scaleTo={0.985}
            onPress={() => onNavigateTab('activities', 'All')}
            style={[
              styles.progressCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.progressNumber, { color: colors.textPrimary }]}>{assignedCount}</Text>
            <Text style={[styles.progressLabel, { color: colors.textSecondary }]}>Assigned</Text>
          </PressableScale>
          <PressableScale
            scaleTo={0.985}
            onPress={() => onNavigateTab('results')}
            style={[
              styles.progressCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.progressNumber, { color: colors.textPrimary }]}>{completedCount}</Text>
            <Text style={[styles.progressLabel, { color: colors.textSecondary }]}>Completed</Text>
          </PressableScale>
          <PressableScale
            scaleTo={0.985}
            onPress={() => onNavigateTab('activities', 'Pending')}
            style={[
              styles.progressCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.progressNumber, { color: colors.textPrimary }]}>{pendingCount}</Text>
            <Text style={[styles.progressLabel, { color: colors.textSecondary }]}>Pending</Text>
          </PressableScale>
        </View>
        {closedUncompletedCount > 0 ? (
          <TouchableOpacity
            onPress={() => onNavigateTab('activities', 'Closed')}
            activeOpacity={0.7}
            style={{ marginBottom: SPACING.md, alignSelf: 'flex-end' }}
          >
            <Text style={{ fontSize: 11, color: colors.textMuted, fontWeight: '600' }}>
              Includes {closedUncompletedCount} closed {closedUncompletedCount === 1 ? 'activity' : 'activities'} (tap to view)
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* Your Activities Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Your activities</Text>
          <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
            {profile.section.split(' - ')[1] || 'PE 1'} • Active
          </Text>
        </View>

        {activities.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Feather name="inbox" size={28} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No assigned activities yet</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Activities created by your instructor for {profile.section} will appear here automatically.
            </Text>
          </Card>
        ) : (
          activities.map((activity) => {
            const rem = evaluateDeadlineReminder(activity);
            return (
              <Card
                key={activity.id}
                style={styles.activityCard}
                onPress={() => onSelectActivity(activity)}
              >
                <View style={styles.activityMain}>
                  <View style={styles.activityLeft}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.activityTitle, { color: colors.textPrimary }]}>{activity.title}</Text>
                      <Badge status={activity.isCompletedByStudent ? 'Completed' : activity.status} />
                    </View>
                    <Text style={[styles.activityMeta, { color: colors.textSecondary }]}>
                      {activity.targetDescription}
                    </Text>
                    <Text
                      style={[
                        styles.activityDueDate,
                        {
                          color: rem?.isWithinReminderWindow
                            ? isDark
                              ? '#FBBF24'
                              : '#B45309'
                            : colors.textMuted,
                          fontWeight: rem?.isWithinReminderWindow ? '700' : '400',
                        },
                      ]}
                    >
                      Due {activity.dueDate}
                      {rem?.isWithinReminderWindow ? ` • ${rem.shortLabel}` : ''}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.viewButton,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceSubtle,
                      },
                    ]}
                    onPress={() => onSelectActivity(activity)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.viewButtonText, { color: colors.primary }]}>View</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            );
          })
        )}

        {/* Cloud & Offline Outbox Status Banner */}
        <View style={[styles.offlineBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Feather
            name={pendingSyncCount > 0 ? 'upload-cloud' : 'cloud'}
            size={18}
            color={pendingSyncCount > 0 ? colors.warning : colors.primary}
            style={{ marginRight: SPACING.md }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.offlineTitle, { color: colors.textPrimary }]}>
              {pendingSyncCount > 0
                ? `${pendingSyncCount} Assessment(s) Queued for Cloud Sync`
                : 'Supabase Cloud Sync Active'}
            </Text>
            <Text style={[styles.offlineSubtitle, { color: colors.textSecondary }]}>
              {pendingSyncCount > 0
                ? 'Queued assessments will upload automatically when connectivity is restored.'
                : 'Exercise assessments and pose metrics are backed up to Supabase with offline outbox protection.'}
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: SPACING.lg,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.errorLight,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.error,
  },
  errorBannerText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  retryChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    marginLeft: SPACING.sm,
  },
  retryChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.error,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    marginBottom: SPACING.sm,
  },
  refreshBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginLeft: 4,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  progressCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    marginHorizontal: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  progressNumber: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  progressLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  emptyCard: {
    padding: SPACING.lg,
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 8,
  },
  emptySubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  activityCard: {
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  activityMain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activityLeft: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  activityTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginRight: 8,
  },
  activityMeta: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  activityDueDate: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  viewButton: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
  },
  viewButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginTop: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  offlineTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  offlineSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
});
