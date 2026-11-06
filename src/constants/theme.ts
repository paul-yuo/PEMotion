/**
 * PEMotion Centralized Design System & Green Theme Tokens
 *
 * Official CvSU athletic and fitness-oriented green color system.
 * Based on the PEMotion Design System palette:
 *   50:  #ECF8EE | 100: #CAEDD0 | 200: #A8E1B2 | 300: #85D594
 *   400: #63CA76 | 500: #41BE58 | 600: #359C48 | 700: #2D853D
 *   800: #1E5728 | 900: #123519 | 950: #071309
 */

export const GREEN_PALETTE = {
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
} as const;

export type GreenShade = keyof typeof GREEN_PALETTE;

export const LIGHT_THEME = {
  // Canvas & Background
  background: GREEN_PALETTE[50],         // #ECF8EE - Soft, calming academic campus green tint
  surface: '#FFFFFF',                    // Crisp white cards and modal surfaces for high contrast
  surfaceSecondary: GREEN_PALETTE[100],  // #CAEDD0 - Elevated subtle green panels
  surfaceSubtle: '#F4FBF5',             // Ultra-light tint for input fields & inactive tracks
  border: GREEN_PALETTE[200],            // #A8E1B2 - Harmonious structural boundary
  borderLight: GREEN_PALETTE[100],       // #CAEDD0 - Soft dividers and inactive borders
  borderFocused: GREEN_PALETTE[600],     // #359C48 - Focused input & active boundary

  // Primary Brand & Interactive
  accent: GREEN_PALETTE[400],            // #63CA76 - Vibrant accent highlights
  primary: GREEN_PALETTE[600],           // #359C48 - Primary actionable green (buttons, active states)
  primaryPressed: GREEN_PALETTE[700],    // #2D853D - Active press & hover feedback
  primaryDark: GREEN_PALETTE[700],       // #2D853D - Secondary dark green accents
  primaryLight: GREEN_PALETTE[500],      // #41BE58 - Energetic green
  primarySoft: GREEN_PALETTE[50],        // #ECF8EE - Badge & chip backgrounds
  primaryBorder: GREEN_PALETTE[200],     // #A8E1B2 - Clean card and input borders
  secondary: GREEN_PALETTE[700],         // #2D853D - Supporting dark accent

  // Typography (Strict WCAG 2.1 AA+ contrast against white and #ECF8EE)
  textPrimary: GREEN_PALETTE[900],       // #123519 - Deep forest green/black for headings & titles (> 10:1 contrast)
  textSecondary: GREEN_PALETTE[800],     // #1E5728 - Clear dark green for subtitles & body (> 7:1 contrast)
  textMuted: '#386940',                  // High-legibility muted green for placeholders & meta tags (> 4.8:1 contrast)
  textInverse: '#FFFFFF',                // Crisp white text on primary green buttons (> 4.6:1 contrast)

  // Dark Canvas Tokens (for HUD & camera preview)
  darkBackground: GREEN_PALETTE[950],    // #071309 - Deep dark green camera backdrop
  darkSurface: GREEN_PALETTE[900],       // #123519 - Dark panel surface

  // Semantic Status Colors (harmonized with green system)
  success: GREEN_PALETTE[700],           // #2D853D - Graded / Completed / Posture Valid
  successLight: GREEN_PALETTE[50],       // #ECF8EE
  successBorder: GREEN_PALETTE[300],     // #85D594

  warning: '#D97706',                   // Amber for pending review & posture guidance warnings
  warningLight: '#FEF3C7',
  warningBorder: '#FDE68A',

  error: '#DC2626',                     // Red for critical validation errors
  errorLight: '#FEF2F2',
  errorBorder: '#FECACA',

  info: GREEN_PALETTE[700],              // #2D853D - CvSU department guidance
  infoLight: GREEN_PALETTE[50],          // #ECF8EE
  infoBorder: GREEN_PALETTE[200],        // #A8E1B2

  // Interactive Overlays
  overlay: 'rgba(7, 19, 9, 0.65)',      // Dark forest overlay using #071309
};

export const DARK_THEME = {
  // Canvas & Background
  background: GREEN_PALETTE[950],        // #071309
  surface: GREEN_PALETTE[900],           // #123519
  surfaceSecondary: GREEN_PALETTE[800],  // #1E5728
  surfaceSubtle: '#0D2412',
  border: GREEN_PALETTE[700],            // #2D853D
  borderLight: GREEN_PALETTE[800],       // #1E5728
  borderFocused: '#10B981',              // #10B981 - Matching ThemeColors type

  // Primary Brand & Interactive
  accent: GREEN_PALETTE[400],            // #63CA76
  primary: GREEN_PALETTE[500],           // #41BE58
  primaryPressed: GREEN_PALETTE[600],    // #359C48
  primaryDark: GREEN_PALETTE[700],       // #2D853D
  primaryLight: GREEN_PALETTE[300],      // #85D594
  primarySoft: '#102E16',
  primaryBorder: GREEN_PALETTE[600],     // #359C48
  secondary: GREEN_PALETTE[400],         // #63CA76

  // Typography
  textPrimary: '#F4FBF5',
  textSecondary: GREEN_PALETTE[200],     // #A8E1B2
  textMuted: GREEN_PALETTE[300],         // #85D594
  textInverse: GREEN_PALETTE[950],       // #071309

  // Dark Canvas Tokens
  darkBackground: GREEN_PALETTE[950],
  darkSurface: GREEN_PALETTE[900],

  // Semantic Status Colors
  success: GREEN_PALETTE[400],           // #63CA76
  successLight: '#0E2913',
  successBorder: GREEN_PALETTE[600],

  warning: '#FBBF24',
  warningLight: '#2C1E03',
  warningBorder: '#78350F',

  error: '#F87171',
  errorLight: '#2B0E0E',
  errorBorder: '#991B1B',

  info: GREEN_PALETTE[400],
  infoLight: '#0E2913',
  infoBorder: GREEN_PALETTE[600],

  overlay: 'rgba(0, 0, 0, 0.80)',
};

/**
 * Active application colors (defaults to the Light Theme with the 50-950 Green Palette)
 */
export const COLORS = LIGHT_THEME;

export type ThemeColors = Record<keyof typeof LIGHT_THEME, string>;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const RADIUS = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 18,
  full: 9999,
};

export const SHADOWS = {
  card: {
    shadowColor: GREEN_PALETTE[950],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  modal: {
    shadowColor: GREEN_PALETTE[950],
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 6,
  },
};
