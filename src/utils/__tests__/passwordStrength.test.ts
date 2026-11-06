/**
 * PEMotion Unit & Verification Tests for Password Strength Evaluator
 *
 * Verifies:
 *  1. Empty string returns empty state and prompts user.
 *  2. Short password (< 8 chars) is strictly marked Weak and invalid.
 *  3. Single-category password >= 8 chars is marked Weak.
 *  4. Alphanumeric password >= 8 chars (upper, lower, number) is marked Medium and valid.
 *  5. Fully complex password >= 8 chars (upper, lower, number, symbol) is marked Strong.
 *  6. Dynamic actionable suggestions guide the user toward stronger security.
 *  7. Color codes match institutional Green Theme / semantic palette.
 */

import { evaluatePasswordStrength, PASSWORD_COLORS } from '../passwordStrength.ts';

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

console.log('Running PEMotion Password Strength Evaluator verification tests...');

// Test 1: Empty password
const emptyRes = evaluatePasswordStrength('');
assertEqual(emptyRes.level, 'empty', 'Empty string must have empty level');
assertEqual(emptyRes.score, 0, 'Empty string score must be 0');
assertEqual(emptyRes.percent, 0, 'Empty string percent must be 0');
assertEqual(emptyRes.isValid, false, 'Empty string must not be valid');
assertEqual(emptyRes.color, PASSWORD_COLORS.empty, 'Empty string color must be neutral gray');
console.log('✓ Test 1 passed: Empty string handling verified');

// Test 2: Short password (< 8 chars) even with mixed characters
const shortComplex = evaluatePasswordStrength('Aa1!xy');
assertEqual(shortComplex.level, 'weak', 'Password < 8 chars must be weak');
assertEqual(shortComplex.isValid, false, 'Password < 8 chars must be invalid');
assertEqual(shortComplex.color, PASSWORD_COLORS.weak, 'Weak password color must be red');
assertOk(shortComplex.suggestion.includes('at least 8 characters'), 'Suggestion must guide length');
console.log('✓ Test 2 passed: Short password length enforcement verified');

// Test 3: Password >= 8 chars with only lowercase letters
const onlyLower = evaluatePasswordStrength('passwordlong');
assertEqual(onlyLower.level, 'weak', 'Only lowercase must be weak');
assertEqual(onlyLower.score, 1, 'Only length criterion met');
assertEqual(onlyLower.isValid, false, 'Weak password must be invalid for submission');
console.log('✓ Test 3 passed: Monochromatic character set rejected');

// Test 4: Password >= 8 chars with mixed case and numbers (3 criteria -> Medium)
const mediumPass = evaluatePasswordStrength('CaviteState2026');
assertEqual(mediumPass.level, 'medium', 'Alphanumeric >= 8 chars must be Medium');
assertEqual(mediumPass.score, 3, 'Length, UpperLower, and Number criteria met');
assertEqual(mediumPass.percent, 75, 'Score 3 must evaluate to 75%');
assertEqual(mediumPass.isValid, true, 'Medium password meets registration threshold');
assertEqual(mediumPass.color, PASSWORD_COLORS.medium, 'Medium password color must be amber');
assertOk(mediumPass.suggestion.includes('special symbol'), 'Medium password must suggest symbol');
console.log('✓ Test 4 passed: Medium alphanumeric password verified');

// Test 5: Fully complex password (all 4 criteria -> Strong)
const strongPass = evaluatePasswordStrength('CvSU@CCAT#2026');
assertEqual(strongPass.level, 'strong', 'All criteria met must be Strong');
assertEqual(strongPass.score, 4, 'Score must be 4');
assertEqual(strongPass.percent, 100, 'Percent must be 100%');
assertEqual(strongPass.isValid, true, 'Strong password must be valid');
assertEqual(strongPass.color, PASSWORD_COLORS.strong, 'Strong password color must be emerald');
assertEqual(strongPass.suggestion, 'Great password! All security criteria met.', 'Strong suggestion verified');
console.log('✓ Test 5 passed: Strong password evaluation verified');

// Test 6: Checklist criteria accuracy
assertEqual(strongPass.criteria.length, 4, 'Must evaluate exactly 4 criteria');
assertOk(strongPass.criteria.every((c) => c.met), 'All criteria must be met in strong password');
const partialCriteria = evaluatePasswordStrength('helloWorld'); // length + upperLower
const lenCrit = partialCriteria.criteria.find((c) => c.id === 'length');
const ulCrit = partialCriteria.criteria.find((c) => c.id === 'upperLower');
const numCrit = partialCriteria.criteria.find((c) => c.id === 'number');
const symCrit = partialCriteria.criteria.find((c) => c.id === 'symbol');
assertOk(lenCrit?.met === true, 'Length criterion met for helloWorld');
assertOk(ulCrit?.met === true, 'UpperLower criterion met for helloWorld');
assertOk(numCrit?.met === false, 'Number criterion not met for helloWorld');
assertOk(symCrit?.met === false, 'Symbol criterion not met for helloWorld');
console.log('✓ Test 6 passed: Criteria checklist reporting verified');

console.log('\nALL 6 PASSWORD STRENGTH EVALUATOR TESTS PASSED SUCCESSFULLY!\n');
