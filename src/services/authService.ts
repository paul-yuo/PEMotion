import { Session, User } from '@supabase/supabase-js';
import {
  supabase,
  assertSupabaseConfigured,
  checkSupabaseConfig,
} from './supabaseClient';
import {
  computeInitials,
  sanitizeAuthErrorMessage,
  mapRowToProfileRecord,
  toStudentProfileView,
  toTeacherProfileView,
  parseRecoveryUrl,
  parseAuthUrl,
  ParsedRecoveryParams,
  ParsedAuthUrlParams,
  determineAssessmentEligibility,
  AssessmentEligibility,
} from './backendMappers';
import {
  StudentProfile,
  TeacherProfile,
  UserProfileRecord,
  UserRole,
} from '../types';

export function getPasswordResetRedirectUrl(): string {
  if (process.env.EXPO_PUBLIC_RESET_REDIRECT_URL) {
    return process.env.EXPO_PUBLIC_RESET_REDIRECT_URL;
  }
  return 'pemotion://reset-password';
}

export function getEmailConfirmationRedirectUrl(): string {
  if (process.env.EXPO_PUBLIC_CONFIRM_REDIRECT_URL) {
    return process.env.EXPO_PUBLIC_CONFIRM_REDIRECT_URL;
  }
  return 'pemotion://auth/callback';
}

export {
  computeInitials,
  sanitizeAuthErrorMessage,
  mapRowToProfileRecord,
  toStudentProfileView,
  toTeacherProfileView,
  parseRecoveryUrl,
  parseAuthUrl,
  determineAssessmentEligibility,
};
export type { ParsedRecoveryParams, ParsedAuthUrlParams, AssessmentEligibility };

export interface SignUpInput {
  fullName: string;
  email: string;
  password: string;
  studentNumber?: string;
  section?: string;
  department?: string;
  requestedRole: UserRole;
}

export interface AuthSessionResult {
  session: Session | null;
  profile: UserProfileRecord | null;
  requiresEmailConfirmation?: boolean;
}

