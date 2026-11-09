import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { AdminProfile } from '../../types';
import { UserAvatar } from '../../components/common/UserAvatar';

interface AdminDashboardScreenProps {
  adminProfile: AdminProfile;
  pendingApprovalsCount: number;
  totalStudentsCount: number;
  totalFacultyCount: number;
  totalClassesCount: number;
  totalSubmissionsCount: number;
  completionRatePercent?: number;
  onNavigateTab: (tab: 'dashboard' | 'approvals' | 'faculty' | 'classes' | 'profile') => void;
}

export const AdminDashboardScreen: React.FC<AdminDashboardScreenProps> = ({
  adminProfile,
  pendingApprovalsCount,
  totalStudentsCount,
  totalFacultyCount,
  totalClassesCount,
  totalSubmissionsCount,
  completionRatePercent = 88,
  onNavigateTab,
}) => {
  const { colors, isDark } = useTheme();

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Header Banner */}
      <View
        style={[
          styles.headerCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
          },
        ]}
      >
        <View style={styles.badgeRow}>
          <View
            style={[
              styles.adminBadge,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.primaryBorder,
              },
            ]}
          >
            <Feather name="shield" size={12} color={colors.primary} style={{ marginRight: 5 }} />
            <Text style={[styles.adminBadgeText, { color: colors.primary }]}>
              CvSU-CCAT Physical Education Administration
            </Text>
          </View>
          <TouchableOpacity onPress={() => onNavigateTab('profile')} activeOpacity={0.8}>
            <UserAvatar size={40} uri={adminProfile.avatarUrl} initials={adminProfile.initials} />
          </TouchableOpacity>
        </View>

        <Text style={[styles.welcomeText, { color: colors.textPrimary }]}>
          Welcome, {adminProfile.name}
        </Text>
        <View style={styles.adminMetaRow}>
          <View
            style={[
              styles.idBadge,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.idBadgeText, { color: colors.primary }]}>
              {adminProfile.adminId || 'ADM-2026-001'}
            </Text>
          </View>
          <Text style={[styles.deptText, { color: colors.textSecondary }]}>
            {adminProfile.department} • {adminProfile.campus || 'CvSU-CCAT Campus'}
          </Text>
        </View>
      </View>

      {/* Actionable Approvals Alert Banner */}
      {pendingApprovalsCount > 0 ? (
        <TouchableOpacity
          style={[
            styles.pendingAlert,
            {
              backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : '#FFFBEB',
              borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FCD34D',
            },
          ]}
          onPress={() => onNavigateTab('approvals')}
          activeOpacity={0.8}
        >
          <View style={styles.pendingAlertLeft}>
            <View
              style={[
                styles.pendingAlertIcon,
                {
                  backgroundColor: isDark ? 'rgba(245, 158, 11, 0.25)' : '#FEF3C7',
                },
              ]}
            >
              <Feather name="user-check" size={20} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.pendingAlertTitle,
                  { color: isDark ? '#FBBF24' : '#92400E' },
                ]}
              >
                {pendingApprovalsCount} Registration{pendingApprovalsCount > 1 ? 's' : ''} Pending
              </Text>
              <Text
                style={[
                  styles.pendingAlertSub,
                  { color: isDark ? '#F59E0B' : '#B45309' },
                ]}
              >
                New student accounts require administrator verification
              </Text>
            </View>
          </View>
          <Feather name="chevron-right" size={20} color={isDark ? '#FBBF24' : '#D97706'} />
        </TouchableOpacity>
      ) : null}

      {/* Institutional System Metrics Grid */}
      <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>
        Institutional System Metrics
      </Text>
      <View style={styles.metricsGrid}>
        {/* Metric 1: Students Enrolled -> Classes Roster */}
        <TouchableOpacity
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
          onPress={() => onNavigateTab('classes')}
          activeOpacity={0.75}
        >
          <View style={styles.metricCardTopRow}>
            <View
              style={[
                styles.metricIconWrap,
                { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5' },
              ]}
            >
              <Feather name="users" size={18} color="#059669" />
            </View>
            <Feather name="arrow-up-right" size={14} color={colors.textMuted} />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>
            {totalStudentsCount}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Students Enrolled
          </Text>
        </TouchableOpacity>

        {/* Metric 2: Faculty Instructors -> Faculty Module */}
        <TouchableOpacity
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
          onPress={() => onNavigateTab('faculty')}
          activeOpacity={0.75}
        >
          <View style={styles.metricCardTopRow}>
            <View
              style={[
                styles.metricIconWrap,
                { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.15)' : '#EFF6FF' },
              ]}
            >
              <Feather name="award" size={18} color="#2563EB" />
            </View>
            <Feather name="arrow-up-right" size={14} color={colors.textMuted} />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>
            {totalFacultyCount}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Active Faculty
          </Text>
        </TouchableOpacity>

        {/* Metric 3: Academic Classes -> Classes Module */}
        <TouchableOpacity
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
          onPress={() => onNavigateTab('classes')}
          activeOpacity={0.75}
        >
          <View style={styles.metricCardTopRow}>
            <View
              style={[
                styles.metricIconWrap,
                { backgroundColor: isDark ? 'rgba(124, 58, 237, 0.15)' : '#F5F3FF' },
              ]}
            >
              <Feather name="book-open" size={18} color="#7C3AED" />
            </View>
            <Feather name="arrow-up-right" size={14} color={colors.textMuted} />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>
            {totalClassesCount}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Academic Classes
          </Text>
        </TouchableOpacity>

        {/* Metric 4: Pending Approvals -> Approvals Module */}
        <TouchableOpacity
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
          onPress={() => onNavigateTab('approvals')}
          activeOpacity={0.75}
        >
          <View style={styles.metricCardTopRow}>
            <View
              style={[
                styles.metricIconWrap,
                { backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : '#FFFBEB' },
              ]}
            >
              <Feather name="user-check" size={18} color="#D97706" />
            </View>
            <Feather name="arrow-up-right" size={14} color={colors.textMuted} />
          </View>
          <Text
            style={[
              styles.metricNumber,
              { color: pendingApprovalsCount > 0 ? '#D97706' : colors.textPrimary },
            ]}
          >
            {pendingApprovalsCount}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Pending Approvals
          </Text>
        </TouchableOpacity>

        {/* Metric 5: Total Submissions */}
        <View
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
        >
          <View
            style={[
              styles.metricIconWrap,
              { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5' },
            ]}
          >
            <Feather name="check-circle" size={18} color={colors.primary} />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>
            {totalSubmissionsCount}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Submissions Logged
          </Text>
        </View>

        {/* Metric 6: Completion Rate */}
        <View
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
        >
          <View
            style={[
              styles.metricIconWrap,
              { backgroundColor: isDark ? 'rgba(14, 165, 233, 0.15)' : '#F0F9FF' },
            ]}
          >
            <Feather name="trending-up" size={18} color="#0284C7" />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>
            {completionRatePercent}%
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Completion Rate
          </Text>
        </View>
      </View>

      {/* Quick Administrative Portals */}
      <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>
        Administrative Portals
      </Text>

      {/* Portal 1: Approvals */}
      <TouchableOpacity
        style={[
          styles.actionCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
          },
        ]}
        onPress={() => onNavigateTab('approvals')}
        activeOpacity={0.7}
      >
        <View style={styles.actionCardLeft}>
          <View
            style={[
              styles.actionIconWrap,
              {
                backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : '#FFFBEB',
              },
            ]}
          >
            <Feather name="user-check" size={20} color="#D97706" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
              Account Approvals
            </Text>
            <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
              Review pending registrations and authorize campus access
            </Text>
          </View>
        </View>
        {pendingApprovalsCount > 0 ? (
          <View style={styles.counterBadge}>
            <Text style={styles.counterBadgeText}>{pendingApprovalsCount}</Text>
          </View>
        ) : (
          <Feather name="chevron-right" size={20} color={colors.textSecondary} />
        )}
      </TouchableOpacity>

      {/* Portal 2: Faculty Management */}
      <TouchableOpacity
        style={[
          styles.actionCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
          },
        ]}
        onPress={() => onNavigateTab('faculty')}
        activeOpacity={0.7}
      >
        <View style={styles.actionCardLeft}>
          <View
            style={[
              styles.actionIconWrap,
              {
                backgroundColor: isDark ? 'rgba(37, 99, 235, 0.15)' : '#EFF6FF',
              },
            ]}
          >
            <Feather name="shield" size={20} color="#2563EB" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
              Faculty Management
            </Text>
            <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
              Pre-authorize instructor emails and oversee faculty rosters
            </Text>
          </View>
        </View>
        <Feather name="chevron-right" size={20} color={colors.textSecondary} />
      </TouchableOpacity>

      {/* Portal 3: Class Sections */}
      <TouchableOpacity
        style={[
          styles.actionCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
          },
        ]}
        onPress={() => onNavigateTab('classes')}
        activeOpacity={0.7}
      >
        <View style={styles.actionCardLeft}>
          <View
            style={[
              styles.actionIconWrap,
              {
                backgroundColor: isDark ? 'rgba(124, 58, 237, 0.15)' : '#F5F3FF',
              },
            ]}
          >
            <Feather name="grid" size={20} color="#7C3AED" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
              Class Sections Management
            </Text>
            <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
              Create and manage academic course sections for instructors
            </Text>
          </View>
        </View>
        <Feather name="chevron-right" size={20} color={colors.textSecondary} />
      </TouchableOpacity>

      {/* Portal 4: Profile & Settings */}
      <TouchableOpacity
        style={[
          styles.actionCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
          },
        ]}
        onPress={() => onNavigateTab('profile')}
        activeOpacity={0.7}
      >
        <View style={styles.actionCardLeft}>
          <View
            style={[
              styles.actionIconWrap,
              {
                backgroundColor: colors.primarySoft,
              },
            ]}
          >
            <Feather name="settings" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>
              Administrator Profile & Settings
            </Text>
            <Text style={[styles.actionDesc, { color: colors.textSecondary }]}>
              View institution credentials, security status, and theme appearance
            </Text>
          </View>
        </View>
        <Feather name="chevron-right" size={20} color={colors.textSecondary} />
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  headerCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    flexShrink: 1,
    marginRight: SPACING.xs,
  },
  adminBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  welcomeText: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 6,
  },
  adminMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  idBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  idBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  deptText: {
    fontSize: 12,
    fontWeight: '500',
  },
  pendingAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    ...SHADOWS.card,
  },
  pendingAlertLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: SPACING.sm,
  },
  pendingAlertIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.sm,
  },
  pendingAlertTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  pendingAlertSub: {
    fontSize: 12,
    marginTop: 2,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: SPACING.sm,
    marginTop: SPACING.xs,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  metricCard: {
    flex: 1,
    minWidth: '45%',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  metricCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  metricIconWrap: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  metricNumber: {
    fontSize: 22,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 12,
    marginTop: 2,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  actionCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: SPACING.sm,
  },
  actionIconWrap: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.sm,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  actionDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  counterBadge: {
    backgroundColor: '#D97706',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  counterBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
