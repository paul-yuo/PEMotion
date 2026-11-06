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
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Submission } from '../../types';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';

interface ReviewSubmissionModalProps {
  visible: boolean;
  submission: Submission | null;
  onClose: () => void;
  onApproveGrade: (
    submissionId: string,
    finalGrade: number,
    feedback: string
  ) => void;
}

export const ReviewSubmissionModal: React.FC<ReviewSubmissionModalProps> = ({
  visible,
  submission,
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

  useEffect(() => {
    if (submission) {
      setFinalGrade(
        submission.finalGrade !== undefined
          ? String(submission.finalGrade)
          : String(submission.preliminaryScore)
      );
      setFeedback(
        submission.teacherFeedback ||
          'Good form and cadence. Keep your movements controlled throughout the set.'
      );
    }
  }, [submission]);

  if (!submission) return null;

  const isLivePose = submission.dataSource === 'live_mediapipe_pose';
  const metrics = submission.sessionMetrics;

  const handleApprove = () => {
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
    onApproveGrade(submission.id, parsed, feedback.trim());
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
                <Text style={[styles.avatarText, { color: colors.primaryDark }]}>
                  {submission.studentInitials}
                </Text>
              </View>
              <View>
                <Text style={[styles.studentName, { color: colors.textPrimary }]}>
                  {submission.studentName}
                </Text>
                <Text style={[styles.subtext, { color: colors.textSecondary }]}>
                  {submission.exercise} • {submission.section}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceSubtle },
              ]}
            >
              <Feather name="x" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Submission Status & Source Badge */}
            <View style={styles.statusRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Badge status={submission.status} />
                <View
                  style={[
                    styles.sourceTag,
                    isLivePose
                      ? styles.sourceTagLive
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
                        ? styles.sourceTagTextLive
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
                  Pose Landmarker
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

            <View style={styles.noticeBox}>
              <Feather
                name="shield"
                size={15}
                color={COLORS.info}
                style={{ marginRight: 6 }}
              />
              <Text style={styles.noticeText}>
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
              Teacher Feedback
            </Text>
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
              style={{ flex: 1.6 }}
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
  scoreBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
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
