import { addToDay, daysInMonth, diffDays, formatDay, maxDay, ordinal, parseDay, toDay, MONTH_NAMES, WEEKDAY_SHORT, type Day, type Unit } from './dates';
import type { CountSchedule, FixedSchedule, Reading, RepeatBlock, Schedule, TaskState } from './types';

export function effectiveSchedule(block: RepeatBlock, task?: TaskState): Schedule {
  return task?.schedule ?? block.schedule;
}

/** First occurrence of a fixed schedule on or after `from`. */
export function fixedOnOrAfter(s: FixedSchedule, from: Day): Day {
  const d = parseDay(from);
  switch (s.freq) {
    case 'daily':
      return from;
    case 'weekly': {
      const days = s.weekdays.length ? s.weekdays : [d.getDay()];
      for (let i = 0; i < 7; i++) {
        const c = addToDay(from, i, 'day');
        if (days.includes(parseDay(c).getDay())) return c;
      }
      return from;
    }
    case 'monthly': {
      for (let i = 0; i < 2; i++) {
        const y = d.getFullYear(), m = d.getMonth() + i;
        const yy = y + Math.floor(m / 12), mm = m % 12;
        const c = toDay(new Date(yy, mm, Math.min(s.day, daysInMonth(yy, mm))));
        if (c >= from) return c;
      }
      return from;
    }
    case 'yearly': {
      for (let i = 0; i < 2; i++) {
        const y = d.getFullYear() + i;
        const c = toDay(new Date(y, s.month, Math.min(s.day, daysInMonth(y, s.month))));
        if (c >= from) return c;
      }
      return from;
    }
  }
}

/** The day you should act on a one-off: its date minus the warning period. */
export function onceActDay(s: { date?: Day; warn: number; warnUnit: Unit }): Day | null {
  if (!s.date) return null;
  return s.warn > 0 ? addToDay(s.date, -s.warn, s.warnUnit) : s.date;
}

/**
 * Sets up a fresh task.
 * - `lastDone` (a day) only matters for 'after' schedules; null = never done, so due today.
 * - `reading` is the current meter reading for 'count' schedules (treated as when it was last done).
 */
export function initialTask(schedule: Schedule, todayDay: Day, lastDone?: Day | null, reading?: number): TaskState {
  switch (schedule.mode) {
    case 'after': {
      if (lastDone === null) return { nextDue: todayDay, periodStart: todayDay };
      const start = lastDone ?? todayDay;
      return { nextDue: addToDay(start, schedule.every, schedule.unit), periodStart: start };
    }
    case 'fixed':
      return { nextDue: fixedOnOrAfter(schedule, todayDay), periodStart: todayDay };
    case 'once':
      return { nextDue: onceActDay(schedule), periodStart: todayDay };
    case 'count':
      if (reading === undefined || Number.isNaN(reading)) return { nextDue: null, periodStart: todayDay, readings: [] };
      return { nextDue: null, periodStart: todayDay, doneAt: reading, readings: [{ day: todayDay, value: reading }] };
  }
}

/**
 * Next due day after the task is done (or skipped) on `todayDay`.
 * - after: counted from today.
 * - fixed: the next occurrence after both today and the current due day, so missed
 *   occurrences collapse into one and doing it early covers the upcoming one.
 * - once: finished (null) until a new date is set.
 * - count: worked out by the caller from the reading (see predictCountDue).
 */
export function nextAfterDone(schedule: Schedule, task: TaskState, todayDay: Day): Day | null {
  switch (schedule.mode) {
    case 'after':
      return addToDay(todayDay, schedule.every, schedule.unit);
    case 'fixed': {
      const base = task.nextDue ? maxDay(todayDay, task.nextDue) : todayDay;
      return fixedOnOrAfter(schedule, addToDay(base, 1, 'day'));
    }
    case 'once':
    case 'count':
      return null;
  }
}

// ---------- Count mode (every N km) ----------

export function latestReading(task: TaskState): Reading | undefined {
  return task.readings?.[task.readings.length - 1];
}

/** Average units per day over the last ~6 months of readings; null until there are two readings on different days. */
export function usageRate(task: TaskState): number | null {
  const r = task.readings ?? [];
  if (r.length < 2) return null;
  const last = r[r.length - 1];
  const first = r.find((x) => diffDays(x.day, last.day) <= 183 && diffDays(x.day, last.day) > 0) ?? r[0];
  const days = diffDays(first.day, last.day);
  if (days <= 0 || last.value <= first.value) return null;
  return (last.value - first.value) / days;
}

/** Units used since last done, and how many are left (negative = over). */
export function countStatus(s: CountSchedule, task: TaskState): { used: number; left: number } | null {
  const last = latestReading(task);
  if (!last || task.doneAt === undefined) return null;
  const used = last.value - task.doneAt;
  return { used, left: s.every - used };
}

