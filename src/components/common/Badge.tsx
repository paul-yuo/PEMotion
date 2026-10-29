import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { COLORS, RADIUS } from '../../constants/theme';
import { ActivityStatus, SubmissionStatus } from '../../types';

interface BadgeProps {
  status: ActivityStatus | SubmissionStatus | string;
  style?: ViewStyle;
}

export const Badge: React.FC<BadgeProps> = ({ status, style }) => {
  const getBadgeStyle = () => {
    switch (status) {
      case 'Completed':
      case 'Graded':
        return {
          bg: COLORS.successLight,
          border: COLORS.successBorder,
          text: COLORS.success,
        };
      case 'Pending':
      case 'Pending Review':
      case 'Ongoing':
        return {
          bg: COLORS.warningLight,
          border: COLORS.warningBorder,
          text: COLORS.warning,
        };
      case 'Closed':
        return {
          bg: COLORS.surfaceSubtle,
          border: COLORS.border,
          text: COLORS.textSecondary,
        };
      default:
        return {
          bg: COLORS.surfaceSubtle,
          border: COLORS.border,
          text: COLORS.textSecondary,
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
