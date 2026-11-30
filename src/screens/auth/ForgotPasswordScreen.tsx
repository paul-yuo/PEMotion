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

interface ForgotPasswordScreenProps {
  isSupabaseConfigured?: boolean;
  onRequestPasswordReset: (email: string) => Promise<void>;
  onBackToLogin: () => void;
}

export const ForgotPasswordScreen: React.FC<ForgotPasswordScreenProps> = ({
  isSupabaseConfigured = true,
  onRequestPasswordReset,
  onBackToLogin,
}) => {
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSendReset = async () => {
    setErrorMsg(null);
    if (!email.trim()) {
      setErrorMsg('Please enter your registered campus email.');
      return;
    }

    setLoading(true);
    try {
      await onRequestPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to send password reset link. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Background Animated Green Waves */}
      <AnimatedWaveBackground testID="forgot-password-animated-waves" />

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
            <Text style={[styles.appTitle, { color: colors.textPrimary }]}>PE Activity & Assessment</Text>
            <Text style={[styles.appSubtitle, { color: colors.textSecondary }]}>
              Your activities, progress and assessments. All in one place.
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
            <Text style={[styles.formTitle, { color: colors.textPrimary }]}>Forgot Password?</Text>
            <Text style={[styles.instructions, { color: colors.textSecondary }]}>
              Enter your campus email and Supabase Auth will send you a password recovery link.
            </Text>

            {errorMsg ? (
              <View style={styles.errorBanner}>
                <Feather
                  name="alert-circle"
                  size={16}
                  color={COLORS.error}
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.errorBannerText}>{errorMsg}</Text>
              </View>
            ) : null}

            {sent ? (
              <>
                <View style={styles.successBox}>
                  <Feather name="check-circle" size={20} color={COLORS.success} />
                  <Text style={styles.successText}>
                    Password reset email requested for {email.trim()}. Please check your campus inbox.
                  </Text>
                </View>

                <Button
                  title="Resend Reset Link"
                  onPress={handleSendReset}
                  loading={loading}
                  disabled={!isSupabaseConfigured}
                  variant="primary"
                  style={styles.actionButton}
                />

                <Button
                  title="Change Email Address"
                  onPress={() => {
                    setSent(false);
                    setErrorMsg(null);
                  }}
                  disabled={loading}
                  variant="outline"
                  style={styles.actionButton}
                />
              </>
            ) : (
              <>
                <Input
                  label="Email"
                  placeholder="Enter your campus email"
                  value={email}
                  onChangeText={(text) => {
                    setEmail(text);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  leftIcon="mail"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  returnKeyType="send"
                  onSubmitEditing={handleSendReset}
                />

                <Button
                  title="Send Reset Link"
                  onPress={handleSendReset}
                  loading={loading}
                  disabled={!isSupabaseConfigured}
                  style={styles.actionButton}
                />
              </>
            )}

            <TouchableOpacity
              style={styles.backButton}
              onPress={onBackToLogin}
              activeOpacity={0.7}
            >
              <Text style={[styles.backText, { color: colors.primary }]}>Back to Login</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footerContainer}>
            <Text style={[styles.campusTitle, { color: colors.textSecondary }]}>CvSU-CCAT Campus</Text>
            <Text style={[styles.departmentSubtitle, { color: colors.textMuted }]}>Physical Education</Text>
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
    paddingHorizontal: SPACING.lg,
    paddingTop: 36,
    paddingBottom: SPACING.xl,
    justifyContent: 'center',
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  logoBadge: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
    ...SHADOWS.card,
  },
  logoBadgeText: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 0.8,
  },
  appTitle: {
    fontSize: 21,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 4,
    textAlign: 'center',
  },
  appSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 270,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
    marginVertical: SPACING.sm,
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
    lineHeight: 18,
    marginBottom: SPACING.lg,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.errorLight,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md,
  },
  errorBannerText: {
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
    flex: 1,
  },
  actionButton: {
    width: '100%',
    marginBottom: SPACING.md,
  },
  backButton: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  backText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  successBox: {
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  successText: {
    fontSize: 13,
    color: COLORS.success,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
    fontWeight: '500',
  },
  footerContainer: {
    alignItems: 'center',
    marginTop: 'auto',
    paddingTop: SPACING.lg,
  },
  campusTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  departmentSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});
