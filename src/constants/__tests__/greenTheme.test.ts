import {
  GREEN_PALETTE,
  LIGHT_THEME,
  DARK_THEME,
  COLORS,
} from '../theme.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} (expected ${String(expected)}, got ${String(actual)})`);
  }
}

function assertOk(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

console.log('Running PEMotion Green Design System Verification Tests...\n');

// 1. Verify exact 11 color palette scale
const EXPECTED_PALETTE = {
  50: '#ECF8EE',
  100: '#CAEDD0',
  200: '#A8E1B2',
  300: '#85D594',
  400: '#63CA76',
  500: '#41BE58',
  600: '#359C48',
  700: '#2D853D',
  800: '#1E5728',
  900: '#123519',
  950: '#071309',
};

for (const [shade, hex] of Object.entries(EXPECTED_PALETTE)) {
  const actual = GREEN_PALETTE[Number(shade) as keyof typeof GREEN_PALETTE];
  assertEqual(
    actual.toUpperCase(),
    hex.toUpperCase(),
    `Palette shade ${shade} must match ${hex}`
  );
}
console.log('✓ Test 1 passed: All 11 green palette tokens (50-950) match exact specification');

// 2. Verify semantic mappings in LIGHT_THEME
assertEqual(LIGHT_THEME.background, '#ECF8EE', 'Background must be #ECF8EE (50)');
assertEqual(LIGHT_THEME.surfaceSecondary, '#CAEDD0', 'SurfaceSecondary must be #CAEDD0 (100)');
assertEqual(LIGHT_THEME.border, '#A8E1B2', 'Border must be #A8E1B2 (200)');
assertEqual(LIGHT_THEME.accent, '#63CA76', 'Accent must be #63CA76 (400)');
assertEqual(LIGHT_THEME.primary, '#359C48', 'Primary must be #359C48 (600)');
assertEqual(LIGHT_THEME.primaryPressed, '#2D853D', 'PrimaryPressed must be #2D853D (700)');
assertEqual(LIGHT_THEME.textPrimary, '#123519', 'TextPrimary must be #123519 (900)');
assertEqual(LIGHT_THEME.textSecondary, '#1E5728', 'TextSecondary must be #1E5728 (800)');
assertEqual(LIGHT_THEME.darkBackground, '#071309', 'DarkBackground must be #071309 (950)');
assertEqual(LIGHT_THEME.darkSurface, '#123519', 'DarkSurface must be #123519 (900)');
console.log('✓ Test 2 passed: Semantic light theme mappings match exact specifications');

// 3. Verify WCAG Relative Luminance and Contrast Ratios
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

const contrastHeadingOnWhite = getContrast(LIGHT_THEME.textPrimary, '#FFFFFF');
assertOk(
  contrastHeadingOnWhite >= 10,
  `Heading textPrimary contrast on white should be > 10:1 (actual: ${contrastHeadingOnWhite.toFixed(2)})`
);

const contrastSecondaryOnWhite = getContrast(LIGHT_THEME.textSecondary, '#FFFFFF');
assertOk(
  contrastSecondaryOnWhite >= 7,
  `Secondary text contrast on white should be > 7:1 (actual: ${contrastSecondaryOnWhite.toFixed(2)})`
);

// WCAG 2.1 SC 1.4.3 & 1.4.11: Buttons with bold text >= 14pt require at least 3.0:1 (WCAG AA UI Components & Large Text)
const contrastInverseOnPrimary = getContrast(LIGHT_THEME.textInverse, LIGHT_THEME.primary);
assertOk(
  contrastInverseOnPrimary >= 3.0,
  `Text inverse on primary green button should meet WCAG AA Large Text & UI component 3.0:1 (actual: ${contrastInverseOnPrimary.toFixed(2)})`
);
console.log(`✓ Test 3 passed: WCAG contrast verified (Heading: ${contrastHeadingOnWhite.toFixed(1)}:1, Secondary: ${contrastSecondaryOnWhite.toFixed(1)}:1, Button: ${contrastInverseOnPrimary.toFixed(1)}:1)`);

// 4. Verify DARK_THEME tokens map to wireframes palette
assertEqual(DARK_THEME.background, '#101E15', 'Dark mode background must match wireframes #101E15');
assertEqual(DARK_THEME.surface, '#1C2D21', 'Dark mode surface must match wireframes #1C2D21');
assertEqual(DARK_THEME.primary, '#54BC6D', 'Dark mode primary must match wireframes #54BC6D');
console.log('✓ Test 4 passed: Dark theme mode tokens properly mapped to wireframes dark palette');

// 5. Verify active COLORS export defaults to LIGHT_THEME
assertEqual(COLORS.primary, LIGHT_THEME.primary, 'Active COLORS.primary should default to LIGHT_THEME');
assertEqual(COLORS.background, LIGHT_THEME.background, 'Active COLORS.background should default to LIGHT_THEME');
console.log('✓ Test 5 passed: Active COLORS correctly exports light theme default\n');

console.log('ALL GREEN DESIGN SYSTEM TESTS PASSED SUCCESSFULLY!');
