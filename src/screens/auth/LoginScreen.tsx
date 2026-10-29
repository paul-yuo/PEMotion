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
import { UserRole } from '../../types';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { RoleToggle } from '../../components/common/RoleToggle';

interface LoginScreenProps {
  initialRole?: UserRole;
  isSupabaseConfigured?: boolean;
  configErrorMessage?: string | null;
  onLogin: (params: {
    email: string;
    password: string;
    expectedRole: UserRole;
  }) => Promise<void>;
  onNavigateRegister: () => void;
  onNavigateForgotPassword: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialRole = 'student',
  isSupabaseConfigured = true,
  configErrorMessage = null,
  onLogin,
  onNavigateRegister,
  onNavigateForgotPassword,
}) => {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    setAuthError(null);
  };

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
        expectedRole: role,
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
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* App Logo & Header */}
        <View style={styles.brandHeader}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoBadgeText}>PEMotion</Text>
          </View>
          <Text style={styles.appTitle}>PE Activity & Assessment</Text>
          <Text style={styles.appSubtitle}>
            Your activities, progress and assessments. All in one place.
          </Text>
        </View>

        {/* Supabase Configuration Alert Banner when .env.local is missing */}
        {!isSupabaseConfigured && configErrorMessage ? (
          <View style={styles.configErrorBox}>
            <Feather
              name="alert-triangle"
              size={18}
              color={COLORS.error}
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

        {/* Authentication Error Banner */}
        {authError ? (
          <View style={styles.errorBanner}>
            <Feather
              name="alert-circle"
              size={16}
              color={COLORS.error}
              style={{ marginRight: 8 }}
            />
            <Text style={styles.errorBannerText}>{authError}</Text>
          </View>
        ) : null}

        {/* Role Toggle Switcher */}
        <RoleToggle
          selectedRole={role}
          onSelectRole={handleRoleChange}
          labelPrefix="Log in as"
        />

        {/* Input Form */}
        <Input
          label="Email"
          placeholder={
            role === 'student'
              ? 'e.g. ana.santos@cvsu.edu.ph'
              : 'e.g. miguel.reyes@cvsu.edu.ph'
          }
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (authError) setAuthError(null);
          }}
          leftIcon="mail"
          autoCapitalize="none"
          keyboardType="email-address"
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
        />

        <TouchableOpacity
          style={styles.forgotPassButton}
          onPress={onNavigateForgotPassword}
          activeOpacity={0.7}
        >
          <Text style={styles.forgotPassText}>Forgot Password?</Text>
        </TouchableOpacity>

        <Button
          title="Log In"
          onPress={handleLoginPress}
          loading={loading}
          disabled={!isSupabaseConfigured}
          style={styles.loginButton}
        />

        <Text style={styles.campusAccountHelp}>
          Authenticated via Supabase Auth • CvSU-CCAT Campus
        </Text>

        <View style={styles.registerPrompt}>
          <Text style={styles.promptText}>Don't have an account yet? </Text>
          <TouchableOpacity onPress={onNavigateRegister}>
            <Text style={styles.registerLink}>Register</Text>
          </TouchableOpacity>
        </View>

        {/* Campus Affiliation Footer */}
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
  configErrorBox: {
    flexDirection: 'row',
    backgroundColor: COLORS.errorLight,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  configErrorTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.error,
    marginBottom: 2,
  },
  configErrorBody: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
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
  forgotPassButton: {
    alignSelf: 'flex-end',
    marginBottom: SPACING.lg,
    marginTop: -4,
  },
  forgotPassText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  loginButton: {
    width: '100%',
    marginBottom: SPACING.md,
  },
  campusAccountHelp: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginBottom: SPACING.lg,
  },
  registerPrompt: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: SPACING.xl,
  },
  promptText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  registerLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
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
