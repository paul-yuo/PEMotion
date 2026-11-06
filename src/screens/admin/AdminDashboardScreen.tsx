import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, GREEN_PALETTE } from '../../constants/theme';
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
  onNavigateTab: (tab: 'dashboard' | 'approvals' | 'faculty' | 'classes' | 'profile') => void;
}

export const AdminDashboardScreen: React.FC<AdminDashboardScreenProps> = ({
  adminProfile,
  pendingApprovalsCount,
  totalStudentsCount,
  totalFacultyCount,
  totalClassesCount,
  totalSubmissionsCount,
  onNavigateTab,
}) => {
  const { colors } = useTheme();

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* Header Banner */}
      <View
        style={[
          styles.headerCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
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
            <Feather name="shield" size={12} color={colors.primary} style={{ marginRight: 4 }} />
            <Text style={[styles.adminBadgeText, { color: colors.primary }]}>Campus Administrator</Text>
          </View>
          <TouchableOpacity onPress={() => onNavigateTab('profile')} activeOpacity={0.8}>
            <UserAvatar size={36} uri={adminProfile.avatarUrl} initials={adminProfile.initials} />
          </TouchableOpacity>
        </View>

        <Text style={[styles.welcomeText, { color: colors.textPrimary }]}>Welcome, {adminProfile.name}</Text>
        <Text style={[styles.deptText, { color: colors.textSecondary }]}>{adminProfile.department}</Text>
      </View>

      {/* Actionable Approvals Alert Banner */}
      {pendingApprovalsCount > 0 ? (
        <TouchableOpacity
          style={styles.pendingAlert}
          onPress={() => onNavigateTab('approvals')}
          activeOpacity={0.8}
        >
          <View style={styles.pendingAlertLeft}>
            <View style={styles.pendingAlertIcon}>
              <Feather name="user-check" size={20} color="#D97706" />
            </View>
            <View>
              <Text style={styles.pendingAlertTitle}>
                {pendingApprovalsCount} Registration{pendingApprovalsCount > 1 ? 's' : ''} Pending
              </Text>
              <Text style={styles.pendingAlertSub}>
                New student or faculty accounts await verification
              </Text>
            </View>
          </View>
          <Feather name="chevron-right" size={20} color="#D97706" />
        </TouchableOpacity>
      ) : null}

      {/* System Metrics Grid */}
      <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Institutional System Metrics</Text>
      <View style={styles.metricsGrid}>
        <View
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
        >
          <View style={[styles.metricIconWrap, { backgroundColor: '#ECFDF5' }]}>
            <Feather name="users" size={20} color="#059669" />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>{totalStudentsCount}</Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Students Enrolled</Text>
        </View>

        <View
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
        >
          <View style={[styles.metricIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Feather name="award" size={20} color="#2563EB" />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>{totalFacultyCount}</Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>PE Faculty Members</Text>
        </View>

        <View
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
        >
          <View style={[styles.metricIconWrap, { backgroundColor: '#F5F3FF' }]}>
            <Feather name="book-open" size={20} color="#7C3AED" />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>{totalClassesCount}</Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Active Class Sections</Text>
        </View>

        <View
          style={[
            styles.metricCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderLight,
            },
          ]}
        >
          <View style={[styles.metricIconWrap, { backgroundColor: '#FFFBEB' }]}>
            <Feather name="check-circle" size={20} color="#D97706" />
          </View>
          <Text style={[styles.metricNumber, { color: colors.textPrimary }]}>{totalSubmissionsCount}</Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Total Submissions</Text>
        </View>
      </View>

      {/* Quick Administrative Portals */}
      <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Administrative Portals</Text>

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
          <View style={[styles.actionIconWrap, { backgroundColor: colors.primarySoft }]}>
            <Feather name="user-check" size={20} color={colors.primary} />
          </View>
          <View>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]}>Account Approvals</Text>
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
          <View style={[styles.actionIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Feather name="shield" size={20} color="#2563EB" />
          </View>
          <View>
            <Text style={styles.actionTitle}>Faculty Management</Text>
            <Text style={styles.actionDesc}>
              Pre-authorize instructor emails and oversee faculty rosters
            </Text>
          </View>
        </View>
        <Feather name="chevron-right" size={20} color={COLORS.textSecondary} />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.actionCard}
        onPress={() => onNavigateTab('classes')}
        activeOpacity={0.7}
      >
        <View style={styles.actionCardLeft}>
          <View style={[styles.actionIconWrap, { backgroundColor: '#F5F3FF' }]}>
            <Feather name="grid" size={20} color="#7C3AED" />
          </View>
          <View>
            <Text style={styles.actionTitle}>Class Sections Management</Text>
            <Text style={styles.actionDesc}>
              Create and manage academic course sections for instructors
            </Text>
          </View>
        </View>
        <Feather name="chevron-right" size={20} color={COLORS.textSecondary} />
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  headerCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    backgroundColor: GREEN_PALETTE[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: GREEN_PALETTE[200],
  },
  adminBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  campusText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  welcomeText: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  deptText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  pendingAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    ...SHADOWS.card,
  },
  pendingAlertLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  pendingAlertIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.sm,
  },
  pendingAlertTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#92400E',
  },
  pendingAlertSub: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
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
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.card,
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
    color: COLORS.textPrimary,
  },
  metricLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.card,
  },
  actionCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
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
    color: COLORS.textPrimary,
  },
  actionDesc: {
    fontSize: 12,
    color: COLORS.textSecondary,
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
