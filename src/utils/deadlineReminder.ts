import type { Activity } from '../types/index.ts';

export type DeadlineUrgency =
  | 'reminder_2_3_days'
  | 'urgent_24h'
  | 'upcoming'
  | 'overdue';

export interface DeadlineReminder {
  activity: Activity;
  deadlineIso: string;
  dueDateDisplay: string;
  msRemaining: number;
  hoursRemaining: number;
  daysRemaining: number;
  isWithinReminderWindow: boolean;
  isTwoToThreeDaysBefore: boolean;
  urgency: DeadlineUrgency;
  shortLabel: string;
  reminderTitle: string;
  reminderMessage: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Parses a time string ("05:00", "17:30", "11:59 PM") and optional AM/PM period
 * into 24-hour { hours, minutes } and normalized 12-hour display string ("05:00 PM").
 */
export function parseTimeInput(
  rawTime: string,
  periodOverride?: 'AM' | 'PM'
): {
  hours24: number;
  minutes: number;
  displayTime12h: string;
  period: 'AM' | 'PM';
} | null {
  const trimmed = (rawTime || '').trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM|am|pm))?$/);
  if (!match) {
    return null;
  }

  const rawHours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const inlinePeriod = match[3]
    ? (match[3].toUpperCase() as 'AM' | 'PM')
    : undefined;

  if (isNaN(rawHours) || isNaN(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  let hours24: number;
  let resolvedPeriod: 'AM' | 'PM';

  if (inlinePeriod) {
    if (rawHours < 1 || rawHours > 12) {
      return null;
    }
    resolvedPeriod = inlinePeriod;
    if (resolvedPeriod === 'AM') {
      hours24 = rawHours === 12 ? 0 : rawHours;
    } else {
      hours24 = rawHours === 12 ? 12 : rawHours + 12;
    }
  } else if (periodOverride && rawHours >= 1 && rawHours <= 12) {
    resolvedPeriod = periodOverride;
    if (resolvedPeriod === 'AM') {
      hours24 = rawHours === 12 ? 0 : rawHours;
    } else {
      hours24 = rawHours === 12 ? 12 : rawHours + 12;
    }
  } else if (rawHours >= 0 && rawHours <= 23) {
    hours24 = rawHours;
    resolvedPeriod = hours24 >= 12 ? 'PM' : 'AM';
  } else {
    return null;
  }

  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const displayTime12h = `${String(hours12).padStart(2, '0')}:${String(
    minutes
  ).padStart(2, '0')} ${resolvedPeriod}`;

  return {
    hours24,
    minutes,
    displayTime12h,
    period: resolvedPeriod,
  };
}

/**
 * Validates and formats an ISO date string (YYYY-MM-DD) + time input into a
 * display deadline string (e.g. "19 Nov 2026, 05:00 PM") and exact Date object.
 */
export function validateAndFormatDeadline(
  isoDate: string,
  timeText: string,
  period: 'AM' | 'PM',
  now: Date = new Date()
): {
  formattedDueDate: string;
  deadlineDate: Date | null;
  dateError: string | null;
  timeError: string | null;
} {
  const cleanedDate = (isoDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanedDate)) {
    return {
      formattedDueDate: '',
      deadlineDate: null,
      dateError: 'Enter date in YYYY-MM-DD format (e.g., 2026-11-15)',
      timeError: null,
    };
  }

  const [y, m, d] = cleanedDate.split('-').map(Number);
  const calendarDay = new Date(y, m - 1, d);
  if (
    isNaN(calendarDay.getTime()) ||
    calendarDay.getFullYear() !== y ||
    calendarDay.getMonth() !== m - 1 ||
    calendarDay.getDate() !== d
  ) {
    return {
      formattedDueDate: '',
      deadlineDate: null,
      dateError: 'Invalid calendar date',
      timeError: null,
    };
  }

  const todayMidnight = new Date(now);
  todayMidnight.setHours(0, 0, 0, 0);
  if (calendarDay < todayMidnight) {
    return {
      formattedDueDate: '',
      deadlineDate: null,
      dateError: 'Deadline date cannot be in the past',
      timeError: null,
    };
  }

  const parsedTime = parseTimeInput(timeText, period);
  if (!parsedTime) {
    return {
      formattedDueDate: '',
      deadlineDate: null,
      dateError: null,
      timeError: 'Enter a valid time in HH:MM format (e.g., 05:00 or 11:59)',
    };
  }

  const deadlineDate = new Date(
    y,
    m - 1,
    d,
    parsedTime.hours24,
    parsedTime.minutes,
    0,
    0
  );

  if (deadlineDate.getTime() <= now.getTime()) {
    return {
      formattedDueDate: '',
      deadlineDate: null,
      dateError: null,
      timeError: 'Deadline time must be in the future',
    };
  }

  const dayStr = String(d).padStart(2, '0');
  const monthStr = SHORT_MONTH_NAMES[m - 1];
  const formattedDueDate = `${dayStr} ${monthStr} ${y}, ${parsedTime.displayTime12h}`;

  return {
    formattedDueDate,
    deadlineDate,
    dateError: null,
    timeError: null,
  };
}

