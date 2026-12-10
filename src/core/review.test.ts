import { describe, expect, it } from 'vitest';
import { addItem, addItemBlock, completeTask, duplicateItem, emptyData, setArchived, setPaused, setTaskSchedule, setTaskTimes, taskTimes } from './ops';
import { countStatus } from './schedule';
import { listFromTemplate, TEMPLATES, uid } from './templates';
import type { CountSchedule, RepeatBlock, Schedule } from './types';

const day = (n: number, h = 9) => new Date(2026, 11, n, h, 0);

function setup(schedule: Schedule, times?: string[]) {
  const d = emptyData();
  const list = listFromTemplate(TEMPLATES[0], 0);
  d.lists.push(list);
  const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, day(10));
  const b: RepeatBlock = { id: uid(), type: 'repeat', label: 'Mist', schedule, times, time: times?.[0] };
  addItemBlock(d, item.id, b, day(10));
  return { d, list, item, b };
}

describe('several times a day, edge cases', () => {
  it('can go back to once a day when the block itself has several times', () => {
    const { d, item, b } = setup({ mode: 'fixed', freq: 'daily' }, ['08:00', '20:00']);
    setTaskTimes(d, item.id, b.id, ['10:00']);
    expect(taskTimes(d, b, item.tasks[b.id])).toEqual(['10:00']);
    // One tap now finishes the day.
    completeTask(d, item.id, b.id, 'done', day(10));
    expect(item.tasks[b.id].nextDue).toBe('2026-12-11');
  });

  it("a time missed yesterday doesn't use up today", () => {
    const { d, item, b } = setup({ mode: 'fixed', freq: 'daily' }, ['08:00', '20:00']);
    completeTask(d, item.id, b.id, 'done', day(10, 8)); // morning done, evening missed
    completeTask(d, item.id, b.id, 'done', day(11, 8)); // next morning
    expect(item.tasks[b.id].nextDue).toBe('2026-12-11');
    expect(item.tasks[b.id].doneSlots).toBe(1);
    completeTask(d, item.id, b.id, 'done', day(11, 20));
    expect(item.tasks[b.id].nextDue).toBe('2026-12-12');
  });

  it('a copy keeps the several times', () => {
    const { d, item, b } = setup({ mode: 'fixed', freq: 'daily' });
    setTaskTimes(d, item.id, b.id, ['07:00', '19:00']);
    const copy = duplicateItem(d, item.id, day(10))!;
    expect(taskTimes(d, b, copy.tasks[b.id])).toEqual(['07:00', '19:00']);
  });

  it('coming back from archive or pause starts the day with nothing ticked', () => {
    const { d, item, b } = setup({ mode: 'fixed', freq: 'daily' }, ['08:00', '20:00']);
    completeTask(d, item.id, b.id, 'done', day(10, 8));
    setArchived(d, item.id, true, day(10));
    setArchived(d, item.id, false, day(14));
    expect(item.tasks[b.id].doneSlots).toBeFalsy();
    completeTask(d, item.id, b.id, 'done', day(14, 8));
    setPaused(d, item.id, b.id, true, day(14));
    setPaused(d, item.id, b.id, false, day(16));
    expect(item.tasks[b.id].doneSlots).toBeFalsy();
  });
});

describe('changing the schedule', () => {
  it("doesn't make a task due again on a day it was already done", () => {
    const { d, item, b } = setup({ mode: 'fixed', freq: 'daily' });
    completeTask(d, item.id, b.id, 'done', day(10));
    setTaskSchedule(d, item.id, b.id, { mode: 'fixed', freq: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6] }, day(10, 10));
    expect(item.tasks[b.id].nextDue).toBe('2026-12-11');
  });
});

describe('usage tasks on one item', () => {
  it('a reading given when one is done updates the others with the same unit', () => {
    const { d, item } = setup({ mode: 'fixed', freq: 'daily' });
    const oil: RepeatBlock = { id: uid(), type: 'repeat', label: 'Oil', schedule: { mode: 'count', every: 10000, unit: 'km' } };
    const tyres: RepeatBlock = { id: uid(), type: 'repeat', label: 'Tyres', schedule: { mode: 'count', every: 10000, unit: 'km' } };
    addItemBlock(d, item.id, oil, day(1), { reading: 50000 });
    addItemBlock(d, item.id, tyres, day(1), { reading: 50000 });
    completeTask(d, item.id, oil.id, 'done', day(10), { reading: 53000 });
    expect(countStatus(tyres.schedule as CountSchedule, item.tasks[tyres.id])).toEqual({ used: 3000, left: 7000 });
    expect(countStatus(oil.schedule as CountSchedule, item.tasks[oil.id])).toEqual({ used: 0, left: 10000 });
  });
});

describe('done on an earlier day', () => {
  it('logs it on that day and counts the next one from it', () => {
    const { d, item, b } = setup({ mode: 'after', every: 1, unit: 'week' });
    const c = completeTask(d, item.id, b.id, 'done', new Date('2026-12-08T12:00:00'));
    expect(item.tasks[b.id].nextDue).toBe('2026-12-15');
    expect(c.at.slice(0, 10)).toBe('2026-12-08');
  });
});
