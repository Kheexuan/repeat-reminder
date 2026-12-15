import { describe, expect, it } from 'vitest';
import { addItem, allTasks, completeTask, emptyData, planTasks, setNextDue, setPaused, setTaskSchedule, snoozeTask, undoCompletion } from './ops';
import { listFromTemplate, TEMPLATES } from './templates';
import type { RepeatBlock } from './types';

const now = new Date(2026, 11, 10, 8, 0);

function setup() {
  const d = emptyData();
  const list = listFromTemplate(TEMPLATES[0], 0); // plants
  d.lists.push(list);
  const water = list.blocks.find((b) => b.type === 'repeat' && b.label === 'Water') as RepeatBlock;
  return { d, list, water };
}

describe('items and tasks', () => {
  it('quick-add fills tasks from the list defaults', () => {
    const { d, list, water } = setup();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    expect(item.tasks[water.id].nextDue).toBe('2026-12-17');
    expect(allTasks(d).map((t) => t.title)).toEqual(['Water Basil', 'Fertilize Basil']);
  });
  it('last done "never" makes it due today', () => {
    const { d, list, water } = setup();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, { lastDone: { [water.id]: null } }, now);
    expect(item.tasks[water.id].nextDue).toBe('2026-12-10');
  });
  it('done, then undo restores the task', () => {
    const { d, list, water } = setup();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, { lastDone: { [water.id]: '2026-12-01' } }, now);
    const before = structuredClone(item.tasks[water.id]);
    const c = completeTask(d, item.id, water.id, 'done', now);
    expect(item.tasks[water.id].nextDue).toBe('2026-12-17');
    expect(item.tasks[water.id].periodStart).toBe('2026-12-10');
    expect(undoCompletion(d, c.id)).toBe(true);
    expect(item.tasks[water.id]).toEqual(before);
    expect(d.completions).toHaveLength(0);
  });
  it('per-item schedule', () => {
    const { d, list, water } = setup();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    setTaskSchedule(d, item.id, water.id, { mode: 'after', every: 2, unit: 'day' }, now);
    expect(item.tasks[water.id].nextDue).toBe('2026-12-12');
  });
  it('keeps the next date you picked when you change how often', () => {
    const { d, list, water } = setup();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    setNextDue(d, item.id, water.id, '2026-12-20', now);
    setTaskSchedule(d, item.id, water.id, { mode: 'after', every: 2, unit: 'day' }, now);
    expect(item.tasks[water.id].nextDue).toBe('2026-12-20');
    setTaskSchedule(d, item.id, water.id, { mode: 'fixed', freq: 'weekly', weekdays: [1] }, now);
    expect(item.tasks[water.id].nextDue).toBe('2026-12-21');
    // Once done, the pattern takes over again.
    completeTask(d, item.id, water.id, 'done', now);
    expect(item.tasks[water.id].nextPinned).toBeUndefined();
  });
});

describe('one-off tasks', () => {
  it('uses the date given while adding, and finishes when done', () => {
    const d = emptyData();
    const car = listFromTemplate(TEMPLATES.find((t) => t.key === 'car')!, 0);
    d.lists.push(car);
    const ins = car.blocks.find((b) => b.type === 'repeat' && b.schedule.mode === 'once') as RepeatBlock;
    const item = addItem(d, car.id, { [car.titleBlockId]: 'Honda' }, { onceDates: { [ins.id]: '2027-03-15' } }, now);
    expect(item.tasks[ins.id].nextDue).toBe('2027-02-15');
    completeTask(d, item.id, ins.id, 'done', new Date(2027, 1, 20));
    expect(item.tasks[ins.id].nextDue).toBeNull();
    const item2 = addItem(d, car.id, { [car.titleBlockId]: 'Bike' }, {}, now);
    expect(item2.tasks[ins.id].nextDue).toBeNull();
  });
});

describe('reminder inputs', () => {
  it('skips paused tasks and passes snoozes through', () => {
    const { d, list, water } = setup();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    snoozeTask(d, item.id, water.id, 123);
    expect(planTasks(d).find((t) => t.key.endsWith(water.id))!.snoozedUntil).toBe(123);
    setPaused(d, item.id, water.id, true);
    expect(planTasks(d).some((t) => t.key.endsWith(water.id))).toBe(false);
  });
});
