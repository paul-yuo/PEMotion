import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { RADIUS } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { ActivityStatus, SubmissionStatus } from '../../types';

interface BadgeProps {
  status: ActivityStatus | SubmissionStatus | string;
  style?: ViewStyle;
}

export const Badge: React.FC<BadgeProps> = ({ status, style }) => {
  const { colors } = useTheme();

  const getBadgeStyle = () => {
    switch (status) {
      case 'Completed':
      case 'Graded':
        return {
          bg: colors.successLight,
          border: colors.successBorder,
          text: colors.success,
        };
      case 'Pending':
      case 'Pending Review':
      case 'Ongoing':
        return {
          bg: colors.warningLight,
          border: colors.warningBorder,
          text: colors.warning,
        };
      case 'Closed':
      default:
        return {
          bg: colors.surfaceSubtle,
          border: colors.border,
          text: colors.textSecondary,
        };
    }
  };

  const current = getBadgeStyle();

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: current.bg, borderColor: current.border },
        style,
      ]}
    >
      <Text style={[styles.text, { color: current.text }]}>{status}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
  },
});
