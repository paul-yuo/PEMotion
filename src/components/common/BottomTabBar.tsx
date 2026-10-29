import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, SPACING } from '../../constants/theme';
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
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  role,
  activeTab,
  onSelectTab,
}) => {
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

  const tabs = role === 'student' ? studentTabs : teacherTabs;

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.tabButton}
            onPress={() => onSelectTab(tab.key)}
            activeOpacity={0.7}
          >
            <Feather
              name={tab.icon}
              size={22}
              color={isActive ? COLORS.primary : COLORS.textMuted}
            />
            <Text
              style={[
                styles.tabLabel,
                isActive ? styles.tabLabelActive : null,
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
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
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
  tabLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 4,
    fontWeight: '500',
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
});
