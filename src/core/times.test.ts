import { describe, expect, it } from 'vitest';
import { at } from './dates';
import { addItem, addItemBlock, completeTask, emptyData, planTasks, setTaskTimes, taskTimes, undoCompletion } from './ops';
import { taskReminderTimes, type PlanTask } from './reminders';
import { listFromTemplate, TEMPLATES, uid } from './templates';
import type { RepeatBlock } from './types';

const now = new Date(2026, 11, 10, 7, 0);

function setup(times?: string[]) {
  const d = emptyData();
  const list = listFromTemplate(TEMPLATES[0], 0);
  d.lists.push(list);
  const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
  const mist: RepeatBlock = { id: uid(), type: 'repeat', label: 'Mist', schedule: { mode: 'fixed', freq: 'daily' }, times };
  addItemBlock(d, item.id, mist, now);
  return { d, item, mist };
}

describe('several times a day', () => {
  it('stays due until every time that day is done, then moves on', () => {
    const { d, item, mist } = setup(['08:00', '20:00']);
    expect(item.tasks[mist.id].nextDue).toBe('2026-12-10');
    completeTask(d, item.id, mist.id, 'done', now);
    expect(item.tasks[mist.id].nextDue).toBe('2026-12-10');
    expect(item.tasks[mist.id].doneSlots).toBe(1);
    const c = completeTask(d, item.id, mist.id, 'done', new Date(2026, 11, 10, 20, 5));
    expect(item.tasks[mist.id].nextDue).toBe('2026-12-11');
    expect(item.tasks[mist.id].doneSlots).toBeFalsy();
    undoCompletion(d, c.id);
    expect(item.tasks[mist.id].doneSlots).toBe(1);
    expect(d.completions).toHaveLength(1);
  });

  it('uses the times set on the item, sorted, falling back to one reminder time', () => {
    const { d, item, mist } = setup();
    expect(taskTimes(d, mist, item.tasks[mist.id])).toEqual(['09:00']);
    setTaskTimes(d, item.id, mist.id, ['21:00', '07:30', '13:00']);
    expect(taskTimes(d, mist, item.tasks[mist.id])).toEqual(['07:30', '13:00', '21:00']);
    expect(planTasks(d, '2026-12-10').find((t) => t.key.endsWith(mist.id))).toMatchObject({ times: ['07:30', '13:00', '21:00'], doneSlots: 0 });
  });

  it('dropping to fewer times keeps what was already done that day sensible', () => {
    const { d, item, mist } = setup(['08:00', '14:00', '20:00']);
    completeTask(d, item.id, mist.id, 'done', now);
    completeTask(d, item.id, mist.id, 'done', now);
    setTaskTimes(d, item.id, mist.id, ['08:00']);
    expect(item.tasks[mist.id].doneSlots).toBeFalsy();
  });
});

describe('reminders for several times a day', () => {
  const base: PlanTask = { key: 'k', title: 'Mist Basil', nextDue: '2026-12-10', time: '08:00', times: ['08:00', '20:00'] };
  const o = { now: at('2026-12-10', '07:00'), horizonDays: 2 };
  it('reminds at each time on the day', () => {
    const t = taskReminderTimes(base, o);
    expect(t.slice(0, 2)).toEqual([at('2026-12-10', '08:00'), at('2026-12-10', '20:00')]);
  });
  it('skips the times already done', () => {
    const t = taskReminderTimes({ ...base, doneSlots: 1 }, o);
    expect(t[0]).toBe(at('2026-12-10', '20:00'));
  });
  it('nags once a day (at the first time) when overdue', () => {
    const t = taskReminderTimes({ ...base, nextDue: '2026-12-09' }, o);
    expect(t).toEqual([at('2026-12-10', '08:00'), at('2026-12-11', '08:00')]);
  });
});

describe('choosing when the next one is', () => {
  it('sets the first due day directly', () => {
    const { d, item } = setup();
    const water: RepeatBlock = { id: uid(), type: 'repeat', label: 'Water', schedule: { mode: 'after', every: 7, unit: 'day' } };
    addItemBlock(d, item.id, water, now, { nextDue: '2026-12-12' });
    expect(item.tasks[water.id].nextDue).toBe('2026-12-12');
    expect(item.tasks[water.id].periodStart).toBe('2026-12-10');
  });
});