/**
 * Deterministically parses an activity `dueDate` string into a local Date object.
 * Supports:
 *  - "19 Nov 2026, 05:00 PM" / "19 Nov 2026 at 05:00 PM" / "19 Nov 2026 17:00"
 *  - "19 Nov 2026" (defaults to 23:59:59 on that date)
 *  - "2026-11-19, 05:00 PM" / "2026-11-19 17:00" / "2026-11-19"
 */
export function parseActivityDeadline(dueDateStr?: string | null): Date | null {
  if (!dueDateStr || typeof dueDateStr !== 'string') {
    return null;
  }
  const raw = dueDateStr.trim();
  if (!raw) return null;

  // Pattern 1: "DD MMM YYYY" with optional ", HH:MM AM/PM" or " at HH:MM AM/PM"
  const dmyMatch = raw.match(
    /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:(?:\s*,\s*|\s+at\s+|\s+)(\d{1,2}:\d{2}(?:\s*[APMapm]{2})?))?$/
  );
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const monthName = dmyMatch[2].toLowerCase();
    const year = parseInt(dmyMatch[3], 10);
    const timePart = dmyMatch[4];
    const monthIdx = MONTH_MAP[monthName];

    if (monthIdx !== undefined) {
      let hours = 23;
      let minutes = 59;
      let seconds = 59;
      if (timePart) {
        const parsedTime = parseTimeInput(timePart);
        if (!parsedTime) return null;
        hours = parsedTime.hours24;
        minutes = parsedTime.minutes;
        seconds = 0;
      }
      const d = new Date(year, monthIdx, day, hours, minutes, seconds, 0);
      if (
        d.getFullYear() === year &&
        d.getMonth() === monthIdx &&
        d.getDate() === day
      ) {
        return d;
      }
    }
  }

  // Pattern 2: "YYYY-MM-DD" with optional ", HH:MM AM/PM" or " HH:MM"
  const isoMatch = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:(?:\s*,\s*|\s+at\s+|\s+|T)(\d{1,2}:\d{2}(?:\s*[APMapm]{2})?))?$/
  );
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const monthIdx = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const timePart = isoMatch[4];

    let hours = 23;
    let minutes = 59;
    let seconds = 59;
    if (timePart) {
      const parsedTime = parseTimeInput(timePart);
      if (!parsedTime) return null;
      hours = parsedTime.hours24;
      minutes = parsedTime.minutes;
      seconds = 0;
    }
    const d = new Date(year, monthIdx, day, hours, minutes, seconds, 0);
    if (
      d.getFullYear() === year &&
      d.getMonth() === monthIdx &&
      d.getDate() === day
    ) {
      return d;
    }
  }

  // Fallback to native Date parser if full ISO string
  const fallback = new Date(raw);
  if (!isNaN(fallback.getTime())) {
    return fallback;
  }

  return null;
}

