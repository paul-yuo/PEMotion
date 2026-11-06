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
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, GREEN_PALETTE } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { UserProfileRecord } from '../../types';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';

interface AdminFacultyScreenProps {
  facultyList: UserProfileRecord[];
  onAuthorizeFaculty: (email: string, instructorId?: string, department?: string) => Promise<void>;
  onRefresh?: () => void;
}

export const AdminFacultyScreen: React.FC<AdminFacultyScreenProps> = ({
  facultyList,
  onAuthorizeFaculty,
}) => {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newInstructorId, setNewInstructorId] = useState('');
  const [newDepartment, setNewDepartment] = useState('Physical Education Department');
  const [submitting, setSubmitting] = useState(false);

  const filtered = facultyList.filter((f) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      f.fullName.toLowerCase().includes(q) ||
      f.email.toLowerCase().includes(q) ||
      (f.instructorId && f.instructorId.toLowerCase().includes(q))
    );
  });

  const handleAuthorize = async () => {
    if (!newEmail.trim() || !newEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Please enter a valid campus faculty email address.');
      return;
    }

    setSubmitting(true);
    try {
      await onAuthorizeFaculty(newEmail.trim(), newInstructorId.trim() || undefined, newDepartment.trim());
      Alert.alert(
        'Faculty Authorized',
        `${newEmail.trim()} has been pre-authorized. When this instructor signs up, their account will receive teacher privileges and instant approval.`
      );
      setNewEmail('');
      setNewInstructorId('');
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
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.borderLight }]}>
        <View style={[styles.searchBar, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Feather name="search" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            placeholder="Search faculty by name, email, ID..."
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
        </View>

        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => setIsModalOpen(true)}
          activeOpacity={0.8}
        >
          <Feather name="user-plus" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.addBtnText}>Authorize Faculty</Text>
        </TouchableOpacity>
      </View>

      {/* Faculty List */}
      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {filtered.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="shield" size={40} color={GREEN_PALETTE[400]} style={{ marginBottom: 12 }} />
            <Text style={styles.emptyTitle}>No Faculty Found</Text>
            <Text style={styles.emptyText}>
              Pre-authorize faculty emails above to grant instructor access upon account registration.
            </Text>
          </View>
        ) : (
          filtered.map((f) => (
            <View key={f.id} style={styles.facultyCard}>
              <View style={styles.avatarWrap}>
                <Text style={styles.avatarText}>{f.initials}</Text>
              </View>
              <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                <Text style={styles.facultyName}>{f.fullName}</Text>
                <Text style={styles.facultyEmail}>{f.email}</Text>
                <View style={styles.metaRow}>
                  <Text style={styles.metaBadge}>{f.instructorId || 'FAC-2026-019'}</Text>
                  <Text style={styles.metaDept}>{f.department || 'PE Department'}</Text>
                </View>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Authorize Faculty Modal */}
      <Modal
        visible={isModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Authorize PE Faculty</Text>
                <Text style={styles.modalSubtitle}>Pre-authorizes email for instructor privileges</Text>
              </View>
              <TouchableOpacity onPress={() => setIsModalOpen(false)}>
                <Feather name="x" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Input
              label="Campus Email *"
              placeholder="e.g. instructor@cvsu.edu.ph"
              value={newEmail}
              onChangeText={setNewEmail}
              leftIcon="mail"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Input
              label="Instructor ID"
              placeholder="e.g. FAC-2026-042 (Optional)"
              value={newInstructorId}
              onChangeText={setNewInstructorId}
              leftIcon="credit-card"
            />

            <Input
              label="Department"
              placeholder="Physical Education Department"
              value={newDepartment}
              onChangeText={setNewDepartment}
              leftIcon="briefcase"
              containerStyle={{ marginBottom: SPACING.md }}
            />

            <View style={styles.modalFooter}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => setIsModalOpen(false)}
                style={{ flex: 1, marginRight: SPACING.sm }}
              />
              <Button
                title="Authorize"
                variant="secondary"
                onPress={handleAuthorize}
                loading={submitting}
                style={{ flex: 1.4 }}
              />
            </View>
          </View>
        </View>
      </Modal>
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
    gap: SPACING.sm,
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
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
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
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.card,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.full,
    backgroundColor: '#EFF6FF',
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
    color: COLORS.textPrimary,
  },
  facultyEmail: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  metaBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    backgroundColor: GREEN_PALETTE[50],
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  metaDept: {
    fontSize: 11,
    color: COLORS.textMuted,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    width: '100%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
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
    color: COLORS.textPrimary,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    marginTop: SPACING.sm,
  },
});
