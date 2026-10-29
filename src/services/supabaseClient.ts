import { AppState, AppStateStatus, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  evaluateSupabaseEnv,
  SupabaseConfigStatus,
} from './backendMappers';

export type { SupabaseConfigStatus };
export { evaluateSupabaseEnv };

/**
 * Validates that the required public Supabase environment variables are present
 * and are not unedited placeholder values.
 */
export function checkSupabaseConfig(
  rawUrl = process.env.EXPO_PUBLIC_SUPABASE_URL,
  rawAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
): SupabaseConfigStatus {
  return evaluateSupabaseEnv(rawUrl, rawAnonKey);
}

const configStatus = checkSupabaseConfig();

/**
 * Singleton Supabase client configured for React Native + Expo Go:
 * - Uses `@react-native-async-storage/async-storage` for session persistence across restarts
 * - Enables automatic JWT token refresh
 * - Disables URL session parsing on mobile
 */
export const supabase: SupabaseClient = createClient(
  configStatus.isConfigured
    ? configStatus.url
    : 'https://unconfigured-project.supabase.co',
  configStatus.isConfigured
    ? configStatus.anonKey
    : 'unconfigured-anon-key-placeholder-do-not-use',
  {
    auth: {
      ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);

let appStateListenerRegistered = false;

/**
 * Registers an AppState listener once so Supabase refreshes the session token
 * while the app is in the foreground and pauses polling when backgrounded.
 */
export function setupSupabaseAuthAppStateListener(): void {
  if (appStateListenerRegistered || Platform.OS === 'web') {
    return;
  }
  appStateListenerRegistered = true;

  AppState.addEventListener('change', (state: AppStateStatus) => {
    if (!checkSupabaseConfig().isConfigured) {
      return;
    }
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

/**
 * Throws a clear, user-friendly configuration error if Supabase env vars are missing.
 */
export function assertSupabaseConfigured(): void {
  const status = checkSupabaseConfig();
  if (!status.isConfigured) {
    throw new Error(
      status.errorMessage ||
        'Supabase environment variables are missing. Please configure .env.local.'
    );
  }
}
