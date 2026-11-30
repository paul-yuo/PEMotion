import React, { useState, useMemo, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RADIUS, SHADOWS, SPACING, ThemeColors } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import {
  Activity,
  ActivityRubric,
  ALL_EXERCISE_TYPES,
  ExerciseType,
  isTimedHoldExercise,
  RubricCriterion,
  TeacherClassAccessRequest,
  UserProfileRecord,
} from '../../types';
import {
  AdminClassModel,
  resolveTeacherSectionAccess,
} from '../../services/backendMappers';
import { parseRubricText } from '../../utils/poseAssessmentEngine';
import { validateAndFormatDeadline } from '../../utils/deadlineReminder';
import { Button } from '../common/Button';
import { Input } from '../common/Input';

interface CreateActivityModalProps {
  visible: boolean;
  availableClasses?: string[];
  initialSection?: string;
  enrolledStudentCountsBySection?: Record<string, number>;
  teacherProfile?: UserProfileRecord | null;
  adminClasses?: AdminClassModel[];
  teacherClassRequests?: TeacherClassAccessRequest[];
  onRequestClassAccess?: (section: string) => Promise<unknown> | void;
  onClose: () => void;
  onCreateActivity: (newActivity: Activity) => void | Promise<boolean | void>;
}

const EXERCISES: ExerciseType[] = ALL_EXERCISE_TYPES;

const DEFAULT_SECTIONS = [
  'BSIT 1A - PE 1',
  'BSIT 1B - PE 1',
  'BSCS 1A - PE 1',
  'BSEMC 1A - PE 1',
];

function getFutureDateIso(daysFromNow: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysFromNow);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatIsoToDisplayDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getRelativeDaysLabel(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (isNaN(parsed.getTime())) return '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round(
    (parsed.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays === 0) return 'Due Today';
  if (diffDays === 1) return 'In 1 day';
  if (diffDays > 1) return `In ${diffDays} days`;
  return `${Math.abs(diffDays)} days ago`;
}

type RubricTabMode = 'presets' | 'custom' | 'import';

const RUBRIC_PRESETS: Array<{
  name: string;
  label: string;
  description: string;
  completionWeight: number;
  formWeight: number;
  cadenceWeight: number;
  minFormThreshold: number;
}> = [
  {
    name: 'Balanced (70/30)',
    label: 'Standard Athletic (70/30)',
    description: '70% Completion / 30% Form, Min 60% Form',
    completionWeight: 70,
    formWeight: 30,
    cadenceWeight: 0,
    minFormThreshold: 60,
  },
  {
    name: 'Technique Focus (50/50)',
    label: 'Technique Mastery (50/50)',
    description: '50% Completion / 50% Form, Min 70% Form',
    completionWeight: 50,
    formWeight: 50,
    cadenceWeight: 0,
    minFormThreshold: 70,
  },
  {
    name: 'Endurance Challenge (80/20)',
    label: 'Endurance Challenge (80/20)',
    description: '80% Completion / 20% Form, Min 50% Form',
    completionWeight: 80,
    formWeight: 20,
    cadenceWeight: 0,
    minFormThreshold: 50,
  },
];

