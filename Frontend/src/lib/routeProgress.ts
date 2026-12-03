import { Task, DailyPlanItem } from '../types';

export type StopState = 'done' | 'missed' | 'now' | 'up_next' | 'upcoming' | 'removed' | 'break';

/**
 * Parses time strings such as "09:00", "9:00", "14:30" into total minutes from start of day.
 * Returns null if invalid.
 */
export function parseTimeToMinutes(timeStr?: string): number | null {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Formats a 24-hour time string ("09:00" or "18:00") into a 12-hour string ("9:00 AM" or "6:00 PM").
 */
export function formatTime12h(timeStr?: string): string {
  if (!timeStr) return '';
  const totalMins = parseTimeToMinutes(timeStr);
  if (totalMins === null) return timeStr;
  const hours24 = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minsStr = String(mins).padStart(2, '0');
  return `${hours12}:${minsStr} ${period}`;
}

/**
 * Formats a Date object or timestamp into 12-hour format "H:MM AM/PM".
 */
export function formatDateTime12h(date: Date): string {
  const hours24 = date.getHours();
  const mins = date.getMinutes();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minsStr = String(mins).padStart(2, '0');
  return `${hours12}:${minsStr} ${period}`;
}

/**
 * Returns the current local time rounded UP to the next 15 minutes as "HH:MM".
 * For example: 09:02 -> 09:15, 09:15 -> 09:15, 09:16 -> 09:30, 23:50 -> 00:00 (next day, capped/wrapped).
 */
export function getRoundedUpStartTime(now: Date = new Date()): { time: string; totalMinutes: number } {
  const h = now.getHours();
  const m = now.getMinutes();
  const totalMinutes = h * 60 + m;
  const remainder = totalMinutes % 15;
  const roundedMinutes = remainder === 0 ? totalMinutes : totalMinutes + (15 - remainder);

  if (roundedMinutes >= 24 * 60) {
    return { time: '23:45', totalMinutes: 23 * 60 + 45 };
  }

  const roundedH = Math.floor(roundedMinutes / 60);
  const roundedM = roundedMinutes % 60;
  const timeStr = `${String(roundedH).padStart(2, '0')}:${String(roundedM).padStart(2, '0')}`;
  return { time: timeStr, totalMinutes: roundedMinutes };
}

/**
 * Formats a date into "Sat, 28 Nov".
 */
export function formatDateShort(dateOrIso?: string | Date): string {
  let date: Date;
  if (!dateOrIso) {
    date = new Date();
  } else if (typeof dateOrIso === 'string') {
    // If YYYY-MM-DD format, parse as local date components to avoid timezone shift
    const parts = dateOrIso.split('-');
    if (parts.length === 3) {
      date = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    } else {
      date = new Date(dateOrIso);
    }
  } else {
    date = dateOrIso;
  }

  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  const day = date.getDate();
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  return `${weekday}, ${day} ${month}`;
}

/**
 * Computes time remaining string until the plan's end time.
 * E.g., "Ends in 2h 10m", "Ends in 45m", "Plan window ended".
 */
export function computeTimeRemaining(endTimeStr: string, nowMinutes: number): string {
  const endMinutes = parseTimeToMinutes(endTimeStr);
  if (endMinutes === null) return 'Plan window ended';

  const diff = endMinutes - nowMinutes;
  if (diff <= 0) return 'Plan window ended';

  const hours = Math.floor(diff / 60);
  const mins = diff % 60;

  if (hours > 0 && mins > 0) {
    return `Ends in ${hours}h ${mins}m`;
  }
  if (hours > 0) {
    return `Ends in ${hours}h`;
  }
  return `Ends in ${mins}m`;
}

/**
 * Returns plain-text explanation for each stop state per requirement:
 * - Done: "Completed"
 * - Missed: "Slot ended at 10:00 AM and the task isn't completed"
 * - Now: "In progress window until 11:00 AM"
 * - Up next: "Starts at 2:00 PM"
 * - Upcoming: "Scheduled for 2:00 PM"
 * - Removed: "Task was deleted from task list"
 * - Break: "Rest & recharge"
 */
export function getStopStateExplanation(state: StopState, slot: DailyPlanItem): string {
  const start12h = formatTime12h(slot.start);
  const end12h = formatTime12h(slot.end);

  switch (state) {
    case 'done':
      return 'Completed';
    case 'missed':
      return `Slot ended at ${end12h} and the task isn't completed`;
    case 'now':
      return `In progress window until ${end12h}`;
    case 'up_next':
      return `Starts at ${start12h}`;
    case 'upcoming':
      return `Starts at ${start12h}`;
    case 'removed':
      return 'Task was deleted from task list';
    case 'break':
      return 'Rest & recharge break';
    default:
      return '';
  }
}

/**
 * Pure function to compute the state of a single slot stop.
 *
 * Rules:
 * - Breaks: slot without a task or explicitly a break.
 * - Removed: task no longer exists in tasks list.
 * - Done: the task is completed (status === 'completed'). Always Done even if after slot end time.
 * - Missed: slot end time is before now and task is not completed.
 * - Now: current time is between slot start and end and task is not completed.
 * - Up next: slot start time is >= now, task not completed, and it is the very first upcoming slot.
 * - Upcoming: slot has not started yet (after the first upcoming slot).
 */
export function computeStopState(
  task: Task | undefined,
  slot: DailyPlanItem,
  nowMinutes: number,
  isFirstUpcomingCandidate: boolean = false
): StopState {
  const isBreakSlot =
    slot.taskId === undefined ||
    slot.taskId === null ||
    slot.taskId === 0 ||
    String(slot.taskId).trim() === '' ||
    String(slot.taskId).toLowerCase() === 'break';

  if (isBreakSlot) {
    return 'break';
  }

  if (!task) {
    return 'removed';
  }

  // Done: task completed. If task was completed, NEVER show it as Missed.
  if (task.status === 'completed') {
    return 'done';
  }

  const startMin = parseTimeToMinutes(slot.start);
  const endMin = parseTimeToMinutes(slot.end);

  if (startMin === null || endMin === null) {
    return isFirstUpcomingCandidate ? 'up_next' : 'upcoming';
  }

  // Missed: slot end time is before now and task is not completed
  if (endMin <= nowMinutes) {
    return 'missed';
  }

  // Now: current time is between slot start and end and task is not completed
  if (nowMinutes >= startMin && nowMinutes < endMin) {
    return 'now';
  }

  // Slot has not started
  if (isFirstUpcomingCandidate) {
    return 'up_next';
  }

  return 'upcoming';
}
