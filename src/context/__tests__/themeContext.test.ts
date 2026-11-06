/**
 * PEMotion Reactive Theme Engine & Dark Mode Verification Tests
 */

import {
  resolveIsDark,
  resolveThemeColors,
  getToggledThemeMode,
  validateThemeMode,
  THEME_STORAGE_KEY,
} from '../themeEngine.ts';
import { LIGHT_THEME, DARK_THEME } from '../../constants/theme.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected ${String(expected)}, got ${String(actual)})`
    );
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

console.log('Running PEMotion Reactive Dark Mode & Theme Engine Verification Tests...\n');

// =========================================================================
// TEST 1: resolveIsDark logic matrix
// =========================================================================
assertEqual(resolveIsDark('light', 'light'), false, 'Light mode with light OS must resolve to false');
assertEqual(resolveIsDark('light', 'dark'), false, 'Light mode override must stay false even with dark OS');
assertEqual(resolveIsDark('dark', 'light'), true, 'Dark mode override must stay true even with light OS');
assertEqual(resolveIsDark('dark', 'dark'), true, 'Dark mode with dark OS must resolve to true');
assertEqual(resolveIsDark('system', 'dark'), true, 'System mode with dark OS must resolve to true');
assertEqual(resolveIsDark('system', 'light'), false, 'System mode with light OS must resolve to false');
assertEqual(resolveIsDark('system', null), false, 'System mode with null OS defaults to false');
assertEqual(resolveIsDark('system', undefined), false, 'System mode with undefined OS defaults to false');
console.log('✓ Test 1 passed: resolveIsDark correctly handles light, dark, and system modes');

// =========================================================================
// TEST 2: Theme tokens mapping & integrity
// =========================================================================
assertEqual(resolveThemeColors(false), LIGHT_THEME, 'resolveThemeColors(false) must return LIGHT_THEME');
assertEqual(resolveThemeColors(true), DARK_THEME, 'resolveThemeColors(true) must return DARK_THEME');

assertEqual(LIGHT_THEME.background, '#ECF8EE', 'LIGHT_THEME background must be #ECF8EE');
assertEqual(LIGHT_THEME.surface, '#FFFFFF', 'LIGHT_THEME surface must be #FFFFFF');
assertEqual(LIGHT_THEME.textPrimary, '#123519', 'LIGHT_THEME textPrimary must be #123519');

assertEqual(DARK_THEME.background, '#101E15', 'DARK_THEME background must be #101E15');
assertEqual(DARK_THEME.surface, '#1C2D21', 'DARK_THEME surface must be #1C2D21');
assertEqual(DARK_THEME.textPrimary, '#FFFFFF', 'DARK_THEME textPrimary must be #FFFFFF');
console.log('✓ Test 2 passed: LIGHT_THEME and DARK_THEME tokens map cleanly to wireframe palette');

// =========================================================================
// TEST 3: AsyncStorage key and input validation
// =========================================================================
assertEqual(
  THEME_STORAGE_KEY,
  '@pemotion/theme_mode_v1',
  'Storage key must exactly match @pemotion/theme_mode_v1'
);
assertEqual(validateThemeMode('light'), 'light', 'validateThemeMode should accept "light"');
assertEqual(validateThemeMode('dark'), 'dark', 'validateThemeMode should accept "dark"');
assertEqual(validateThemeMode('system'), 'system', 'validateThemeMode should accept "system"');
assertEqual(validateThemeMode('invalid_theme'), 'system', 'validateThemeMode should fallback to "system" for unknown string');
assertEqual(validateThemeMode(null), 'system', 'validateThemeMode should fallback to "system" for null');
assertEqual(validateThemeMode(undefined), 'system', 'validateThemeMode should fallback to "system" for undefined');
console.log('✓ Test 3 passed: Storage key @pemotion/theme_mode_v1 & mode validation verified');

// =========================================================================
// TEST 4: Dark Mode WCAG AA/AAA Contrast Verification
// =========================================================================
function getLuminance(hex: string): number {
  const cleanHex = hex.replace('#', '');
  const r = parseInt(cleanHex.substring(0, 2), 16) / 255;
  const g = parseInt(cleanHex.substring(2, 4), 16) / 255;
  const b = parseInt(cleanHex.substring(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrast(hex1: string, hex2: string): number {
  const lum1 = getLuminance(hex1);
  const lum2 = getLuminance(hex2);
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return (brightest + 0.05) / (darkest + 0.05);
}

// Check textPrimary contrast against dark background
const darkContrastTextOnBg = getContrast(DARK_THEME.textPrimary, DARK_THEME.background);
assertOk(
  darkContrastTextOnBg >= 7.0,
  `Dark theme textPrimary on dark background must exceed 7.0:1 (actual: ${darkContrastTextOnBg.toFixed(2)})`
);

// Check textPrimary contrast against dark surface card
const darkContrastTextOnSurface = getContrast(DARK_THEME.textPrimary, DARK_THEME.surface);
assertOk(
  darkContrastTextOnSurface >= 7.0,
  `Dark theme textPrimary on dark surface must exceed 7.0:1 (actual: ${darkContrastTextOnSurface.toFixed(2)})`
);

// Check textSecondary contrast against dark surface card (WCAG AA >= 4.5:1)
const darkContrastSecondaryOnSurface = getContrast(DARK_THEME.textSecondary, DARK_THEME.surface);
assertOk(
  darkContrastSecondaryOnSurface >= 4.5,
  `Dark theme textSecondary on dark surface must exceed 4.5:1 (actual: ${darkContrastSecondaryOnSurface.toFixed(2)})`
);

console.log(
  `✓ Test 4 passed: WCAG contrast verified (Dark text/bg: ${darkContrastTextOnBg.toFixed(1)}:1, Dark text/surface: ${darkContrastTextOnSurface.toFixed(1)}:1, Dark sub/surface: ${darkContrastSecondaryOnSurface.toFixed(1)}:1)`
);

// =========================================================================
// TEST 5: Theme toggle calculation
// =========================================================================
assertEqual(getToggledThemeMode(false), 'dark', 'getToggledThemeMode(false) should switch to dark');
assertEqual(getToggledThemeMode(true), 'light', 'getToggledThemeMode(true) should switch to light');
console.log('✓ Test 5 passed: Theme toggling logic correctly alternates between light and dark');

// =========================================================================
// TEST 6: Symmetrical Theme Token Completeness
// =========================================================================
const lightKeys = Object.keys(LIGHT_THEME).sort();
const darkKeys = Object.keys(DARK_THEME).sort();

assertEqual(
  lightKeys.length,
  darkKeys.length,
  `LIGHT_THEME and DARK_THEME must have the same number of keys (light: ${lightKeys.length}, dark: ${darkKeys.length})`
);

for (const key of lightKeys) {
  assertOk(
    key in DARK_THEME,
    `Key "${key}" in LIGHT_THEME must also exist in DARK_THEME to prevent undefined style lookups`
  );
}

console.log(`✓ Test 6 passed: Symmetrical key completeness verified across all ${lightKeys.length} theme tokens`);

console.log('\nALL 6 REACTIVE DARK MODE & THEME ENGINE TESTS PASSED SUCCESSFULLY!\n');
