import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, GREEN_PALETTE } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Activity, ActivityRubric, ExerciseType } from '../../types';
import { Button } from '../common/Button';
import { Input } from '../common/Input';

interface CreateActivityModalProps {
  visible: boolean;
  availableClasses?: string[];
  onClose: () => void;
  onCreateActivity: (newActivity: Activity) => void;
}

const EXERCISES: ExerciseType[] = [
  'Squat',
  'Push-up',
  'Jumping Jack',
  'Lunges',
  'Plank',
];

const DEFAULT_SECTIONS = [
  'BSIT 1A - PE 1',
  'BSIT 1B - PE 1',
  'BSCS 1A - PE 1',
  'BSEMC 1A - PE 1',
];

function formatFutureDate(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const RUBRIC_PRESETS: Array<{
  name: string;
  completionWeight: number;
  formWeight: number;
  minFormThreshold: number;
}> = [
  {
    name: 'Balanced (70/30)',
    completionWeight: 70,
    formWeight: 30,
    minFormThreshold: 60,
  },
  {
    name: 'Technique Focus (50/50)',
    completionWeight: 50,
    formWeight: 50,
    minFormThreshold: 70,
  },
  {
    name: 'Endurance Challenge (80/20)',
    completionWeight: 80,
    formWeight: 20,
    minFormThreshold: 50,
  },
];

export const CreateActivityModal: React.FC<CreateActivityModalProps> = ({
  visible,
  availableClasses,
  onClose,
  onCreateActivity,
}) => {
  const { colors } = useTheme();
  const sectionsList =
    availableClasses && availableClasses.length > 0
      ? availableClasses
      : DEFAULT_SECTIONS;

  const [selectedExercise, setSelectedExercise] = useState<ExerciseType>('Squat');
  const [selectedSection, setSelectedSection] = useState(sectionsList[0]);
  const [isSectionPickerOpen, setIsSectionPickerOpen] = useState(false);

  // Strict numeric reps / duration
  const [targetNumber, setTargetNumber] = useState('20');

  // Structured submission deadline date
  const [dueDate, setDueDate] = useState(() => formatFutureDate(7));
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  // Rubric Configuration
  const [activePreset, setActivePreset] = useState('Balanced (70/30)');
  const [completionWeight, setCompletionWeight] = useState(70);
  const [formWeight, setFormWeight] = useState(30);
  const [minFormThreshold, setMinFormThreshold] = useState(60);

  const [instructions, setInstructions] = useState('');

  const handleExerciseChange = (ex: ExerciseType) => {
    setSelectedExercise(ex);
    if (ex === 'Plank') {
      setTargetNumber('30');
    } else {
      setTargetNumber('20');
    }
  };

  const handleApplyPreset = (preset: typeof RUBRIC_PRESETS[0]) => {
    setActivePreset(preset.name);
    setCompletionWeight(preset.completionWeight);
    setFormWeight(preset.formWeight);
    setMinFormThreshold(preset.minFormThreshold);
  };

  const adjustCompletionWeight = (delta: number) => {
    const nextComp = Math.max(10, Math.min(90, completionWeight + delta));
    setCompletionWeight(nextComp);
    setFormWeight(100 - nextComp);
    setActivePreset('Custom Rubric');
  };

  const handleSubmit = () => {
    const numericTarget = parseInt(targetNumber, 10);
    if (!numericTarget || numericTarget <= 0) {
      Alert.alert(
        'Invalid Target Value',
        selectedExercise === 'Plank'
          ? 'Please enter a hold duration greater than 0 seconds.'
          : 'Please enter a target repetition count greater than 0.'
      );
      return;
    }

    if (!dueDate.trim()) {
      Alert.alert('Missing Deadline', 'Please set a valid submission deadline.');
      return;
    }

    const targetDesc =
      selectedExercise === 'Plank'
        ? `Hold for ${numericTarget} seconds`
        : `${numericTarget} repetitions`;

    const rubric: ActivityRubric = {
      completionWeight,
      formWeight,
      minFormThreshold,
      presetName: activePreset,
    };

    const activity: Activity = {
      id: `act-${Date.now()}`,
      title: selectedExercise,
      exerciseType: selectedExercise,
      section: selectedSection,
      targetDescription: targetDesc,
      targetValue: numericTarget,
      targetCount: numericTarget,
      rubric,
      dueDate: dueDate.trim(),
      status: 'Ongoing',
      submittedCount: 0,
      totalStudents: 30,
      instructions:
        instructions.trim() ||
        'Follow the posture guidelines and maintain steady form.',
    };

    onCreateActivity(activity);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <View style={[styles.modalContainer, { backgroundColor: colors.surface }]}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Create PE Activity</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Define target goals, section, and assessment rubrics
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}>
              <Feather name="x" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Core Exercise Selector */}
            <Text style={styles.label}>Select Core Exercise</Text>
            <View style={styles.exerciseSelector}>
              {EXERCISES.map((ex) => (
                <TouchableOpacity
                  key={ex}
                  style={[
                    styles.exerciseChip,
                    selectedExercise === ex && styles.exerciseChipActive,
                  ]}
                  onPress={() => handleExerciseChange(ex)}
                >
                  <Text
                    style={[
                      styles.exerciseChipText,
                      selectedExercise === ex && styles.exerciseChipTextActive,
                    ]}
                  >
                    {ex}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Feature 2: Admin-Managed Section Dropdown */}
            <Text style={styles.label}>Assigned Section</Text>
            <TouchableOpacity
              style={styles.dropdownTrigger}
              onPress={() => setIsSectionPickerOpen(true)}
              activeOpacity={0.7}
            >
              <View style={styles.dropdownValueRow}>
                <Feather
                  name="users"
                  size={16}
                  color={COLORS.primary}
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.dropdownValueText}>{selectedSection}</Text>
              </View>
              <Feather
                name="chevron-down"
                size={18}
                color={COLORS.textSecondary}
              />
            </TouchableOpacity>

            {/* Feature 3: Strict Numeric Repetitions / Duration Field */}
            <View style={styles.targetFieldContainer}>
              <View style={styles.targetLabelRow}>
                <Text style={styles.label}>
                  {selectedExercise === 'Plank'
                    ? 'Target Hold Duration'
                    : 'Target Repetitions'}
                </Text>
                <View style={styles.unitBadge}>
                  <Text style={styles.unitBadgeText}>
                    {selectedExercise === 'Plank' ? 'seconds' : 'repetitions'}
                  </Text>
                </View>
              </View>

              <Input
                label=""
                value={targetNumber}
                onChangeText={(text) =>
                  setTargetNumber(text.replace(/[^0-9]/g, ''))
                }
                placeholder={selectedExercise === 'Plank' ? '30' : '20'}
                keyboardType="number-pad"
                leftIcon="target"
                containerStyle={{ marginBottom: SPACING.md }}
              />
            </View>

            {/* Feature 4: Structured Submission Deadline Date Field */}
            <Text style={styles.label}>Submission Deadline</Text>
            <TouchableOpacity
              style={styles.dropdownTrigger}
              onPress={() => setIsDatePickerOpen(true)}
              activeOpacity={0.7}
            >
              <View style={styles.dropdownValueRow}>
                <Feather
                  name="calendar"
                  size={16}
                  color={COLORS.primary}
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.dropdownValueText}>{dueDate}</Text>
              </View>
              <Feather
                name="chevron-down"
                size={18}
                color={COLORS.textSecondary}
              />
            </TouchableOpacity>

            {/* Feature 5: Rubrics & Assessment Criteria Builder */}
            <View style={styles.rubricCard}>
              <View style={styles.rubricHeader}>
                <Feather
                  name="sliders"
                  size={16}
                  color={COLORS.primary}
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.rubricTitle}>Assessment Rubric & Weights</Text>
              </View>
              <Text style={styles.rubricSubtitle}>
                Preliminary scores are calculated directly using this criteria.
              </Text>

              {/* Rubric Presets */}
              <View style={styles.presetRow}>
                {RUBRIC_PRESETS.map((p) => {
                  const isSelected = activePreset === p.name;
                  return (
                    <TouchableOpacity
                      key={p.name}
                      style={[
                        styles.presetChip,
                        isSelected && styles.presetChipActive,
                      ]}
                      onPress={() => handleApplyPreset(p)}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          isSelected && styles.presetChipTextActive,
                        ]}
                      >
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Stepper Weights */}
              <View style={styles.weightSliders}>
                <View style={styles.weightItem}>
                  <Text style={styles.weightLabel}>
                    Completion: <Text style={styles.weightValue}>{completionWeight}%</Text>
                  </Text>
                  <View style={styles.stepperRow}>
                    <TouchableOpacity
                      style={styles.stepperBtn}
                      onPress={() => adjustCompletionWeight(-5)}
                    >
                      <Feather name="minus" size={14} color={COLORS.textPrimary} />
                    </TouchableOpacity>
                    <Text style={styles.stepperText}>{completionWeight}%</Text>
                    <TouchableOpacity
                      style={styles.stepperBtn}
                      onPress={() => adjustCompletionWeight(5)}
                    >
                      <Feather name="plus" size={14} color={COLORS.textPrimary} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.weightItem}>
                  <Text style={styles.weightLabel}>
                    Technique Form: <Text style={styles.weightValue}>{formWeight}%</Text>
                  </Text>
                  <View style={styles.stepperRow}>
                    <TouchableOpacity
                      style={styles.stepperBtn}
                      onPress={() => adjustCompletionWeight(5)}
                    >
                      <Feather name="minus" size={14} color={COLORS.textPrimary} />
                    </TouchableOpacity>
                    <Text style={styles.stepperText}>{formWeight}%</Text>
                    <TouchableOpacity
                      style={styles.stepperBtn}
                      onPress={() => adjustCompletionWeight(-5)}
                    >
                      <Feather name="plus" size={14} color={COLORS.textPrimary} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              {/* Minimum Form Threshold */}
              <View style={styles.thresholdContainer}>
                <Text style={styles.thresholdLabel}>
                  Minimum Form Threshold (required for technique points):
                </Text>
                <View style={styles.thresholdPills}>
                  {[50, 60, 70, 80].map((th) => (
                    <TouchableOpacity
                      key={th}
                      style={[
                        styles.thresholdPill,
                        minFormThreshold === th && styles.thresholdPillActive,
                      ]}
                      onPress={() => {
                        setMinFormThreshold(th);
                        setActivePreset('Custom Rubric');
                      }}
                    >
                      <Text
                        style={[
                          styles.thresholdPillText,
                          minFormThreshold === th && styles.thresholdPillTextActive,
                        ]}
                      >
                        {th}%
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>

            {/* Instructions */}
            <Input
              label="Instructions / Guidelines"
              value={instructions}
              onChangeText={setInstructions}
              placeholder="Enter posture guidance and execution requirements for students..."
              multiline
              numberOfLines={3}
              containerStyle={{ marginBottom: SPACING.lg }}
            />
          </ScrollView>

          {/* Footer Actions */}
          <View style={styles.footer}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={onClose}
              style={{ flex: 1, marginRight: SPACING.sm }}
            />
            <Button
              title="Publish Activity"
              variant="secondary"
              onPress={handleSubmit}
              style={{ flex: 1.4 }}
            />
          </View>
        </View>
      </View>

      {/* Section Picker Modal */}
      <Modal
        visible={isSectionPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsSectionPickerOpen(false)}
      >
        <TouchableOpacity
          style={styles.subModalOverlay}
          activeOpacity={1}
          onPress={() => setIsSectionPickerOpen(false)}
        >
          <View style={styles.pickerModalCard}>
            <View style={styles.pickerModalHeader}>
              <Text style={styles.pickerModalTitle}>Select Class Section</Text>
              <TouchableOpacity onPress={() => setIsSectionPickerOpen(false)}>
                <Feather name="x" size={18} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 240 }}>
              {sectionsList.map((sec) => (
                <TouchableOpacity
                  key={sec}
                  style={[
                    styles.pickerOption,
                    selectedSection === sec && styles.pickerOptionActive,
                  ]}
                  onPress={() => {
                    setSelectedSection(sec);
                    setIsSectionPickerOpen(false);
                  }}
                >
                  <Text
                    style={[
                      styles.pickerOptionText,
                      selectedSection === sec && styles.pickerOptionTextActive,
                    ]}
                  >
                    {sec}
                  </Text>
                  {selectedSection === sec ? (
                    <Feather name="check" size={16} color={COLORS.primary} />
                  ) : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Date Quick Selector Modal */}
      <Modal
        visible={isDatePickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsDatePickerOpen(false)}
      >
        <TouchableOpacity
          style={styles.subModalOverlay}
          activeOpacity={1}
          onPress={() => setIsDatePickerOpen(false)}
        >
          <View style={styles.pickerModalCard}>
            <View style={styles.pickerModalHeader}>
              <Text style={styles.pickerModalTitle}>Select Submission Deadline</Text>
              <TouchableOpacity onPress={() => setIsDatePickerOpen(false)}>
                <Feather name="x" size={18} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>
            {[
              { label: 'In 3 Days', val: formatFutureDate(3) },
              { label: 'In 1 Week (Recommended)', val: formatFutureDate(7) },
              { label: 'In 2 Weeks', val: formatFutureDate(14) },
              { label: 'In 1 Month', val: formatFutureDate(30) },
            ].map((d) => (
              <TouchableOpacity
                key={d.val}
                style={[
                  styles.pickerOption,
                  dueDate === d.val && styles.pickerOptionActive,
                ]}
                onPress={() => {
                  setDueDate(d.val);
                  setIsDatePickerOpen(false);
                }}
              >
                <View>
                  <Text
                    style={[
                      styles.pickerOptionText,
                      dueDate === d.val && styles.pickerOptionTextActive,
                    ]}
                  >
                    {d.val}
                  </Text>
                  <Text style={styles.pickerOptionSub}>{d.label}</Text>
                </View>
                {dueDate === d.val ? (
                  <Feather name="check" size={16} color={COLORS.primary} />
                ) : null}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    maxHeight: '90%',
    padding: SPACING.lg,
    ...SHADOWS.modal,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: SPACING.xs,
  },
  body: {
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  exerciseSelector: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  exerciseChip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSubtle,
  },
  exerciseChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  exerciseChipText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  exerciseChipTextActive: {
    color: COLORS.textInverse,
    fontWeight: '700',
  },
  dropdownTrigger: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    marginBottom: SPACING.md,
  },
  dropdownValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropdownValueText: {
    fontSize: 14,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  targetFieldContainer: {
    marginBottom: SPACING.xs,
  },
  targetLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  unitBadge: {
    backgroundColor: GREEN_PALETTE[100],
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  unitBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    textTransform: 'uppercase',
  },
  rubricCard: {
    backgroundColor: GREEN_PALETTE[50],
    borderWidth: 1,
    borderColor: GREEN_PALETTE[200],
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  rubricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  rubricTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  rubricSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: SPACING.sm,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: SPACING.sm,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: GREEN_PALETTE[200],
  },
  presetChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  presetChipTextActive: {
    color: COLORS.textInverse,
    fontWeight: '700',
  },
  weightSliders: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginBottom: SPACING.sm,
  },
  weightItem: {
    flex: 1,
  },
  weightLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  weightValue: {
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: GREEN_PALETTE[200],
    overflow: 'hidden',
  },
  stepperBtn: {
    padding: 6,
    backgroundColor: GREEN_PALETTE[100],
  },
  stepperText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  thresholdContainer: {
    marginTop: 4,
  },
  thresholdLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  thresholdPills: {
    flexDirection: 'row',
    gap: 8,
  },
  thresholdPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: GREEN_PALETTE[200],
  },
  thresholdPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  thresholdPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  thresholdPillTextActive: {
    color: COLORS.textInverse,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  pickerModalCard: {
    width: '100%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    ...SHADOWS.modal,
  },
  pickerModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    paddingBottom: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  pickerModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  pickerOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  pickerOptionActive: {
    backgroundColor: GREEN_PALETTE[50],
  },
  pickerOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pickerOptionTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  pickerOptionSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
});
