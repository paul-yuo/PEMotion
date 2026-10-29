export const COLORS = {
  // Primary brand greens (CvSU / PEMotion athletic green palette)
  primary: '#16A34A',        // Athletic Green 600
  primaryDark: '#15803D',    // Deep Forest Green 700
  primaryLight: '#22C55E',   // Vibrant Green 500
  primarySoft: '#F0FDF4',    // Ultra-light Green Tint 50
  primaryBorder: '#BBF7D0',  // Soft Green Border 200
  secondary: '#0D9488',      // Complementary Teal-Green Accent

  // Neutral tones (clean white & readable slate neutrals)
  background: '#F8FAFC',     // Clean neutral app background
  surface: '#FFFFFF',        // White card & modal surface
  surfaceSubtle: '#F1F5F9',  // Subtle filled containers
  border: '#E2E8F0',         // Default crisp border
  borderLight: '#CBD5E1',    // Stronger divider border

  // Text colors (WCAG-compliant contrast)
  textPrimary: '#0F172A',    // Main body & headings
  textSecondary: '#334155',  // Subtitles & secondary labels
  textMuted: '#64748B',      // Placeholders & meta tags
  textInverse: '#FFFFFF',    // Text on primary green buttons

  // Semantic Status Colors
  success: '#15803D',        // Graded / Completed / Valid posture
  successLight: '#DCFCE7',   // Graded chip background
  successBorder: '#86EFAC',

  warning: '#D97706',        // Pending review / Ongoing / Posture warning
  warningLight: '#FEF3C7',   // Pending chip background
  warningBorder: '#FDE68A',

  error: '#DC2626',          // Failed / Invalid / Permission denied
  errorLight: '#FEF2F2',
  errorBorder: '#FECACA',

  info: '#15803D',           // Guidance & policy notices (green-harmonized)
  infoLight: '#F0FDF4',
  infoBorder: '#BBF7D0',

  // Interactive overlays
  overlay: 'rgba(15, 23, 42, 0.55)',
};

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
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  modal: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
};
