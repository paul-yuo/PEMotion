import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, GREEN_PALETTE } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { ApprovalStatus, UserProfileRecord } from '../../types';

interface AdminApprovalsScreenProps {
  profiles: UserProfileRecord[];
  loading?: boolean;
  onRefresh?: () => void;
  onUpdateApproval: (profileId: string, status: ApprovalStatus) => Promise<void>;
}

export const AdminApprovalsScreen: React.FC<AdminApprovalsScreenProps> = ({
  profiles,
  loading = false,
  onRefresh,
  onUpdateApproval,
}) => {
  const { colors } = useTheme();
  const [selectedTab, setSelectedTab] = useState<ApprovalStatus>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const pendingCount = profiles.filter((p) => p.approvalStatus === 'pending').length;
  const approvedCount = profiles.filter((p) => p.approvalStatus === 'approved').length;
  const rejectedCount = profiles.filter((p) => p.approvalStatus === 'rejected').length;

  const filteredProfiles = profiles
    .filter((p) => {
      const matchesTab = (p.approvalStatus || 'pending') === selectedTab;
      if (!matchesTab) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.studentNumber && p.studentNumber.toLowerCase().includes(q)) ||
        (p.instructorId && p.instructorId.toLowerCase().includes(q)) ||
        (p.section && p.section.toLowerCase().includes(q))
      );
    });

  const handleAction = async (profile: UserProfileRecord, status: ApprovalStatus) => {
    const actionLabel = status === 'approved' ? 'Approve' : 'Reject';
    Alert.alert(
      `${actionLabel} Account`,
      `Are you sure you want to mark ${profile.fullName} as ${status}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: actionLabel,
          style: status === 'rejected' ? 'destructive' : 'default',
          onPress: async () => {
            setProcessingId(profile.id);
            try {
              await onUpdateApproval(profile.id, status);
            } catch (err) {
              Alert.alert(
                'Approval Update Failed',
                err instanceof Error ? err.message : 'Could not update status.'
              );
            } finally {
              setProcessingId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Search Header */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.borderLight }]}>
        <View style={[styles.searchBar, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Feather name="search" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            placeholder="Search by name, email, ID number, section..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Feather name="x" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Tab Selector */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[
              styles.tabBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderLight },
              selectedTab === 'pending' && [styles.tabBtnActive, { backgroundColor: colors.primary, borderColor: colors.primary }],
            ]}
            onPress={() => setSelectedTab('pending')}
          >
            <Text style={[styles.tabBtnText, { color: colors.textSecondary }, selectedTab === 'pending' && styles.tabBtnTextActive]}>
              Pending ({pendingCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderLight },
              selectedTab === 'approved' && [styles.tabBtnActive, { backgroundColor: colors.primary, borderColor: colors.primary }],
            ]}
            onPress={() => setSelectedTab('approved')}
          >
            <Text style={[styles.tabBtnText, { color: colors.textSecondary }, selectedTab === 'approved' && styles.tabBtnTextActive]}>
              Approved ({approvedCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderLight },
              selectedTab === 'rejected' && [styles.tabBtnActive, { backgroundColor: colors.primary, borderColor: colors.primary }],
            ]}
            onPress={() => setSelectedTab('rejected')}
          >
            <Text style={[styles.tabBtnText, { color: colors.textSecondary }, selectedTab === 'rejected' && styles.tabBtnTextActive]}>
              Rejected ({rejectedCount})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Profiles List */}
      <ScrollView
        contentContainerStyle={styles.scrollList}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.emptyContainer}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.emptyText}>Loading campus account records...</Text>
          </View>
        ) : filteredProfiles.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="check-circle" size={40} color={GREEN_PALETTE[400]} style={{ marginBottom: 12 }} />
            <Text style={styles.emptyTitle}>No {selectedTab} registrations</Text>
            <Text style={styles.emptyText}>
              {selectedTab === 'pending'
                ? 'All student and staff accounts are verified and up to date.'
                : `No account records with ${selectedTab} status were found.`}
            </Text>
          </View>
        ) : (
          filteredProfiles.map((p) => {
            const isProcessing = processingId === p.id;
            const idNumberDisplay = p.studentNumber || p.instructorId || p.adminId || 'N/A';

            return (
              <View
                key={p.id}
                style={[
                  styles.profileCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <View style={styles.cardHeader}>
                  <View
                    style={[
                      styles.avatarWrap,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primaryBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.avatarText, { color: colors.primaryDark }]}>{p.initials}</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                    <Text style={[styles.profileName, { color: colors.textPrimary }]}>{p.fullName}</Text>
                    <Text style={[styles.profileEmail, { color: colors.textSecondary }]}>{p.email}</Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      p.approvalStatus === 'approved'
                        ? styles.statusApproved
                        : p.approvalStatus === 'rejected'
                        ? styles.statusRejected
                        : styles.statusPending,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        p.approvalStatus === 'approved'
                          ? styles.statusApprovedText
                          : p.approvalStatus === 'rejected'
                          ? styles.statusRejectedText
                          : styles.statusPendingText,
                      ]}
                    >
                      {p.approvalStatus || 'pending'}
                    </Text>
                  </View>
                </View>

                {/* Details Grid */}
                <View style={styles.detailsGrid}>
                  <View style={styles.detailRow}>
                    <Feather name="credit-card" size={13} color={COLORS.textSecondary} style={{ marginRight: 6 }} />
                    <Text style={styles.detailLabel}>ID Number: </Text>
                    <Text style={styles.detailValue}>{idNumberDisplay}</Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Feather name="users" size={13} color={COLORS.textSecondary} style={{ marginRight: 6 }} />
                    <Text style={styles.detailLabel}>Section: </Text>
                    <Text style={styles.detailValue}>{p.section || 'N/A'}</Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Feather name="tag" size={13} color={COLORS.textSecondary} style={{ marginRight: 6 }} />
                    <Text style={styles.detailLabel}>Role: </Text>
                    <Text style={[styles.detailValue, { textTransform: 'capitalize' }]}>
                      {p.role}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Feather name="calendar" size={13} color={COLORS.textSecondary} style={{ marginRight: 6 }} />
                    <Text style={styles.detailLabel}>Department: </Text>
                    <Text style={styles.detailValue}>{p.department || 'Physical Education'}</Text>
                  </View>
                </View>

                {/* Action Buttons */}
                {selectedTab === 'pending' ? (
                  <View style={styles.actionButtonsRow}>
                    <TouchableOpacity
                      style={[styles.rejectBtn, isProcessing && { opacity: 0.6 }]}
                      onPress={() => handleAction(p, 'rejected')}
                      disabled={isProcessing}
                    >
                      <Feather name="x" size={14} color="#DC2626" style={{ marginRight: 4 }} />
                      <Text style={styles.rejectBtnText}>Reject</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.approveBtn, isProcessing && { opacity: 0.6 }]}
                      onPress={() => handleAction(p, 'approved')}
                      disabled={isProcessing}
                    >
                      <Feather name="check" size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
                      <Text style={styles.approveBtnText}>Approve Account</Text>
                    </TouchableOpacity>
                  </View>
                ) : selectedTab === 'rejected' ? (
                  <TouchableOpacity
                    style={[styles.reApproveBtn, isProcessing && { opacity: 0.6 }]}
                    onPress={() => handleAction(p, 'approved')}
                    disabled={isProcessing}
                  >
                    <Feather name="rotate-ccw" size={14} color={COLORS.primary} style={{ marginRight: 4 }} />
                    <Text style={styles.reApproveBtnText}>Re-Approve Account</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    padding: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  tabBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabBtnTextActive: {
    color: COLORS.textInverse,
    fontWeight: '700',
  },
  scrollList: {
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  profileCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  avatarWrap: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    backgroundColor: GREEN_PALETTE[100],
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primary,
  },
  profileName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  profileEmail: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  statusPending: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  statusPendingText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
    textTransform: 'uppercase',
  },
  statusApproved: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  statusApprovedText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#065F46',
    textTransform: 'uppercase',
  },
  statusRejected: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  statusRejectedText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#991B1B',
    textTransform: 'uppercase',
  },
  detailsGrid: {
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    gap: 4,
    marginBottom: SPACING.sm,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 11,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: 4,
  },
  rejectBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  rejectBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  approveBtn: {
    flex: 1.6,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  approveBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  reApproveBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: GREEN_PALETTE[50],
  },
  reApproveBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xxl,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingHorizontal: SPACING.lg,
  },
});
