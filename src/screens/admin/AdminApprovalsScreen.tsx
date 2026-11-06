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
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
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
  const { colors, isDark } = useTheme();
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
        (p.adminId && p.adminId.toLowerCase().includes(q)) ||
        (p.section && p.section.toLowerCase().includes(q)) ||
        (p.program && p.program.toLowerCase().includes(q))
      );
    });

  const handleAction = async (profile: UserProfileRecord, status: ApprovalStatus) => {
    const actionLabel =
      status === 'approved'
        ? selectedTab === 'rejected'
          ? 'Re-Approve'
          : 'Approve'
        : 'Reject';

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

  const formatRegistrationDate = (isoString?: string) => {
    if (!isoString) return 'Recently registered';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return 'Recently registered';
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Search Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.borderLight,
          },
        ]}
      >
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
            },
          ]}
        >
          <Feather
            name="search"
            size={16}
            color={colors.textSecondary}
            style={{ marginRight: 8 }}
          />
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
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.borderLight,
              },
              selectedTab === 'pending' && [
                styles.tabBtnActive,
                { backgroundColor: colors.primary, borderColor: colors.primary },
              ],
            ]}
            onPress={() => setSelectedTab('pending')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabBtnText,
                { color: colors.textSecondary },
                selectedTab === 'pending' && styles.tabBtnTextActive,
              ]}
            >
              Pending ({pendingCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.borderLight,
              },
              selectedTab === 'approved' && [
                styles.tabBtnActive,
                { backgroundColor: colors.primary, borderColor: colors.primary },
              ],
            ]}
            onPress={() => setSelectedTab('approved')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabBtnText,
                { color: colors.textSecondary },
                selectedTab === 'approved' && styles.tabBtnTextActive,
              ]}
            >
              Approved ({approvedCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.borderLight,
              },
              selectedTab === 'rejected' && [
                styles.tabBtnActive,
                { backgroundColor: colors.primary, borderColor: colors.primary },
              ],
            ]}
            onPress={() => setSelectedTab('rejected')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabBtnText,
                { color: colors.textSecondary },
                selectedTab === 'rejected' && styles.tabBtnTextActive,
              ]}
            >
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
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Loading campus account records...
            </Text>
          </View>
        ) : filteredProfiles.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather
              name="check-circle"
              size={42}
              color={colors.primary}
              style={{ marginBottom: 12 }}
            />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No {selectedTab} registrations
            </Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {selectedTab === 'pending'
                ? 'All student and staff accounts are verified and up to date.'
                : `No account records with ${selectedTab} status were found.`}
            </Text>
          </View>
        ) : (
          filteredProfiles.map((p) => {
            const isProcessing = processingId === p.id;
            const idNumberDisplay =
              p.studentNumber || p.instructorId || p.adminId || 'N/A';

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
                    <Text
                      style={[
                        styles.avatarText,
                        { color: colors.primaryDark },
                      ]}
                    >
                      {p.initials}
                    </Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                    <Text style={[styles.profileName, { color: colors.textPrimary }]}>
                      {p.fullName}
                    </Text>
                    <Text style={[styles.profileEmail, { color: colors.textSecondary }]}>
                      {p.email}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      p.approvalStatus === 'approved'
                        ? {
                            backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5',
                            borderColor: isDark ? 'rgba(16, 185, 129, 0.4)' : '#A7F3D0',
                          }
                        : p.approvalStatus === 'rejected'
                        ? {
                            backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
                            borderColor: isDark ? 'rgba(239, 68, 68, 0.4)' : '#FECACA',
                          }
                        : {
                            backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : '#FFFBEB',
                            borderColor: isDark ? 'rgba(217, 119, 6, 0.4)' : '#FCD34D',
                          },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        {
                          color:
                            p.approvalStatus === 'approved'
                              ? isDark
                                ? '#34D399'
                                : '#065F46'
                              : p.approvalStatus === 'rejected'
                              ? isDark
                                ? '#F87171'
                                : '#991B1B'
                              : isDark
                              ? '#FBBF24'
                              : '#B45309',
                        },
                      ]}
                    >
                      {p.approvalStatus || 'pending'}
                    </Text>
                  </View>
                </View>

                {/* Details Grid */}
                <View
                  style={[
                    styles.detailsGrid,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.borderLight,
                    },
                  ]}
                >
                  <View style={styles.detailRow}>
                    <Feather
                      name="credit-card"
                      size={13}
                      color={colors.textSecondary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                      ID Number:{' '}
                    </Text>
                    <Text style={[styles.detailValue, { color: colors.textPrimary }]}>
                      {idNumberDisplay}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Feather
                      name="users"
                      size={13}
                      color={colors.textSecondary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                      Section:{' '}
                    </Text>
                    <Text style={[styles.detailValue, { color: colors.textPrimary }]}>
                      {p.section || 'BSIT 1A - PE 1'}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Feather
                      name="tag"
                      size={13}
                      color={colors.textSecondary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                      Role:{' '}
                    </Text>
                    <Text
                      style={[
                        styles.detailValue,
                        { color: colors.textPrimary, textTransform: 'capitalize' },
                      ]}
                    >
                      {p.role}
                    </Text>
                  </View>

                  <View style={styles.detailRow}>
                    <Feather
                      name="calendar"
                      size={13}
                      color={colors.textSecondary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                      Registered:{' '}
                    </Text>
                    <Text style={[styles.detailValue, { color: colors.textPrimary }]}>
                      {formatRegistrationDate(p.createdAt)}
                    </Text>
                  </View>
                </View>

                {/* Action Buttons */}
                {selectedTab === 'pending' ? (
                  <View style={styles.actionButtonsRow}>
                    <TouchableOpacity
                      style={[
                        styles.rejectBtn,
                        {
                          backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
                          borderColor: isDark ? 'rgba(239, 68, 68, 0.4)' : '#FECACA',
                        },
                        isProcessing && { opacity: 0.6 },
                      ]}
                      onPress={() => handleAction(p, 'rejected')}
                      disabled={isProcessing}
                    >
                      <Feather
                        name="x"
                        size={14}
                        color={isDark ? '#F87171' : '#DC2626'}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.rejectBtnText,
                          { color: isDark ? '#F87171' : '#DC2626' },
                        ]}
                      >
                        Reject
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.approveBtn,
                        { backgroundColor: colors.primary },
                        isProcessing && { opacity: 0.6 },
                      ]}
                      onPress={() => handleAction(p, 'approved')}
                      disabled={isProcessing}
                    >
                      <Feather
                        name="check"
                        size={14}
                        color="#FFFFFF"
                        style={{ marginRight: 4 }}
                      />
                      <Text style={styles.approveBtnText}>Approve Account</Text>
                    </TouchableOpacity>
                  </View>
                ) : selectedTab === 'rejected' ? (
                  <TouchableOpacity
                    style={[
                      styles.reApproveBtn,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primaryBorder,
                      },
                      isProcessing && { opacity: 0.6 },
                    ]}
                    onPress={() => handleAction(p, 'approved')}
                    disabled={isProcessing}
                  >
                    <Feather
                      name="rotate-ccw"
                      size={14}
                      color={colors.primary}
                      style={{ marginRight: 4 }}
                    />
                    <Text style={[styles.reApproveBtnText, { color: colors.primary }]}>
                      Re-Approve Account
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.rejectBtn,
                      {
                        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2',
                        borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FECACA',
                        marginTop: 4,
                      },
                      isProcessing && { opacity: 0.6 },
                    ]}
                    onPress={() => handleAction(p, 'rejected')}
                    disabled={isProcessing}
                  >
                    <Feather
                      name="user-x"
                      size={14}
                      color={isDark ? '#F87171' : '#DC2626'}
                      style={{ marginRight: 4 }}
                    />
                    <Text
                      style={[
                        styles.rejectBtnText,
                        { color: isDark ? '#F87171' : '#DC2626' },
                      ]}
                    >
                      Revoke Approval
                    </Text>
                  </TouchableOpacity>
                )}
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
  },
  header: {
    padding: SPACING.md,
    borderBottomWidth: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    borderWidth: 1,
    marginBottom: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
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
    borderWidth: 1,
  },
  tabBtnActive: {},
  tabBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  tabBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scrollList: {
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  profileCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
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
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
  },
  profileName: {
    fontSize: 14,
    fontWeight: '700',
  },
  profileEmail: {
    fontSize: 12,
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
  detailsGrid: {
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    gap: 5,
    marginBottom: SPACING.sm,
    borderWidth: 1,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 11,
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
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  rejectBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  approveBtn: {
    flex: 1.6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADIUS.md,
  },
  approveBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  reApproveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginTop: 4,
  },
  reApproveBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xxl,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: SPACING.lg,
  },
});
