import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { UserRole } from '../../types';

interface TabItem {
  key: string;
  label: string;
  icon: keyof typeof Feather.glyphMap;
}

interface BottomTabBarProps {
  role: UserRole;
  activeTab: string;
  onSelectTab: (tabKey: string) => void;
  badgeCount?: number;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  role,
  activeTab,
  onSelectTab,
  badgeCount = 0,
}) => {
  const { colors } = useTheme();

  const studentTabs: TabItem[] = [
    { key: 'home', label: 'Home', icon: 'home' },
    { key: 'activities', label: 'Activities', icon: 'calendar' },
    { key: 'results', label: 'Results', icon: 'bar-chart-2' },
    { key: 'profile', label: 'Profile', icon: 'user' },
  ];

  const teacherTabs: TabItem[] = [
    { key: 'home', label: 'Home', icon: 'home' },
    { key: 'activities', label: 'Activities', icon: 'calendar' },
    { key: 'submissions', label: 'Submissions', icon: 'check-square' },
    { key: 'profile', label: 'Profile', icon: 'user' },
  ];

  const adminTabs: TabItem[] = [
    { key: 'dashboard', label: 'Overview', icon: 'grid' },
    { key: 'approvals', label: 'Approvals', icon: 'user-check' },
    { key: 'faculty', label: 'Faculty', icon: 'shield' },
    { key: 'classes', label: 'Classes', icon: 'book-open' },
    { key: 'profile', label: 'Profile', icon: 'user' },
  ];

  const tabs =
    role === 'admin'
      ? adminTabs
      : role === 'teacher'
      ? teacherTabs
      : studentTabs;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      ]}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.key;
        const showBadge = tab.key === 'approvals' && badgeCount > 0;

        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.tabButton}
            onPress={() => onSelectTab(tab.key)}
            activeOpacity={0.7}
          >
            <View style={styles.iconContainer}>
              <Feather
                name={tab.icon}
                size={22}
                color={isActive ? colors.primary : colors.textMuted}
              />
              {showBadge ? (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[
                styles.tabLabel,
                { color: colors.textMuted },
                isActive ? { color: colors.primary, fontWeight: '700' } : null,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingVertical: SPACING.sm,
    paddingBottom: Platform.OS === 'ios' ? 24 : SPACING.sm,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabButton: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingVertical: 4,
  },
  iconContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: '#D97706',
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 1,
    minWidth: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  tabLabel: {
    fontSize: 10,
    marginTop: 3,
    fontWeight: '500',
  },
});