export const CreateActivityModal: React.FC<CreateActivityModalProps> = ({
  visible,
  availableClasses,
  initialSection,
  enrolledStudentCountsBySection,
  teacherProfile,
  adminClasses = [],
  teacherClassRequests = [],
  onRequestClassAccess,
  onClose,
  onCreateActivity,
}) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sectionsList =
    availableClasses && availableClasses.length > 0
      ? availableClasses
      : DEFAULT_SECTIONS;

  const approvedSections = useMemo(
    () =>
      sectionsList.filter(
        (sec) =>
          resolveTeacherSectionAccess(
            sec,
            teacherProfile,
            adminClasses,
            teacherClassRequests
          ).canSelect
      ),
    [sectionsList, teacherProfile, adminClasses, teacherClassRequests]
  );

  const [selectedExercise, setSelectedExercise] = useState<ExerciseType>('Squat');
  const [selectedSection, setSelectedSection] = useState(
    () =>
      (initialSection && approvedSections.includes(initialSection)
        ? initialSection
        : approvedSections[0]) || ''
  );
  const [isSectionPickerOpen, setIsSectionPickerOpen] = useState(false);
  const [requestingSection, setRequestingSection] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [prevSyncKey, setPrevSyncKey] = useState(
    `${visible ? '1' : '0'}:${initialSection || ''}:${approvedSections.join('|')}`
  );

  const currentSyncKey = `${visible ? '1' : '0'}:${initialSection || ''}:${approvedSections.join('|')}`;
  if (currentSyncKey !== prevSyncKey) {
    setPrevSyncKey(currentSyncKey);
    if (visible && initialSection && approvedSections.includes(initialSection)) {
      if (selectedSection !== initialSection) {
        setSelectedSection(initialSection);
      }
    } else if (!selectedSection || !approvedSections.includes(selectedSection)) {
      const next = approvedSections[0] || '';
      if (selectedSection !== next) {
        setSelectedSection(next);
      }
    }
  }

  const handleRequestClassSection = async (section: string) => {
    if (!onRequestClassAccess) return;
    setRequestingSection(section);
    try {
      await onRequestClassAccess(section);
      Alert.alert(
        'Class Application Sent',
        `Your request to apply for "${section}" has been submitted to the Administrator. You will receive a notification once it is approved.`
      );
    } catch (err) {
      Alert.alert(
        'Request Failed',
        err instanceof Error
          ? err.message
          : 'Could not submit class access request.'
      );
    } finally {
      setRequestingSection(null);
    }
  };

  // Strict numeric reps / duration (unified 15-rep default for repetition exercises)
  const [targetNumber, setTargetNumber] = useState('15');

  // Interactive Date & Exact Time Field State (Part A)
  const [dateInputText, setDateInputText] = useState(() => getFutureDateIso(7));
  const [timeInputText, setTimeInputText] = useState('11:59');
  const [timePeriod, setTimePeriod] = useState<'AM' | 'PM'>('PM');
  const [dueDate, setDueDate] = useState(() => {
    const initial = validateAndFormatDeadline(getFutureDateIso(7), '11:59', 'PM');
    return (
      initial.formattedDueDate ||
      `${formatIsoToDisplayDate(getFutureDateIso(7))}, 11:59 PM`
    );
  });
  const [dateError, setDateError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);
  const [calendarViewDate, setCalendarViewDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // CoGrader-Style Rubric Configuration (Part B)
  const [rubricTab, setRubricTab] = useState<RubricTabMode>('presets');
  const [activePreset, setActivePreset] = useState('Balanced (70/30)');
  const [completionWeight, setCompletionWeight] = useState(70);
  const [formWeight, setFormWeight] = useState(30);
  const [cadenceWeight, setCadenceWeight] = useState(0);
  const [minFormThreshold, setMinFormThreshold] = useState(60);
  const [rubricImportText, setRubricImportText] = useState(
    'Completion: 60%, Form: 30%, Cadence: 10%, Min Form: 70%'
  );
  const [importStatusMsg, setImportStatusMsg] = useState<string | null>(null);

  const [instructions, setInstructions] = useState('');

  const resetForm = () => {
    const defaultIso = getFutureDateIso(7);
    const defaultDeadline = validateAndFormatDeadline(defaultIso, '11:59', 'PM');
    setSelectedExercise('Squat');
    setTargetNumber('15');
    setDateInputText(defaultIso);
    setTimeInputText('11:59');
    setTimePeriod('PM');
    setDueDate(
      defaultDeadline.formattedDueDate ||
        `${formatIsoToDisplayDate(defaultIso)}, 11:59 PM`
    );
    setDateError(null);
    setTimeError(null);
    setRubricTab('presets');
    setActivePreset('Balanced (70/30)');
    setCompletionWeight(70);
    setFormWeight(30);
    setCadenceWeight(0);
    setMinFormThreshold(60);
    setRubricImportText(
      'Completion: 60%, Form: 30%, Cadence: 10%, Min Form: 70%'
    );
    setImportStatusMsg(null);
    setInstructions('');
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    resetForm();
    onClose();
  };

  const weightsSum = completionWeight + formWeight + cadenceWeight;
  const isWeightsValid = weightsSum === 100;

  const handleExerciseChange = (ex: ExerciseType) => {
    setSelectedExercise(ex);
    if (isTimedHoldExercise(ex)) {
      setTargetNumber('30');
    } else {
      setTargetNumber('15');
    }
  };

  const syncDeadlineState = (
    nextDate: string,
    nextTime: string,
    nextPeriod: 'AM' | 'PM'
  ) => {
    const result = validateAndFormatDeadline(nextDate, nextTime, nextPeriod);
    setDateError(result.dateError);
    setTimeError(result.timeError);
    if (!result.dateError && !result.timeError && result.formattedDueDate) {
      setDueDate(result.formattedDueDate);
    }
  };

  // Interactive Date & Time Validation & Formatting (Part A)
  const handleDateChange = (rawText: string) => {
    const cleaned = rawText.replace(/[^0-9-]/g, '');
    setDateInputText(cleaned);
    syncDeadlineState(cleaned, timeInputText, timePeriod);
  };

  const handleTimeChange = (rawText: string) => {
    const cleaned = rawText.replace(/[^0-9:]/g, '');
    setTimeInputText(cleaned);
    syncDeadlineState(dateInputText, cleaned, timePeriod);
  };

  const handleTimePeriodChange = (nextPeriod: 'AM' | 'PM') => {
    setTimePeriod(nextPeriod);
    syncDeadlineState(dateInputText, timeInputText, nextPeriod);
  };

  // Calendar grid helper
  const calendarDays = useMemo(() => {
    const year = calendarViewDate.getFullYear();
    const month = calendarViewDate.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null; isPast: boolean }> = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, iso: null, isPast: false });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let day = 1; day <= daysInMonth; day++) {
      const cellDate = new Date(year, month, day);
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({
        day,
        iso,
        isPast: cellDate < today,
      });
    }
    return cells;
  }, [calendarViewDate]);

  // Rubric Handlers (Part B)
  const handleApplyPreset = (preset: (typeof RUBRIC_PRESETS)[0]) => {
    setActivePreset(preset.name);
    setCompletionWeight(preset.completionWeight);
    setFormWeight(preset.formWeight);
    setCadenceWeight(preset.cadenceWeight);
    setMinFormThreshold(preset.minFormThreshold);
    setImportStatusMsg(null);
  };

  const adjustWeightField = (
    field: 'completion' | 'form' | 'cadence',
    delta: number
  ) => {
    setActivePreset('Custom Rubric');
    setImportStatusMsg(null);
    if (field === 'completion') {
      const next = Math.max(0, Math.min(100, completionWeight + delta));
      setCompletionWeight(next);
      if (cadenceWeight === 0) {
        setFormWeight(Math.max(0, 100 - next));
      }
    } else if (field === 'form') {
      const next = Math.max(0, Math.min(100, formWeight + delta));
      setFormWeight(next);
      if (cadenceWeight === 0) {
        setCompletionWeight(Math.max(0, 100 - next));
      }
    } else {
      const next = Math.max(0, Math.min(100, cadenceWeight + delta));
      setCadenceWeight(next);
    }
  };

  const handleAutoBalanceWeights = () => {
    const remainingForForm = Math.max(0, 100 - completionWeight - cadenceWeight);
    if (completionWeight + cadenceWeight <= 100) {
      setFormWeight(remainingForForm);
    } else {
      setCadenceWeight(0);
      setFormWeight(Math.max(0, 100 - completionWeight));
    }
    setActivePreset('Custom Rubric');
  };

  const handleParseRubricImport = () => {
    if (!rubricImportText.trim()) {
      Alert.alert(
        'Empty Rubric Text',
        'Please paste your grading rubric criteria (e.g., "Completion: 60%, Form: 40%, Min: 70%").'
      );
      return;
    }
    const parsed = parseRubricText(rubricImportText);
    setCompletionWeight(parsed.completionWeight);
    setFormWeight(parsed.formWeight);
    setCadenceWeight(parsed.cadenceWeight);
    setMinFormThreshold(parsed.minFormThreshold);
    setActivePreset('Imported CoGrader Rubric');
    const total =
      parsed.completionWeight + parsed.formWeight + parsed.cadenceWeight;
    setImportStatusMsg(
      `Applied: ${parsed.completionWeight}% Completion, ${parsed.formWeight}% Form${
        parsed.cadenceWeight > 0 ? `, ${parsed.cadenceWeight}% Cadence` : ''
      } (Min Form ${parsed.minFormThreshold}%, Sum = ${total}%)`
    );
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    const sectionAccess = resolveTeacherSectionAccess(
      selectedSection,
      teacherProfile,
      adminClasses,
      teacherClassRequests
    );
    if (!selectedSection || !sectionAccess.canSelect) {
      Alert.alert(
        'Class Section Approval Required',
        'You are not yet assigned to this class section. Please tap "Assigned Section" and press "Request to Apply" so the Administrator can approve your access first.'
      );
      return;
    }

    const numericTarget = parseInt(targetNumber, 10);
    const isTimedHold = isTimedHoldExercise(selectedExercise);
    if (!numericTarget || numericTarget <= 0) {
      Alert.alert(
        'Invalid Target Value',
        isTimedHold
          ? 'Please enter a hold duration greater than 0 seconds.'
          : 'Please enter a target repetition count greater than 0.'
      );
      return;
    }

    const deadlineCheck = validateAndFormatDeadline(
      dateInputText,
      timeInputText,
      timePeriod
    );
    if (
      deadlineCheck.dateError ||
      deadlineCheck.timeError ||
      !deadlineCheck.formattedDueDate
    ) {
      setDateError(deadlineCheck.dateError);
      setTimeError(deadlineCheck.timeError);
      Alert.alert(
        'Invalid Submission Deadline',
        deadlineCheck.dateError ||
          deadlineCheck.timeError ||
          'Please enter a valid future deadline date (YYYY-MM-DD) and exact time (HH:MM).'
      );
      return;
    }

    // Auto-parse rubric import text on submit if user edited it without tapping Parse & Apply
    let finalCompletionWeight = completionWeight;
    let finalFormWeight = formWeight;
    let finalCadenceWeight = cadenceWeight;
    let finalMinFormThreshold = minFormThreshold;
    let finalPresetName = activePreset;

    if (rubricTab === 'import' && !importStatusMsg && rubricImportText.trim()) {
      const parsed = parseRubricText(rubricImportText);
      finalCompletionWeight = parsed.completionWeight;
      finalFormWeight = parsed.formWeight;
      finalCadenceWeight = parsed.cadenceWeight;
      finalMinFormThreshold = parsed.minFormThreshold;
      finalPresetName = 'Imported CoGrader Rubric';
    }

    const finalWeightsSum =
      finalCompletionWeight + finalFormWeight + finalCadenceWeight;
    if (finalWeightsSum !== 100) {
      Alert.alert(
        'Rubric Weights Must Sum to 100%',
        `Your current rubric weights sum to ${finalWeightsSum}%. Please adjust Completion, Form, and Cadence weights so their total equals 100%.`
      );
      return;
    }

    const targetDesc = isTimedHold
      ? `Hold for ${numericTarget} seconds`
      : `${numericTarget} repetitions`;

    const criteria: RubricCriterion[] = [
      {
        id: 'completion',
        name: isTimedHold
          ? 'Valid Hold Duration'
          : 'Repetition Completion',
        weight: finalCompletionWeight,
        description: `Target: ${targetDesc}`,
      },
      {
        id: 'form',
        name: 'Form & Posture Accuracy',
        weight: finalFormWeight,
        description: `Minimum biomechanical form gate: ${finalMinFormThreshold}%`,
      },
    ];

    if (finalCadenceWeight > 0) {
      criteria.push({
        id: 'cadence',
        name: 'Cadence & Rhythm Consistency',
        weight: finalCadenceWeight,
        description: 'Steady repetition tempo and controlled movement pacing',
      });
    }

    const rubric: ActivityRubric = {
      completionWeight: finalCompletionWeight,
      formWeight: finalFormWeight,
      ...(finalCadenceWeight > 0 ? { cadenceWeight: finalCadenceWeight } : {}),
      minFormThreshold: finalMinFormThreshold,
      presetName: finalPresetName,
      criteria,
      ...(rubricTab === 'import' && rubricImportText.trim()
        ? { rubricText: rubricImportText.trim() }
        : {}),
    };

    const matchedClass = adminClasses.find(
      (c) =>
        c.section.trim().toLowerCase() === selectedSection.trim().toLowerCase()
    );
    const enrolledCount =
      enrolledStudentCountsBySection?.[selectedSection] ??
      matchedClass?.totalStudents ??
      30;

    const activity: Activity = {
      id: `act-${Date.now()}`,
      title: selectedExercise,
      exerciseType: selectedExercise,
      section: selectedSection,
      targetDescription: targetDesc,
      targetValue: numericTarget,
      targetCount: numericTarget,
      rubric,
      dueDate: deadlineCheck.formattedDueDate,
      status: 'Ongoing',
      submittedCount: 0,
      totalStudents: Math.max(1, enrolledCount),
      instructions:
        instructions.trim() ||
        'Follow the posture guidelines and maintain steady form.',
    };

    setIsSubmitting(true);
    try {
      const result = await onCreateActivity(activity);
      if (result === false) {
        return;
      }
      resetForm();
      onClose();
    } catch (err) {
      Alert.alert(
        'Activity Creation Failed',
        err instanceof Error
          ? err.message
          : 'Could not publish this activity. Please check your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleCloseModal}
    >
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.modalContainer, { backgroundColor: colors.surface }]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1, marginRight: SPACING.sm }}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                Create PE Activity
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Define target goals, deadline, and CoGrader assessment rubric
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleCloseModal}
              disabled={isSubmitting}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceSubtle, opacity: isSubmitting ? 0.45 : 1 },
              ]}
            >
              <Feather name="x" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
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

            {/* Admin-Managed Section Dropdown */}
            <Text style={styles.label}>Assigned Section</Text>
            <TouchableOpacity
              style={[
                styles.dropdownTrigger,
                !selectedSection && { borderColor: colors.warning },
              ]}
              onPress={() => setIsSectionPickerOpen(true)}
              activeOpacity={0.7}
            >
              <View style={[styles.dropdownValueRow, { flex: 1 }]}>
                <Feather
                  name={selectedSection ? 'users' : 'lock'}
                  size={16}
                  color={selectedSection ? colors.primary : colors.warning}
                  style={{ marginRight: 8 }}
                />
                <Text
                  style={[
                    styles.dropdownValueText,
                    !selectedSection && { color: colors.warning },
                  ]}
                  numberOfLines={1}
                >
                  {selectedSection || 'No Approved Class — Tap to Request Access'}
                </Text>
              </View>
              <Feather
                name="chevron-down"
                size={18}
                color={colors.textSecondary}
              />
            </TouchableOpacity>

            {/* Strict Numeric Repetitions / Duration Field */}
            <View style={styles.targetFieldContainer}>
              <View style={styles.targetLabelRow}>
                <Text style={styles.label}>
                  {isTimedHoldExercise(selectedExercise)
                    ? 'Target Hold Duration'
                    : 'Target Repetitions'}
                </Text>
                <View style={styles.unitBadge}>
                  <Text style={styles.unitBadgeText}>
                    {isTimedHoldExercise(selectedExercise)
                      ? 'seconds'
                      : 'repetitions'}
                  </Text>
                </View>
              </View>

              <Input
                label=""
                value={targetNumber}
                onChangeText={(text) =>
                  setTargetNumber(text.replace(/[^0-9]/g, ''))
                }
                placeholder={
                  isTimedHoldExercise(selectedExercise) ? '30' : '15'
                }
                keyboardType="number-pad"
                leftIcon="target"
                containerStyle={{ marginBottom: SPACING.md }}
              />
            </View>

            {/* Part A: Interactive Date & Exact Time Fields for Submission Deadline */}
            <View style={styles.dateFieldSection}>
              <View style={styles.targetLabelRow}>
                <Text style={styles.label}>Submission Deadline</Text>
                {!dateError && !timeError && dueDate ? (
                  <View style={styles.datePreviewBadge}>
                    <Feather
                      name="clock"
                      size={11}
                      color={colors.primary}
                      style={{ marginRight: 4 }}
                    />
                    <Text style={styles.datePreviewBadgeText}>
                      {dueDate} ({getRelativeDaysLabel(dateInputText)})
                    </Text>
                  </View>
                ) : null}
              </View>

              <View
                style={[
                  styles.dateInputRow,
                  dateError ? { borderColor: colors.error } : null,
                ]}
              >
                <Feather
                  name="calendar"
                  size={16}
                  color={dateError ? colors.error : colors.primary}
                  style={{ marginRight: 8 }}
                />
                <TextInput
                  style={styles.dateTextInput}
                  value={dateInputText}
                  onChangeText={handleDateChange}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textMuted}
                  maxLength={10}
                  keyboardType="numbers-and-punctuation"
                />
                <TouchableOpacity
                  style={styles.calendarIconBtn}
                  onPress={() => setIsCalendarModalOpen(true)}
                  activeOpacity={0.7}
                >
                  <Feather name="grid" size={14} color={colors.primary} />
                  <Text style={styles.calendarIconBtnText}>Calendar</Text>
                </TouchableOpacity>
              </View>

              {dateError ? (
                <Text style={styles.dateErrorText}>{dateError}</Text>
              ) : null}

              {/* Exact Submission Time Input Row */}
              <View style={styles.timeFieldWrap}>
                <Text style={styles.timeSubLabel}>Deadline Time (Exact Time)</Text>
                <View
                  style={[
                    styles.dateInputRow,
                    timeError ? { borderColor: colors.error } : null,
                  ]}
                >
                  <Feather
                    name="clock"
                    size={16}
                    color={timeError ? colors.error : colors.primary}
                    style={{ marginRight: 8 }}
                  />
                  <TextInput
                    style={styles.dateTextInput}
                    value={timeInputText}
                    onChangeText={handleTimeChange}
                    placeholder="HH:MM (e.g. 05:00)"
                    placeholderTextColor={colors.textMuted}
                    maxLength={5}
                    keyboardType="numbers-and-punctuation"
                  />
                  <View style={styles.periodToggleGroup}>
                    {(['AM', 'PM'] as const).map((period) => {
                      const active = timePeriod === period;
                      return (
                        <TouchableOpacity
                          key={period}
                          style={[
                            styles.periodToggleBtn,
                            active && styles.periodToggleBtnActive,
                          ]}
                          onPress={() => handleTimePeriodChange(period)}
                          activeOpacity={0.75}
                        >
                          <Text
                            style={[
                              styles.periodToggleText,
                              active && styles.periodToggleTextActive,
                            ]}
                          >
                            {period}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {timeError ? (
                  <Text style={styles.dateErrorText}>{timeError}</Text>
                ) : null}

                <View style={styles.reminderInfoRow}>
                  <Feather
                    name="bell"
                    size={12}
                    color={colors.primary}
                    style={{ marginRight: 5 }}
                  />
                  <Text style={styles.reminderInfoText}>
                    Students are automatically notified 2–3 days before this exact deadline.
                  </Text>
                </View>
              </View>
            </View>

            {/* Part B: CoGrader-Style Assessment Rubric & Importer */}
            <View style={styles.rubricCard}>
              <View style={styles.rubricHeaderRow}>
                <View style={styles.rubricHeader}>
                  <Feather
                    name="sliders"
                    size={16}
                    color={colors.primary}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={styles.rubricTitle}>
                    CoGrader Rubric & Weights
                  </Text>
                </View>

                <View
                  style={[
                    styles.sumValidationBadge,
                    {
                      backgroundColor: isWeightsValid
                        ? colors.successLight
                        : colors.warningLight,
                    },
                  ]}
                >
                  <Feather
                    name={isWeightsValid ? 'check-circle' : 'alert-triangle'}
                    size={11}
                    color={isWeightsValid ? colors.success : colors.warning}
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.sumValidationText,
                      {
                        color: isWeightsValid ? colors.success : colors.warning,
                      },
                    ]}
                  >
                    {isWeightsValid
                      ? 'Weights Sum = 100%'
                      : `Sum = ${weightsSum}% (Need 100%)`}
                  </Text>
                </View>
              </View>

              <Text style={styles.rubricSubtitle}>
                Preliminary scores are automatically graded using these criteria.
              </Text>

              {/* 3-Tab Segmented Control: Presets | Custom Criteria | Paste / Import */}
              <View style={styles.segmentedTabs}>
                {(
                  [
                    { key: 'presets', label: 'Presets', icon: 'award' },
                    { key: 'custom', label: 'Custom Criteria', icon: 'sliders' },
                    { key: 'import', label: 'Paste / Import', icon: 'file-text' },
                  ] as const
                ).map((tab) => {
                  const isActive = rubricTab === tab.key;
                  return (
                    <TouchableOpacity
                      key={tab.key}
                      style={[
                        styles.segmentedTabBtn,
                        isActive && styles.segmentedTabBtnActive,
                      ]}
                      onPress={() => setRubricTab(tab.key)}
                    >
                      <Text
                        style={[
                          styles.segmentedTabText,
                          isActive && styles.segmentedTabTextActive,
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* TAB 1: Presets */}
              {rubricTab === 'presets' && (
                <View style={styles.presetCardsList}>
                  {RUBRIC_PRESETS.map((p) => {
                    const isSelected = activePreset === p.name;
                    return (
                      <TouchableOpacity
                        key={p.name}
                        style={[
                          styles.presetCardItem,
                          isSelected && styles.presetCardItemActive,
                        ]}
                        onPress={() => handleApplyPreset(p)}
                        activeOpacity={0.75}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.presetCardTitle,
                              isSelected && { color: colors.primary },
                            ]}
                          >
                            {p.label}
                          </Text>
                          <Text style={styles.presetCardDesc}>
                            {p.description}
                          </Text>
                        </View>
                        <Feather
                          name={isSelected ? 'check-circle' : 'circle'}
                          size={18}
                          color={
                            isSelected ? colors.primary : colors.textMuted
                          }
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* TAB 2: Custom Criteria */}
              {rubricTab === 'custom' && (
                <View>
                  <View style={styles.weightSliders}>
                    {/* Completion Weight */}
                    <View style={styles.weightItem}>
                      <Text style={styles.weightLabel}>
                        Completion:{' '}
                        <Text style={styles.weightValue}>
                          {completionWeight}%
                        </Text>
                      </Text>
                      <View style={styles.stepperRow}>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => adjustWeightField('completion', -5)}
                        >
                          <Feather
                            name="minus"
                            size={14}
                            color={colors.textPrimary}
                          />
                        </TouchableOpacity>
                        <Text style={styles.stepperText}>
                          {completionWeight}%
                        </Text>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => adjustWeightField('completion', 5)}
                        >
                          <Feather
                            name="plus"
                            size={14}
                            color={colors.textPrimary}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Form & Posture Weight */}
                    <View style={styles.weightItem}>
                      <Text style={styles.weightLabel}>
                        Form Accuracy:{' '}
                        <Text style={styles.weightValue}>{formWeight}%</Text>
                      </Text>
                      <View style={styles.stepperRow}>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => adjustWeightField('form', -5)}
                        >
                          <Feather
                            name="minus"
                            size={14}
                            color={colors.textPrimary}
                          />
                        </TouchableOpacity>
                        <Text style={styles.stepperText}>{formWeight}%</Text>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => adjustWeightField('form', 5)}
                        >
                          <Feather
                            name="plus"
                            size={14}
                            color={colors.textPrimary}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Cadence & Rhythm Weight */}
                    <View style={styles.weightItem}>
                      <Text style={styles.weightLabel}>
                        Cadence:{' '}
                        <Text style={styles.weightValue}>{cadenceWeight}%</Text>
                      </Text>
                      <View style={styles.stepperRow}>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => adjustWeightField('cadence', -5)}
                        >
                          <Feather
                            name="minus"
                            size={14}
                            color={colors.textPrimary}
                          />
                        </TouchableOpacity>
                        <Text style={styles.stepperText}>{cadenceWeight}%</Text>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => adjustWeightField('cadence', 5)}
                        >
                          <Feather
                            name="plus"
                            size={14}
                            color={colors.textPrimary}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  {!isWeightsValid && (
                    <TouchableOpacity
                      style={styles.autoBalanceBtn}
                      onPress={handleAutoBalanceWeights}
                    >
                      <Feather
                        name="refresh-cw"
                        size={12}
                        color={colors.primary}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={styles.autoBalanceBtnText}>
                        Auto-Balance Weights to 100%
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Minimum Form Threshold */}
                  <View style={styles.thresholdContainer}>
                    <Text style={styles.thresholdLabel}>
                      Minimum Form Threshold (Quality Gate:{' '}
                      <Text style={styles.weightValue}>
                        {minFormThreshold}%
                      </Text>
                      ):
                    </Text>
                    <View style={styles.thresholdPills}>
                      {[50, 60, 70, 80].map((th) => (
                        <TouchableOpacity
                          key={th}
                          style={[
                            styles.thresholdPill,
                            minFormThreshold === th &&
                              styles.thresholdPillActive,
                          ]}
                          onPress={() => {
                            setMinFormThreshold(th);
                            setActivePreset('Custom Rubric');
                          }}
                        >
                          <Text
                            style={[
                              styles.thresholdPillText,
                              minFormThreshold === th &&
                                styles.thresholdPillTextActive,
                            ]}
                          >
                            {th}%
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>
              )}

              {/* TAB 3: Paste / Import Rubric */}
              {rubricTab === 'import' && (
                <View style={styles.importTabContainer}>
                  <Text style={styles.importHelperText}>
                    Paste your syllabus or CoGrader rubric weights below to
                    automatically configure assessment criteria:
                  </Text>
                  <TextInput
                    style={styles.importTextInput}
                    value={rubricImportText}
                    onChangeText={setRubricImportText}
                    placeholder="Completion: 60%, Form: 30%, Cadence: 10%, Min Form: 70%"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    numberOfLines={3}
                  />
                  <TouchableOpacity
                    style={styles.parseRubricBtn}
                    onPress={handleParseRubricImport}
                    activeOpacity={0.8}
                  >
                    <Feather
                      name="zap"
                      size={14}
                      color={colors.textInverse}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={styles.parseRubricBtnText}>
                      Parse & Apply Rubric
                    </Text>
                  </TouchableOpacity>

                  {importStatusMsg ? (
                    <View style={styles.importSuccessBox}>
                      <Feather
                        name="check-circle"
                        size={13}
                        color={colors.success}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={styles.importSuccessText}>
                        {importStatusMsg}
                      </Text>
                    </View>
                  ) : null}
                </View>
              )}

              {/* Active Summary Footer inside Rubric Card */}
              <View style={styles.activeRubricSummaryBar}>
                <Text style={styles.activeRubricSummaryText}>
                  Active: <Text style={{ fontWeight: '800' }}>{activePreset}</Text>{' '}
                  • Comp {completionWeight}% / Form {formWeight}%
                  {cadenceWeight > 0 ? ` / Cadence ${cadenceWeight}%` : ''} •
                  Min Form {minFormThreshold}%
                </Text>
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
              onPress={handleCloseModal}
              disabled={isSubmitting}
              style={{ flex: 1, marginRight: SPACING.sm }}
            />
            <Button
              title={isSubmitting ? 'Publishing...' : 'Publish Activity'}
              variant="secondary"
              onPress={handleSubmit}
              loading={isSubmitting}
              disabled={isSubmitting}
              style={{ flex: 1.4 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Section Picker Modal */}
      <Modal
        visible={isSectionPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsSectionPickerOpen(false)}
      >
        <TouchableOpacity
          style={[styles.subModalOverlay, { backgroundColor: colors.overlay }]}
          activeOpacity={1}
          onPress={() => setIsSectionPickerOpen(false)}
        >
          <View
            style={[
              styles.pickerModalCard,
              { backgroundColor: colors.surface },
            ]}
          >
            <View
              style={[
                styles.pickerModalHeader,
                { borderBottomColor: colors.borderLight },
              ]}
            >
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text
                  style={[styles.pickerModalTitle, { color: colors.textPrimary }]}
                >
                  Select Class Section
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    color: colors.textSecondary,
                    marginTop: 2,
                  }}
                >
                  Unassigned classes are disabled until approved by the Admin.
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsSectionPickerOpen(false)}>
                <Feather name="x" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 300 }}>
              {sectionsList.map((sec) => {
                const access = resolveTeacherSectionAccess(
                  sec,
                  teacherProfile,
                  adminClasses,
                  teacherClassRequests
                );
                const isSelected = selectedSection === sec && access.canSelect;
                const isRequesting = requestingSection === sec;

                return (
                  <View
                    key={sec}
                    style={[
                      styles.pickerOption,
                      { borderBottomColor: colors.borderLight },
                      isSelected && {
                        backgroundColor: colors.primarySoft,
                      },
                      !access.canSelect && {
                        backgroundColor: colors.surfaceSubtle,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      disabled={!access.canSelect}
                      style={{ flex: 1, paddingRight: 8 }}
                      onPress={() => {
                        if (access.canSelect) {
                          setSelectedSection(sec);
                          setIsSectionPickerOpen(false);
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <View
                        style={{ flexDirection: 'row', alignItems: 'center' }}
                      >
                        <Feather
                          name={access.canSelect ? 'unlock' : 'lock'}
                          size={13}
                          color={
                            access.canSelect
                              ? colors.primary
                              : access.status === 'pending'
                              ? colors.warning
                              : colors.textMuted
                          }
                          style={{ marginRight: 6 }}
                        />
                        <Text
                          style={[
                            styles.pickerOptionText,
                            {
                              color: access.canSelect
                                ? colors.textPrimary
                                : colors.textSecondary,
                            },
                            isSelected && {
                              color: colors.primary,
                              fontWeight: '700',
                            },
                          ]}
                        >
                          {sec}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 10,
                          marginTop: 2,
                          marginLeft: 19,
                          fontWeight: '600',
                          color: access.canSelect
                            ? colors.primary
                            : access.status === 'pending'
                            ? colors.warning
                            : access.status === 'rejected'
                            ? colors.error
                            : colors.textMuted,
                        }}
                      >
                        {access.canSelect
                          ? 'Approved • Assigned to you'
                          : access.status === 'pending'
                          ? 'Pending Admin Approval'
                          : access.status === 'rejected'
                          ? 'Request declined — Tap Re-Apply to request again'
                          : 'Disabled — Request Admin approval to apply'}
                      </Text>
                    </TouchableOpacity>

                    {access.canSelect ? (
                      <TouchableOpacity
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          backgroundColor: colors.primarySoft,
                          borderWidth: 1,
                          borderColor: colors.primaryBorder,
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                          borderRadius: RADIUS.sm,
                        }}
                        onPress={() => {
                          setSelectedSection(sec);
                          setIsSectionPickerOpen(false);
                        }}
                      >
                        <Feather
                          name={isSelected ? 'check-circle' : 'circle'}
                          size={13}
                          color={colors.primary}
                          style={{ marginRight: 4 }}
                        />
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: colors.primary,
                          }}
                        >
                          {isSelected ? 'Selected' : 'Select'}
                        </Text>
                      </TouchableOpacity>
                    ) : access.status === 'pending' ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          backgroundColor: colors.warningLight,
                          paddingHorizontal: 8,
                          paddingVertical: 5,
                          borderRadius: RADIUS.sm,
                        }}
                      >
                        <Feather
                          name="clock"
                          size={12}
                          color={colors.warning}
                          style={{ marginRight: 4 }}
                        />
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: colors.warning,
                          }}
                        >
                          Pending
                        </Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          backgroundColor: colors.primary,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: RADIUS.sm,
                          opacity: isRequesting ? 0.6 : 1,
                        }}
                        disabled={isRequesting}
                        onPress={() => handleRequestClassSection(sec)}
                        activeOpacity={0.8}
                      >
                        <Feather
                          name="send"
                          size={11}
                          color={colors.textInverse}
                          style={{ marginRight: 4 }}
                        />
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: colors.textInverse,
                          }}
                        >
                          {isRequesting
                            ? 'Sending...'
                            : access.status === 'rejected'
                            ? 'Re-Apply'
                            : 'Request to Apply'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Interactive Calendar Date Selector Modal (Part A) */}
      <Modal
        visible={isCalendarModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsCalendarModalOpen(false)}
      >
        <TouchableOpacity
          style={[styles.subModalOverlay, { backgroundColor: colors.overlay }]}
          activeOpacity={1}
          onPress={() => setIsCalendarModalOpen(false)}
        >
          <View
            style={[
              styles.pickerModalCard,
              { backgroundColor: colors.surface },
            ]}
          >
            <View
              style={[
                styles.pickerModalHeader,
                { borderBottomColor: colors.borderLight },
              ]}
            >
              <TouchableOpacity
                onPress={() =>
                  setCalendarViewDate(
                    new Date(
                      calendarViewDate.getFullYear(),
                      calendarViewDate.getMonth() - 1,
                      1
                    )
                  )
                }
                style={styles.calendarNavBtn}
              >
                <Feather
                  name="chevron-left"
                  size={18}
                  color={colors.textPrimary}
                />
              </TouchableOpacity>

              <Text
                style={[styles.pickerModalTitle, { color: colors.textPrimary }]}
              >
                {calendarViewDate.toLocaleDateString('en-US', {
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>

              <TouchableOpacity
                onPress={() =>
                  setCalendarViewDate(
                    new Date(
                      calendarViewDate.getFullYear(),
                      calendarViewDate.getMonth() + 1,
                      1
                    )
                  )
                }
                style={styles.calendarNavBtn}
              >
                <Feather
                  name="chevron-right"
                  size={18}
                  color={colors.textPrimary}
                />
              </TouchableOpacity>
            </View>

            <View style={styles.calendarWeekHeader}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <Text key={d} style={styles.calendarWeekDayText}>
                  {d}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {calendarDays.map((cell, idx) => {
                if (!cell.day || !cell.iso) {
                  return <View key={`empty-${idx}`} style={styles.calendarCell} />;
                }
                const isSelected = cell.iso === dateInputText;
                return (
                  <TouchableOpacity
                    key={cell.iso}
                    disabled={cell.isPast}
                    style={[
                      styles.calendarCell,
                      isSelected && styles.calendarCellSelected,
                      cell.isPast && { opacity: 0.3 },
                    ]}
                    onPress={() => {
                      if (cell.iso) {
                        handleDateChange(cell.iso);
                        setIsCalendarModalOpen(false);
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.calendarCellText,
                        isSelected && styles.calendarCellTextSelected,
                      ]}
                    >
                      {cell.day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'flex-end',
    },
    modalContainer: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: RADIUS.xl,
      borderTopRightRadius: RADIUS.xl,
      maxHeight: '92%',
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
      color: colors.textPrimary,
    },
    subtitle: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    closeBtn: {
      padding: SPACING.xs,
      borderRadius: RADIUS.full,
    },
    body: {
      marginBottom: SPACING.md,
    },
    label: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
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
      borderColor: colors.border,
      backgroundColor: colors.surfaceSubtle,
    },
    exerciseChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    exerciseChipText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    exerciseChipTextActive: {
      color: colors.textInverse,
      fontWeight: '700',
    },
    dropdownTrigger: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.border,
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
      color: colors.textPrimary,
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
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: RADIUS.full,
    },
    unitBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
      textTransform: 'uppercase',
    },
    dateFieldSection: {
      marginBottom: SPACING.md,
    },
    datePreviewBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: RADIUS.full,
    },
    datePreviewBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    dateInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: 8,
    },
    dateTextInput: {
      flex: 1,
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
      paddingVertical: 4,
    },
    calendarIconBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: colors.primaryBorder,
    },
    calendarIconBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      marginLeft: 4,
    },
    dateErrorText: {
      fontSize: 11,
      color: colors.error,
      fontWeight: '600',
      marginTop: 4,
    },
    timeFieldWrap: {
      marginTop: SPACING.sm,
    },
    timeSubLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 6,
    },
    periodToggleGroup: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 2,
      gap: 2,
    },
    periodToggleBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: RADIUS.sm - 2,
    },
    periodToggleBtnActive: {
      backgroundColor: colors.primary,
    },
    periodToggleText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    periodToggleTextActive: {
      color: colors.textInverse,
    },
    reminderInfoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
    },
    reminderInfoText: {
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: '500',
      flex: 1,
    },
    rubricCard: {
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADIUS.md,
      padding: SPACING.md,
      marginBottom: SPACING.md,
    },
    rubricHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 4,
      marginBottom: 2,
    },
    rubricHeader: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    rubricTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    sumValidationBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: RADIUS.full,
    },
    sumValidationText: {
      fontSize: 10,
      fontWeight: '700',
    },
    rubricSubtitle: {
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: SPACING.sm,
    },
    segmentedTabs: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 3,
      marginBottom: SPACING.sm,
    },
    segmentedTabBtn: {
      flex: 1,
      paddingVertical: 6,
      alignItems: 'center',
      borderRadius: RADIUS.sm - 2,
    },
    segmentedTabBtnActive: {
      backgroundColor: colors.primary,
    },
    segmentedTabText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    segmentedTabTextActive: {
      color: colors.textInverse,
    },
    presetCardsList: {
      gap: 6,
      marginBottom: SPACING.xs,
    },
    presetCardItem: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADIUS.sm,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    presetCardItemActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    presetCardTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    presetCardDesc: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 1,
    },
    weightSliders: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: SPACING.sm,
    },
    weightItem: {
      flex: 1,
    },
    weightLabel: {
      fontSize: 10,
      color: colors.textSecondary,
      marginBottom: 4,
    },
    weightValue: {
      fontWeight: '700',
      color: colors.textPrimary,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    stepperBtn: {
      padding: 6,
      backgroundColor: colors.primarySoft,
    },
    stepperText: {
      flex: 1,
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    autoBalanceBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderRadius: RADIUS.sm,
      paddingVertical: 6,
      marginBottom: SPACING.sm,
      borderWidth: 1,
      borderColor: colors.primaryBorder,
    },
    autoBalanceBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    thresholdContainer: {
      marginTop: 2,
    },
    thresholdLabel: {
      fontSize: 11,
      color: colors.textSecondary,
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
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    thresholdPillActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    thresholdPillText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    thresholdPillTextActive: {
      color: colors.textInverse,
      fontWeight: '700',
    },
    importTabContainer: {
      marginBottom: 4,
    },
    importHelperText: {
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: 6,
    },
    importTextInput: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADIUS.sm,
      padding: 10,
      fontSize: 12,
      color: colors.textPrimary,
      minHeight: 64,
      textAlignVertical: 'top',
      marginBottom: 8,
    },
    parseRubricBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderRadius: RADIUS.sm,
      paddingVertical: 8,
    },
    parseRubricBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textInverse,
    },
    importSuccessBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.successLight,
      borderRadius: RADIUS.sm,
      padding: 8,
      marginTop: 8,
    },
    importSuccessText: {
      flex: 1,
      fontSize: 11,
      fontWeight: '600',
      color: colors.success,
    },
    activeRubricSummaryBar: {
      marginTop: SPACING.sm,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    activeRubricSummaryText: {
      fontSize: 11,
      color: colors.textSecondary,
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
      backgroundColor: colors.surface,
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
      borderBottomColor: colors.borderLight,
    },
    pickerModalTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    pickerOption: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    pickerOptionText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    calendarNavBtn: {
      padding: 4,
    },
    calendarWeekHeader: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      marginBottom: 6,
    },
    calendarWeekDayText: {
      width: '14.2%',
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '700',
      color: colors.textMuted,
    },
    calendarGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    calendarCell: {
      width: '14.2%',
      aspectRatio: 1,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: RADIUS.sm,
    },
    calendarCellSelected: {
      backgroundColor: colors.primary,
    },
    calendarCellText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    calendarCellTextSelected: {
      color: colors.textInverse,
      fontWeight: '800',
    },
  });
