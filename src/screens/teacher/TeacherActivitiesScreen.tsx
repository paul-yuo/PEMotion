import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Activity } from '../../types';
import { Input } from '../../components/common/Input';
import { FilterTabs } from '../../components/common/FilterTabs';
import { Card } from '../../components/common/Card';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';

interface TeacherActivitiesScreenProps {
  activities: Activity[];
  loading?: boolean;
  onRefresh?: () => void;
  onCreateActivityPress: () => void;
  onSelectActivity: (activity: Activity) => void;
  onToggleActivityStatus?: (activity: Activity) => void;
  onDeleteActivity?: (activity: Activity) => void;
}

export const TeacherActivitiesScreen: React.FC<TeacherActivitiesScreenProps> = ({
  activities,
  loading = false,
  onRefresh,
  onCreateActivityPress,
  onSelectActivity,
  onToggleActivityStatus,
  onDeleteActivity,
}) => {
  const { colors } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredActivities = activities.filter((activity) => {
    const matchesSearch =
      normalizedQuery.length === 0 ||
      activity.title.toLowerCase().includes(normalizedQuery) ||
      activity.section.toLowerCase().includes(normalizedQuery);

    if (!matchesSearch) return false;

    if (activeFilter === 'All') return true;
    if (activeFilter === 'Ongoing') {
      return activity.status === 'Ongoing' || activity.status === 'Pending';
    }
    if (activeFilter === 'Closed') return activity.status === 'Closed';
    return true;
  });

  const handleManageActivity = (activity: Activity) => {
    const nextStatusLabel =
      activity.status === 'Closed' ? 'Reopen (Ongoing)' : 'Close Activity';

    Alert.alert(
      `Manage "${activity.title}"`,
      `Section: ${activity.section}\nCurrent Status: ${activity.status}`,
      [
        { text: 'Cancel', style: 'cancel' },
        ...(onToggleActivityStatus
          ? [
              {
                text: nextStatusLabel,
                onPress: () => onToggleActivityStatus(activity),
              },
            ]
          : []),
        ...(onDeleteActivity
          ? [
              {
                text: 'Delete Activity',
                style: 'destructive' as const,
                onPress: () => {
                  Alert.alert(
                    'Delete Activity?',
                    `This will permanently delete "${activity.title}" (${activity.section}). This action cannot be undone.`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => onDeleteActivity(activity),
                      },
                    ]
                  );
                },
              },
            ]
          : []),
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Title Row */}
      <View style={styles.headerRow}>
        <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Manage Activities</Text>
        {onRefresh ? (
          <TouchableOpacity
            style={[
              styles.refreshBtn,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.primaryBorder,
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
        placeholder="Search activities"
        value={searchQuery}
        onChangeText={setSearchQuery}
        leftIcon="search"
        containerStyle={styles.searchContainer}
      />

      {/* Filter Tabs */}
      <FilterTabs
        tabs={['All', 'Ongoing', 'Closed']}
        activeTab={activeFilter}
        onSelectTab={setActiveFilter}
      />

      {/* Create Activity Button */}
      <Button
        title="+ Create Activity"
        onPress={onCreateActivityPress}
        variant="primary"
        style={styles.createButton}
      />

      {/* Activities List */}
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
        {filteredActivities.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="folder" size={40} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No matching activities</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Try adjusting your search query or create a new PE activity above.
            </Text>
          </View>
        ) : (
          filteredActivities.map((activity) => (
            <Card key={activity.id} style={styles.activityCard}>
              <View style={styles.cardTop}>
                <View style={styles.titleInfo}>
                  <View style={styles.titleBadgeRow}>
                    <Text style={[styles.activityTitle, { color: colors.textPrimary }]}>{activity.title}</Text>
                    <Badge status={activity.status} />
                  </View>
                  <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>{activity.section}</Text>
                </View>
                <View style={styles.targetInfo}>
                  <Text style={[styles.targetLabel, { color: colors.textPrimary }]}>{activity.targetDescription}</Text>
                  <Text style={[styles.deadlineLabel, { color: colors.textMuted }]}>Due {activity.dueDate}</Text>
                </View>
              </View>

              <View style={[styles.counterRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.submittedCounter, { color: colors.textSecondary }]}>
                  {activity.submittedCount || 0}/{activity.totalStudents || 30} submitted
                </Text>
                <View style={styles.buttonGroup}>
                  <TouchableOpacity
                    style={[
                      styles.actionBtnOutline,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceSubtle,
                      },
                    ]}
                    onPress={() => handleManageActivity(activity)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.actionBtnText, { color: colors.textPrimary }]}>Manage</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.actionBtnOutline,
                      {
                        marginLeft: SPACING.sm,
                        borderColor: colors.border,
                        backgroundColor: colors.surfaceSubtle,
                      },
                    ]}
                    onPress={() => onSelectActivity(activity)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.actionBtnText, { color: colors.textPrimary }]}>View Details</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </Card>
          ))
        )}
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
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 5,
  },
  searchContainer: {
    marginBottom: SPACING.sm,
  },
  createButton: {
    width: '100%',
    marginBottom: SPACING.md,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  activityCard: {
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  titleInfo: {
    flex: 1,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activityTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginRight: 8,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  targetInfo: {
    alignItems: 'flex-end',
  },
  targetLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  deadlineLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  submittedCounter: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  buttonGroup: {
    flexDirection: 'row',
  },
  actionBtnOutline: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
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
