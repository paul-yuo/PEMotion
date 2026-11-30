import React from 'react';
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
import { useTheme } from '../../context/ThemeContext';
import { Activity, Submission, UserRole } from '../../types';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { determineAssessmentEligibility } from '../../services/backendMappers';

interface ActivityDetailModalProps {
  visible: boolean;
  activity: Activity | null;
  studentSubmission?: Submission | null;
  userRole?: UserRole;
  onClose: () => void;
  onStartAssessment?: (activity: Activity) => void;
}

export const ActivityDetailModal: React.FC<ActivityDetailModalProps> = ({
  visible,
  activity,
  studentSubmission,
  userRole = 'student',
  onClose,
  onStartAssessment,
}) => {
  const { colors } = useTheme();
  if (!activity) return null;

  const eligibility = determineAssessmentEligibility(
    activity,
    studentSubmission,
    userRole
  );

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
            <View style={{ flex: 1, marginRight: SPACING.sm }}>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                <Badge status={activity.status} />
                {studentSubmission ? (
                  <Badge status={studentSubmission.status} />
                ) : null}
              </View>
              <Text style={[styles.title, { color: colors.textPrimary }]}>{activity.title}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}>
              <Feather name="x" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Eligibility / Status Notice */}
            {eligibility.statusNotice && !eligibility.canStart ? (
              <View style={[styles.tipBox, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, marginBottom: SPACING.md }]}>
                <Feather name="info" size={16} color={colors.primary} style={{ marginRight: 8 }} />
                <Text style={[styles.tipText, { color: colors.textPrimary }]}>
                  {eligibility.statusNotice}
                </Text>
              </View>
            ) : null}

            {/* Meta Info Box */}
            <View
              style={[
                styles.infoBox,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.infoRow}>
                <Feather name="target" size={16} color={colors.primary} />
                <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Target:</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{activity.targetDescription}</Text>
              </View>
              <View style={styles.infoRow}>
                <Feather name="calendar" size={16} color={colors.primary} />
                <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Deadline:</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{activity.dueDate}</Text>
              </View>
              <View style={styles.infoRow}>
                <Feather name="users" size={16} color={colors.primary} />
                <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Section:</Text>
                <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{activity.section}</Text>
              </View>
            </View>

            {/* Instructions */}
            <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>
              Instructions & Assessment Criteria
            </Text>
            <Text style={[styles.instructionsText, { color: colors.textSecondary }]}>
              {activity.instructions ||
                'Ensure your full body is visible in the camera frame before starting. Follow the audio and visual feedback to maintain proper form.'}
            </Text>

            {/* Grading Rubric Breakdown */}
            {activity.rubric ? (
              <View
                style={[
                  styles.infoBox,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                    marginBottom: SPACING.md,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                  <Feather name="sliders" size={14} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                    Grading Rubric ({activity.rubric.presetName || 'Custom'})
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 18 }}>
                  Completion: {activity.rubric.completionWeight}% • Form Accuracy: {activity.rubric.formWeight}%
                  {activity.rubric.cadenceWeight ? ` • Cadence: ${activity.rubric.cadenceWeight}%` : ''}
                  {'\n'}Minimum Form Threshold: {activity.rubric.minFormThreshold}%
                </Text>
                {activity.rubric.criteria && activity.rubric.criteria.length > 0 ? (
                  <View style={{ marginTop: 6, gap: 4 }}>
                    {activity.rubric.criteria.map((c) => (
                      <Text key={c.id} style={{ fontSize: 11, color: colors.textMuted }}>
                        • {c.name} ({c.weight}%): {c.description}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Assessment Tips Box */}
            <View
              style={[
                styles.tipBox,
                {
                  backgroundColor: colors.infoLight,
                  borderColor: colors.border,
                },
              ]}
            >
              <Feather name="info" size={16} color={colors.info} style={{ marginRight: 8 }} />
              <Text style={[styles.tipText, { color: colors.info }]}>
                MediaPipe Pose Landmarker tracks your 33 body landmarks in real time. Ensure the room is well-lit and your body is visible in the camera frame.
              </Text>
            </View>
          </ScrollView>

          {/* Action Footer */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <Button
              title="Close"
              variant="outline"
              onPress={onClose}
              style={{ flex: 1, marginRight: SPACING.sm }}
            />
            {eligibility.canStart ? (
              <Button
                title={eligibility.buttonTitle}
                variant="secondary"
                onPress={() => {
                  onClose();
                  onStartAssessment && onStartAssessment(activity);
                }}
                style={{ flex: 1.5 }}
              />
            ) : (
              <Button
                title={eligibility.buttonTitle}
                variant="outline"
                disabled
                onPress={() => {}}
                style={{ flex: 1.5, opacity: 0.6 }}
              />
            )}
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
    maxHeight: '85%',
    ...SHADOWS.modal,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  closeBtn: {
    padding: SPACING.xs,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceSubtle,
  },
  body: {
    marginVertical: SPACING.sm,
  },
  infoBox: {
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginLeft: 8,
    width: 70,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flex: 1,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  instructionsText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: SPACING.lg,
  },
  tipBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.infoLight,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.lg,
  },
  tipText: {
    fontSize: 12,
    color: COLORS.info,
    flex: 1,
    lineHeight: 18,
  },
  footer: {
    flexDirection: 'row',
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
});