export const AuthService = {
  /**
   * Fetches or provisions the authenticated user's profile row from `public.profiles`.
   * Always trusts the database-stored `role` (`'student'` or `'teacher'`).
   */
  async fetchOrCreateUserProfile(user: User): Promise<UserProfileRecord> {
    assertSupabaseConfigured();

    const { data: existingProfile, error: selectError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (selectError) {
      throw new Error(
        `Failed to load user profile: ${sanitizeAuthErrorMessage(selectError.message)}`
      );
    }

    if (existingProfile) {
      return mapRowToProfileRecord(existingProfile as Record<string, unknown>);
    }

    // Fallback insert if trigger did not run yet (enforces 'student' role per RLS policy)
    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    const fullName = String(
      meta.full_name || user.email?.split('@')[0] || 'PEMotion Student'
    );
    const initials = computeInitials(fullName);

    const { data: insertedProfile, error: insertError } = await supabase
      .from('profiles')
      .insert({
        id: user.id,
        email: (user.email || '').toLowerCase(),
        full_name: fullName,
        initials,
        role: 'student',
        student_number: meta.student_number
          ? String(meta.student_number)
          : null,
        section: meta.section ? String(meta.section) : 'BSIT 1A - PE 1',
      })
      .select('*')
      .single();

    if (insertError || !insertedProfile) {
      throw new Error(
        `Profile provisioning failed: ${sanitizeAuthErrorMessage(
          insertError?.message || 'Unable to create profile record.'
        )}`
      );
    }

    return mapRowToProfileRecord(insertedProfile as Record<string, unknown>);
  },

  /**
   * Restores any existing Supabase session from AsyncStorage on app startup.
   */
  async restoreSession(): Promise<UserProfileRecord | null> {
    if (!checkSupabaseConfig().isConfigured) {
      return null;
    }

    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error || !session?.user) {
      return null;
    }

    return this.fetchOrCreateUserProfile(session.user);
  },

  /**
   * Signs in with email and password via Supabase Auth and verifies the user's role.
   */
  async signInWithPassword(
    email: string,
    password: string,
    expectedRole?: UserRole
  ): Promise<UserProfileRecord> {
    assertSupabaseConfigured();

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      throw new Error('Please enter both your email address and password.');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (error || !data.user) {
      throw new Error(
        sanitizeAuthErrorMessage(error?.message || 'Sign in failed.')
      );
    }

    const profile = await this.fetchOrCreateUserProfile(data.user);

    // If the user selected "Teacher Login" on the UI but their database role is 'student',
    // surface a clear authorization message explaining why teacher access was denied.
    if (expectedRole === 'teacher' && profile.role !== 'teacher') {
      await supabase.auth.signOut();
      throw new Error(
        'Access Denied: Your account is registered as a Student. Teacher access requires an authorized faculty email in Supabase.'
      );
    }

    return profile;
  },

  /**
   * Registers a new account in Supabase Auth.
   * Note: Database trigger assigns 'student' by default unless the email is in `authorized_teacher_emails`.
   */
  async registerAccount(input: SignUpInput): Promise<AuthSessionResult> {
    assertSupabaseConfigured();

    const trimmedEmail = input.email.trim().toLowerCase();
    const trimmedName = input.fullName.trim();

    if (!trimmedName) {
      throw new Error('Please enter your full name.');
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('Please enter a valid university email address.');
    }
    if (!input.password || input.password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    const emailRedirectTo = getEmailConfirmationRedirectUrl();

    const { data, error } = await supabase.auth.signUp({
      email: trimmedEmail,
      password: input.password,
      options: {
        emailRedirectTo,
        data: {
          full_name: trimmedName,
          initials: computeInitials(trimmedName),
          student_number: input.studentNumber?.trim() || null,
          section: input.section?.trim() || 'BSIT 1A - PE 1',
          department: input.department?.trim() || 'Physical Education Dept.',
          requested_role: input.requestedRole,
        },
      },
    });

    if (error) {
      throw new Error(sanitizeAuthErrorMessage(error.message));
    }

    if (!data.user) {
      throw new Error('Registration could not be completed. Please try again.');
    }

    // If Supabase email confirmation is enabled on the project, session will be null until confirmed
    if (!data.session) {
      return {
        session: null,
        profile: null,
        requiresEmailConfirmation: true,
      };
    }

    const profile = await this.fetchOrCreateUserProfile(data.user);
    return {
      session: data.session,
      profile,
      requiresEmailConfirmation: false,
    };
  },

  /**
   * Sends a password reset email via Supabase Auth with mobile deep-link redirection.
   * Supports runtime-aware overrides (via EXPO_PUBLIC_RESET_REDIRECT_URL or explicit argument).
   */
  async sendPasswordResetEmail(
    email: string,
    customRedirectUrl?: string
  ): Promise<void> {
    assertSupabaseConfigured();

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('Please enter a valid registered email address.');
    }

    const redirectTo = customRedirectUrl || getPasswordResetRedirectUrl();
    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo,
    });
    if (error) {
      throw new Error(sanitizeAuthErrorMessage(error.message));
    }
  },

  /**
   * Establishes an authenticated session from a parsed recovery link (PKCE code or session tokens).
   */
  async establishRecoverySession(params: ParsedRecoveryParams): Promise<boolean> {
    assertSupabaseConfigured();
    if (params.type === 'pkce' && params.code) {
      const { error } = await supabase.auth.exchangeCodeForSession(params.code);
      if (error) {
        throw new Error(
          `Recovery session exchange failed: ${sanitizeAuthErrorMessage(error.message)}`
        );
      }
      return true;
    } else if (
      params.type === 'token' &&
      params.accessToken &&
      params.refreshToken
    ) {
      const { error } = await supabase.auth.setSession({
        access_token: params.accessToken,
        refresh_token: params.refreshToken,
      });
      if (error) {
        throw new Error(
          `Recovery session restoration failed: ${sanitizeAuthErrorMessage(error.message)}`
        );
      }
      return true;
    }
    return false;
  },

  /**
   * Establishes an authenticated session from an incoming authentication callback
   * (e.g. signup confirmation link or OAuth callback) and fetches/provisions the user's profile.
   */
  async establishAuthSession(
    params: ParsedAuthUrlParams
  ): Promise<UserProfileRecord | null> {
    assertSupabaseConfigured();

    if (params.type === 'pkce' && params.code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(
        params.code
      );
      if (error) {
        throw new Error(
          `Confirmation session exchange failed: ${sanitizeAuthErrorMessage(error.message)}`
        );
      }
      if (data?.user) {
        return this.fetchOrCreateUserProfile(data.user);
      }
      return null;
    } else if (
      params.type === 'token' &&
      params.accessToken &&
      params.refreshToken
    ) {
      const { data, error } = await supabase.auth.setSession({
        access_token: params.accessToken,
        refresh_token: params.refreshToken,
      });
      if (error) {
        throw new Error(
          `Confirmation session restoration failed: ${sanitizeAuthErrorMessage(error.message)}`
        );
      }
      if (data?.user) {
        return this.fetchOrCreateUserProfile(data.user);
      }
      return null;
    }
    return null;
  },

  /**
   * Updates the currently authenticated user's password via Supabase Auth.
   */
  async updatePassword(newPassword: string): Promise<void> {
    assertSupabaseConfigured();

    if (!newPassword || newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters long.');
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      throw new Error(sanitizeAuthErrorMessage(error.message));
    }
  },

  /**
   * Signs out of Supabase Auth and clears persisted tokens.
   */
  async signOut(): Promise<void> {
    if (!checkSupabaseConfig().isConfigured) {
      return;
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(sanitizeAuthErrorMessage(error.message));
    }
  },

  /**
   * Subscribes to Supabase auth state changes.
   */
  onAuthStateChange(
    callback: (profile: UserProfileRecord | null) => void
  ): () => void {
    if (!checkSupabaseConfig().isConfigured) {
      return () => {};
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT' || !session?.user) {
        callback(null);
        return;
      }
      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED'
      ) {
        try {
          const profile = await this.fetchOrCreateUserProfile(session.user);
          callback(profile);
        } catch {
          // Ignore transient profile fetch error during token refresh
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  },
};
