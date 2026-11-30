import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { ActivityRubric, isTimedHoldExercise, Submission } from '../../types';
import { calculateRubricBreakdown } from '../../utils/poseAssessmentEngine';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';

interface ReviewSubmissionModalProps {
  visible: boolean;
  submission: Submission | null;
  rubric?: ActivityRubric;
  onClose: () => void;
  onApproveGrade: (
    submissionId: string,
    finalGrade: number,
    feedback: string
  ) => void | Promise<void>;
}

const FEEDBACK_PRESETS = [
  'Excellent joint alignment and full range of motion throughout all repetitions.',
  'Good form and cadence. Keep your movements controlled throughout the set.',
  'Solid repetition volume; focus on deeper knee flexion and upright torso posture.',
];

export const ReviewSubmissionModal: React.FC<ReviewSubmissionModalProps> = ({
  visible,
  submission,
  rubric,
  onClose,
  onApproveGrade,
}) => {
  const { colors } = useTheme();
  const [finalGrade, setFinalGrade] = useState(
    submission?.finalGrade !== undefined
      ? String(submission.finalGrade)
      : String(submission?.preliminaryScore ?? '')
  );
  const [feedback, setFeedback] = useState(
    submission?.teacherFeedback ||
      'Good form and cadence. Keep your movements controlled throughout the set.'
  );
  const [saving, setSaving] = useState(false);
  const [prevSubmissionId, setPrevSubmissionId] = useState<string | undefined>(
    submission?.id
  );

  if (submission && submission.id !== prevSubmissionId) {
    setPrevSubmissionId(submission.id);
    setFinalGrade(
      submission.finalGrade !== undefined
        ? String(submission.finalGrade)
        : String(submission.preliminaryScore)
    );
    setFeedback(
      submission.teacherFeedback ||
        'Good form and cadence. Keep your movements controlled throughout the set.'
    );
  } else if (!submission && prevSubmissionId !== undefined) {
    setPrevSubmissionId(undefined);
  }

  if (!submission) return null;

  const isLivePose = submission.dataSource === 'live_mediapipe_pose';
  const metrics = submission.sessionMetrics;
  const breakdown = calculateRubricBreakdown(
    metrics,
    submission.preliminaryScore,
    rubric
  );

  const handleApprove = async () => {
    if (saving) return;
    const parsed = parseInt(finalGrade.trim(), 10);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) {
      Alert.alert(
        'Invalid Grade',
        'Please enter a valid numerical grade between 0 and 100.'
      );
      return;
    }
    if (!feedback.trim()) {
      Alert.alert(
        'Feedback Required',
        'Please provide constructive feedback for the student before approving the grade.'
      );
      return;
    }
    setSaving(true);
    try {
      await onApproveGrade(submission.id, parsed, feedback.trim());
      onClose();
    } catch (err) {
      Alert.alert(
        'Grade Update Failed',
        err instanceof Error
          ? err.message
          : 'Could not save the approved grade. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const facialStatus =
    submission.facialVerificationStatus ||
    submission.sessionMetrics?.facialVerificationStatus;
  const facialConfidence =
    submission.facialMatchConfidence ??
    submission.sessionMetrics?.facialMatchConfidence;
  const isLegacySeedRecord = submission.dataSource === 'historical_seed';
  const isBiometricFlagged =
    !isLegacySeedRecord &&
    (facialStatus === 'failed' || facialStatus === 'bypassed_review');
  const biometricAuditLabel = isLegacySeedRecord
    ? 'Legacy / Seed Record (No Live Biometric Scan)'
    : isBiometricFlagged
    ? '⚠️ Verification Flagged: Review Required'
    : typeof facialConfidence === 'number' && Number.isFinite(facialConfidence)
    ? `🛡️ Biometrically Verified • ${Math.round(facialConfidence)}% Match`
    : '🛡️ Biometrically Verified';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.modalContainer, { backgroundColor: colors.surface }]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.studentInfo}>
              <View
                style={[
                  styles.avatar,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primaryBorder,
                  },
                ]}
              >
                <Text style={[styles.avatarText, { color: colors.primary }]}>
                  {submission.studentInitials}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.studentName, { color: colors.textPrimary }]}>
                  {submission.studentName}
                </Text>
                <Text style={[styles.subtext, { color: colors.textSecondary }]}>
                  {submission.exercise} • {submission.section}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (!saving) onClose();
              }}
              disabled={saving}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceSubtle, opacity: saving ? 0.45 : 1 },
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
            {/* Submission Status & Source Badge */}
            <View style={styles.statusRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Badge status={submission.status} />
                <View
                  style={[
                    styles.sourceTag,
                    isLivePose
                      ? [
                          styles.sourceTagLive,
                          {
                            backgroundColor: colors.primarySoft,
                            borderColor: colors.primaryBorder,
                          },
                        ]
                      : [
                          styles.sourceTagSeed,
                          {
                            backgroundColor: colors.surfaceSubtle,
                            borderColor: colors.border,
                          },
                        ],
                  ]}
                >
                  <Text
                    style={[
                      styles.sourceTagText,
                      isLivePose
                        ? [styles.sourceTagTextLive, { color: colors.primary }]
                        : [
                            styles.sourceTagTextSeed,
                            { color: colors.textSecondary },
                          ],
                    ]}
                  >
                    {isLivePose ? 'MediaPipe Pose Verified' : 'Historical Demo'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                Submitted: {submission.submittedDate}
              </Text>
            </View>

            {/* Institutional Biometric Audit Chip (Thesis Chapter 3 Flowchart) */}
            <View
              style={[
                styles.biometricAuditRow,
                {
                  backgroundColor: isLegacySeedRecord
                    ? colors.surfaceSubtle
                    : isBiometricFlagged
                    ? colors.warningLight
                    : colors.primarySoft,
                  borderColor: isLegacySeedRecord
                    ? colors.border
                    : isBiometricFlagged
                    ? colors.warningBorder
                    : colors.primaryBorder,
                },
              ]}
            >
              <Feather
                name={
                  isLegacySeedRecord
                    ? 'database'
                    : isBiometricFlagged
                    ? 'alert-triangle'
                    : 'shield'
                }
                size={14}
                color={
                  isLegacySeedRecord
                    ? colors.textSecondary
                    : isBiometricFlagged
                    ? colors.warning
                    : colors.primary
                }
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.biometricAuditText,
                  {
                    color: isLegacySeedRecord
                      ? colors.textSecondary
                      : isBiometricFlagged
                      ? colors.warning
                      : colors.primary,
                  },
                ]}
              >
                {biometricAuditLabel}
              </Text>
            </View>

            {/* Score Comparison Box */}
            <View
              style={[
                styles.scoreBox,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.scoreColumn}>
                <Text style={[styles.scoreLabel, { color: colors.textSecondary }]}>
                  Preliminary Score
                </Text>
                <Text style={[styles.scoreValue, { color: colors.textPrimary }]}>
                  {submission.preliminaryScore}/100
                </Text>
                <Text style={[styles.scoreCaption, { color: colors.textMuted }]}>
                  CoGrader Rubric
                </Text>
              </View>
              <View
                style={[styles.divider, { backgroundColor: colors.border }]}
              />
              <View style={styles.scoreColumn}>
                <Text style={[styles.scoreLabel, { color: colors.textSecondary }]}>
                  Final Approved Grade
                </Text>
                <View style={styles.gradeInputRow}>
                  <TextInput
                    style={[
                      styles.gradeInput,
                      { color: colors.primary, borderColor: colors.primary },
                    ]}
                    value={finalGrade}
                    onChangeText={setFinalGrade}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <Text
                    style={[
                      styles.gradeDenom,
                      { color: colors.textSecondary },
                    ]}
                  >
                    / 100
                  </Text>
                </View>
                <Text style={[styles.scoreCaption, { color: colors.textMuted }]}>
                  Teacher Verified
                </Text>
              </View>
            </View>

            {/* Quick Grade Adjustment Chips */}
            <View style={styles.quickGradeRow}>
              {[
                {
                  label: `Use Prelim (${submission.preliminaryScore})`,
                  val: submission.preliminaryScore,
                },
                {
                  label: '+5 Bonus',
                  val: Math.min(100, submission.preliminaryScore + 5),
                },
                { label: '95', val: 95 },
                { label: '100', val: 100 },
              ].map((chip) => {
                const isSelected = Number(finalGrade) === chip.val;
                return (
                  <TouchableOpacity
                    key={chip.label}
                    style={[
                      styles.quickGradeChip,
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : colors.surfaceSubtle,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setFinalGrade(String(chip.val))}
                  >
                    <Text
                      style={[
                        styles.quickGradeChipText,
                        {
                          color: isSelected
                            ? colors.textInverse
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Part D: CoGrader-Style Rubric Breakdown */}
            <Text
              style={[
                styles.sectionHeading,
                { color: colors.textPrimary },
              ]}
            >
              CoGrader Rubric Breakdown (
              {rubric?.presetName || 'Balanced (70/30)'})
            </Text>
            <View
              style={[
                styles.rubricBreakdownBox,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.breakdownRow}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.breakdownCriterionTitle,
                      { color: colors.textPrimary },
                    ]}
                  >
                    {isTimedHoldExercise(submission.exercise)
                      ? 'Valid Hold Duration'
                      : 'Repetitions'}{' '}
                    ({breakdown.completionMaxPts}% weight)
                  </Text>
                  <Text
                    style={[
                      styles.breakdownCriterionSub,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {submission.completedRepsOrDuration} ({breakdown.completionPct}%
                    of target)
                  </Text>
                </View>
                <Text
                  style={[
                    styles.breakdownPointsText,
                    { color: colors.primaryDark },
                  ]}
                >
                  Earned {breakdown.completionEarnedPts} /{' '}
                  {breakdown.completionMaxPts} pts
                </Text>
              </View>

              <View
                style={[
                  styles.breakdownDivider,
                  { backgroundColor: colors.borderLight },
                ]}
              />

              <View style={styles.breakdownRow}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.breakdownCriterionTitle,
                      { color: colors.textPrimary },
                    ]}
                  >
                    Form Accuracy ({breakdown.formMaxPts}% weight)
                  </Text>
                  <Text
                    style={[
                      styles.breakdownCriterionSub,
                      {
                        color: breakdown.belowMinFormThreshold
                          ? colors.error
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {breakdown.formPct}% valid posture (Min gate:{' '}
                    {breakdown.minFormThreshold}%)
                  </Text>
                </View>
                <Text
                  style={[
                    styles.breakdownPointsText,
                    {
                      color: breakdown.belowMinFormThreshold
                        ? colors.error
                        : colors.primaryDark,
                    },
                  ]}
                >
                  Earned {breakdown.formEarnedPts} / {breakdown.formMaxPts} pts
                </Text>
              </View>

              {breakdown.cadenceMaxPts > 0 && (
                <>
                  <View
                    style={[
                      styles.breakdownDivider,
                      { backgroundColor: colors.borderLight },
                    ]}
                  />
                  <View style={styles.breakdownRow}>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.breakdownCriterionTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Cadence & Rhythm ({breakdown.cadenceMaxPts}% weight)
                      </Text>
                      <Text
                        style={[
                          styles.breakdownCriterionSub,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {breakdown.cadencePct}% tempo consistency
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.breakdownPointsText,
                        { color: colors.primaryDark },
                      ]}
                    >
                      Earned {breakdown.cadenceEarnedPts} /{' '}
                      {breakdown.cadenceMaxPts} pts
                    </Text>
                  </View>
                </>
              )}

              <View
                style={[
                  styles.breakdownTotalRow,
                  { borderTopColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.breakdownTotalLabel,
                    { color: colors.textPrimary },
                  ]}
                >
                  Calculated Preliminary Score:
                </Text>
                <Text
                  style={[
                    styles.breakdownTotalValue,
                    { color: colors.primary },
                  ]}
                >
                  {submission.preliminaryScore} / 100
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.noticeBox,
                {
                  backgroundColor: colors.infoLight,
                  borderColor: colors.infoBorder,
                },
              ]}
            >
              <Feather
                name="shield"
                size={15}
                color={colors.info}
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.noticeText, { color: colors.info }]}>
                Automated scores are guidance. Instructors retain final
                authority to adjust grades and give qualitative feedback.
              </Text>
            </View>

            {/* Performance Summary */}
            <Text
              style={[
                styles.sectionHeading,
                { color: colors.textPrimary },
              ]}
            >
              Pose Estimation Telemetry
            </Text>
            <View
              style={[
                styles.metricsBox,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.metricRow}>
                <View style={styles.metricItem}>
                  <Text
                    style={[
                      styles.metricLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Recorded Output
                  </Text>
                  <Text
                    style={[
                      styles.metricValue,
                      { color: colors.textPrimary },
                    ]}
                  >
                    {submission.completedRepsOrDuration}
                  </Text>
                </View>
                <View style={styles.metricItem}>
                  <Text
                    style={[
                      styles.metricLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Form Accuracy
                  </Text>
                  <Text
                    style={[
                      styles.metricValue,
                      { color: colors.primary },
                    ]}
                  >
                    {metrics
                      ? `${metrics.formAccuracyPercent}% valid posture`
                      : '88% (Seed record)'}
                  </Text>
                </View>
              </View>

              {metrics ? (
                <View style={[styles.metricRow, { marginTop: SPACING.sm }]}>
                  <View style={styles.metricItem}>
                    <Text
                      style={[
                        styles.metricLabel,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Landmark Visibility
                    </Text>
                    <Text
                      style={[
                        styles.metricValue,
                        { color: colors.textPrimary },
                      ]}
                    >
                      {metrics.avgVisibility}% avg ({metrics.validPoseFrames}/
                      {metrics.framesProcessed} frames)
                    </Text>
                  </View>
                  <View style={styles.metricItem}>
                    <Text
                      style={[
                        styles.metricLabel,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Session Duration
                    </Text>
                    <Text
                      style={[
                        styles.metricValue,
                        { color: colors.textPrimary },
                      ]}
                    >
                      {metrics.totalSessionSeconds}s •{' '}
                      {metrics.primaryMetricSummary}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>

            {/* Teacher Feedback Input */}
            <Text
              style={[
                styles.sectionHeading,
                { color: colors.textPrimary },
              ]}
            >
              Pedagogical Feedback
            </Text>
            <View style={styles.feedbackPresetRow}>
              {FEEDBACK_PRESETS.map((preset, i) => (
                <TouchableOpacity
                  key={`fb-${i}`}
                  style={[
                    styles.feedbackPresetChip,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={() => setFeedback(preset)}
                >
                  <Text
                    style={[
                      styles.feedbackPresetText,
                      { color: colors.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {preset}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[
                styles.feedbackInput,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
              value={feedback}
              onChangeText={setFeedback}
              placeholder="Enter constructive exercise critique..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={4}
            />
          </ScrollView>

          {/* Action Footer */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={onClose}
              style={{ flex: 1, marginRight: SPACING.sm }}
            />
            <Button
              title={
                submission.status === 'Graded'
                  ? 'Update Grade'
                  : 'Approve Grade'
              }
              variant="primary"
              onPress={handleApprove}
              loading={saving}
              disabled={saving}
              style={{ flex: 1.6 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: '92%',
    ...SHADOWS.modal,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  studentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  studentName: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subtext: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: SPACING.xs,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceSubtle,
  },
  body: {
    marginVertical: SPACING.sm,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
    flexWrap: 'wrap',
  },
  sourceTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    marginLeft: 6,
  },
  sourceTagLive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primaryBorder,
  },
  sourceTagSeed: {
    backgroundColor: COLORS.surfaceSubtle,
    borderColor: COLORS.border,
  },
  sourceTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  sourceTagTextLive: {
    color: COLORS.primaryDark,
  },
  sourceTagTextSeed: {
    color: COLORS.textSecondary,
  },
  dateText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  biometricAuditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginBottom: SPACING.md,
  },
  biometricAuditText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scoreBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xs,
  },
  scoreColumn: {
    flex: 1,
    alignItems: 'center',
  },
  divider: {
    width: 1,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.sm,
  },
  scoreLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  scoreValue: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  gradeInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gradeInput: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.primary,
    borderBottomWidth: 2,
    borderColor: COLORS.primary,
    minWidth: 44,
    textAlign: 'center',
    paddingVertical: 0,
  },
  gradeDenom: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginLeft: 4,
  },
  scoreCaption: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  quickGradeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: SPACING.md,
  },
  quickGradeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  quickGradeChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rubricBreakdownBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  breakdownCriterionTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  breakdownCriterionSub: {
    fontSize: 11,
    marginTop: 1,
  },
  breakdownPointsText: {
    fontSize: 12,
    fontWeight: '800',
  },
  breakdownDivider: {
    height: 1,
    marginVertical: 6,
  },
  breakdownTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  breakdownTotalLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  breakdownTotalValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  noticeBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.infoLight,
    borderWidth: 1,
    borderColor: COLORS.infoBorder,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  noticeText: {
    fontSize: 11,
    color: COLORS.info,
    flex: 1,
    lineHeight: 16,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
    marginTop: SPACING.xs,
  },
  metricsBox: {
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  metricRow: {
    flexDirection: 'row',
  },
  metricItem: {
    flex: 1,
    paddingRight: SPACING.xs,
  },
  metricLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  feedbackPresetRow: {
    gap: 6,
    marginBottom: 8,
  },
  feedbackPresetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  feedbackPresetText: {
    fontSize: 11,
    fontWeight: '600',
  },
  feedbackInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    fontSize: 13,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
    minHeight: 80,
    marginBottom: SPACING.md,
  },
  footer: {
    flexDirection: 'row',
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
});
