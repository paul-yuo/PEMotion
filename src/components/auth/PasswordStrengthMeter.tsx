import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { evaluatePasswordStrength } from '../../utils/passwordStrength';

interface PasswordStrengthMeterProps {
  password?: string;
  confirmPassword?: string;
  showCriteria?: boolean;
}

export const PasswordStrengthMeter: React.FC<PasswordStrengthMeterProps> = ({
  password = '',
  confirmPassword,
  showCriteria = true,
}) => {
  const { colors } = useTheme();
  const result = evaluatePasswordStrength(password);
  const hasInput = password.length > 0;

  // Real-time match evaluation if confirmPassword is provided
  const hasConfirmInput = confirmPassword !== undefined && confirmPassword.length > 0;
  const isMatch = hasInput && hasConfirmInput && password === confirmPassword;
  const isMismatch = hasInput && hasConfirmInput && password !== confirmPassword;

  // Segment status (3 segments: Weak, Medium, Strong)
  const tierIndex = result.level === 'strong' ? 3 : result.level === 'medium' ? 2 : hasInput ? 1 : 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
      {/* Visual 3-Tier Strength Bar */}
      <View style={styles.barHeader}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Password Security</Text>
        <Text style={[styles.ratingLabel, { color: result.color }]}>
          {result.label}
        </Text>
      </View>

      <View style={styles.barContainer}>
        {[1, 2, 3].map((seg) => {
          const isActive = seg <= tierIndex;
          const segColor = isActive ? result.color : colors.border;
          return (
            <View
              key={seg}
              style={[
                styles.segment,
                { backgroundColor: segColor },
              ]}
            />
          );
        })}
      </View>

      {/* Dynamic Actionable Suggestion */}
      {result.suggestion ? (
        <View style={styles.suggestionRow}>
          <Feather name="info" size={13} color={result.color} style={{ marginRight: 6 }} />
          <Text style={[styles.suggestionText, { color: result.color }]}>
            {result.suggestion}
          </Text>
        </View>
      ) : null}

      {/* 4-Point Criteria Checklist */}
      {showCriteria ? (
        <View style={styles.criteriaGrid}>
          {result.criteria.map((crit, idx) => (
            <View key={idx} style={styles.criteriaItem}>
              <Feather
                name={crit.met ? 'check-circle' : 'circle'}
                size={13}
                color={crit.met ? colors.primary : colors.textMuted}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.criteriaText,
                  { color: crit.met ? colors.textPrimary : colors.textMuted },
                  crit.met && styles.criteriaTextMet,
                ]}
              >
                {crit.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Confirmation Match Indicator */}
      {confirmPassword !== undefined && hasConfirmInput ? (
        <View
          style={[
            styles.matchBanner,
            isMatch ? styles.matchBannerSuccess : styles.matchBannerError,
          ]}
        >
          <Feather
            name={isMatch ? 'check-circle' : 'alert-circle'}
            size={14}
            color={isMatch ? '#10B981' : '#EF4444'}
            style={{ marginRight: 6 }}
          />
          <Text
            style={[
              styles.matchText,
              { color: isMatch ? '#065F46' : '#991B1B' },
            ]}
          >
            {isMatch
              ? 'Passwords match perfectly.'
              : 'Passwords do not match yet.'}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: SPACING.sm,
    padding: SPACING.sm,
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  ratingLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  barContainer: {
    flexDirection: 'row',
    gap: 6,
    height: 6,
    marginBottom: 8,
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  suggestionText: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  criteriaGrid: {
    marginTop: 4,
    gap: 4,
  },
  criteriaItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  criteriaText: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  criteriaTextMet: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  matchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  matchBannerSuccess: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  matchBannerError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  matchText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
