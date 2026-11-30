import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Activity, isTimedHoldExercise, Submission } from '../../types';
import { calculateRubricBreakdown } from '../../utils/poseAssessmentEngine';
import { FilterTabs } from '../../components/common/FilterTabs';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Input } from '../../components/common/Input';

interface TeacherSubmissionsScreenProps {
  submissions: Submission[];
  activities?: Activity[];
  approvedSections?: string[];
  loading?: boolean;
  onReviewSubmission: (submission: Submission) => void;
  onRefresh?: () => void;
}

export const TeacherSubmissionsScreen: React.FC<TeacherSubmissionsScreenProps> = ({
  submissions,
  activities = [],
  approvedSections = [],
  loading = false,
  onReviewSubmission,
  onRefresh,
}) => {
  const { colors } = useTheme();
  const [activeFilter, setActiveFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Derive unique sections from available submissions dynamically
  const availableSections = Array.from(
    new Set(submissions.map((s) => s.section).filter(Boolean))
  );
  const [selectedSection, setSelectedSection] = useState<string>('All');
  const effectiveSelectedSection =
    selectedSection !== 'All' && !availableSections.includes(selectedSection)
      ? 'All'
      : selectedSection;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredSubmissions = submissions.filter((sub) => {
    if (
      effectiveSelectedSection !== 'All' &&
      sub.section !== effectiveSelectedSection
    ) {
      return false;
    }
    if (normalizedQuery.length > 0) {
      const matchesSearch =
        sub.studentName.toLowerCase().includes(normalizedQuery) ||
        sub.exercise.toLowerCase().includes(normalizedQuery) ||
        sub.section.toLowerCase().includes(normalizedQuery);
      if (!matchesSearch) return false;
    }
    if (activeFilter === 'All') return true;
    if (activeFilter === 'Pending Review') return sub.status === 'Pending Review';
    if (activeFilter === 'Graded') return sub.status === 'Graded';
    return true;
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Title Row */}
      <View style={styles.headerRow}>
        <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Student Submissions</Text>
        {onRefresh ? (
          <TouchableOpacity
            style={[
              styles.refreshBtn,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
            onPress={onRefresh}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <>
                <Feather name="refresh-cw" size={14} color={colors.primary} />
                <Text style={[styles.refreshBtnText, { color: colors.primary }]}>Refresh</Text>
              </>
            )}
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Search Bar */}
      <Input
        placeholder="Search student, exercise, or section"
        value={searchQuery}
        onChangeText={setSearchQuery}
        leftIcon="search"
        containerStyle={{ marginBottom: SPACING.sm }}
      />

      {/* Dynamic Section Filter Pill / Multi-Section Selector */}
      {availableSections.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sectionScroll}
        >
          {['All', ...availableSections].map((sec) => {
            const isSelected = selectedSection === sec;
            return (
              <TouchableOpacity
                key={sec}
                style={[
                  styles.sectionPill,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  isSelected && [styles.sectionPillActive, { backgroundColor: colors.primary, borderColor: colors.primary }],
                  { marginRight: SPACING.sm },
                ]}
                onPress={() => setSelectedSection(sec)}
              >
                <Feather
                  name="book-open"
                  size={12}
                  color={isSelected ? colors.textInverse : colors.primary}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.sectionPillText,
                    { color: colors.primary },
                    isSelected && [styles.sectionPillTextActive, { color: colors.textInverse }],
                  ]}
                >
                  {sec === 'All' ? 'All Sections' : sec}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : (
        <View style={[styles.sectionPill, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Feather
            name="book-open"
            size={14}
            color={colors.primary}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.sectionPillText, { color: colors.primary }]}>
            {availableSections[0] || approvedSections[0] || 'No Assigned Section'}
          </Text>
        </View>
      )}

      {/* Filter Tabs */}
      <FilterTabs
        tabs={['All', 'Pending Review', 'Graded']}
        activeTab={activeFilter}
        onSelectTab={setActiveFilter}
      />

      {/* Submissions List */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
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
        <Text style={[styles.listHeading, { color: colors.textPrimary }]}>Recent submissions</Text>

        {filteredSubmissions.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="check-circle" size={40} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No submissions found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              All submissions in this category have been processed.
            </Text>
          </View>
        ) : (
          filteredSubmissions.map((sub) => {
            const matchedActivity =
              activities.find((a) => a.id === sub.activityId) ??
              activities.find(
                (a) => a.exerciseType === sub.exercise && a.section === sub.section
              );
            const breakdown = calculateRubricBreakdown(
              sub.sessionMetrics,
              sub.preliminaryScore,
              matchedActivity?.rubric
            );
            const completionMetricLabel = isTimedHoldExercise(sub.exercise)
              ? 'Hold Duration'
              : 'Repetitions';

            return (
              <Card key={sub.id} style={styles.subCard}>
                <View style={styles.cardHeader}>
                  <View style={styles.studentInfo}>
                    <View style={[styles.avatar, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                      <Text style={[styles.avatarText, { color: colors.primary }]}>{sub.studentInitials}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
                        <Text style={[styles.studentName, { color: colors.textPrimary }]}>{sub.studentName}</Text>
                        <View
                          style={[
                            styles.sourceChip,
                            sub.dataSource === 'live_mediapipe_pose'
                              ? [styles.sourceChipLive, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]
                              : [styles.sourceChipSeed, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }],
                          ]}
                        >
                          <Text
                            style={[
                              styles.sourceChipText,
                              sub.dataSource === 'live_mediapipe_pose'
                                ? [styles.sourceChipTextLive, { color: colors.primary }]
                                : [styles.sourceChipTextSeed, { color: colors.textSecondary }],
                            ]}
                          >
                            {sub.dataSource === 'live_mediapipe_pose'
                              ? 'Live Pose'
                              : 'Historical'}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.exerciseDetails, { color: colors.textSecondary }]}>
                        {sub.exercise} • {sub.completedRepsOrDuration}
                      </Text>
                      <Text style={[styles.submissionDate, { color: colors.textMuted }]}>
                        {sub.section} • Submitted {sub.submittedDate}
                      </Text>
                    </View>
                  </View>
                  <Badge status={sub.status} />
                </View>

                <View style={[styles.scoreRow, { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderLight, borderWidth: 1 }]}>
                  <View>
                    <Text style={[styles.scoreLabel, { color: colors.textSecondary }]}>Preliminary score</Text>
                    <Text style={[styles.scoreDigit, { color: colors.textPrimary }]}>{sub.preliminaryScore} / 100</Text>
                  </View>

                  {sub.finalGrade !== undefined ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.scoreLabel, { color: colors.textSecondary }]}>Final Grade</Text>
                      <Text style={[styles.scoreDigit, { color: colors.primary }]}>
                        {sub.finalGrade} / 100
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* CoGrader Rubric Breakdown Strip */}
                <View style={[styles.rubricStrip, { borderColor: colors.borderLight }]}>
                  <Text style={[styles.rubricStripText, { color: colors.textSecondary }]}>
                    {completionMetricLabel}: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>Earned {breakdown.completionEarnedPts}/{breakdown.completionMaxPts} pts</Text>
                    {'  •  '}
                    Form Accuracy: <Text style={{ color: breakdown.belowMinFormThreshold ? colors.error : colors.textPrimary, fontWeight: '700' }}>Earned {breakdown.formEarnedPts}/{breakdown.formMaxPts} pts</Text>
                    {breakdown.cadenceMaxPts > 0
                      ? `  •  Cadence: Earned ${breakdown.cadenceEarnedPts}/${breakdown.cadenceMaxPts} pts`
                      : ''}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.reviewButton, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                  onPress={() => onReviewSubmission(sub)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.reviewButtonText, { color: colors.primary }]}>Review Submission</Text>
                </TouchableOpacity>
              </Card>
            );
          })
        )}

        {/* Guidance Note */}
        <View style={[styles.guidanceBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
          <Feather name="info" size={16} color={colors.primary} style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.guidanceTitle, { color: colors.primary }]}>Review before assigning a final grade</Text>
            <Text style={[styles.guidanceBody, { color: colors.textSecondary }]}>
              Preliminary scores are automated. Check each student&apos;s form and add your feedback.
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
    marginBottom: SPACING.xs,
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
  sectionScroll: {
    paddingBottom: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  sectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    marginBottom: SPACING.md,
  },
  sectionPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  sectionPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  sectionPillTextActive: {
    color: '#FFFFFF',
  },
  listHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  subCard: {
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  studentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  studentName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginRight: 6,
  },
  sourceChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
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
    fontSize: 9,
    fontWeight: '700',
  },
  sourceChipTextLive: {
    color: COLORS.primaryDark,
  },
  sourceChipTextSeed: {
    color: COLORS.textSecondary,
  },
  exerciseDetails: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  submissionDate: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  scoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceSubtle,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginTop: SPACING.xs,
    marginBottom: 6,
  },
  scoreLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  scoreDigit: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  rubricStrip: {
    paddingVertical: 4,
    marginBottom: 4,
  },
  rubricStripText: {
    fontSize: 11,
    lineHeight: 16,
  },
  reviewButton: {
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
    marginTop: 4,
  },
  reviewButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  guidanceBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.infoLight,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginTop: SPACING.sm,
  },
  guidanceTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.info,
  },
  guidanceBody: {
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
