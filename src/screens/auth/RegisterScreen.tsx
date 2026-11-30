import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  Keyboard,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, GREEN_PALETTE } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { UserRole } from '../../types';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { AnimatedWaveBackground } from '../../components/auth/AnimatedWaveBackground';
import { PasswordStrengthMeter } from '../../components/auth/PasswordStrengthMeter';
import { evaluatePasswordStrength } from '../../utils/passwordStrength';
import {
  formatFullName,
  PENDING_APPROVAL_REGISTRATION_MESSAGE,
} from '../../services/backendMappers';

const DEFAULT_SECTIONS = [
  'BSIT 1A - PE 1',
  'BSIT 1B - PE 1',
  'BSCS 1A - PE 1',
  'BSEMC 1A - PE 1',
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface RegisterScreenProps {
  isSupabaseConfigured?: boolean;
  availableClasses?: string[];
  onRegister: (params: {
    fullName: string;
    firstName?: string;
    middleName?: string;
    lastName?: string;
    idNumber?: string;
    section?: string;
    email: string;
    password: string;
    requestedRole?: UserRole;
  }) => Promise<{ requiresEmailConfirmation: boolean; roleNotice?: string }>;
  onNavigateLogin: () => void;
}

export const RegisterScreen: React.FC<RegisterScreenProps> = ({
  isSupabaseConfigured = true,
  availableClasses,
  onRegister,
  onNavigateLogin,
}) => {
  const { colors } = useTheme();
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const focusScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sectionOptions =
    availableClasses && availableClasses.length > 0
      ? availableClasses
      : DEFAULT_SECTIONS;
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [selectedSection, setSelectedSection] = useState<string>(
    sectionOptions[0] || 'BSIT 1A - PE 1'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [prevSectionsKey, setPrevSectionsKey] = useState(sectionOptions.join('|'));

  const currentSectionsKey = sectionOptions.join('|');
  if (currentSectionsKey !== prevSectionsKey) {
    setPrevSectionsKey(currentSectionsKey);
    if (sectionOptions.length > 0 && !sectionOptions.includes(selectedSection)) {
      setSelectedSection(sectionOptions[0]);
    }
  }

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height || 260);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      if (focusScrollTimerRef.current) {
        clearTimeout(focusScrollTimerRef.current);
        focusScrollTimerRef.current = null;
      }
    };
  }, []);

  const handleFieldFocus = (scrollOffsetY: number) => {
    if (focusScrollTimerRef.current) {
      clearTimeout(focusScrollTimerRef.current);
    }
    focusScrollTimerRef.current = setTimeout(() => {
      focusScrollTimerRef.current = null;
      scrollViewRef.current?.scrollTo({ y: scrollOffsetY, animated: true });
    }, 120);
  };

  const handleRegister = async () => {
    setErrorMsg(null);
    Keyboard.dismiss();

    const fName = firstName.trim();
    const lName = lastName.trim();
    const idNum = idNumber.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!fName || !lName) {
      setErrorMsg('Please enter both your First Name and Surname.');
      return;
    }
    if (!idNum) {
      setErrorMsg('Please enter your Student or Employee ID Number.');
      return;
    }
    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid campus email address.');
      return;
    }
    const strength = evaluatePasswordStrength(password);
    const allCriteriaMet = strength.criteria.every((c) => c.met);
    if (!allCriteriaMet) {
      setErrorMsg(
        strength.suggestion ||
          'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-check both password fields.');
      return;
    }

    const assembledFullName = formatFullName(fName, middleName, lName);

    setLoading(true);
    try {
      const result = await onRegister({
        fullName: assembledFullName,
        firstName: fName,
        middleName: middleName.trim() || undefined,
        lastName: lName,
        idNumber: idNum,
        section: selectedSection,
        email: trimmedEmail,
        password,
        requestedRole: 'student',
      });

      // Clear all sensitive form inputs immediately before displaying the confirmation modal
      setFirstName('');
      setMiddleName('');
      setLastName('');
      setIdNumber('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setErrorMsg(null);

      const confirmationMessage =
        result.roleNotice || PENDING_APPROVAL_REGISTRATION_MESSAGE;

      if (result.requiresEmailConfirmation) {
        Alert.alert(
          'Registration Submitted — Pending Approval',
          `${confirmationMessage}\n\nA verification link has also been sent to ${trimmedEmail}.`,
          [{ text: 'Back to Login', onPress: onNavigateLogin }],
          { cancelable: false }
        );
      } else {
        Alert.alert(
          'Registration Submitted — Pending Approval',
          confirmationMessage,
          [{ text: 'Back to Login', onPress: onNavigateLogin }],
          { cancelable: false }
        );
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
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Background Animated Green Waves */}
      <AnimatedWaveBackground testID="register-animated-waves" />

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[
            styles.scrollContent,
            keyboardHeight > 0 && {
              justifyContent: 'flex-start',
              paddingBottom: keyboardHeight + SPACING.xl,
            },
          ]}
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
              Create your unified campus account to track fitness assessments and activities.
            </Text>
          </View>

          {/* Form Card */}
          <View
            style={[
              styles.authCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            {/* Unified Registration Notice */}
            <View
              style={[
                styles.unifiedNotice,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primaryBorder,
                },
              ]}
            >
              <Feather name="info" size={16} color={colors.primary} style={{ marginRight: 8, marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.unifiedNoticeTitle, { color: colors.primaryDark }]}>Unified Campus Registration</Text>
                <Text style={[styles.unifiedNoticeBody, { color: colors.textSecondary }]}>
                  Student and faculty accounts are registered and verified by campus administrators. Pre-authorized emails are automatically routed to faculty portals.
                </Text>
              </View>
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

            {/* Discrete Institutional Name Fields */}
            <View style={styles.nameRow}>
              <View style={{ flex: 1, marginRight: SPACING.xs }}>
                <Input
                  label="First Name *"
                  placeholder="e.g. Maria"
                  value={firstName}
                  onChangeText={(text) => {
                    setFirstName(text);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  leftIcon="user"
                />
              </View>
              <View style={{ flex: 1, marginLeft: SPACING.xs }}>
                <Input
                  label="Middle Name"
                  placeholder="(Optional)"
                  value={middleName}
                  onChangeText={setMiddleName}
                  leftIcon="user"
                />
              </View>
            </View>

            <Input
              label="Surname / Last Name *"
              placeholder="e.g. Santos"
              value={lastName}
              onChangeText={(text) => {
                setLastName(text);
                if (errorMsg) setErrorMsg(null);
              }}
              onFocus={() => handleFieldFocus(110)}
              leftIcon="user"
            />

            <Input
              label="Student / Employee ID Number *"
              placeholder="e.g. 202310668 or FAC-2026-019"
              value={idNumber}
              onChangeText={(text) => {
                setIdNumber(text);
                if (errorMsg) setErrorMsg(null);
              }}
              onFocus={() => handleFieldFocus(180)}
              leftIcon="credit-card"
            />

            {/* Optional Class Section Selector Pill Row for Students */}
            <View style={styles.sectionPickerBlock}>
              <Text style={[styles.sectionPickerLabel, { color: colors.textSecondary }]}>
                Class Section (Students)
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.sectionPillRow}
              >
                {sectionOptions.map((sec) => {
                  const isSelected = selectedSection === sec;
                  return (
                    <TouchableOpacity
                      key={sec}
                      style={[
                        styles.sectionPill,
                        {
                          backgroundColor: isSelected
                            ? colors.primary
                            : colors.surfaceSubtle,
                          borderColor: isSelected ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setSelectedSection(sec)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.sectionPillText,
                          {
                            color: isSelected ? '#FFFFFF' : colors.textSecondary,
                          },
                        ]}
                      >
                        {sec}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <Input
              label="Campus Email *"
              placeholder="e.g. username@cvsu.edu.ph"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (errorMsg) setErrorMsg(null);
              }}
              onFocus={() => handleFieldFocus(250)}
              leftIcon="mail"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Input
              label="Password *"
              placeholder="Enter secure password"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (errorMsg) setErrorMsg(null);
              }}
              onFocus={() => handleFieldFocus(330)}
              leftIcon="lock"
              isPassword
            />

            {/* Real-Time Password Strength Evaluator & Suggestion Meter */}
            <PasswordStrengthMeter
              password={password}
              confirmPassword={confirmPassword}
              showCriteria
            />

            <Input
              label="Confirm Password *"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChangeText={(text) => {
                setConfirmPassword(text);
                if (errorMsg) setErrorMsg(null);
              }}
              onFocus={() => handleFieldFocus(420)}
              onSubmitEditing={handleRegister}
              returnKeyType="done"
              leftIcon="lock"
              isPassword
            />

            <Button
              title="Create Campus Account"
              onPress={handleRegister}
              loading={loading}
              disabled={!isSupabaseConfigured}
              style={styles.registerButton}
            />

            <View style={styles.loginPrompt}>
              <Text style={[styles.promptText, { color: colors.textSecondary }]}>Already have an account? </Text>
              <TouchableOpacity onPress={onNavigateLogin}>
                <Text style={[styles.loginLink, { color: colors.primary }]}>Log In</Text>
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
  authCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.modal,
    marginBottom: SPACING.md,
  },
  unifiedNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: GREEN_PALETTE[50],
    borderWidth: 1,
    borderColor: GREEN_PALETTE[200],
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md,
  },
  unifiedNoticeTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: 2,
  },
  unifiedNoticeBody: {
    fontSize: 11,
    color: COLORS.textSecondary,
    lineHeight: 15,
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
  nameRow: {
    flexDirection: 'row',
  },
  sectionPickerBlock: {
    marginBottom: SPACING.md,
  },
  sectionPickerLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  sectionPillRow: {
    gap: 8,
    paddingVertical: 2,
  },
  sectionPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  sectionPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  registerButton: {
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  loginPrompt: {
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
  loginLink: {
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
