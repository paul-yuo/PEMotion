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
import { Activity } from '../../types';
import { evaluateDeadlineReminder } from '../../utils/deadlineReminder';
import { Input } from '../../components/common/Input';
import { FilterTabs } from '../../components/common/FilterTabs';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';

interface StudentActivitiesScreenProps {
  activities: Activity[];
  loading?: boolean;
  initialFilter?: string;
  onFilterConsumed?: () => void;
  onSelectActivity: (activity: Activity) => void;
  onRefresh?: () => void;
}

export const StudentActivitiesScreen: React.FC<StudentActivitiesScreenProps> = ({
  activities,
  loading = false,
  initialFilter,
  onFilterConsumed,
  onSelectActivity,
  onRefresh,
}) => {
  const { colors, isDark } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState(initialFilter || 'All');
  const [prevInitialFilter, setPrevInitialFilter] = useState(initialFilter);

  if (initialFilter && initialFilter !== prevInitialFilter) {
    setPrevInitialFilter(initialFilter);
    setActiveFilter(initialFilter);
  } else if (!initialFilter && prevInitialFilter) {
    setPrevInitialFilter(undefined);
  }

  useEffect(() => {
    if (initialFilter) {
      onFilterConsumed?.();
    }
  }, [initialFilter, onFilterConsumed]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredActivities = activities.filter((activity) => {
    const matchesSearch =
      normalizedQuery.length === 0 ||
      activity.title.toLowerCase().includes(normalizedQuery) ||
      activity.targetDescription.toLowerCase().includes(normalizedQuery);

    if (!matchesSearch) return false;

    if (activeFilter === 'All') return true;
    if (activeFilter === 'Pending') return !activity.isCompletedByStudent && activity.status !== 'Closed';
    if (activeFilter === 'Completed') return Boolean(activity.isCompletedByStudent || activity.status === 'Completed');
    if (activeFilter === 'Closed') return !activity.isCompletedByStudent && activity.status === 'Closed';
    return true;
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Title Row */}
      <View style={styles.headerRow}>
        <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>My Activities</Text>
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
        tabs={['All', 'Pending', 'Completed', 'Closed']}
        activeTab={activeFilter}
        onSelectTab={setActiveFilter}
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
            <Feather name="inbox" size={40} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No activities found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Try adjusting your search query or filter selection.
            </Text>
          </View>
        ) : (
          filteredActivities.map((activity) => {
            const rem = evaluateDeadlineReminder(activity);
            return (
              <Card
                key={activity.id}
                style={styles.activityCard}
                onPress={() => onSelectActivity(activity)}
              >
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={[styles.activityTitle, { color: colors.textPrimary }]}>{activity.title}</Text>
                    <Text style={[styles.activityTarget, { color: colors.textSecondary }]}>{activity.targetDescription}</Text>
                    <Text
                      style={[
                        styles.activityDeadline,
                        {
                          color: rem?.isWithinReminderWindow
                            ? isDark
                              ? '#FBBF24'
                              : '#B45309'
                            : colors.textMuted,
                          fontWeight: rem?.isWithinReminderWindow ? '700' : '400',
                        },
                      ]}
                    >
                      Due {activity.dueDate}
                      {rem?.isWithinReminderWindow ? ` • ${rem.shortLabel}` : ''}
                    </Text>
                  </View>
                  <Badge status={activity.isCompletedByStudent ? 'Completed' : activity.status} />
                </View>

                <TouchableOpacity
                  style={[
                    styles.detailButton,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceSubtle,
                    },
                  ]}
                  onPress={() => onSelectActivity(activity)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.detailButtonText, { color: colors.primary }]}>View Details</Text>
                </TouchableOpacity>
              </Card>
            );
          })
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
  searchContainer: {
    marginBottom: SPACING.sm,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  activityCard: {
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  activityTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  activityTarget: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  activityDeadline: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  detailButton: {
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
  },
  detailButtonText: {
    fontSize: 13,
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
