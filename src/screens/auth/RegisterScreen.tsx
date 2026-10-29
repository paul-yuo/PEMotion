import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../constants/theme';
import { UserRole } from '../../types';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { RoleToggle } from '../../components/common/RoleToggle';

interface RegisterScreenProps {
  isSupabaseConfigured?: boolean;
  onRegister: (params: {
    fullName: string;
    email: string;
    password: string;
    requestedRole: UserRole;
  }) => Promise<{ requiresEmailConfirmation: boolean; roleNotice?: string }>;
  onNavigateLogin: () => void;
}

export const RegisterScreen: React.FC<RegisterScreenProps> = ({
  isSupabaseConfigured = true,
  onRegister,
  onNavigateLogin,
}) => {
  const [role, setRole] = useState<UserRole>('student');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRegister = async () => {
    setErrorMsg(null);
    if (!fullName.trim() || !email.trim() || !password) {
      setErrorMsg('Please fill in all required fields.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const result = await onRegister({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        requestedRole: role,
      });

      if (result.requiresEmailConfirmation) {
        Alert.alert(
          'Verify Your Campus Email',
          `A confirmation link has been sent to ${email.trim()}. Please verify your email before logging in.${
            result.roleNotice ? `\n\n${result.roleNotice}` : ''
          }`,
          [{ text: 'Back to Login', onPress: onNavigateLogin }]
        );
      } else if (result.roleNotice) {
        Alert.alert('Account Registered', result.roleNotice);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Registration failed. Please try again.'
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

        <RoleToggle
          selectedRole={role}
          onSelectRole={setRole}
          labelPrefix="Register as"
        />

        {role === 'teacher' ? (
          <View style={styles.roleNoticeBox}>
            <Feather
              name="shield"
              size={14}
              color={COLORS.info}
              style={{ marginRight: 6, marginTop: 1 }}
            />
            <Text style={styles.roleNoticeText}>
              Instructor privileges are restricted to emails pre-authorized in Supabase (`authorized_teacher_emails`). Unlisted emails register as Student until approved by an admin.
            </Text>
          </View>
        ) : null}

        <Input
          label="Full Name"
          placeholder="Enter your full name"
          value={fullName}
          onChangeText={setFullName}
          leftIcon="user"
        />

        <Input
          label="Campus Email"
          placeholder="Enter your campus email"
          value={email}
          onChangeText={setEmail}
          leftIcon="mail"
          autoCapitalize="none"
          keyboardType="email-address"
        />

        <Input
          label="Password"
          placeholder="At least 6 characters"
          value={password}
          onChangeText={setPassword}
          leftIcon="lock"
          isPassword
        />

        <Input
          label="Confirm Password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          leftIcon="lock"
          isPassword
        />

        <Button
          title="Register"
          onPress={handleRegister}
          loading={loading}
          disabled={!isSupabaseConfigured}
          style={styles.registerButton}
        />

        <View style={styles.loginPrompt}>
          <Text style={styles.promptText}>Already have an account? </Text>
          <TouchableOpacity onPress={onNavigateLogin}>
            <Text style={styles.loginLink}>Log In</Text>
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.errorLight,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  errorBannerText: {
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
    flex: 1,
  },
  roleNoticeBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.infoLight,
    borderWidth: 1,
    borderColor: COLORS.infoBorder,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md,
  },
  roleNoticeText: {
    fontSize: 11,
    color: COLORS.info,
    flex: 1,
    lineHeight: 16,
  },
  registerButton: {
    width: '100%',
    marginVertical: SPACING.lg,
  },
  loginPrompt: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: SPACING.xl,
  },
  promptText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  loginLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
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
