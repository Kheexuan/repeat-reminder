import { describe, expect, it } from 'vitest';
import { addToDay, diffDays } from './dates';
import { condition, describeSchedule, dueLabel, fixedOnOrAfter, initialTask, nextAfterDone, onceActDay } from './schedule';
import type { Schedule } from './types';

describe('dates', () => {
  it('adds months clamping to month end', () => {
    expect(addToDay('2026-01-31', 1, 'month')).toBe('2026-02-28');
    expect(addToDay('2028-01-31', 1, 'month')).toBe('2028-02-29');
    expect(addToDay('2026-12-15', 1, 'month')).toBe('2027-01-15');
    expect(addToDay('2026-03-10', -3, 'month')).toBe('2025-12-10');
  });
  it('counts days across DST', () => {
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2);
    expect(diffDays('2026-12-10', '2026-12-08')).toBe(-2);
  });
});

describe('fixed schedules', () => {
  it('weekly picks the next listed weekday', () => {
    // 2026-12-10 is a Thursday
    expect(fixedOnOrAfter({ mode: 'fixed', freq: 'weekly', weekdays: [1] }, '2026-12-10')).toBe('2026-12-14');
    expect(fixedOnOrAfter({ mode: 'fixed', freq: 'weekly', weekdays: [4] }, '2026-12-10')).toBe('2026-12-10');
  });
  it('monthly clamps the day and rolls over', () => {
    expect(fixedOnOrAfter({ mode: 'fixed', freq: 'monthly', day: 31 }, '2027-02-10')).toBe('2027-02-28');
    expect(fixedOnOrAfter({ mode: 'fixed', freq: 'monthly', day: 1 }, '2026-12-10')).toBe('2027-01-01');
  });
  it('yearly', () => {
    expect(fixedOnOrAfter({ mode: 'fixed', freq: 'yearly', month: 2, day: 3 }, '2026-12-10')).toBe('2027-03-03');
  });
});

describe('task lifecycle', () => {
  const water: Schedule = { mode: 'after', every: 7, unit: 'day' };
  it('new after-done task counts from last done', () => {
    expect(initialTask(water, '2026-12-10')).toEqual({ nextDue: '2026-12-17', periodStart: '2026-12-10' });
    expect(initialTask(water, '2026-12-10', '2026-12-05').nextDue).toBe('2026-12-12');
    expect(initialTask(water, '2026-12-10', null).nextDue).toBe('2026-12-10');
  });
  it('after-done recalculates from the day it was done', () => {
    expect(nextAfterDone(water, { nextDue: '2026-12-01', periodStart: '2026-11-24' }, '2026-12-10')).toBe('2026-12-17');
  });
  it('fixed collapses missed occurrences and covers early completion', () => {
    const monthly: Schedule = { mode: 'fixed', freq: 'monthly', day: 1 };
    // Missed Oct, Nov, Dec — done on 10 Dec: next is 1 Jan.
    expect(nextAfterDone(monthly, { nextDue: '2026-10-01', periodStart: '2026-09-01' }, '2026-12-10')).toBe('2027-01-01');
    // Done early on 30 Dec for the 1 Jan occurrence: next is 1 Feb.
    expect(nextAfterDone(monthly, { nextDue: '2027-01-01', periodStart: '2026-12-01' }, '2026-12-30')).toBe('2027-02-01');
    const daily: Schedule = { mode: 'fixed', freq: 'daily' };
    expect(nextAfterDone(daily, { nextDue: '2026-12-10', periodStart: '2026-12-09' }, '2026-12-10')).toBe('2026-12-11');
  });
  it('one-off acts a warning period before the date, and finishes when done', () => {
    const passport: Schedule = { mode: 'once', date: '2027-06-01', warn: 3, warnUnit: 'month' };
    expect(onceActDay(passport)).toBe('2027-03-01');
    expect(initialTask(passport, '2026-12-10').nextDue).toBe('2027-03-01');
    expect(nextAfterDone(passport, { nextDue: '2027-03-01', periodStart: '2026-12-10' }, '2027-03-02')).toBeNull();
    expect(initialTask({ mode: 'once', warn: 1, warnUnit: 'month' }, '2026-12-10').nextDue).toBeNull();
  });
});

describe('condition bar and labels', () => {
  it('fills from 0 to 1 and beyond when late', () => {
    const t = { nextDue: '2026-12-17', periodStart: '2026-12-10' };
    expect(condition(t, '2026-12-10')).toBe(0);
    expect(condition(t, '2026-12-17')).toBe(1);
    expect(condition(t, '2026-12-18')!).toBeGreaterThan(1);
    expect(condition({ nextDue: null, periodStart: '2026-12-10' }, '2026-12-10')).toBeNull();
  });
  it('labels', () => {
    expect(dueLabel('2026-12-10', '2026-12-10')).toBe('Today');
    expect(dueLabel('2026-12-11', '2026-12-10')).toBe('Tomorrow');
    expect(dueLabel('2026-12-09', '2026-12-10')).toBe('1 day late');
    expect(dueLabel('2026-12-15', '2026-12-10')).toBe('In 5 days');
    expect(dueLabel('2027-04-10', '2026-12-10')).toBe('In 4 months');
  });
  it('describes schedules', () => {
    expect(describeSchedule({ mode: 'after', every: 1, unit: 'month' })).toBe('Every month');
    expect(describeSchedule({ mode: 'after', every: 7, unit: 'day' })).toBe('Every week');
    expect(describeSchedule({ mode: 'after', every: 14, unit: 'day' })).toBe('Every 2 weeks');
    expect(describeSchedule({ mode: 'after', every: 10, unit: 'day' })).toBe('Every 10 days');
    expect(describeSchedule({ mode: 'fixed', freq: 'weekly', weekdays: [1, 4] })).toBe('Every Mon, Thu');
    expect(describeSchedule({ mode: 'fixed', freq: 'weekly', weekdays: [0, 3] })).toBe('Every Wed, Sun');
    expect(describeSchedule({ mode: 'fixed', freq: 'weekly', weekdays: [0, 6] })).toBe('Every weekend');
    expect(describeSchedule({ mode: 'fixed', freq: 'weekly', weekdays: [5, 1, 2, 3, 4] })).toBe('Every weekday (Mon–Fri)');
    expect(describeSchedule({ mode: 'fixed', freq: 'monthly', day: 22 })).toBe('Monthly on the 22nd');
  });
});
