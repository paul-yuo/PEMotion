import { LIGHT_THEME, DARK_THEME, type ThemeColors } from '../constants/theme.ts';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemeContextValue {
  themeMode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

export const THEME_STORAGE_KEY = '@pemotion/theme_mode_v1';

/**
 * Validates and normalizes any raw storage/input value into a valid ThemeMode.
 */
export function validateThemeMode(raw: unknown): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

/**
 * Resolves whether dark mode is active given the selected theme mode and OS color scheme.
 */
export function resolveIsDark(
  mode: ThemeMode,
  systemColorScheme?: 'light' | 'dark' | null
): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return systemColorScheme === 'dark';
}

/**
 * Resolves the appropriate theme colors based on the dark mode active state.
 */
export function resolveThemeColors(isDark: boolean): ThemeColors {
  return isDark ? DARK_THEME : LIGHT_THEME;
}

/**
 * Computes the alternate theme mode for toggling.
 */
export function getToggledThemeMode(isDark: boolean): ThemeMode {
  return isDark ? 'light' : 'dark';
}
