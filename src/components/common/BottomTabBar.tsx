import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Animated,
  Easing,
} from 'react-native';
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

interface AnimatedTabButtonProps {
  tab: TabItem;
  isActive: boolean;
  showBadge: boolean;
  badgeCount: number;
  activeColor: string;
  inactiveColor: string;
  onPress: () => void;
}

const AnimatedTabButton: React.FC<AnimatedTabButtonProps> = ({
  tab,
  isActive,
  showBadge,
  badgeCount,
  activeColor,
  inactiveColor,
  onPress,
}) => {
  const iconScaleAnim = useRef(new Animated.Value(1)).current;
  const dotScaleAnim = useRef(new Animated.Value(isActive ? 1 : 0)).current;
  const wasActiveRef = useRef(isActive);

  useEffect(() => {
    if (isActive && !wasActiveRef.current) {
      iconScaleAnim.stopAnimation();
      Animated.sequence([
        Animated.timing(iconScaleAnim, {
          toValue: 1.08,
          duration: 70,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(iconScaleAnim, {
          toValue: 1,
          friction: 7,
          tension: 120,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (!isActive && wasActiveRef.current) {
      iconScaleAnim.stopAnimation();
      Animated.timing(iconScaleAnim, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }).start();
    }
    wasActiveRef.current = isActive;

    Animated.timing(dotScaleAnim, {
      toValue: isActive ? 1 : 0,
      duration: 140,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [isActive, iconScaleAnim, dotScaleAnim]);

  const handlePress = () => {
    if (isActive) {
      return;
    }
    onPress();
  };

  return (
    <TouchableOpacity
      style={styles.tabButton}
      onPress={handlePress}
      activeOpacity={0.9}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
    >
      <Animated.View
        style={[
          styles.iconContainer,
          { transform: [{ scale: iconScaleAnim }] },
        ]}
      >
        <Feather
          name={tab.icon}
          size={22}
          color={isActive ? activeColor : inactiveColor}
        />
        {showBadge ? (
          <View style={styles.tabBadge}>
            <Text style={styles.tabBadgeText}>
              {badgeCount > 99 ? '99+' : badgeCount}
            </Text>
          </View>
        ) : null}
      </Animated.View>
      <Text
        style={[
          styles.tabLabel,
          { color: inactiveColor },
          isActive ? { color: activeColor, fontWeight: '700' } : null,
        ]}
      >
        {tab.label}
      </Text>
      <View style={styles.indicatorSlot}>
        <Animated.View
          style={[
            styles.activeDot,
            {
              backgroundColor: activeColor,
              opacity: dotScaleAnim,
              transform: [{ scale: dotScaleAnim }],
            },
          ]}
        />
      </View>
    </TouchableOpacity>
  );
};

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
          <AnimatedTabButton
            key={tab.key}
            tab={tab}
            isActive={isActive}
            showBadge={showBadge}
            badgeCount={badgeCount}
            activeColor={colors.primary}
            inactiveColor={colors.textMuted}
            onPress={() => onSelectTab(tab.key)}
          />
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
  indicatorSlot: {
    height: 6,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
