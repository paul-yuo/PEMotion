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
import { COLORS, RADIUS, SHADOWS, SPACING, GREEN_PALETTE } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { UserRole } from '../../types';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { AnimatedWaveBackground } from '../../components/auth/AnimatedWaveBackground';

interface LoginScreenProps {
  initialRole?: UserRole;
  isSupabaseConfigured?: boolean;
  configErrorMessage?: string | null;
  onLogin: (params: {
    email: string;
    password: string;
    expectedRole?: UserRole;
  }) => Promise<void>;
  onNavigateRegister: () => void;
  onNavigateForgotPassword: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialRole,
  isSupabaseConfigured = true,
  configErrorMessage = null,
  onLogin,
  onNavigateRegister,
  onNavigateForgotPassword,
}) => {
  const { colors, isDark } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isPendingApproval = Boolean(
    authError &&
      (authError.includes('Account Pending Approval') ||
        authError.includes('awaiting administrator approval') ||
        authError.includes('pending administrator approval'))
  );

  const handleLoginPress = async () => {
    setAuthError(null);
    if (!email.trim() || !password) {
      setAuthError('Please enter your campus email and password.');
      return;
    }

    setLoading(true);
    try {
      await onLogin({
        email: email.trim(),
        password,
      });
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Background Animated Green Waves */}
      <AnimatedWaveBackground testID="login-animated-waves" />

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
          {/* App Logo & Header */}
          <View style={styles.brandHeader}>
            <View style={[styles.logoBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.logoBadgeText, { color: colors.primary }]}>PEMotion</Text>
            </View>
            <Text style={[styles.appTitle, { color: colors.textPrimary }]}>PE Activity & Assessment</Text>
            <Text style={[styles.appSubtitle, { color: colors.textSecondary }]}>
              Your activities, progress and assessments. All in one place.
            </Text>
          </View>

          {/* Supabase Configuration Alert Banner when .env.local is missing */}
          {!isSupabaseConfigured && configErrorMessage ? (
            <View style={styles.configErrorBox}>
              <Feather
                name="alert-triangle"
                size={18}
                color={colors.error}
                style={{ marginRight: 8, marginTop: 1 }}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.configErrorTitle}>
                  Supabase Backend Not Configured
                </Text>
                <Text style={styles.configErrorBody}>{configErrorMessage}</Text>
              </View>
            </View>
          ) : null}

          {/* Form Card with high contrast against animated wave background */}
          <View
            style={[
              styles.authCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            {/* Authentication Error / Approval Notice Banner */}
            {authError ? (
              <View
                style={[
                  styles.errorBanner,
                  isPendingApproval && {
                    backgroundColor: colors.warningLight,
                    borderColor: colors.warningBorder,
                  },
                ]}
              >
                <Feather
                  name={isPendingApproval ? 'clock' : 'alert-circle'}
                  size={16}
                  color={isPendingApproval ? colors.warning : colors.error}
                  style={{ marginRight: 8, marginTop: 1 }}
                />
                <Text
                  style={[
                    styles.errorBannerText,
                    {
                      color: isPendingApproval
                        ? isDark
                          ? '#FBBF24'
                          : '#B45309'
                        : colors.error,
                    },
                  ]}
                >
                  {authError}
                </Text>
              </View>
            ) : null}

            {/* Input Form */}
            <Input
              label="Campus Email"
              placeholder="e.g. username@cvsu.edu.ph"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (authError) setAuthError(null);
              }}
              leftIcon="mail"
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="next"
            />

            <Input
              label="Password"
              placeholder="Enter your password"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (authError) setAuthError(null);
              }}
              leftIcon="lock"
              isPassword
              returnKeyType="go"
              onSubmitEditing={handleLoginPress}
            />

            <TouchableOpacity
              style={[styles.forgotPassButton, loading && { opacity: 0.45 }]}
              onPress={onNavigateForgotPassword}
              disabled={loading}
              activeOpacity={0.7}
            >
              <Text style={[styles.forgotPassText, { color: colors.primary }]}>Forgot Password?</Text>
            </TouchableOpacity>

            <Button
              title="Log In"
              onPress={handleLoginPress}
              loading={loading}
              disabled={!isSupabaseConfigured}
              style={styles.loginButton}
            />

            <Text style={[styles.campusAccountHelp, { color: colors.textSecondary }]}>
              Authenticated via Supabase Auth • CvSU-CCAT Campus
            </Text>

            <View style={styles.registerPrompt}>
              <Text style={[styles.promptText, { color: colors.textSecondary }]}>Don&apos;t have an account yet? </Text>
              <TouchableOpacity
                onPress={onNavigateRegister}
                disabled={loading}
                style={loading ? { opacity: 0.45 } : undefined}
              >
                <Text style={[styles.registerLink, { color: colors.primary }]}>Register</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Campus Affiliation Footer */}
          <View style={styles.footerContainer}>
            <Text style={[styles.campusTitle, { color: colors.textSecondary }]}>CvSU-CCAT Campus</Text>
            <Text style={[styles.departmentSubtitle, { color: colors.textMuted }]}>Physical Education Department</Text>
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
    letterSpacing: 1,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
    textAlign: 'center',
  },
  appSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: SPACING.md,
  },
  configErrorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  configErrorTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
    marginBottom: 4,
  },
  configErrorBody: {
    fontSize: 12,
    color: '#7F1D1D',
    lineHeight: 17,
  },
  authCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.modal,
    marginBottom: SPACING.md,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    marginBottom: SPACING.md,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.error,
    fontWeight: '500',
    lineHeight: 17,
  },
  forgotPassButton: {
    alignSelf: 'flex-end',
    marginBottom: SPACING.md,
    paddingVertical: 4,
  },
  forgotPassText: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '600',
  },
  loginButton: {
    marginBottom: SPACING.sm,
  },
  campusAccountHelp: {
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  registerPrompt: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  promptText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  registerLink: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '700',
  },
  footerContainer: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  campusTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  departmentSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
});