/**
 * Evaluates whether a student activity is within the 2-3 day pre-deadline reminder window
 * (<= 3 days / 72 hours before the exact deadline) and returns structured notification metadata.
 */
export function evaluateDeadlineReminder(
  activity: Activity,
  now: Date = new Date()
): DeadlineReminder | null {
  if (
    !activity ||
    activity.isCompletedByStudent ||
    activity.status === 'Closed' ||
    activity.status === 'Completed'
  ) {
    return null;
  }

  const deadlineDate = parseActivityDeadline(activity.dueDate);
  if (!deadlineDate) {
    return null;
  }

  const msRemaining = deadlineDate.getTime() - now.getTime();
  const hoursRemaining = msRemaining / (1000 * 60 * 60);
  const daysRemaining = msRemaining / (1000 * 60 * 60 * 24);

  // Trigger reminder notification when the deadline is within 3 days (72 hours)
  // — specifically covering the 2-3 days before deadline window right up to due time.
  const isWithinReminderWindow = msRemaining > 0 && daysRemaining <= 3;
  const isTwoToThreeDaysBefore =
    msRemaining > 0 && daysRemaining > 1 && daysRemaining <= 3;

  let urgency: DeadlineUrgency;
  let shortLabel: string;
  let reminderTitle: string;
  let reminderMessage: string;

  if (msRemaining <= 0) {
    urgency = 'overdue';
    shortLabel = 'Past Due';
    reminderTitle = `Deadline Passed: ${activity.title}`;
    reminderMessage = `The submission deadline (${activity.dueDate}) for ${activity.title} has passed.`;
  } else if (hoursRemaining <= 24) {
    urgency = 'urgent_24h';
    const wholeHours = Math.max(1, Math.ceil(hoursRemaining));
    shortLabel =
      wholeHours < 24
        ? `Due in ${wholeHours}h`
        : 'Due within 24h';
    reminderTitle = `Urgent Deadline Reminder: ${activity.title}`;
    reminderMessage = `Only ${wholeHours} hour${
      wholeHours === 1 ? '' : 's'
    } remaining! Complete your ${activity.title} assessment before ${
      activity.dueDate
    }.`;
  } else if (daysRemaining <= 3) {
    urgency = 'reminder_2_3_days';
    const wholeDays = Math.ceil(daysRemaining);
    shortLabel = `Due in ${wholeDays} days`;
    reminderTitle = `Upcoming Deadline (${wholeDays} Days Left): ${activity.title}`;
    reminderMessage = `System Reminder: Your ${activity.title} assessment is due in ${wholeDays} days (${activity.dueDate}). Please complete your exercise submission before the deadline.`;
  } else {
    urgency = 'upcoming';
    const wholeDays = Math.ceil(daysRemaining);
    shortLabel = `Due in ${wholeDays} days`;
    reminderTitle = `Upcoming Activity: ${activity.title}`;
    reminderMessage = `Your ${activity.title} assessment is due on ${activity.dueDate}.`;
  }

  return {
    activity,
    deadlineIso: deadlineDate.toISOString(),
    dueDateDisplay: activity.dueDate,
    msRemaining,
    hoursRemaining,
    daysRemaining,
    isWithinReminderWindow,
    isTwoToThreeDaysBefore,
    urgency,
    shortLabel,
    reminderTitle,
    reminderMessage,
  };
}

/**
 * Returns all active deadline reminders for a student's pending activities
 * that are within the 2-3 days (<= 72 hours) pre-deadline notification window,
 * sorted by soonest deadline first.
 */
export function getStudentDeadlineReminders(
  activities: Activity[],
  now: Date = new Date()
): DeadlineReminder[] {
  return (activities || [])
    .map((act) => evaluateDeadlineReminder(act, now))
    .filter(
      (rem): rem is DeadlineReminder =>
        rem !== null && rem.isWithinReminderWindow
    )
    .sort((a, b) => a.msRemaining - b.msRemaining);
}
