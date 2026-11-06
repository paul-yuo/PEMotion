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

  const filtered = classes.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.section.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q)
    );
  });

  const handleCreate = async () => {
    if (!code.trim() || !name.trim() || !section.trim()) {
      Alert.alert('Missing Fields', 'Please fill in Course Code, Subject Name, and Section Name.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateClass({
        code: code.trim(),
        name: name.trim(),
        section: section.trim(),
        department: department.trim(),
      });
      Alert.alert(
        'Class Section Created',
        `Section "${section.trim()}" has been published and is immediately available in teacher activity assignment dropdowns.`
      );
      setSection('');
      setIsModalOpen(false);
    } catch (err) {
      Alert.alert(
        'Failed to Create Class',
        err instanceof Error ? err.message : 'Could not create class section.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Search and Action Bar */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.borderLight }]}>
        <View style={[styles.searchBar, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Feather name="search" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            placeholder="Search class sections, course codes..."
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
          <Feather name="plus-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.addBtnText}>Add Class Section</Text>
        </TouchableOpacity>
      </View>

      {/* Classes List */}
      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {filtered.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="book-open" size={40} color={GREEN_PALETTE[400]} style={{ marginBottom: 12 }} />
            <Text style={styles.emptyTitle}>No Class Sections Found</Text>
            <Text style={styles.emptyText}>
              Add course sections above so PE instructors can assign activities directly to student cohorts.
            </Text>
          </View>
        ) : (
          filtered.map((c) => (
            <View key={c.id} style={styles.classCard}>
              <View style={styles.classHeader}>
                <View style={styles.courseBadge}>
                  <Text style={styles.courseBadgeText}>{c.code}</Text>
                </View>
                <View style={styles.studentsBadge}>
                  <Feather name="users" size={12} color={COLORS.primary} style={{ marginRight: 4 }} />
                  <Text style={styles.studentsBadgeText}>{c.totalStudents} Students</Text>
                </View>
              </View>

              <Text style={styles.sectionTitle}>{c.section}</Text>
              <Text style={styles.courseName}>{c.name}</Text>
              <Text style={styles.deptName}>{c.department}</Text>
            </View>
          ))
        )}
      </ScrollView>

      {/* Add Class Modal */}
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
                <Text style={styles.modalTitle}>Add New Class Section</Text>
                <Text style={styles.modalSubtitle}>Creates section for student enrollment and activities</Text>
              </View>
              <TouchableOpacity onPress={() => setIsModalOpen(false)}>
                <Feather name="x" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Input
              label="Course Code *"
              placeholder="e.g. PE 1 or PATHFit 1"
              value={code}
              onChangeText={setCode}
              leftIcon="book"
            />

            <Input
              label="Subject Title *"
              placeholder="e.g. Movement Enhancement"
              value={name}
              onChangeText={setName}
              leftIcon="award"
            />

            <Input
              label="Section Designation *"
              placeholder="e.g. BSIT 1A - PE 1"
              value={section}
              onChangeText={setSection}
              leftIcon="users"
            />

            <Input
              label="Department"
              placeholder="Physical Education Department"
              value={department}
              onChangeText={setDepartment}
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
                title="Save Section"
                variant="secondary"
                onPress={handleCreate}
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
  classCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.card,
  },
  classHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  courseBadge: {
    backgroundColor: GREEN_PALETTE[100],
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  courseBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  studentsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  studentsBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  courseName: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  deptName: {
    fontSize: 11,
    color: COLORS.textMuted,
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
