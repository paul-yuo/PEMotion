import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Submission } from '../../types';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';

interface StudentResultsScreenProps {
  submissions: Submission[];
  studentId?: string;
  studentName?: string;
  onRefresh?: () => void;
}

export const StudentResultsScreen: React.FC<StudentResultsScreenProps> = ({
  submissions,
  studentId,
  studentName = 'Ana Santos',
  onRefresh,
}) => {
  const { colors } = useTheme();
  // Show submissions belonging to this authenticated student
  const studentSubmissions = submissions.filter((s) => {
    if (studentId && s.studentId) {
      return s.studentId === studentId;
    }
    return s.studentName === studentName;
  });

  const gradedList = studentSubmissions.filter(
    (s) => s.status === 'Graded' && s.finalGrade !== undefined
  );
  const completedCount = studentSubmissions.length;
  const avgGrade =
    gradedList.length > 0
      ? Math.round(
          gradedList.reduce((acc, curr) => acc + (curr.finalGrade || 0), 0) /
            gradedList.length
        )
      : 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Title Row */}
      <View style={styles.headerRow}>
        <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>My Results</Text>
        {onRefresh ? (
          <TouchableOpacity style={styles.refreshBtn} onPress={onRefresh}>
            <Feather name="refresh-cw" size={14} color={COLORS.primaryDark} />
            <Text style={styles.refreshBtnText}>Sync</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Overview Metric Cards */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryNumber}>{completedCount}</Text>
          <Text style={styles.summaryLabel}>Submitted</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryNumber}>
            {gradedList.length > 0 ? `${avgGrade}%` : '--'}
          </Text>
          <Text style={styles.summaryLabel}>Verified Average</Text>
        </View>
      </View>

      <Text style={styles.sectionHeader}>Assessment records</Text>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {studentSubmissions.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="award" size={40} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>No assessment results yet</Text>
            <Text style={styles.emptySubtitle}>
              Complete a camera pose assessment to see preliminary scores and instructor feedback.
            </Text>
          </View>
        ) : (
          studentSubmissions.map((item) => {
            const isLivePose = item.dataSource === 'live_mediapipe_pose';
            const isPendingSync = item.syncStatus === 'pending_sync';
            return (
              <Card key={item.id} style={styles.resultCard}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1, paddingRight: SPACING.xs }}>
                    <View style={styles.titleBadgeRow}>
                      <Text style={styles.exerciseName}>{item.exercise}</Text>
                      <View
                        style={[
                          styles.sourceChip,
                          isLivePose
                            ? styles.sourceChipLive
                            : styles.sourceChipSeed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.sourceChipText,
                            isLivePose
                              ? styles.sourceChipTextLive
                              : styles.sourceChipTextSeed,
                          ]}
                        >
                          {isLivePose ? 'Live Pose' : 'Historical'}
                        </Text>
                      </View>
                      {isPendingSync ? (
                        <View style={styles.syncPendingChip}>
                          <Text style={styles.syncPendingChipText}>
                            Pending Sync
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.repDetails}>
                      {item.completedRepsOrDuration}
                    </Text>
                    <Text style={styles.dateText}>
                      Submitted {item.submittedDate}
                    </Text>
                  </View>
                  <Badge status={item.status} />
                </View>

                {/* Score Split Box */}
                <View style={styles.scoreRow}>
                  <View style={styles.scoreBox}>
                    <Text style={styles.scoreType}>Preliminary score</Text>
                    <Text style={styles.scoreDigit}>
                      {item.preliminaryScore} / 100
                    </Text>
                    <Text style={styles.scoreSubtext}>
                      MediaPipe Pose assessment
                    </Text>
                  </View>
                  <View style={styles.scoreBox}>
                    <Text style={styles.scoreType}>Final grade</Text>
                    <Text
                      style={[
                        styles.scoreDigit,
                        {
                          color:
                            item.finalGrade !== undefined
                              ? COLORS.primary
                              : COLORS.textMuted,
                        },
                      ]}
                    >
                      {item.finalGrade !== undefined
                        ? `${item.finalGrade} / 100`
                        : 'Pending'}
                    </Text>
                    <Text style={styles.scoreSubtext}>
                      {item.finalGrade !== undefined
                        ? 'Verified by teacher'
                        : 'Awaiting instructor review'}
                    </Text>
                  </View>
                </View>

                {/* Session Pose Metrics if available */}
                {item.sessionMetrics ? (
                  <View style={styles.telemetryStrip}>
                    <Feather
                      name="activity"
                      size={13}
                      color={COLORS.primaryDark}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={styles.telemetryStripText}>
                      Form accuracy: {item.sessionMetrics.formAccuracyPercent}% •
                      Visibility: {item.sessionMetrics.avgVisibility}% •{' '}
                      {item.sessionMetrics.primaryMetricSummary}
                    </Text>
                  </View>
                ) : null}

                {/* Teacher Feedback Box */}
                {item.teacherFeedback ? (
                  <View style={styles.feedbackContainer}>
                    <Text style={styles.feedbackHeading}>Teacher feedback</Text>
                    <Text style={styles.feedbackBody}>
                      {item.teacherFeedback}
                    </Text>
                    <Text style={styles.feedbackMeta}>
                      {item.gradedBy || 'PE Instructor'} •{' '}
                      {item.gradedDate || item.submittedDate}
                    </Text>
                  </View>
                ) : null}
              </Card>
            );
          })
        )}

        {/* Policy Explanatory Note */}
        <View style={styles.policyNotice}>
          <Feather
            name="info"
            size={16}
            color={COLORS.info}
            style={{ marginRight: 8 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.policyTitle}>
              Your final grade is teacher-reviewed
            </Text>
            <Text style={styles.policyBody}>
              Automated pose scores are preliminary. Only the instructor-approved final grade contributes to your verified average.
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: SPACING.lg,
    paddingTop: 16,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginLeft: 5,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    marginHorizontal: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  summaryNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  resultCard: {
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  exerciseName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginRight: 8,
  },
  sourceChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    marginRight: 6,
  },
  sourceChipLive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primaryBorder,
  },
  sourceChipSeed: {
    backgroundColor: COLORS.surfaceSubtle,
    borderColor: COLORS.border,
  },
  sourceChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  sourceChipTextLive: {
    color: COLORS.primaryDark,
  },
  sourceChipTextSeed: {
    color: COLORS.textSecondary,
  },
  syncPendingChip: {
    backgroundColor: COLORS.warningLight,
    borderColor: COLORS.warningBorder,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  syncPendingChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.warning,
  },
  repDetails: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  dateText: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  scoreRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  scoreBox: {
    flex: 1,
  },
  scoreType: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  scoreDigit: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginVertical: 2,
  },
  scoreSubtext: {
    fontSize: 10,
    color: COLORS.textMuted,
  },
  telemetryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    marginBottom: SPACING.sm,
  },
  telemetryStripText: {
    fontSize: 11,
    color: COLORS.primaryDark,
    fontWeight: '600',
    flex: 1,
  },
  feedbackContainer: {
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  feedbackHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  feedbackBody: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: 6,
  },
  feedbackMeta: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  policyNotice: {
    flexDirection: 'row',
    backgroundColor: COLORS.infoLight,
    borderWidth: 1,
    borderColor: COLORS.infoBorder,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginTop: SPACING.sm,
  },
  policyTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.info,
  },
  policyBody: {
    fontSize: 11,
    color: COLORS.info,
    marginTop: 2,
    lineHeight: 16,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 240,
  },
});
