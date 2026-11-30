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
import { Activity, Submission, TeacherProfile } from '../../types';
import { Header } from '../../components/common/Header';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { PressableScale } from '../../components/common/ScreenTransition';

interface TeacherDashboardScreenProps {
  profile: TeacherProfile;
  activities: Activity[];
  submissions: Submission[];
  approvedClassCount?: number;
  loading?: boolean;
  errorMessage?: string | null;
  isOfflineCached?: boolean;
  onRefresh?: () => void;
  onCreateActivityPress: () => void;
  onSelectActivity?: (activity: Activity) => void;
  onReviewSubmission: (submission: Submission) => void;
  onNavigateTab: (tabKey: string) => void;
  onOpenNotifications: () => void;
  notificationCount?: number;
}

export const TeacherDashboardScreen: React.FC<TeacherDashboardScreenProps> = ({
  profile,
  activities,
  submissions,
  approvedClassCount,
  loading = false,
  errorMessage = null,
  isOfflineCached = false,
  notificationCount,
  onRefresh,
  onCreateActivityPress,
  onSelectActivity,
  onReviewSubmission,
  onNavigateTab,
  onOpenNotifications,
}) => {
  const { colors } = useTheme();
  const pendingSubmissions = submissions.filter(
    (s) => s.status === 'Pending Review'
  );
  const classCount =
    approvedClassCount !== undefined
      ? approvedClassCount
      : new Set(activities.map((a) => a.section).filter(Boolean)).size;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Header */}
      <Header
        initials={profile.initials}
        avatarUrl={profile.avatarUrl}
        subtitle={`Teacher • ${profile.department}`}
        title={`Hi, ${profile.name}!`}
        notificationCount={
          notificationCount !== undefined
            ? notificationCount
            : pendingSubmissions.length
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
        {/* Error / Offline Cache Banner */}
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

        {/* Overview Row */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Overview</Text>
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
          ) : (
            <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>This week</Text>
          )}
        </View>

        <View style={styles.overviewRow}>
          <PressableScale
            scaleTo={0.985}
            onPress={() => onNavigateTab('activities')}
            style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.overviewNumber, { color: colors.textPrimary }]}>{activities.length}</Text>
            <Text style={[styles.overviewLabel, { color: colors.textSecondary }]}>Activities</Text>
          </PressableScale>
          <PressableScale
            scaleTo={0.985}
            onPress={() => onNavigateTab('submissions')}
            style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.overviewNumber, { color: colors.textPrimary }]}>{pendingSubmissions.length}</Text>
            <Text style={[styles.overviewLabel, { color: colors.textSecondary }]}>Reviews</Text>
          </PressableScale>
          <PressableScale
            scaleTo={0.985}
            onPress={() => onNavigateTab('activities')}
            style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[styles.overviewNumber, { color: colors.textPrimary }]}>
              {classCount}
            </Text>
            <Text style={[styles.overviewLabel, { color: colors.textSecondary }]}>Classes</Text>
          </PressableScale>
        </View>

        {/* Create Activity Button */}
        <Button
          title="+ Create Activity"
          onPress={onCreateActivityPress}
          variant="primary"
          style={styles.createButton}
        />

        {/* Recent Activities */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Recent activities</Text>
          <TouchableOpacity onPress={() => onNavigateTab('activities')}>
            <Text style={[styles.viewAllText, { color: colors.primary }]}>View all [{activities.length}]</Text>
          </TouchableOpacity>
        </View>

        {activities.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No activities created yet</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Tap &quot;+ Create Activity&quot; above to assign an exercise assessment to your class.
            </Text>
          </Card>
        ) : (
          activities.slice(0, 2).map((activity) => (
            <Card
              key={activity.id}
              style={styles.activityCard}
              onPress={() =>
                onSelectActivity
                  ? onSelectActivity(activity)
                  : onNavigateTab('activities')
              }
            >
              <View style={styles.activityTop}>
                <View>
                  <Text style={[styles.activityTitle, { color: colors.textPrimary }]}>{activity.title}</Text>
                  <Text style={[styles.activityDate, { color: colors.textMuted }]}>Due {activity.dueDate}</Text>
                </View>
                <View style={styles.rightMeta}>
                  <Text style={[styles.sectionTag, { color: colors.textSecondary }]}>{activity.section}</Text>
                  <Text style={[styles.progressCounter, { color: colors.textPrimary }]}>
                    {activity.submittedCount || 0}/{activity.totalStudents || 30}{' '}
                    submitted
                  </Text>
                </View>
              </View>
            </Card>
          ))
        )}

        {/* Pending Student Reviews */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Pending student reviews</Text>
          <TouchableOpacity onPress={() => onNavigateTab('submissions')}>
            <Text style={[styles.viewAllText, { color: colors.primary }]}>
              View all [{pendingSubmissions.length}]
            </Text>
          </TouchableOpacity>
        </View>

        {pendingSubmissions.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>All caught up!</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              No pending student exercise submissions require grading right now.
            </Text>
          </Card>
        ) : (
          pendingSubmissions.slice(0, 3).map((sub) => (
            <PressableScale
              key={sub.id}
              scaleTo={0.985}
              style={[styles.reviewItem, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => onReviewSubmission(sub)}
            >
              <View style={styles.reviewLeft}>
                <View style={[styles.studentAvatar, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                  <Text style={[styles.avatarInitials, { color: colors.primary }]}>
                    {sub.studentInitials}
                  </Text>
                </View>
                <View>
                  <Text style={[styles.studentName, { color: colors.textPrimary }]}>{sub.studentName}</Text>
                  <Text style={[styles.submissionDetail, { color: colors.textSecondary }]}>
                    {sub.exercise} • {sub.section.split(' - ')[0]}
                  </Text>
                </View>
              </View>
              <View style={styles.reviewAction}>
                <Text style={[styles.reviewText, { color: colors.textSecondary }]}>Review</Text>
                <Feather name="chevron-right" size={16} color={colors.textSecondary} />
              </View>
            </PressableScale>
          ))
        )}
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
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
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
  },
  refreshBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginLeft: 4,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  overviewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  overviewCard: {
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
  overviewNumber: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  overviewLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  createButton: {
    width: '100%',
    marginBottom: SPACING.xl,
  },
  emptyCard: {
    padding: SPACING.md,
    marginBottom: SPACING.md,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  emptySubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  activityCard: {
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  activityTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activityTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  activityDate: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  rightMeta: {
    alignItems: 'flex-end',
  },
  sectionTag: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  progressCounter: {
    fontSize: 12,
    color: COLORS.textPrimary,
    fontWeight: '700',
    marginTop: 2,
  },
  reviewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  reviewLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  studentAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  avatarInitials: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  studentName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  submissionDetail: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  reviewAction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  reviewText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginRight: 4,
  },
});
