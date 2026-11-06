/**
 * PEMotion Password Strength Evaluator & Dynamic Suggestion Utility
 *
 * Implements real-time evaluation of password complexity based on university security standards:
 *  1. Length >= 8 characters
 *  2. Both uppercase [A-Z] and lowercase [a-z] letters
 *  3. At least one numeric digit [0-9]
 *  4. At least one special symbol [^A-Za-z0-9]
 *
 * Provides a 3-tier rating:
 *  - Weak: Red (#EF4444)
 *  - Medium: Amber (#F59E0B)
 *  - Strong: Emerald (#10B981)
 */

export type PasswordStrengthLevel = 'empty' | 'weak' | 'medium' | 'strong';

export interface PasswordCriterion {
  id: 'length' | 'upperLower' | 'number' | 'symbol';
  label: string;
  met: boolean;
}

export interface PasswordStrengthResult {
  score: number; // 0 to 4
  percent: number; // 0 to 100
  level: PasswordStrengthLevel;
  color: string;
  label: string;
  suggestion: string;
  criteria: PasswordCriterion[];
  isValid: boolean; // meets minimum threshold for account registration (>= 8 chars + at least medium)
}

export const PASSWORD_COLORS = {
  empty: '#D1D5DB', // Neutral gray
  weak: '#EF4444',  // Red
  medium: '#F59E0B', // Amber
  strong: '#10B981', // Emerald green
} as const;

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password || password.length === 0) {
    return {
      score: 0,
      percent: 0,
      level: 'empty',
      color: PASSWORD_COLORS.empty,
      label: 'Enter a password',
      suggestion: 'Suggestion: Use at least 8 characters with a mix of letters, numbers, and symbols.',
      criteria: [
        { id: 'length', label: 'At least 8 characters', met: false },
        { id: 'upperLower', label: 'Uppercase & lowercase letters', met: false },
        { id: 'number', label: 'At least one number (0-9)', met: false },
        { id: 'symbol', label: 'At least one special symbol (!@#$%^&*)', met: false },
      ],
      isValid: false,
    };
  }

  const hasMinLength = password.length >= 8;
  const hasUpperLower = /[A-Z]/.test(password) && /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  const criteria: PasswordCriterion[] = [
    { id: 'length', label: 'At least 8 characters', met: hasMinLength },
    { id: 'upperLower', label: 'Uppercase & lowercase letters', met: hasUpperLower },
    { id: 'number', label: 'At least one number (0-9)', met: hasNumber },
    { id: 'symbol', label: 'At least one special symbol (!@#$%^&*)', met: hasSymbol },
  ];

  let score = 0;
  if (hasMinLength) score += 1;
  if (hasUpperLower) score += 1;
  if (hasNumber) score += 1;
  if (hasSymbol) score += 1;

  const percent = Math.round((score / 4) * 100);

  let level: PasswordStrengthLevel = 'weak';
  let color: string = PASSWORD_COLORS.weak;
  let label: string = 'Weak';
  let suggestion: string = 'Suggestion: Use at least 8 characters with a mix of letters and numbers.';

  if (!hasMinLength || score <= 2) {
    level = 'weak';
    color = PASSWORD_COLORS.weak;
    label = 'Weak';
    if (!hasMinLength) {
      suggestion = 'Suggestion: Use at least 8 characters with a mix of letters and numbers.';
    } else if (!hasUpperLower) {
      suggestion = 'Suggestion: Mix uppercase and lowercase letters to strengthen your password.';
    } else if (!hasNumber) {
      suggestion = 'Suggestion: Include at least one number (0-9).';
    } else {
      suggestion = 'Suggestion: Add a special symbol (!@#$%^&*) to make it strong.';
    }
  } else if (score === 3) {
    level = 'medium';
    color = PASSWORD_COLORS.medium;
    label = 'Medium';
    if (!hasSymbol) {
      suggestion = 'Suggestion: Add a special symbol (!@#$%^&*) to make it strong.';
    } else if (!hasNumber) {
      suggestion = 'Suggestion: Add at least one number (0-9) to make it strong.';
    } else {
      suggestion = 'Suggestion: Mix uppercase and lowercase letters to make it strong.';
    }
  } else {
    level = 'strong';
    color = PASSWORD_COLORS.strong;
    label = 'Strong';
    suggestion = 'Great password! All security criteria met.';
  }

  // Registration requires minimum 8 characters and at least medium strength
  const isValid = hasMinLength && (level === 'medium' || level === 'strong');

  return {
    score,
    percent,
    level,
    color,
    label,
    suggestion,
    criteria,
    isValid,
  };
}
