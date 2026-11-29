import {
  buildNewRegistrationProfileRow,
  evaluateAccountAccess,
  mapRowToProfileRecord,
  sanitizeAuthErrorMessage,
} from './backendMappers.ts';
import type { UserProfileRecord } from '../types/index.ts';

export interface AuthLifecycleState {
  authEpoch: number;
  isRegistrationInProgress: boolean;
  isSignInInProgress: boolean;
  isSignOutInProgress: boolean;
  activeAuthenticatedUserId: string | null;
}

export function createInitialAuthLifecycleState(): AuthLifecycleState {
  return {
    authEpoch: 0,
    isRegistrationInProgress: false,
    isSignInInProgress: false,
    isSignOutInProgress: false,
    activeAuthenticatedUserId: null,
  };
}

export interface MinimalAuthUser {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

export interface MinimalAuthSession {
  user?: MinimalAuthUser | null;
}

export interface ProfileQueryResult {
  data: Record<string, unknown> | null;
  error: { message: string; code?: string } | null;
}

export interface FetchProfileWithRetryDeps {
  selectProfileById: (userId: string) => Promise<ProfileQueryResult>;
  insertFallbackProfile: (
    row: Record<string, unknown>
  ) => Promise<ProfileQueryResult>;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Fetches or provisions a user's `public.profiles` row while guarding against
 * transient PostgREST RLS zero-row reads during rapid account switching
 * (`Student -> Logout -> Teacher/Admin`).
 *
 *  1. Selects `public.profiles` by `user.id`.
 *  2. If `data === null` and `error === null`, waits `200ms` and retries once
 *     so the newly issued JWT Authorization header has time to propagate.
 *  3. If fallback insert is reached and returns duplicate-key (`23505`) or
 *     RLS violation (`42501`), re-selects the authoritative existing row instead
 *     of failing or returning a fabricated `'pending'` student profile.
 */
export async function fetchOrCreateProfileWithRetry(
  user: MinimalAuthUser,
  deps: FetchProfileWithRetryDeps
): Promise<UserProfileRecord> {
  const sleep = deps.sleep ?? defaultSleep;
  const retryDelayMs = deps.delayMs ?? 200;

  const firstSelect = await deps.selectProfileById(user.id);
  if (firstSelect.error) {
    throw new Error(
      `Failed to load user profile: ${sanitizeAuthErrorMessage(
        firstSelect.error.message
      )}`
    );
  }
  if (firstSelect.data) {
    return mapRowToProfileRecord(firstSelect.data);
  }

  // Transient zero-row read during account switch: wait 200ms and re-query once
  if (retryDelayMs > 0) {
    await sleep(retryDelayMs);
  }
  const secondSelect = await deps.selectProfileById(user.id);
  if (secondSelect.error) {
    throw new Error(
      `Failed to load user profile: ${sanitizeAuthErrorMessage(
        secondSelect.error.message
      )}`
    );
  }
  if (secondSelect.data) {
    return mapRowToProfileRecord(secondSelect.data);
  }

  // Fallback insert if DB signup trigger has not provisioned a row yet
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const fullName = String(
    meta.full_name || user.email?.split('@')[0] || 'PEMotion Student'
  );
  const fallbackRow = buildNewRegistrationProfileRow({
    id: user.id,
    email: (user.email || '').toLowerCase(),
    fullName,
    idNumber: meta.student_number ? String(meta.student_number) : null,
    section: meta.section ? String(meta.section) : 'BSIT 1A - PE 1',
    department: meta.department ? String(meta.department) : undefined,
    requestedRole: 'student',
  });

  const insertResult = await deps.insertFallbackProfile(fallbackRow);

  if (insertResult.error) {
    const errCode = insertResult.error.code || '';
    const errMsg = (insertResult.error.message || '').toLowerCase();
    const isExistingRowConflictOrRls =
      errCode === '23505' ||
      errCode === '42501' ||
      errMsg.includes('duplicate key') ||
      errMsg.includes('unique constraint') ||
      errMsg.includes('row-level security');

    if (isExistingRowConflictOrRls) {
      const recoveredSelect = await deps.selectProfileById(user.id);
      if (!recoveredSelect.error && recoveredSelect.data) {
        return mapRowToProfileRecord(recoveredSelect.data);
      }
    }

    throw new Error(
      `Profile provisioning failed: ${sanitizeAuthErrorMessage(
        insertResult.error.message || 'Unable to create profile record.'
      )}`
    );
  }

  if (!insertResult.data) {
    throw new Error('Profile provisioning failed: Unable to create profile record.');
  }

  return mapRowToProfileRecord(insertResult.data);
}

export interface AuthStateChangeBridgeDeps {
  getSession: () => Promise<{ data: { session: MinimalAuthSession | null } }>;
  fetchOrCreateUserProfile: (
    user: MinimalAuthUser
  ) => Promise<UserProfileRecord>;
  signOutLocal: () => Promise<void>;
  scheduleDeferred?: (fn: () => void) => void;
}

const defaultScheduleDeferred = (fn: () => void) => {
  setTimeout(fn, 0);
};

/**
 * Creates a strictly synchronous `onAuthStateChange` subscriber for `@supabase/supabase-js` v2.
 *
 * Why strictly synchronous:
 * In `@supabase/supabase-js` v2, GoTrueClient awaits subscriber return values while holding its
 * exclusive internal `_acquireLock` mutex. Awaiting `supabase.from(...)` or `supabase.auth.signOut()`
 * directly inside the callback deadlocks parallel workspace queries (5-8 requests on Teacher/Admin login)
 * and causes spurious `SIGNED_OUT` auto-logouts.
 *
 * This wrapper:
 *  - Returns `undefined` synchronously (never a Promise).
 *  - Defers async profile verification via `setTimeout(..., 0)` tagged with `authEpoch`.
 *  - Drops stale events whose `eventEpoch !== state.authEpoch`.
 *  - Ignores redundant events during `isSignInInProgress` / `isRegistrationInProgress`.
 *  - Re-verifies `getSession()` outside the lock before clearing an active authenticated user on
 *    unexpected `SIGNED_OUT` events.
 */
export function createAuthStateChangeHandler(
  state: AuthLifecycleState,
  deps: AuthStateChangeBridgeDeps,
  callback: (profile: UserProfileRecord | null) => void
): (event: string, session: MinimalAuthSession | null) => void {
  const schedule = deps.scheduleDeferred ?? defaultScheduleDeferred;

  return (event: string, session: MinimalAuthSession | null): void => {
    if (state.isRegistrationInProgress || state.isSignInInProgress) {
      return;
    }

    const eventEpoch = state.authEpoch;

    if (event === 'SIGNED_OUT' || !session?.user) {
      const wasExplicitSignOut = state.isSignOutInProgress;

      schedule(() => {
        void (async () => {
          if (
            eventEpoch !== state.authEpoch ||
            state.isSignInInProgress ||
            state.isRegistrationInProgress
          ) {
            return;
          }

          if (!wasExplicitSignOut && state.activeAuthenticatedUserId !== null) {
            try {
              const { data } = await deps.getSession();
              if (
                eventEpoch !== state.authEpoch ||
                state.isSignInInProgress ||
                state.isRegistrationInProgress
              ) {
                return;
              }
              if (data?.session?.user) {
                // Active session is still valid in Supabase — ignore spurious/late SIGNED_OUT
                return;
              }
            } catch {
              // Do not wipe an active session on transient storage/session read errors
              return;
            }
          }

          if (
            eventEpoch !== state.authEpoch ||
            state.isSignInInProgress ||
            state.isRegistrationInProgress
          ) {
            return;
          }

          state.activeAuthenticatedUserId = null;
          callback(null);
        })();
      });
      return;
    }

    if (
      event === 'SIGNED_IN' ||
      event === 'TOKEN_REFRESHED' ||
      event === 'USER_UPDATED'
    ) {
      const eventUser = session.user;

      schedule(() => {
        void (async () => {
          if (
            eventEpoch !== state.authEpoch ||
            state.isRegistrationInProgress ||
            state.isSignInInProgress ||
            state.isSignOutInProgress
          ) {
            return;
          }

          try {
            const profile = await deps.fetchOrCreateUserProfile(eventUser);
            if (
              eventEpoch !== state.authEpoch ||
              state.isRegistrationInProgress ||
              state.isSignInInProgress ||
              state.isSignOutInProgress
            ) {
              return;
            }

            const access = evaluateAccountAccess(profile);
            if (!access.allowed) {
              await deps.signOutLocal();
              if (eventEpoch !== state.authEpoch) {
                return;
              }
              state.activeAuthenticatedUserId = null;
              callback(null);
              return;
            }

            state.activeAuthenticatedUserId = profile.id;
            callback(profile);
          } catch {
            // Ignore transient profile fetch error during token refresh
          }
        })();
      });
    }
  };
}
