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
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';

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
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandHeader}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoBadgeText}>PEMotion</Text>
          </View>
          <Text style={styles.appTitle}>PE Activity & Assessment</Text>
          <Text style={styles.appSubtitle}>
            Your activities, progress and assessments. All in one place.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.formTitle}>Forgot Password?</Text>
          <Text style={styles.instructions}>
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
            <View style={styles.successBox}>
              <Feather name="check-circle" size={20} color={COLORS.success} />
              <Text style={styles.successText}>
                Password reset email requested for {email.trim()}. Please check your campus inbox.
              </Text>
            </View>
          ) : (
            <>
              <Input
                label="Email"
                placeholder="Enter your campus email"
                value={email}
                onChangeText={setEmail}
                leftIcon="mail"
                autoCapitalize="none"
                keyboardType="email-address"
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
            <Text style={styles.backText}>Back to Login</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footerContainer}>
          <Text style={styles.campusTitle}>CvSU-CCAT Campus</Text>
          <Text style={styles.departmentSubtitle}>Physical Education</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: SPACING.xl,
    paddingTop: 48,
    paddingBottom: SPACING.xl,
    justifyContent: 'center',
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  logoBadge: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    marginBottom: SPACING.md,
  },
  logoBadgeText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primaryDark,
    letterSpacing: 0.5,
  },
  appTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
    textAlign: 'center',
  },
  appSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 260,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginVertical: SPACING.md,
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
    color: COLORS.textSecondary,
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
  },
  footerContainer: {
    alignItems: 'center',
    marginTop: 'auto',
    paddingTop: SPACING.xl,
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
