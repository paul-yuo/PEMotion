import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { UserRole } from '../../types';

interface RoleToggleProps {
  selectedRole: UserRole;
  onSelectRole: (role: UserRole) => void;
  labelPrefix?: string;
}

export const RoleToggle: React.FC<RoleToggleProps> = ({
  selectedRole,
  onSelectRole,
  labelPrefix = 'Log in as',
}) => {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{labelPrefix}</Text>
      <View style={styles.toggleTrack}>
        <TouchableOpacity
          style={[
            styles.toggleOption,
            selectedRole === 'student' && styles.toggleOptionActive,
          ]}
          onPress={() => onSelectRole('student')}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.optionText,
              selectedRole === 'student' && styles.optionTextActive,
            ]}
          >
            Student {selectedRole === 'student' ? '✓' : ''}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.toggleOption,
            selectedRole === 'teacher' && styles.toggleOptionActive,
          ]}
          onPress={() => onSelectRole('teacher')}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.optionText,
              selectedRole === 'teacher' && styles.optionTextActive,
            ]}
          >
            Teacher {selectedRole === 'teacher' ? '✓' : ''}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: SPACING.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginBottom: SPACING.xs,
  },
  toggleTrack: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    padding: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  toggleOption: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.sm,
  },
  toggleOptionActive: {
    backgroundColor: COLORS.primary,
    borderWidth: 1,
    borderColor: COLORS.primaryDark,
  },
  optionText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  optionTextActive: {
    color: COLORS.textInverse,
    fontWeight: '700',
  },
});
