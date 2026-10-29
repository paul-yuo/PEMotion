import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { Activity, ExerciseType } from '../../types';
import { Button } from '../common/Button';
import { Input } from '../common/Input';

interface CreateActivityModalProps {
  visible: boolean;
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

export const CreateActivityModal: React.FC<CreateActivityModalProps> = ({
  visible,
  onClose,
  onCreateActivity,
}) => {
  const [selectedExercise, setSelectedExercise] = useState<ExerciseType>('Squat');
  const [target, setTarget] = useState('20 repetitions');
  const [dueDate, setDueDate] = useState('25 Oct 2026');
  const [section, setSection] = useState('BSIT 1A - PE 1');
  const [instructions, setInstructions] = useState('');

  const handleSubmit = () => {
    const activity: Activity = {
      id: `act-${Date.now()}`,
      title: selectedExercise,
      exerciseType: selectedExercise,
      section: section || 'BSIT 1A - PE 1',
      targetDescription: target || '20 repetitions',
      dueDate: dueDate || '25 Oct 2026',
      status: 'Ongoing',
      submittedCount: 0,
      totalStudents: 30,
      instructions: instructions || 'Follow the posture guidelines and maintain steady form.',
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
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          <View style={styles.header}>
            <Text style={styles.title}>Create New PE Activity</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>Select Core Exercise</Text>
            <View style={styles.exerciseSelector}>
              {EXERCISES.map((ex) => (
                <TouchableOpacity
                  key={ex}
                  style={[
                    styles.exerciseChip,
                    selectedExercise === ex && styles.exerciseChipActive,
                  ]}
                  onPress={() => {
                    setSelectedExercise(ex);
                    if (ex === 'Plank') {
                      setTarget('Hold for 30 seconds');
                    } else {
                      setTarget('20 repetitions');
                    }
                  }}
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

            <Input
              label="Assigned Section"
              value={section}
              onChangeText={setSection}
              placeholder="e.g. BSIT 1A - PE 1"
              leftIcon="users"
            />

            <Input
              label="Target Goal"
              value={target}
              onChangeText={setTarget}
              placeholder="e.g. 20 repetitions or Hold for 30s"
              leftIcon="target"
            />

            <Input
              label="Submission Deadline"
              value={dueDate}
              onChangeText={setDueDate}
              placeholder="e.g. 25 Oct 2026"
              leftIcon="calendar"
            />

            <Input
              label="Instructions / Guidelines"
              value={instructions}
              onChangeText={setInstructions}
              placeholder="Enter posture guidance for students..."
              multiline
              numberOfLines={3}
              containerStyle={{ marginBottom: SPACING.lg }}
            />
          </ScrollView>

          <View style={styles.footer}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={onClose}
              style={{ flex: 1, marginRight: SPACING.sm }}
            />
            <Button
              title="Create Activity"
              variant="secondary"
              onPress={handleSubmit}
              style={{ flex: 1.5 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    maxHeight: '90%',
    ...SHADOWS.modal,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  closeBtn: {
    padding: SPACING.xs,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceSubtle,
  },
  body: {
    marginVertical: SPACING.sm,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginBottom: SPACING.xs,
  },
  exerciseSelector: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: SPACING.md,
  },
  exerciseChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: SPACING.xs,
    marginBottom: SPACING.xs,
  },
  exerciseChipActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  exerciseChipText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  exerciseChipTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
});
