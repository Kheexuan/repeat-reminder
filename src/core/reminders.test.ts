import { describe, expect, it } from 'vitest';
import { at } from './dates';
import { applyQuiet, buildReminderPlan, taskReminderTimes, type PlanTask } from './reminders';

const now = at('2026-12-10', '08:00');
const basil: PlanTask = { key: 'basil', title: 'Water Basil', nextDue: '2026-12-09', time: '09:00' };
const monstera: PlanTask = { key: 'monstera', title: 'Water Monstera', nextDue: '2026-12-10', time: '09:00' };

describe('taskReminderTimes', () => {
  it('reminds on the due day, then nags daily for a week, then weekly', () => {
    const t = taskReminderTimes({ ...monstera, nextDue: '2026-12-12' }, { now, horizonDays: 30 });
    expect(t[0]).toBe(at('2026-12-12', '09:00'));
    expect(t[1]).toBe(at('2026-12-13', '09:00'));
    expect(t[6]).toBe(at('2026-12-18', '09:00'));
    expect(t[7]).toBe(at('2026-12-19', '09:00'));
    expect(t[8]).toBe(at('2026-12-26', '09:00'));
  });
  it('skips past times but keeps nagging overdue tasks', () => {
    const t = taskReminderTimes(basil, { now, horizonDays: 2 });
    expect(t[0]).toBe(at('2026-12-10', '09:00'));
  });
  it('snooze reminds at the snooze time, then resumes the next day', () => {
    const snoozedUntil = at('2026-12-10', '15:00');
    const t = taskReminderTimes({ ...basil, snoozedUntil }, { now, horizonDays: 3 });
    expect(t[0]).toBe(snoozedUntil);
    expect(t[1]).toBe(at('2026-12-11', '09:00'));
  });
  it('covers 60 days by default', () => {
    const t = taskReminderTimes({ ...monstera, nextDue: '2026-12-11' }, { now });
    expect(t[t.length - 1]).toBeLessThanOrEqual(now + 60 * 86400000);
    expect(t.length).toBeGreaterThan(10);
  });
});

describe('applyQuiet', () => {
  it('moves reminders out of an overnight quiet window', () => {
    expect(applyQuiet(at('2026-12-10', '23:00'), '22:00', '07:00')).toBe(at('2026-12-11', '07:00'));
    expect(applyQuiet(at('2026-12-10', '06:00'), '22:00', '07:00')).toBe(at('2026-12-10', '07:00'));
    expect(applyQuiet(at('2026-12-10', '09:00'), '22:00', '07:00')).toBe(at('2026-12-10', '09:00'));
  });
  it('handles a same-day window', () => {
    expect(applyQuiet(at('2026-12-10', '13:30'), '13:00', '14:00')).toBe(at('2026-12-10', '14:00'));
  });
});

describe('buildReminderPlan', () => {
  it('groups tasks due at the same moment, most overdue first', () => {
    const plan = buildReminderPlan([monstera, basil], { now, horizonDays: 1 });
    expect(plan[0]).toMatchObject({ at: at('2026-12-10', '09:00'), title: '2 things to do', body: 'Water Basil, Water Monstera' });
  });
  it('single reminders say when they were due', () => {
    const plan = buildReminderPlan([basil], { now, horizonDays: 1 });
    expect(plan[0]).toMatchObject({ title: 'Water Basil', body: '1 day late' });
    const plan2 = buildReminderPlan([monstera], { now, horizonDays: 1 });
    expect(plan2[0].body).toBe('Due today');
  });
  it('is sorted by time', () => {
    const plan = buildReminderPlan([basil, { ...monstera, time: '07:30', nextDue: '2026-12-11' }], { now, horizonDays: 5 });
    for (let i = 1; i < plan.length; i++) expect(plan[i].at).toBeGreaterThan(plan[i - 1].at);
  });
});
