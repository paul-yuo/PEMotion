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
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { UserProfileRecord } from '../../types';
import {
  normalizeStudentNumber,
  validateAdminStudentNumberInput,
} from '../../services/backendMappers';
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
  students?: UserProfileRecord[];
  loading?: boolean;
  onCreateClass: (input: {
    code: string;
    name: string;
    section: string;
    department?: string;
  }) => Promise<void>;
  onUpdateClass?: (
    classId: string,
    updates: {
      code: string;
      name: string;
      section: string;
      department?: string;
      previousSection?: string;
    }
  ) => Promise<void>;
  onUpdateStudentProfile?: (
    studentId: string,
    updates: {
      fullName: string;
      studentNumber: string;
      section: string;
    }
  ) => Promise<void>;
  onRefresh?: () => void;
}

export const AdminClassesScreen: React.FC<AdminClassesScreenProps> = ({
  classes,
  students = [],
  loading = false,
  onCreateClass,
  onUpdateClass,
  onUpdateStudentProfile,
  onRefresh,
}) => {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');

  // Create Class Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [code, setCode] = useState('PE 1');
  const [name, setName] = useState('Movement Enhancement');
  const [section, setSection] = useState('');
  const [department, setDepartment] = useState('Physical Education Department');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Class Details & Student Roster Modal State
  const [selectedClass, setSelectedClass] = useState<ClassItem | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editSection, setEditSection] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [savingClassEdit, setSavingClassEdit] = useState(false);

  // Inline Student Editing State inside Class Details Modal
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editStudentName, setEditStudentName] = useState('');
  const [editStudentNumber, setEditStudentNumber] = useState('');
  const [editStudentSection, setEditStudentSection] = useState('');
  const [savingStudentEdit, setSavingStudentEdit] = useState(false);

  const handleCloseCreateModal = () => {
    if (submitting) return;
    setCode('PE 1');
    setName('Movement Enhancement');
    setSection('');
    setDepartment('Physical Education Department');
    setFormError(null);
    setIsModalOpen(false);
  };

  const filtered = classes.filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.section.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.department.toLowerCase().includes(q)
    );
  });

  const getEnrolledStudentsForSection = (sectionName: string): UserProfileRecord[] => {
    const normalizedTarget = sectionName.trim().toLowerCase();
    return students.filter(
      (s) =>
        s.role === 'student' &&
        (s.approvalStatus || 'approved') === 'approved' &&
        (s.section || 'BSIT 1A - PE 1').trim().toLowerCase() === normalizedTarget
    );
  };

  const handleOpenClassDetails = (classItem: ClassItem) => {
    setSelectedClass(classItem);
    setEditCode(classItem.code);
    setEditName(classItem.name);
    setEditSection(classItem.section);
    setEditDepartment(classItem.department);
    setEditingStudentId(null);
  };

  const handleCloseClassDetails = () => {
    setSelectedClass(null);
    setEditingStudentId(null);
  };

  const handleStartEditingStudent = (student: UserProfileRecord) => {
    setEditingStudentId(student.id);
    setEditStudentName(student.fullName);
    setEditStudentNumber(normalizeStudentNumber(student.studentNumber));
    setEditStudentSection(student.section || selectedClass?.section || 'BSIT 1A - PE 1');
  };

  const handleConfirmSaveClassChanges = () => {
    if (!selectedClass || savingClassEdit) return;
    Keyboard.dismiss();

    const trimmedCode = editCode.trim().toUpperCase();
    const trimmedName = editName.trim();
    const trimmedSection = editSection.trim();
    const trimmedDept = editDepartment.trim() || 'Physical Education Department';

    if (!trimmedCode || !trimmedName || !trimmedSection) {
      Alert.alert(
        'Missing Required Fields',
        'Please fill in Course Code, Subject Title, and Section Designation.'
      );
      return;
    }

    const isDuplicate = classes.some(
      (existing) =>
        existing.id !== selectedClass.id &&
        existing.section.trim().toLowerCase() === trimmedSection.toLowerCase()
    );
    if (isDuplicate) {
      Alert.alert(
        'Duplicate Class Section',
        `Class section "${trimmedSection}" already exists.`
      );
      return;
    }

    Alert.alert(
      'Confirm Changes',
      'Are you sure you want to save these changes?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm & Save',
          onPress: async () => {
            if (!onUpdateClass) return;
            setSavingClassEdit(true);
            try {
              await onUpdateClass(selectedClass.id, {
                code: trimmedCode,
                name: trimmedName,
                section: trimmedSection,
                department: trimmedDept,
                previousSection: selectedClass.section,
              });
              setSelectedClass({
                ...selectedClass,
                code: trimmedCode,
                name: trimmedName,
                section: trimmedSection,
                department: trimmedDept,
              });
              Alert.alert(
                'Class Updated',
                `Section "${trimmedSection}" has been updated successfully.`
              );
            } catch (err) {
              Alert.alert(
                'Update Failed',
                err instanceof Error ? err.message : 'Could not update class section.'
              );
            } finally {
              setSavingClassEdit(false);
            }
          },
        },
      ]
    );
  };

  const handleConfirmSaveStudentChanges = (studentId: string) => {
    if (savingStudentEdit) return;
    Keyboard.dismiss();

    const trimmedName = editStudentName.trim();
    const validation = validateAdminStudentNumberInput(editStudentNumber);
    const trimmedSection = editStudentSection.trim();

    if (!trimmedName || !trimmedSection) {
      Alert.alert(
        'Missing Student Fields',
        'Please provide Full Name, 9-Digit Student Number (e.g. 202310668), and Assigned Section.'
      );
      return;
    }

    if (!validation.valid) {
      Alert.alert(
        'Invalid Student Number',
        validation.error || 'Student Number must be exactly 9 digits (e.g. 202310668).'
      );
      return;
    }

    const normalizedNumber = validation.normalized;

    Alert.alert(
      'Confirm Changes',
      'Are you sure you want to save these changes?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm & Save',
          onPress: async () => {
            if (!onUpdateStudentProfile) return;
            setSavingStudentEdit(true);
            try {
              await onUpdateStudentProfile(studentId, {
                fullName: trimmedName,
                studentNumber: normalizedNumber,
                section: trimmedSection,
              });
              setEditingStudentId(null);
              Alert.alert(
                'Student Record Updated',
                `Updated "${trimmedName}" (${normalizedNumber}) in section "${trimmedSection}".`
              );
            } catch (err) {
              Alert.alert(
                'Student Update Failed',
                err instanceof Error ? err.message : 'Could not update student record.'
              );
            } finally {
              setSavingStudentEdit(false);
            }
          },
        },
      ]
    );
  };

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

  const enrolledInSelectedClass = selectedClass
    ? getEnrolledStudentsForSection(selectedClass.section)
    : [];

  const selectableSections = Array.from(
    new Set(
      [
        ...classes.map((c) => c.section),
        ...(editStudentSection ? [editStudentSection] : []),
      ].filter(Boolean)
    )
  );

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
          <Feather name="plus-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.addBtnText}>Add Academic Section</Text>
        </TouchableOpacity>
      </View>

      {/* Classes List */}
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
          filtered.map((c) => {
            const enrolledStudents = getEnrolledStudentsForSection(c.section);
            const studentDisplayCount = enrolledStudents.length;

            return (
              <TouchableOpacity
                key={c.id}
                style={[
                  styles.classCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderLight,
                  },
                ]}
                onPress={() => handleOpenClassDetails(c)}
                activeOpacity={0.78}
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
                  <View style={styles.headerBadgesRight}>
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
                        {studentDisplayCount} Student{studentDisplayCount === 1 ? '' : 's'}
                      </Text>
                    </View>
                    <Feather
                      name="edit-3"
                      size={14}
                      color={colors.primary}
                      style={{ marginLeft: 8 }}
                    />
                  </View>
                </View>

                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  {c.section}
                </Text>
                <Text style={[styles.courseName, { color: colors.textSecondary }]}>
                  {c.name}
                </Text>
                <View style={styles.cardBottomRow}>
                  <Text style={[styles.deptName, { color: colors.textMuted }]}>
                    {c.department}
                  </Text>
                  <Text style={[styles.tapHintText, { color: colors.primary }]}>
                    View Roster & Edit →
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Class Details, Edit Section & Enrolled Students Roster Modal */}
      <Modal
        visible={Boolean(selectedClass)}
        transparent
        animationType="slide"
        onRequestClose={handleCloseClassDetails}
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
                maxHeight: '92%',
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, paddingRight: SPACING.sm }}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  {selectedClass?.section || 'Class Details'}
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Edit section details and manage enrolled students
                </Text>
              </View>
              <TouchableOpacity onPress={handleCloseClassDetails}>
                <Feather name="x" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Edit Class Attributes Section */}
              <View
                style={[
                  styles.sectionBox,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <Text style={[styles.sectionBoxTitle, { color: colors.textPrimary }]}>
                  Edit Class Attributes
                </Text>

                <Input
                  label="Course Code *"
                  placeholder="e.g. PE 1 or PATHFit 1"
                  value={editCode}
                  onChangeText={setEditCode}
                  leftIcon="book"
                  autoCapitalize="characters"
                />

                <Input
                  label="Subject Title *"
                  placeholder="e.g. Movement Enhancement"
                  value={editName}
                  onChangeText={setEditName}
                  leftIcon="award"
                />

                <Input
                  label="Section Designation *"
                  placeholder="e.g. BSIT 1A - PE 1"
                  value={editSection}
                  onChangeText={setEditSection}
                  leftIcon="users"
                />

                <Input
                  label="Department"
                  placeholder="Physical Education Department"
                  value={editDepartment}
                  onChangeText={setEditDepartment}
                  leftIcon="briefcase"
                />

                <Button
                  title="Save Class Changes"
                  variant="secondary"
                  onPress={handleConfirmSaveClassChanges}
                  loading={savingClassEdit}
                  disabled={savingClassEdit}
                />
              </View>

              {/* Enrolled Students Roster */}
              <View style={styles.rosterHeaderRow}>
                <Text style={[styles.sectionBoxTitle, { color: colors.textPrimary, marginBottom: 0 }]}>
                  Enrolled Students ({enrolledInSelectedClass.length})
                </Text>
                <Text style={[styles.rosterFormatHint, { color: colors.textMuted }]}>
                  ID Format: 202310668
                </Text>
              </View>

              {enrolledInSelectedClass.length === 0 ? (
                <View
                  style={[
                    styles.emptyRosterBox,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.borderLight,
                    },
                  ]}
                >
                  <Feather name="users" size={24} color={colors.textMuted} />
                  <Text style={[styles.emptyRosterText, { color: colors.textSecondary }]}>
                    No students currently assigned to {selectedClass?.section}.
                  </Text>
                </View>
              ) : (
                enrolledInSelectedClass.map((student) => {
                  const isEditingThisStudent = editingStudentId === student.id;
                  const formattedStudentNo = normalizeStudentNumber(student.studentNumber);

                  return (
                    <View
                      key={student.id}
                      style={[
                        styles.studentRosterCard,
                        {
                          backgroundColor: colors.surfaceSubtle,
                          borderColor: colors.borderLight,
                        },
                      ]}
                    >
                      <View style={styles.studentTopRow}>
                        <View
                          style={[
                            styles.studentInitialsCircle,
                            { backgroundColor: colors.primarySoft },
                          ]}
                        >
                          <Text style={[styles.studentInitialsText, { color: colors.primary }]}>
                            {student.initials}
                          </Text>
                        </View>
                        <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                          <Text style={[styles.studentFullName, { color: colors.textPrimary }]}>
                            {student.fullName}
                          </Text>
                          <Text style={[styles.studentEmailText, { color: colors.textSecondary }]}>
                            {student.email}
                          </Text>
                          <View style={styles.studentMetaRow}>
                            <View
                              style={[
                                styles.studentIdPill,
                                {
                                  backgroundColor: colors.primarySoft,
                                  borderColor: colors.primaryBorder,
                                },
                              ]}
                            >
                              <Text style={[styles.studentIdPillText, { color: colors.primary }]}>
                                ID: {formattedStudentNo}
                              </Text>
                            </View>
                            <Text style={[styles.studentSectionMeta, { color: colors.textMuted }]}>
                              {student.section || selectedClass?.section}
                            </Text>
                          </View>
                        </View>
                        <TouchableOpacity
                          style={[
                            styles.editStudentBtn,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                            },
                          ]}
                          onPress={() =>
                            isEditingThisStudent
                              ? setEditingStudentId(null)
                              : handleStartEditingStudent(student)
                          }
                        >
                          <Feather
                            name={isEditingThisStudent ? 'x' : 'edit-2'}
                            size={14}
                            color={colors.primary}
                          />
                        </TouchableOpacity>
                      </View>

                      {isEditingThisStudent ? (
                        <View
                          style={[
                            styles.studentEditForm,
                            { borderTopColor: colors.borderLight },
                          ]}
                        >
                          <Input
                            label="Student Full Name *"
                            placeholder="e.g. Maria Santos"
                            value={editStudentName}
                            onChangeText={setEditStudentName}
                            leftIcon="user"
                          />
                          <Input
                            label="9-Digit Student Number *"
                            placeholder="e.g. 202310668"
                            value={editStudentNumber}
                            onChangeText={setEditStudentNumber}
                            leftIcon="credit-card"
                            keyboardType="number-pad"
                          />
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '600',
                              color: colors.textPrimary,
                              marginBottom: 6,
                            }}
                          >
                            Assigned Section *
                          </Text>
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={{ gap: 8, paddingBottom: SPACING.sm }}
                          >
                            {selectableSections.map((sec) => {
                              const isSelected = editStudentSection === sec;
                              return (
                                <TouchableOpacity
                                  key={sec}
                                  onPress={() => setEditStudentSection(sec)}
                                  style={{
                                    paddingHorizontal: 12,
                                    paddingVertical: 7,
                                    borderRadius: RADIUS.full,
                                    borderWidth: 1,
                                    backgroundColor: isSelected ? colors.primary : colors.surface,
                                    borderColor: isSelected ? colors.primary : colors.border,
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 12,
                                      fontWeight: '700',
                                      color: isSelected ? '#FFFFFF' : colors.textPrimary,
                                    }}
                                  >
                                    {sec}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </ScrollView>
                          <View style={styles.modalFooter}>
                            <Button
                              title="Cancel"
                              variant="outline"
                              onPress={() => setEditingStudentId(null)}
                              style={{ flex: 1, marginRight: SPACING.sm }}
                            />
                            <Button
                              title="Save Student"
                              variant="secondary"
                              onPress={() => handleConfirmSaveStudentChanges(student.id)}
                              loading={savingStudentEdit}
                              disabled={savingStudentEdit}
                              style={{ flex: 1.4 }}
                            />
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add Class Modal */}
      <Modal
        visible={isModalOpen}
        transparent
        animationType="slide"
        onRequestClose={handleCloseCreateModal}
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
                onPress={handleCloseCreateModal}
                disabled={submitting}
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
                  onPress={handleCloseCreateModal}
                  disabled={submitting}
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
  headerBadgesRight: {
    flexDirection: 'row',
    alignItems: 'center',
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
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  deptName: {
    fontSize: 11,
  },
  tapHintText: {
    fontSize: 11,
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
  sectionBox: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    marginBottom: SPACING.md,
  },
  sectionBoxTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: SPACING.sm,
  },
  rosterHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  rosterFormatHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  emptyRosterBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: 8,
  },
  emptyRosterText: {
    fontSize: 12,
    textAlign: 'center',
  },
  studentRosterCard: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  studentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  studentInitialsCircle: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  studentInitialsText: {
    fontSize: 13,
    fontWeight: '800',
  },
  studentFullName: {
    fontSize: 13,
    fontWeight: '700',
  },
  studentEmailText: {
    fontSize: 11,
    marginTop: 1,
  },
  studentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  studentIdPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  studentIdPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  studentSectionMeta: {
    fontSize: 11,
  },
  editStudentBtn: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.xs,
  },
  studentEditForm: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
});
