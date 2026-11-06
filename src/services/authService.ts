import { Session, User } from '@supabase/supabase-js';
import {
  supabase,
  assertSupabaseConfigured,
  checkSupabaseConfig,
} from './supabaseClient';
import {
  computeInitials,
  formatFullName,
  sanitizeAuthErrorMessage,
  mapRowToProfileRecord,
  toStudentProfileView,
  toTeacherProfileView,
  toAdminProfileView,
  parseRecoveryUrl,
  parseAuthUrl,
  ParsedRecoveryParams,
  ParsedAuthUrlParams,
  determineAssessmentEligibility,
  AssessmentEligibility,
} from './backendMappers';
import {
  AdminProfile,
  ApprovalStatus,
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
  formatFullName,
  sanitizeAuthErrorMessage,
  mapRowToProfileRecord,
  toStudentProfileView,
  toTeacherProfileView,
  toAdminProfileView,
  parseRecoveryUrl,
  parseAuthUrl,
  determineAssessmentEligibility,
};
export type { ParsedRecoveryParams, ParsedAuthUrlParams, AssessmentEligibility };

export interface SignUpInput {
  fullName?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  idNumber?: string;
  email: string;
  password: string;
  studentNumber?: string;
  instructorId?: string;
  adminId?: string;
  section?: string;
  department?: string;
  requestedRole?: UserRole;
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

    const profile = await this.fetchOrCreateUserProfile(session.user);
    if (profile.role !== 'admin' && profile.approvalStatus === 'pending') {
      await supabase.auth.signOut();
      return null;
    }
    if (profile.approvalStatus === 'rejected') {
      await supabase.auth.signOut();
      return null;
    }
    return profile;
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

    // Approval status check: unapproved non-admin accounts are blocked at login
    if (profile.role !== 'admin' && profile.approvalStatus === 'pending') {
      await supabase.auth.signOut();
      throw new Error(
        'Account Pending Approval: Your campus account is awaiting administrator approval. Please wait for confirmation.'
      );
    }
    if (profile.approvalStatus === 'rejected') {
      await supabase.auth.signOut();
      throw new Error(
        'Account Notice: Your registration request was not approved. Please contact the PE Department administrator.'
      );
    }

    // Role check if expectedRole is passed (backward compatible with legacy callers)
    if (expectedRole && expectedRole !== profile.role) {
      if (expectedRole === 'teacher' && profile.role !== 'teacher') {
        await supabase.auth.signOut();
        throw new Error(
          'Access Denied: Your account is registered as a Student. Teacher access requires an authorized faculty email in Supabase.'
        );
      }
      if (expectedRole === 'admin' && profile.role !== 'admin') {
        await supabase.auth.signOut();
        throw new Error(
          'Access Denied: Administrator access requires an authorized administrator account.'
        );
      }
    }

    return profile;
  },

  /**
   * Registers a new account in Supabase Auth.
   * Note: Database trigger assigns 'student' by default unless the email is in authorized tables.
   */
  async registerAccount(input: SignUpInput): Promise<AuthSessionResult> {
    assertSupabaseConfigured();

    const trimmedEmail = input.email.trim().toLowerCase();
    const fullName =
      input.fullName?.trim() ||
      formatFullName(input.firstName || '', input.middleName, input.lastName || '');

    if (!fullName) {
      throw new Error('Please enter your full name.');
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('Please enter a valid university email address.');
    }
    if (!input.password || input.password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    const emailRedirectTo = getEmailConfirmationRedirectUrl();
    const idNum = input.idNumber?.trim() || input.studentNumber?.trim() || null;

    const { data, error } = await supabase.auth.signUp({
      email: trimmedEmail,
      password: input.password,
      options: {
        emailRedirectTo,
        data: {
          full_name: fullName,
          first_name: input.firstName?.trim() || null,
          middle_name: input.middleName?.trim() || null,
          last_name: input.lastName?.trim() || null,
          id_number: idNum,
          student_number: idNum,
          initials: computeInitials(fullName),
          section: input.section?.trim() || 'BSIT 1A - PE 1',
          department: input.department?.trim() || 'Physical Education Dept.',
          requested_role: input.requestedRole || 'student',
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
   * Admin Action: Fetches user profiles with optional approval status filter.
   */
  async fetchProfilesForApproval(
    filter?: ApprovalStatus
  ): Promise<UserProfileRecord[]> {
    assertSupabaseConfigured();

    let query = supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (filter) {
      query = query.eq('approval_status', filter);
    }

    const { data, error } = await query;
    if (error || !data) {
      throw new Error(
        `Failed to fetch user profiles: ${sanitizeAuthErrorMessage(
          error?.message || 'Database query error.'
        )}`
      );
    }

    return data.map((row: Record<string, unknown>) => mapRowToProfileRecord(row));
  },

  /**
   * Admin Action: Updates approval status for a user profile.
   */
  async updateProfileApproval(
    profileId: string,
    status: ApprovalStatus
  ): Promise<UserProfileRecord> {
    assertSupabaseConfigured();

    const { data, error } = await supabase
      .from('profiles')
      .update({ approval_status: status })
      .eq('id', profileId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        `Failed to update approval status: ${sanitizeAuthErrorMessage(
          error?.message || 'Database update error.'
        )}`
      );
    }

    return mapRowToProfileRecord(data as Record<string, unknown>);
  },

  /**
   * Admin Action: Authorizes a new faculty/teacher email so they receive 'teacher' role and auto-approval.
   */
  async authorizeTeacherEmail(
    email: string,
    instructorId?: string,
    department?: string
  ): Promise<void> {
    assertSupabaseConfigured();
    const trimmedEmail = email.trim().toLowerCase();
    const { error } = await supabase
      .from('authorized_teacher_emails')
      .insert({
        email: trimmedEmail,
        instructor_id: instructorId?.trim() || `FAC-2026-${Math.floor(100 + Math.random() * 900)}`,
        department: department?.trim() || 'Physical Education Department',
      });

    if (error) {
      throw new Error(`Failed to authorize faculty email: ${error.message}`);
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
          // Guard against unapproved accounts: do NOT pass to authenticated callback
          if (profile.role !== 'admin' && profile.approvalStatus === 'pending') {
            await supabase.auth.signOut();
            callback(null);
            return;
          }
          if (profile.approvalStatus === 'rejected') {
            await supabase.auth.signOut();
            callback(null);
            return;
          }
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
