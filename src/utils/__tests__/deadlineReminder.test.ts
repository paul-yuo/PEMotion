import {
  parseTimeInput,
  validateAndFormatDeadline,
  parseActivityDeadline,
  evaluateDeadlineReminder,
  getStudentDeadlineReminders,
} from '../deadlineReminder.ts';
import type { Activity } from '../../types/index.ts';

function assertDefined<T>(
  value: T | null | undefined,
  msg = 'Expected value to be defined'
): asserts value is T {
  if (value === null || value === undefined || value === false) {
    throw new Error(msg);
  }
}

function assertEqual<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) {
    throw new Error(
      `${msg ? msg + ': ' : ''}Expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
}

function createMockActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: 'act-1',
    title: 'Squat',
    exerciseType: 'Squat',
    section: 'BSIT 1A - PE 1',
    targetDescription: '20 repetitions',
    targetValue: 20,
    targetCount: 20,
    dueDate: '15 Nov 2026, 05:00 PM',
    status: 'Ongoing',
    isCompletedByStudent: false,
    submittedCount: 0,
    totalStudents: 30,
    instructions: 'Maintain proper form.',
    ...overrides,
  };
}

console.log('Running Deadline Time & 2-3 Day Student Reminder Tests...');

// 1. parseTimeInput tests
{
  const t1 = parseTimeInput('05:00', 'PM');
  assertDefined(t1);
  assertEqual(t1.hours24, 17);
  assertEqual(t1.minutes, 0);
  assertEqual(t1.displayTime12h, '05:00 PM');

  const t2 = parseTimeInput('11:59', 'PM');
  assertDefined(t2);
  assertEqual(t2.hours24, 23);
  assertEqual(t2.minutes, 59);
  assertEqual(t2.displayTime12h, '11:59 PM');

  const t3 = parseTimeInput('12:00', 'AM');
  assertDefined(t3);
  assertEqual(t3.hours24, 0);
  assertEqual(t3.displayTime12h, '12:00 AM');

  const t4 = parseTimeInput('17:30');
  assertDefined(t4);
  assertEqual(t4.hours24, 17);
  assertEqual(t4.minutes, 30);
  assertEqual(t4.displayTime12h, '05:30 PM');

  assertEqual(parseTimeInput('25:00', 'PM'), null);
  assertEqual(parseTimeInput('10:65', 'AM'), null);
  assertEqual(parseTimeInput('invalid', 'PM'), null);
  console.log(
    '  [PASS] Test 1: parseTimeInput handles 12h AM/PM, 24h, and invalid times'
  );
}

// 2. validateAndFormatDeadline tests
{
  const now = new Date(2026, 10, 12, 14, 0, 0); // 12 Nov 2026, 2:00 PM

  const valid = validateAndFormatDeadline('2026-11-15', '05:00', 'PM', now);
  assertEqual(valid.dateError, null);
  assertEqual(valid.timeError, null);
  assertEqual(valid.formattedDueDate, '15 Nov 2026, 05:00 PM');
  assertDefined(valid.deadlineDate);

  const pastDate = validateAndFormatDeadline('2026-11-10', '05:00', 'PM', now);
  assertDefined(pastDate.dateError);
  assertEqual(pastDate.deadlineDate, null);

  const sameDayPastTime = validateAndFormatDeadline(
    '2026-11-12',
    '01:00',
    'PM',
    now
  );
  assertEqual(sameDayPastTime.dateError, null);
  assertDefined(sameDayPastTime.timeError);

  const sameDayFutureTime = validateAndFormatDeadline(
    '2026-11-12',
    '06:30',
    'PM',
    now
  );
  assertEqual(sameDayFutureTime.dateError, null);
  assertEqual(sameDayFutureTime.timeError, null);
  assertEqual(sameDayFutureTime.formattedDueDate, '12 Nov 2026, 06:30 PM');
  console.log(
    '  [PASS] Test 2: validateAndFormatDeadline validates date and exact time'
  );
}

// 3. parseActivityDeadline tests
{
  const d1 = parseActivityDeadline('15 Nov 2026, 05:00 PM');
  assertDefined(d1);
  assertEqual(d1.getFullYear(), 2026);
  assertEqual(d1.getMonth(), 10); // Nov = 10
  assertEqual(d1.getDate(), 15);
  assertEqual(d1.getHours(), 17);
  assertEqual(d1.getMinutes(), 0);

  const d2 = parseActivityDeadline('25 Oct 2026');
  assertDefined(d2);
  assertEqual(d2.getFullYear(), 2026);
  assertEqual(d2.getMonth(), 9); // Oct = 9
  assertEqual(d2.getDate(), 25);
  assertEqual(d2.getHours(), 23);
  assertEqual(d2.getMinutes(), 59);
  console.log(
    '  [PASS] Test 3: parseActivityDeadline parses exact time and legacy date strings'
  );
}

// 4. evaluateDeadlineReminder & getStudentDeadlineReminders (2-3 Days Before Deadline Notification)
{
  const now = new Date(2026, 10, 12, 17, 0, 0); // 12 Nov 2026, 5:00 PM

  // Activity due in 2.5 days (15 Nov 2026, 05:00 AM -> 60 hours from now)
  const actDueIn3Days = createMockActivity({
    id: 'act-3d',
    title: 'Squat',
    dueDate: '15 Nov 2026, 05:00 AM',
  });
  const rem3d = evaluateDeadlineReminder(actDueIn3Days, now);
  assertDefined(rem3d);
  assertEqual(rem3d.isWithinReminderWindow, true);
  assertEqual(rem3d.isTwoToThreeDaysBefore, true);
  assertEqual(rem3d.urgency, 'reminder_2_3_days');
  assertEqual(rem3d.shortLabel, 'Due in 3 days');
  assertDefined(rem3d.reminderMessage.includes('15 Nov 2026, 05:00 AM'));

  // Activity due in 2 days (14 Nov 2026, 05:00 PM -> 48 hours from now)
  const actDueIn2Days = createMockActivity({
    id: 'act-2d',
    title: 'Push-up',
    dueDate: '14 Nov 2026, 05:00 PM',
  });
  const rem2d = evaluateDeadlineReminder(actDueIn2Days, now);
  assertDefined(rem2d);
  assertEqual(rem2d.isWithinReminderWindow, true);
  assertEqual(rem2d.isTwoToThreeDaysBefore, true);
  assertEqual(rem2d.urgency, 'reminder_2_3_days');
  assertEqual(rem2d.shortLabel, 'Due in 2 days');

  // Activity due in 7 days (19 Nov 2026, 05:00 PM -> outside 2-3 day window)
  const actDueIn7Days = createMockActivity({
    id: 'act-7d',
    title: 'Plank',
    dueDate: '19 Nov 2026, 05:00 PM',
  });
  const rem7d = evaluateDeadlineReminder(actDueIn7Days, now);
  assertDefined(rem7d);
  assertEqual(rem7d.isWithinReminderWindow, false);
  assertEqual(rem7d.urgency, 'upcoming');

  // Completed activity should not generate a reminder
  const actCompleted = createMockActivity({
    id: 'act-done',
    title: 'Lunges',
    dueDate: '14 Nov 2026, 05:00 PM',
    isCompletedByStudent: true,
  });
  assertEqual(evaluateDeadlineReminder(actCompleted, now), null);

  // getStudentDeadlineReminders filters and sorts by soonest deadline first
  const activeReminders = getStudentDeadlineReminders(
    [actDueIn7Days, actDueIn3Days, actDueIn2Days, actCompleted],
    now
  );
  assertEqual(activeReminders.length, 2);
  assertEqual(activeReminders[0].activity.id, 'act-2d');
  assertEqual(activeReminders[1].activity.id, 'act-3d');
  console.log(
    '  [PASS] Test 4: 2-3 days before deadline reminders trigger and sort accurately'
  );
}

console.log('All Deadline Time & Reminder tests passed!');
