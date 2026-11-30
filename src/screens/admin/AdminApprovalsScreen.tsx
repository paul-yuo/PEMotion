import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import {
  ApprovalStatus,
  TeacherClassAccessRequest,
  UserProfileRecord,
} from '../../types';

interface AdminApprovalsScreenProps {
  profiles: UserProfileRecord[];
  classRequests?: TeacherClassAccessRequest[];
  currentAdminId?: string;
  initialCategory?: 'accounts' | 'class_requests';
  onCategoryConsumed?: () => void;
  loading?: boolean;
  onRefresh?: () => void;
  onUpdateApproval: (profileId: string, status: ApprovalStatus) => Promise<void>;
  onUpdateClassRequest?: (
    requestId: string,
    status: ApprovalStatus
  ) => Promise<void>;
}

type ApprovalCategory = 'accounts' | 'class_requests';

export const AdminApprovalsScreen: React.FC<AdminApprovalsScreenProps> = ({
  profiles,
  classRequests = [],
  currentAdminId,
  initialCategory,
  onCategoryConsumed,
  loading = false,
  onRefresh,
  onUpdateApproval,
  onUpdateClassRequest,
}) => {
  const { colors, isDark } = useTheme();
  const [approvalCategory, setApprovalCategory] = useState<ApprovalCategory>(
    initialCategory || 'accounts'
  );
  const [selectedTab, setSelectedTab] = useState<ApprovalStatus>('pending');
  const [prevInitialCategory, setPrevInitialCategory] = useState(initialCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  if (initialCategory && initialCategory !== prevInitialCategory) {
    setPrevInitialCategory(initialCategory);
    setApprovalCategory(initialCategory);
    setSelectedTab('pending');
  } else if (!initialCategory && prevInitialCategory) {
    setPrevInitialCategory(undefined);
  }

  useEffect(() => {
    if (initialCategory) {
      onCategoryConsumed?.();
    }
  }, [initialCategory, onCategoryConsumed]);

  // List 1: Account Registrations counts
  const pendingAccountsCount = profiles.filter(
    (p) => p.approvalStatus === 'pending'
  ).length;
  const approvedAccountsCount = profiles.filter(
    (p) => p.approvalStatus === 'approved'
  ).length;
  const rejectedAccountsCount = profiles.filter(
    (p) => p.approvalStatus === 'rejected'
  ).length;

  // List 2: Teacher Class Section Access Requests counts
  const pendingClassReqCount = classRequests.filter(
    (r) => r.status === 'pending'
  ).length;
  const approvedClassReqCount = classRequests.filter(
    (r) => r.status === 'approved'
  ).length;
  const rejectedClassReqCount = classRequests.filter(
    (r) => r.status === 'rejected'
  ).length;

  const activePendingCount =
    approvalCategory === 'accounts' ? pendingAccountsCount : pendingClassReqCount;
  const activeApprovedCount =
    approvalCategory === 'accounts'
      ? approvedAccountsCount
      : approvedClassReqCount;
  const activeRejectedCount =
    approvalCategory === 'accounts'
      ? rejectedAccountsCount
      : rejectedClassReqCount;

  const filteredProfiles = profiles.filter((p) => {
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

  const filteredClassRequests = classRequests.filter((req) => {
    const matchesTab = (req.status || 'pending') === selectedTab;
    if (!matchesTab) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      req.teacherName.toLowerCase().includes(q) ||
      req.teacherEmail.toLowerCase().includes(q) ||
      req.section.toLowerCase().includes(q) ||
      (req.instructorId && req.instructorId.toLowerCase().includes(q)) ||
      (req.department && req.department.toLowerCase().includes(q))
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

  const handleClassRequestAction = async (
    req: TeacherClassAccessRequest,
    status: ApprovalStatus
  ) => {
    if (!onUpdateClassRequest) return;
    const actionLabel =
      status === 'approved'
        ? selectedTab === 'rejected'
          ? 'Re-Approve Class Access'
          : 'Approve Class Access'
        : 'Reject Request';

    Alert.alert(
      actionLabel,
      status === 'approved'
        ? `Grant ${req.teacherName} permission to manage and create activities for class section "${req.section}"?`
        : `Decline ${req.teacherName}'s request to access class section "${req.section}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: actionLabel,
          style: status === 'rejected' ? 'destructive' : 'default',
          onPress: async () => {
            setProcessingId(req.id);
            try {
              await onUpdateClassRequest(req.id, status);
            } catch (err) {
              Alert.alert(
                'Class Request Update Failed',
                err instanceof Error
                  ? err.message
                  : 'Could not update class access request.'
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
    if (!isoString) return 'Recently submitted';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return 'Recently submitted';
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Search & Category Switcher Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.borderLight,
          },
        ]}
      >
        {/* Two Separate Approval Lists Switcher: Account Registrations vs Teacher Class Requests */}
        <View
          style={[
            styles.categorySwitchRow,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.categorySwitchBtn,
              approvalCategory === 'accounts' && {
                backgroundColor: colors.primary,
              },
            ]}
            onPress={() => setApprovalCategory('accounts')}
            activeOpacity={0.8}
          >
            <Feather
              name="user-check"
              size={14}
              color={
                approvalCategory === 'accounts'
                  ? '#FFFFFF'
                  : colors.textSecondary
              }
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.categorySwitchText,
                {
                  color:
                    approvalCategory === 'accounts'
                      ? '#FFFFFF'
                      : colors.textSecondary,
                },
              ]}
            >
              Account Registrations ({pendingAccountsCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.categorySwitchBtn,
              approvalCategory === 'class_requests' && {
                backgroundColor: colors.primary,
              },
            ]}
            onPress={() => setApprovalCategory('class_requests')}
            activeOpacity={0.8}
          >
            <Feather
              name="book-open"
              size={14}
              color={
                approvalCategory === 'class_requests'
                  ? '#FFFFFF'
                  : colors.textSecondary
              }
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.categorySwitchText,
                {
                  color:
                    approvalCategory === 'class_requests'
                      ? '#FFFFFF'
                      : colors.textSecondary,
                },
              ]}
            >
              Teacher Class Requests ({pendingClassReqCount})
            </Text>
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginBottom: SPACING.sm }}>
          <View
            style={[
              styles.searchBar,
              {
                flex: 1,
                marginBottom: 0,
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
              placeholder={
                approvalCategory === 'accounts'
                  ? 'Search registered accounts by name, email, ID...'
                  : 'Search teacher class requests by teacher or section...'
              }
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
          {onRefresh ? (
            <TouchableOpacity
              onPress={onRefresh}
              disabled={loading}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 10,
                borderRadius: RADIUS.md,
                backgroundColor: colors.primarySoft,
                borderWidth: 1,
                borderColor: colors.primaryBorder,
              }}
            >
              {loading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Feather name="refresh-cw" size={15} color={colors.primary} />
              )}
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Status Tab Selector */}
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
              Pending ({activePendingCount})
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
              Approved ({activeApprovedCount})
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
              Rejected ({activeRejectedCount})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Scrollable Body: List 1 (Account Registrations) OR List 2 (Teacher Class Access Requests) */}
      <ScrollView
        contentContainerStyle={styles.scrollList}
        showsVerticalScrollIndicator={false}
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
        {loading ? (
          <View style={styles.emptyContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Loading approval records...
            </Text>
          </View>
        ) : approvalCategory === 'class_requests' ? (
          filteredClassRequests.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Feather
                name="book-open"
                size={42}
                color={colors.primary}
                style={{ marginBottom: 12 }}
              />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                No {selectedTab} teacher class requests
              </Text>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {selectedTab === 'pending'
                  ? 'No instructors are currently waiting for permission to access a class section.'
                  : `No teacher class requests with ${selectedTab} status were found.`}
              </Text>
            </View>
          ) : (
            filteredClassRequests.map((req) => {
              const isProcessing = processingId === req.id;
              return (
                <View
                  key={req.id}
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
                        {req.teacherInitials}
                      </Text>
                    </View>
                    <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                      <Text
                        style={[
                          styles.profileName,
                          { color: colors.textPrimary },
                        ]}
                      >
                        {req.teacherName}
                      </Text>
                      <Text
                        style={[
                          styles.profileEmail,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {req.teacherEmail}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        req.status === 'approved'
                          ? {
                              backgroundColor: isDark
                                ? 'rgba(16, 185, 129, 0.15)'
                                : '#ECFDF5',
                              borderColor: isDark
                                ? 'rgba(16, 185, 129, 0.4)'
                                : '#A7F3D0',
                            }
                          : req.status === 'rejected'
                          ? {
                              backgroundColor: isDark
                                ? 'rgba(239, 68, 68, 0.15)'
                                : '#FEF2F2',
                              borderColor: isDark
                                ? 'rgba(239, 68, 68, 0.4)'
                                : '#FECACA',
                            }
                          : {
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
                          styles.statusPillText,
                          {
                            color:
                              req.status === 'approved'
                                ? isDark
                                  ? '#34D399'
                                  : '#065F46'
                                : req.status === 'rejected'
                                ? isDark
                                  ? '#F87171'
                                  : '#991B1B'
                                : isDark
                                ? '#FBBF24'
                                : '#B45309',
                          },
                        ]}
                      >
                        {req.status}
                      </Text>
                    </View>
                  </View>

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
                        name="book"
                        size={13}
                        color={colors.primary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.detailLabel,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Requested Class Section:{' '}
                      </Text>
                      <Text
                        style={[
                          styles.detailValue,
                          { color: colors.primary, fontWeight: '700' },
                        ]}
                      >
                        {req.section}
                      </Text>
                    </View>

                    <View style={styles.detailRow}>
                      <Feather
                        name="credit-card"
                        size={13}
                        color={colors.textSecondary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.detailLabel,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Instructor ID:{' '}
                      </Text>
                      <Text
                        style={[
                          styles.detailValue,
                          { color: colors.textPrimary },
                        ]}
                      >
                        {req.instructorId ||
                          (req.teacherId
                            ? `FAC-${req.teacherId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase()}`
                            : 'Unassigned ID')}
                      </Text>
                    </View>

                    <View style={styles.detailRow}>
                      <Feather
                        name="briefcase"
                        size={13}
                        color={colors.textSecondary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.detailLabel,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Department:{' '}
                      </Text>
                      <Text
                        style={[
                          styles.detailValue,
                          { color: colors.textPrimary },
                        ]}
                      >
                        {req.department || 'Physical Education Department'}
                      </Text>
                    </View>

                    <View style={styles.detailRow}>
                      <Feather
                        name="calendar"
                        size={13}
                        color={colors.textSecondary}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.detailLabel,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Requested On:{' '}
                      </Text>
                      <Text
                        style={[
                          styles.detailValue,
                          { color: colors.textPrimary },
                        ]}
                      >
                        {formatRegistrationDate(req.requestedAt)}
                      </Text>
                    </View>
                  </View>

                  {selectedTab === 'pending' ? (
                    <View style={styles.actionButtonsRow}>
                      <TouchableOpacity
                        style={[
                          styles.rejectBtn,
                          {
                            backgroundColor: isDark
                              ? 'rgba(239, 68, 68, 0.15)'
                              : '#FEF2F2',
                            borderColor: isDark
                              ? 'rgba(239, 68, 68, 0.4)'
                              : '#FECACA',
                          },
                          isProcessing && { opacity: 0.6 },
                        ]}
                        onPress={() => handleClassRequestAction(req, 'rejected')}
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
                        onPress={() => handleClassRequestAction(req, 'approved')}
                        disabled={isProcessing}
                      >
                        <Feather
                          name="check"
                          size={14}
                          color="#FFFFFF"
                          style={{ marginRight: 4 }}
                        />
                        <Text style={styles.approveBtnText}>
                          Approve Class Access
                        </Text>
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
                      onPress={() => handleClassRequestAction(req, 'approved')}
                      disabled={isProcessing}
                    >
                      <Feather
                        name="rotate-ccw"
                        size={14}
                        color={colors.primary}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.reApproveBtnText,
                          { color: colors.primary },
                        ]}
                      >
                        Re-Approve Class Access
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[
                        styles.rejectBtn,
                        {
                          backgroundColor: isDark
                            ? 'rgba(239, 68, 68, 0.1)'
                            : '#FEF2F2',
                          borderColor: isDark
                            ? 'rgba(239, 68, 68, 0.3)'
                            : '#FECACA',
                          marginTop: 4,
                        },
                        isProcessing && { opacity: 0.6 },
                      ]}
                      onPress={() => handleClassRequestAction(req, 'rejected')}
                      disabled={isProcessing}
                    >
                      <Feather
                        name="slash"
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
                        Revoke Class Access
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })
          )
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
                      name={p.role === 'student' ? 'users' : 'briefcase'}
                      size={13}
                      color={colors.textSecondary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>
                      {p.role === 'student' ? 'Section: ' : 'Department: '}
                    </Text>
                    <Text style={[styles.detailValue, { color: colors.textPrimary }]}>
                      {p.role === 'student'
                        ? p.section || 'BSIT 1A - PE 1'
                        : p.department || 'Physical Education Department'}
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
                ) : currentAdminId && p.id === currentAdminId ? (
                  <View
                    style={[
                      styles.reApproveBtn,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primaryBorder,
                      },
                    ]}
                  >
                    <Feather
                      name="shield"
                      size={14}
                      color={colors.primary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.reApproveBtnText, { color: colors.primary }]}>
                      Current Session (Active Admin)
                    </Text>
                  </View>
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
  categorySwitchRow: {
    flexDirection: 'row',
    borderRadius: RADIUS.md,
    padding: 4,
    borderWidth: 1,
    gap: 6,
    marginBottom: SPACING.sm,
  },
  categorySwitchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: RADIUS.sm,
  },
  categorySwitchText: {
    fontSize: 12,
    fontWeight: '700',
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
