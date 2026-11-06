import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme, ThemeMode } from '../../context/ThemeContext';
import { RADIUS, SPACING } from '../../constants/theme';

export const ThemeToggle: React.FC = () => {
  const { themeMode, setThemeMode, colors, isDark } = useTheme();

  const options: Array<{
    mode: ThemeMode;
    label: string;
    icon: keyof typeof Feather.glyphMap;
  }> = [
    { mode: 'light', label: 'Light', icon: 'sun' },
    { mode: 'dark', label: 'Dark', icon: 'moon' },
    { mode: 'system', label: 'System', icon: 'smartphone' },
  ];

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceSubtle,
          borderColor: colors.border,
        },
      ]}
    >
      {options.map((option) => {
        const isActive = themeMode === option.mode;

        return (
          <TouchableOpacity
            key={option.mode}
            style={[
              styles.optionButton,
              isActive && [
                styles.optionButtonActive,
                {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary,
                },
              ],
            ]}
            onPress={() => setThemeMode(option.mode)}
            activeOpacity={0.8}
          >
            <Feather
              name={option.icon}
              size={15}
              color={isActive ? '#FFFFFF' : colors.textMuted}
              style={styles.icon}
            />
            <Text
              style={[
                styles.optionLabel,
                { color: isActive ? '#FFFFFF' : colors.textSecondary },
                isActive && styles.optionLabelActive,
              ]}
            >
              {option.label}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.xs,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  optionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionButtonActive: {
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  icon: {
    marginRight: 6,
  },
  optionLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  optionLabelActive: {
    fontWeight: '700',
  },
});
