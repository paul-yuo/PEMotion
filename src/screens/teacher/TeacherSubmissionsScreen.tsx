import React, { useState } from 'react';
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
import { FilterTabs } from '../../components/common/FilterTabs';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';

interface TeacherSubmissionsScreenProps {
  submissions: Submission[];
  onReviewSubmission: (submission: Submission) => void;
  onRefresh?: () => void;
}

export const TeacherSubmissionsScreen: React.FC<TeacherSubmissionsScreenProps> = ({
  submissions,
  onReviewSubmission,
  onRefresh,
}) => {
  const { colors } = useTheme();
  const [activeFilter, setActiveFilter] = useState('All');

  // Derive unique sections from available submissions dynamically
  const availableSections = Array.from(
    new Set(submissions.map((s) => s.section).filter(Boolean))
  );
  const [selectedSection, setSelectedSection] = useState<string>('All');

  const filteredSubmissions = submissions.filter((sub) => {
    if (selectedSection !== 'All' && sub.section !== selectedSection) {
      return false;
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
          <TouchableOpacity style={styles.refreshBtn} onPress={onRefresh}>
            <Feather name="refresh-cw" size={14} color={COLORS.primaryDark} />
            <Text style={styles.refreshBtnText}>Refresh</Text>
          </TouchableOpacity>
        ) : null}
      </View>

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
                  isSelected && styles.sectionPillActive,
                  { marginRight: SPACING.sm },
                ]}
                onPress={() => setSelectedSection(sec)}
              >
                <Feather
                  name="book-open"
                  size={12}
                  color={isSelected ? '#FFFFFF' : COLORS.primary}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.sectionPillText,
                    isSelected && styles.sectionPillTextActive,
                  ]}
                >
                  {sec === 'All' ? 'All Sections' : sec}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.sectionPill}>
          <Feather
            name="book-open"
            size={14}
            color={COLORS.primary}
            style={{ marginRight: 6 }}
          />
          <Text style={styles.sectionPillText}>
            {availableSections[0] || 'BSIT 1A - PE 1'}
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
      >
        <Text style={styles.listHeading}>Recent submissions</Text>

        {filteredSubmissions.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="check-circle" size={40} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>No submissions found</Text>
            <Text style={styles.emptySubtitle}>
              All submissions in this category have been processed.
            </Text>
          </View>
        ) : (
          filteredSubmissions.map((sub) => (
            <Card key={sub.id} style={styles.subCard}>
              <View style={styles.cardHeader}>
                <View style={styles.studentInfo}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{sub.studentInitials}</Text>
                  </View>
                  <View>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={styles.studentName}>{sub.studentName}</Text>
                      <View
                        style={[
                          styles.sourceChip,
                          sub.dataSource === 'live_mediapipe_pose'
                            ? styles.sourceChipLive
                            : styles.sourceChipSeed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.sourceChipText,
                            sub.dataSource === 'live_mediapipe_pose'
                              ? styles.sourceChipTextLive
                              : styles.sourceChipTextSeed,
                          ]}
                        >
                          {sub.dataSource === 'live_mediapipe_pose'
                            ? 'Live Pose'
                            : 'Historical'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.exerciseDetails}>
                      {sub.exercise} • {sub.completedRepsOrDuration}
                    </Text>
                    <Text style={styles.submissionDate}>
                      Submitted {sub.submittedDate}
                    </Text>
                  </View>
                </View>
                <Badge status={sub.status} />
              </View>

              <View style={styles.scoreRow}>
                <View>
                  <Text style={styles.scoreLabel}>Preliminary score</Text>
                  <Text style={styles.scoreDigit}>{sub.preliminaryScore} / 100</Text>
                </View>

                {sub.finalGrade !== undefined ? (
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.scoreLabel}>Final Grade</Text>
                    <Text style={[styles.scoreDigit, { color: COLORS.primary }]}>
                      {sub.finalGrade} / 100
                    </Text>
                  </View>
                ) : null}
              </View>

              <TouchableOpacity
                style={styles.reviewButton}
                onPress={() => onReviewSubmission(sub)}
                activeOpacity={0.7}
              >
                <Text style={styles.reviewButtonText}>Review Submission</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}

        {/* Guidance Note */}
        <View style={styles.guidanceBox}>
          <Feather name="info" size={16} color={COLORS.info} style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.guidanceTitle}>Review before assigning a final grade</Text>
            <Text style={styles.guidanceBody}>
              Preliminary scores are automated. Check each student's form and add your feedback.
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
    marginVertical: SPACING.sm,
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
