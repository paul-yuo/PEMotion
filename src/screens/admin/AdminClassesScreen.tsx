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
  Keyboard,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';

interface ClassItem {
  id: string;
  code: string;
  name: string;
  section: string;
  department: string;
  totalStudents: number;
}

interface AdminClassesScreenProps {
  classes: ClassItem[];
  onCreateClass: (input: {
    code: string;
    name: string;
    section: string;
    department?: string;
  }) => Promise<void>;
  onRefresh?: () => void;
}

export const AdminClassesScreen: React.FC<AdminClassesScreenProps> = ({
  classes,
  onCreateClass,
}) => {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [code, setCode] = useState('PE 1');
  const [name, setName] = useState('Movement Enhancement');
  const [section, setSection] = useState('');
  const [department, setDepartment] = useState('Physical Education Department');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = classes.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.section.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.department.toLowerCase().includes(q)
    );
  });

  const handleCreate = async () => {
    if (submitting) return;
    setFormError(null);
    Keyboard.dismiss();

    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();
    const trimmedSection = section.trim();
    const trimmedDept = department.trim() || 'Physical Education Department';

    if (!trimmedCode || !trimmedName || !trimmedSection) {
      const msg = 'Please fill in Course Code, Subject Title, and Section Designation.';
      setFormError(msg);
      Alert.alert('Missing Required Fields', msg);
      return;
    }

    const isDuplicate = classes.some(
      (existing) => existing.section.trim().toLowerCase() === trimmedSection.toLowerCase()
    );
    if (isDuplicate) {
      const msg = `Class section "${trimmedSection}" already exists.`;
      setFormError(msg);
      Alert.alert('Duplicate Class Section', msg);
      return;
    }

    setSubmitting(true);
    try {
      await onCreateClass({
        code: trimmedCode,
        name: trimmedName,
        section: trimmedSection,
        department: trimmedDept,
      });
      Alert.alert(
        'Class Section Published',
        `Section "${trimmedSection}" has been created and is now available in instructor activity assignment dropdowns.`
      );
      setCode('PE 1');
      setName('Movement Enhancement');
      setSection('');
      setDepartment('Physical Education Department');
      setFormError(null);
      setIsModalOpen(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not create class section.';
      setFormError(message);
      Alert.alert('Failed to Create Class', message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Search and Action Bar */}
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
            placeholder="Search class sections, course codes..."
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

        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
          onPress={() => setIsModalOpen(true)}
          activeOpacity={0.8}
        >
          <Feather name="plus-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.addBtnText}>Add Academic Section</Text>
        </TouchableOpacity>
      </View>

      {/* Classes List */}
      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {filtered.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather
              name="book-open"
              size={42}
              color={colors.primary}
              style={{ marginBottom: 12 }}
            />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No Class Sections Found
            </Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Add course sections above so PE instructors can assign activities directly to student cohorts.
            </Text>
          </View>
        ) : (
          filtered.map((c) => (
            <View
              key={c.id}
              style={[
                styles.classCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderLight,
                },
              ]}
            >
              <View style={styles.classHeader}>
                <View
                  style={[
                    styles.courseBadge,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primaryBorder,
                    },
                  ]}
                >
                  <Text style={[styles.courseBadgeText, { color: colors.primary }]}>
                    {c.code}
                  </Text>
                </View>
                <View
                  style={[
                    styles.studentsBadge,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.borderLight,
                    },
                  ]}
                >
                  <Feather
                    name="users"
                    size={12}
                    color={colors.primary}
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.studentsBadgeText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {c.totalStudents} Students
                  </Text>
                </View>
              </View>

              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                {c.section}
              </Text>
              <Text style={[styles.courseName, { color: colors.textSecondary }]}>
                {c.name}
              </Text>
              <Text style={[styles.deptName, { color: colors.textMuted }]}>
                {c.department}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      {/* Add Class Modal */}
      <Modal
        visible={isModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setFormError(null);
          setIsModalOpen(false);
        }}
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
                  Add Academic Class Section
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Creates section for student enrollment and instructor assignments
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setFormError(null);
                  setIsModalOpen(false);
                }}
              >
                <Feather name="x" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {formError ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: colors.errorLight || '#FEF2F2',
                    borderWidth: 1,
                    borderColor: colors.errorBorder || '#FECACA',
                    borderRadius: RADIUS.md,
                    padding: SPACING.sm,
                    marginBottom: SPACING.md,
                  }}
                >
                  <Feather
                    name="alert-circle"
                    size={16}
                    color={colors.error}
                    style={{ marginRight: 8 }}
                  />
                  <Text style={{ flex: 1, fontSize: 12, color: colors.error, fontWeight: '600' }}>
                    {formError}
                  </Text>
                </View>
              ) : null}

              <Input
                label="Course Code *"
                placeholder="e.g. PE 1 or PATHFit 1"
                value={code}
                onChangeText={(val) => {
                  setCode(val);
                  if (formError) setFormError(null);
                }}
                leftIcon="book"
                autoCapitalize="characters"
              />

              <Input
                label="Subject Title *"
                placeholder="e.g. Movement Enhancement"
                value={name}
                onChangeText={(val) => {
                  setName(val);
                  if (formError) setFormError(null);
                }}
                leftIcon="award"
              />

              <Input
                label="Section Designation *"
                placeholder="e.g. BSIT 1A - PE 1"
                value={section}
                onChangeText={(val) => {
                  setSection(val);
                  if (formError) setFormError(null);
                }}
                leftIcon="users"
              />

              <Input
                label="Department"
                placeholder="Physical Education Department"
                value={department}
                onChangeText={(val) => {
                  setDepartment(val);
                  if (formError) setFormError(null);
                }}
                onSubmitEditing={handleCreate}
                returnKeyType="done"
                leftIcon="briefcase"
                containerStyle={{ marginBottom: SPACING.md }}
              />

              <View style={styles.modalFooter}>
                <Button
                  title="Cancel"
                  variant="outline"
                  onPress={() => {
                    setFormError(null);
                    setIsModalOpen(false);
                  }}
                  style={{ flex: 1, marginRight: SPACING.sm }}
                />
                <Button
                  title="Save Section"
                  variant="secondary"
                  onPress={handleCreate}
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
  classCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  classHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  courseBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  courseBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  studentsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  studentsBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 3,
  },
  courseName: {
    fontSize: 13,
    marginTop: 2,
  },
  deptName: {
    fontSize: 11,
    marginTop: 4,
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
