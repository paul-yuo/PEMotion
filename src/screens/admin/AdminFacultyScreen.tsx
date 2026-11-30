import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { UserProfileRecord } from '../../types';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { UserAvatar } from '../../components/common/UserAvatar';

interface AdminFacultyScreenProps {
  facultyList: UserProfileRecord[];
  loading?: boolean;
  onAuthorizeFaculty: (email: string, instructorId?: string, department?: string) => Promise<void>;
  onRefresh?: () => void;
}

export const AdminFacultyScreen: React.FC<AdminFacultyScreenProps> = ({
  facultyList,
  loading = false,
  onAuthorizeFaculty,
  onRefresh,
}) => {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newInstructorId, setNewInstructorId] = useState('');
  const [newDepartment, setNewDepartment] = useState('Physical Education Department');
  const [submitting, setSubmitting] = useState(false);

  const handleCloseModal = () => {
    if (submitting) return;
    setIsModalOpen(false);
    setNewEmail('');
    setNewInstructorId('');
    setNewDepartment('Physical Education Department');
  };

  const filtered = facultyList.filter((f) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      f.fullName.toLowerCase().includes(q) ||
      f.email.toLowerCase().includes(q) ||
      (f.instructorId && f.instructorId.toLowerCase().includes(q)) ||
      (f.department && f.department.toLowerCase().includes(q))
    );
  });

  const handleAuthorize = async () => {
    if (submitting) return;
    const trimmedEmail = newEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Please enter a valid faculty email address.');
      return;
    }

    if (!trimmedEmail.endsWith('@cvsu.edu.ph')) {
      Alert.alert(
        'Institutional Email Required',
        'Faculty accounts should use institutional "@cvsu.edu.ph" addresses.'
      );
      return;
    }

    const trimmedId = newInstructorId.trim().toUpperCase();
    if (trimmedId && !/^FAC-\d{4}-\d{3}$/.test(trimmedId)) {
      Alert.alert(
        'Invalid Instructor ID Format',
        'Instructor ID format must follow "FAC-YYYY-XXX" (e.g. FAC-2026-042).'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onAuthorizeFaculty(
        trimmedEmail,
        trimmedId || undefined,
        newDepartment.trim() || 'Physical Education Department'
      );
      Alert.alert(
        'Faculty Authorized',
        `"${trimmedEmail}" has been pre-authorized. When this instructor registers, their account will be assigned the teacher role and queued for administrator verification.`
      );
      setNewEmail('');
      setNewInstructorId('');
      setNewDepartment('Physical Education Department');
      setIsModalOpen(false);
    } catch (err) {
      Alert.alert(
        'Authorization Failed',
        err instanceof Error ? err.message : 'Could not authorize faculty email.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header Bar */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.borderLight,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
          <View
            style={[
              styles.searchBar,
              {
                flex: 1,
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
              placeholder="Search faculty by name, email, ID..."
              placeholderTextColor={colors.textMuted}
              value={search}
              onChangeText={setSearch}
              style={[styles.searchInput, { color: colors.textPrimary }]}
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')}>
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

        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
          onPress={() => setIsModalOpen(true)}
          activeOpacity={0.8}
        >
          <Feather name="user-plus" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.addBtnText}>Authorize Faculty Member</Text>
        </TouchableOpacity>
      </View>

      {/* Faculty List */}
      <ScrollView
        contentContainerStyle={styles.listContent}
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
        {filtered.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather
              name="shield"
              size={42}
              color={colors.primary}
              style={{ marginBottom: 12 }}
            />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No Faculty Found
            </Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Pre-authorize faculty emails above to grant instructor role assignment upon account registration.
            </Text>
          </View>
        ) : (
          filtered.map((f) => {
            const displayInstructorId =
              f.instructorId ||
              (f.id ? `FAC-${f.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase()}` : 'Unassigned ID');
            return (
              <View
                key={f.id}
                style={[
                  styles.facultyCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <UserAvatar uri={f.avatarUrl} initials={f.initials} size={44} />
                <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                  <Text style={[styles.facultyName, { color: colors.textPrimary }]}>
                    {f.fullName}
                  </Text>
                  <Text style={[styles.facultyEmail, { color: colors.textSecondary }]}>
                    {f.email}
                  </Text>
                  <View style={styles.metaRow}>
                    <View
                      style={[
                        styles.metaBadge,
                        {
                          backgroundColor: colors.primarySoft,
                          borderColor: colors.primaryBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.metaBadgeText, { color: colors.primary }]}>
                        {displayInstructorId}
                      </Text>
                    </View>
                    <Text style={[styles.metaDept, { color: colors.textMuted }]}>
                      {f.department || 'PE Department'}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Authorize Faculty Modal */}
      <Modal
        visible={isModalOpen}
        transparent
        animationType="slide"
        onRequestClose={handleCloseModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                maxHeight: '88%',
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, paddingRight: SPACING.sm }}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  Authorize PE Faculty
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Pre-authorizes email for instructor role assignment
                </Text>
              </View>
              <TouchableOpacity onPress={handleCloseModal} disabled={submitting}>
                <Feather name="x" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Input
                label="Campus Institutional Email *"
                placeholder="e.g. instructor@cvsu.edu.ph"
                value={newEmail}
                onChangeText={setNewEmail}
                leftIcon="mail"
                autoCapitalize="none"
                keyboardType="email-address"
              />

              <Input
                label="Instructor ID (Optional)"
                placeholder="e.g. FAC-2026-042"
                value={newInstructorId}
                onChangeText={setNewInstructorId}
                leftIcon="credit-card"
                autoCapitalize="characters"
              />

              <Input
                label="Department"
                placeholder="Physical Education Department"
                value={newDepartment}
                onChangeText={setNewDepartment}
                onSubmitEditing={handleAuthorize}
                returnKeyType="done"
                leftIcon="briefcase"
                containerStyle={{ marginBottom: SPACING.md }}
              />

              <View style={styles.modalFooter}>
                <Button
                  title="Cancel"
                  variant="outline"
                  onPress={handleCloseModal}
                  disabled={submitting}
                  style={{ flex: 1, marginRight: SPACING.sm }}
                />
                <Button
                  title="Authorize"
                  variant="secondary"
                  onPress={handleAuthorize}
                  loading={submitting}
                  disabled={submitting}
                  style={{ flex: 1.4 }}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    gap: SPACING.sm,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
  },
  addBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    paddingVertical: 10,
  },
  addBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  facultyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#2563EB',
  },
  facultyName: {
    fontSize: 14,
    fontWeight: '700',
  },
  facultyEmail: {
    fontSize: 12,
    marginTop: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  metaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  metaBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaDept: {
    fontSize: 11,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    width: '100%',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    ...SHADOWS.modal,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    marginTop: SPACING.sm,
  },
});
