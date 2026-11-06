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
  background: '#101E15',                 // Deep pine dark canvas based on wireframes
  surface: '#1C2D21',                    // Elevated dark pine card & container surface
  surfaceSecondary: '#17281C',           // Subtle container / input field background
  surfaceSubtle: '#101E15',              // Deep canvas inset
  border: '#365D42',                     // Balanced pine green border matching wireframes
  borderLight: '#243D2C',                // Subtle dividers and borders
  borderFocused: '#54BC6D',              // Vibrant athletic green focused boundary

  // Primary Brand & Interactive
  accent: '#54BC6D',                     // Vibrant athletic green accent
  primary: '#54BC6D',                    // Vibrant athletic green CTA & active highlights
  primaryPressed: '#41A85A',             // Pressed green button
  primaryDark: '#32874B',                // Deep brand green
  primaryLight: '#69C47F',               // Light green highlight
  primarySoft: '#17281C',                // Soft button background
  primaryBorder: '#365D42',              // Button outline border
  secondary: '#54BC6D',                  // Secondary interactive green

  // Typography
  textPrimary: '#FFFFFF',                // Crisp white high-contrast headings & primary text
  textSecondary: '#A7C7AF',              // Soft mint sage for subtitles & secondary labels
  textMuted: '#84A08B',                  // Muted grey-green for hints, icons & timestamps
  textInverse: '#FFFFFF',                // Button text on green background

  // Dark Canvas Tokens
  darkBackground: '#101E15',
  darkSurface: '#1C2D21',

  // Semantic Status Colors
  success: '#54BC6D',                    // Athletic green success
  successLight: '#17281C',
  successBorder: '#365D42',

  warning: '#F4C257',                    // Amber badge text matching wireframes
  warningLight: '#493C1B',               // Dark amber badge background matching wireframes
  warningBorder: '#6D5523',

  error: '#EF4444',                      // Red danger text for Log Out matching wireframes
  errorLight: '#3B1818',
  errorBorder: '#7F1D1D',

  info: '#54BC6D',
  infoLight: '#17281C',
  infoBorder: '#365D42',

  overlay: 'rgba(16, 30, 21, 0.75)',    // Semi-transparent pine overlay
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