/** Predicted day the count is reached, from usage so far. Null when it can't be told yet. */
export function predictCountDue(s: CountSchedule, task: TaskState, todayDay: Day): Day | null {
  const st = countStatus(s, task);
  const last = latestReading(task);
  if (!st || !last) return null;
  if (st.left <= 0) return last.day < todayDay ? last.day : todayDay;
  const rate = usageRate(task);
  if (!rate) return null;
  const d = addToDay(last.day, Math.ceil(st.left / rate), 'day');
  return d < todayDay ? todayDay : d;
}

export function formatCount(n: number, unit: string): string {
  return `${Math.round(n).toLocaleString('en')} ${unit}`.trim();
}

export function countLabel(s: CountSchedule, task: TaskState): string {
  const st = countStatus(s, task);
  if (!st) return 'Log a reading to start';
  return st.left > 0 ? `${formatCount(st.left, s.unit)} to go` : `${formatCount(-st.left, s.unit)} over`;
}

/** 0 = just done, 1 = due, >1 = late. Null when nothing is scheduled. */
export function condition(task: TaskState, todayDay: Day, schedule?: Schedule): number | null {
  if (schedule?.mode === 'count') {
    const st = countStatus(schedule, task);
    return st ? Math.max(0, st.used / Math.max(schedule.every, 1)) : null;
  }
  if (!task.nextDue) return null;
  const total = diffDays(task.periodStart, task.nextDue);
  const elapsed = diffDays(task.periodStart, todayDay);
  if (todayDay > task.nextDue) return 1 + diffDays(task.nextDue, todayDay) / Math.max(total, 1);
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, elapsed / total));
}

export type DueState = 'late' | 'today' | 'soon' | 'later' | 'none';

export function dueState(nextDue: Day | null, todayDay: Day): DueState {
  if (!nextDue) return 'none';
  const d = diffDays(todayDay, nextDue);
  if (d < 0) return 'late';
  if (d === 0) return 'today';
  if (d <= 7) return 'soon';
  return 'later';
}

export function dueLabel(nextDue: Day | null, todayDay: Day): string {
  if (!nextDue) return 'Not scheduled';
  const d = diffDays(todayDay, nextDue);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return '1 day late';
  if (d < 0) {
    const late = -d;
    if (late < 14) return `${late} days late`;
    if (late < 60) return `${Math.round(late / 7)} weeks late`;
    return `${Math.round(late / 30)} months late`;
  }
  if (d < 14) return `In ${d} days`;
  if (d < 60) return `In ${Math.round(d / 7)} weeks`;
  if (d < 365 * 2) return `In ${Math.round(d / 30)} months`;
  return `In ${Math.round(d / 365)} years`;
}

const unitWord = (n: number, u: Unit) => (n === 1 ? `1 ${u}` : `${n} ${u}s`);

export function describeSchedule(s: Schedule, ref?: Day): string {
  switch (s.mode) {
    case 'after':
    {
      // 7 days reads as a week, 14 days as 2 weeks.
      const [n, u] = s.unit === 'day' && s.every % 7 === 0 ? [s.every / 7, 'week'] : [s.every, s.unit];
      return n === 1 ? `Every ${u}` : `Every ${n} ${u}s`;
    }
    case 'count':
      return `Every ${formatCount(s.every, s.unit)}`;
    case 'fixed':
      switch (s.freq) {
        case 'daily':
          return 'Every day';
        case 'weekly': {
          // Monday first, the way a week reads.
          const w = [...s.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
          if (w.length === 7) return 'Every day';
          if (w.join() === '1,2,3,4,5') return 'Every weekday (Mon–Fri)';
          if (w.join() === '6,0') return 'Every weekend';
          return `Every ${w.map((x) => WEEKDAY_SHORT[x]).join(', ') || 'week'}`;
        }
        case 'monthly':
          return `Monthly on the ${ordinal(s.day)}`;
        case 'yearly':
          return `Yearly on ${s.day} ${MONTH_NAMES[s.month].slice(0, 3)}`;
      }
      return '';
    case 'once': {
      const warn = s.warn > 0 ? ` · remind ${unitWord(s.warn, s.warnUnit)} before` : '';
      return s.date ? `By ${formatDay(s.date, ref)}${warn}` : `Set a date${warn}`;
    }
  }
}

/** Short schedule text for a chip, e.g. "Every 7 days". */
export function scheduleChip(s: Schedule, ref?: Day): string {
  if (s.mode === 'once') return s.date ? `By ${formatDay(s.date, ref)}` : 'No date';
  return describeSchedule(s, ref);
}

/** Days a task is expected to fall due between from and to (inclusive), assuming it's done on time. For the calendar. */
export function projectDays(schedule: Schedule, task: TaskState, from: Day, to: Day, max = 62): Day[] {
  const out: Day[] = [];
  if (!task.nextDue || task.paused) return out;
  if (schedule.mode === 'once' || schedule.mode === 'count') return task.nextDue >= from && task.nextDue <= to ? [task.nextDue] : out;
  let d: Day = task.nextDue;
  while (d <= to && out.length < max) {
    if (d >= from) out.push(d);
    const next: Day = schedule.mode === 'after' ? addToDay(d, schedule.every, schedule.unit) : fixedOnOrAfter(schedule, addToDay(d, 1, 'day'));
    if (next <= d) break;
    d = next;
  }
  return out;
}
