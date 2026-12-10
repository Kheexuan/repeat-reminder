import { addToDay, at, diffDays, minutesOf, toDay, type Day } from './dates';
import { dueLabel } from './schedule';

export interface PlanTask {
  key: string; // itemId:blockId
  title: string; // "Water Basil"
  nextDue: Day;
  time: string; // 'HH:MM'
  /** Several times on the due day; `time` is the first. */
  times?: string[];
  /** How many of the due day's times are done. */
  doneSlots?: number;
  snoozedUntil?: number;
}

export interface PlanOptions {
  now: number;
  horizonDays?: number; // default 60
  quietStart?: string | null;
  quietEnd?: string | null;
  /** Daily nags while overdue for this many days, then weekly. */
  dailyNagDays?: number;
}

export interface Reminder {
  at: number; // epoch ms
  title: string;
  body: string;
  tag: string;
  /** Number for the app icon badge: everything due or late on that day. */
  badge: number;
}

function inQuiet(mins: number, qs: number, qe: number): boolean {
  if (qs === qe) return false;
  return qs < qe ? mins >= qs && mins < qe : mins >= qs || mins < qe;
}

/** Moves a timestamp out of quiet hours, to the end of the quiet window. */
export function applyQuiet(ts: number, quietStart?: string | null, quietEnd?: string | null): number {
  if (!quietStart || !quietEnd) return ts;
  const d = new Date(ts);
  const mins = d.getHours() * 60 + d.getMinutes();
  const qs = minutesOf(quietStart), qe = minutesOf(quietEnd);
  if (!inQuiet(mins, qs, qe)) return ts;
  let day = toDay(d);
  // Overnight window and we're before midnight: the window ends tomorrow.
  if (qs > qe && mins >= qs) day = addToDay(day, 1, 'day');
  return at(day, quietEnd);
}

/** Times (epoch ms) this one task should remind, from now until the horizon, assuming it's never done. */
export function taskReminderTimes(t: PlanTask, o: PlanOptions): number[] {
  const horizon = o.now + (o.horizonDays ?? 60) * 86400000;
  const dailyNag = o.dailyNagDays ?? 7;
  const out: number[] = [];
  let startDay = t.nextDue;
  if (t.snoozedUntil && t.snoozedUntil > o.now) {
    out.push(t.snoozedUntil);
    // Back to the normal rhythm the day after the snooze ends.
    const sDay = addToDay(toDay(new Date(t.snoozedUntil)), 1, 'day');
    if (sDay > startDay) startDay = sDay;
  }
  const slots = t.times?.length ? t.times : [t.time];
  for (let day = startDay; ; ) {
    // On the due day: each time not done yet. Once overdue: once a day, at the first time.
    const todays = day === t.nextDue ? slots.slice(t.doneSlots ?? 0) : [slots[0]];
    if (at(day, slots[0]) > horizon) break;
    for (const tm of todays) {
      const ts = at(day, tm);
      if (ts > o.now && ts <= horizon) out.push(ts);
    }
    const late = diffDays(t.nextDue, day);
    day = addToDay(day, late < dailyNag ? 1 : 7, 'day');
  }
  return out;
}

/** Every reminder for the next `horizonDays`, with tasks at the same moment grouped into one notification. */
export function buildReminderPlan(tasks: PlanTask[], o: PlanOptions): Reminder[] {
  const groups = new Map<number, PlanTask[]>();
  for (const t of tasks) {
    for (const raw of taskReminderTimes(t, o)) {
      const ts = applyQuiet(raw, o.quietStart, o.quietEnd);
      if (ts <= o.now) continue;
      const g = groups.get(ts) ?? [];
      if (!g.some((x) => x.key === t.key)) g.push(t);
      groups.set(ts, g);
    }
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ts, g]) => {
      const day = toDay(new Date(ts));
      const badge = tasks.filter((t) => t.nextDue <= day).length;
      // Most overdue first.
      g.sort((a, b) => (a.nextDue < b.nextDue ? -1 : a.nextDue > b.nextDue ? 1 : a.title.localeCompare(b.title)));
      if (g.length === 1) {
        const lbl = dueLabel(g[0].nextDue, day);
        return { at: ts, title: g[0].title, body: lbl === 'Today' ? 'Due today' : lbl, tag: `r-${ts}`, badge };
      }
      const names = g.map((x) => x.title);
      const body = names.length <= 4 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
      return { at: ts, title: `${g.length} things to do`, body, tag: `r-${ts}`, badge };
    });
}
