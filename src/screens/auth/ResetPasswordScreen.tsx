import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { AnimatedWaveBackground } from '../../components/auth/AnimatedWaveBackground';

interface ResetPasswordScreenProps {
  onUpdatePassword: (newPassword: string) => Promise<void>;
  onCancel: () => void;
}

export const ResetPasswordScreen: React.FC<ResetPasswordScreenProps> = ({
  onUpdatePassword,
  onCancel,
}) => {
  const { colors } = useTheme();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async () => {
    setErrorMessage(null);
    if (!password || password.length < 6) {
      setErrorMessage('New password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please verify and re-enter.');
      return;
    }

    setLoading(true);
    try {
      await onUpdatePassword(password);
      setSuccess(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to update your password. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AnimatedWaveBackground testID="reset-password-animated-waves" />

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandHeader}>
            <View style={[styles.logoBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.logoBadgeText, { color: colors.primary }]}>PEMotion</Text>
            </View>
            <Text style={[styles.appTitle, { color: colors.textPrimary }]}>Password Recovery</Text>
            <Text style={[styles.appSubtitle, { color: colors.textSecondary }]}>
              Create a new secure password for your PEMotion campus account.
            </Text>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.formTitle, { color: colors.textPrimary }]}>Set New Password</Text>
            <Text style={[styles.instructions, { color: colors.textSecondary }]}>
              Enter a new password with at least 6 characters.
            </Text>

            {errorMessage ? (
              <View style={styles.errorBanner}>
                <Feather
                  name="alert-circle"
                  size={16}
                  color={COLORS.error}
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.errorBannerText}>{errorMessage}</Text>
              </View>
            ) : null}

            {success ? (
              <View style={styles.successBox}>
                <Feather name="check-circle" size={24} color={COLORS.success} />
                <Text style={styles.successTitle}>Password Updated Successfully</Text>
                <Text style={styles.successText}>
                  Your password has been changed. You can now sign in with your new credentials.
                </Text>
                <Button
                  title="Return to Sign In"
                  onPress={onCancel}
                  variant="primary"
                  style={{ marginTop: SPACING.md, width: '100%' }}
                />
              </View>
            ) : (
              <>
                <Input
                  label="New Password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChangeText={(val) => {
                    setPassword(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  leftIcon="lock"
                  isPassword
                  autoCapitalize="none"
                  returnKeyType="next"
                />

                <Input
                  label="Confirm New Password"
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChangeText={(val) => {
                    setConfirmPassword(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  leftIcon="lock"
                  isPassword
                  autoCapitalize="none"
                  returnKeyType="done"
                  onSubmitEditing={handleSubmit}
                />

                <Button
                  title="Update Password"
                  onPress={handleSubmit}
                  variant="primary"
                  loading={loading}
                  style={styles.submitButton}
                />

                <TouchableOpacity
                  style={styles.cancelLink}
                  onPress={onCancel}
                  disabled={loading}
                >
                  <Text style={[styles.cancelLinkText, { color: colors.primary }]}>Cancel & Back to Sign In</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xl,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  logoBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    marginBottom: SPACING.sm,
  },
  logoBadgeText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 1,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  appSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  formTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  instructions: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
    lineHeight: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.errorLight || '#FEE2E2',
    borderColor: COLORS.errorBorder || COLORS.error,
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
    marginBottom: SPACING.md,
  },
  errorBannerText: {
    color: COLORS.error,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  successBox: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
  },
  successTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: SPACING.sm,
    marginBottom: 4,
  },
  successText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  submitButton: {
    marginTop: SPACING.sm,
  },
  cancelLink: {
    alignItems: 'center',
    marginTop: SPACING.md,
    paddingVertical: 8,
  },
  cancelLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
