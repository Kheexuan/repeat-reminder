import { describe, expect, it } from 'vitest';
import { addItem, allTasks, completeMany, completeTask, duplicateItem, emptyData, logReading, moveList, planTasks, setArchived, stats, undoCompletion } from './ops';
import { condition, countLabel, predictCountDue, projectDays, usageRate } from './schedule';
import { listFromTemplate, TEMPLATES, uid } from './templates';
import type { CountSchedule, RepeatBlock } from './types';

const day = (s: string, h = 10) => new Date(`${s}T${String(h).padStart(2, '0')}:00:00`);

function carList() {
  const d = emptyData();
  const list = listFromTemplate(TEMPLATES.find((t) => t.key === 'car')!, 0);
  const oil: RepeatBlock = { id: uid(), type: 'repeat', label: 'Tyre rotation', schedule: { mode: 'count', every: 10000, unit: 'km' } };
  list.blocks.push(oil);
  d.lists.push(list);
  return { d, list, oil };
}

describe('count mode (every N km)', () => {
  it('starts from the reading given when adding, then predicts from usage', () => {
    const { d, list, oil } = carList();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Honda' }, { readings: { [oil.id]: 50000 } }, day('2026-12-01'));
    expect(item.tasks[oil.id].doneAt).toBe(50000);
    expect(item.tasks[oil.id].nextDue).toBeNull(); // no usage rate yet
    logReading(d, item.id, oil.id, 51000, day('2026-12-11')); // 100 km/day
    const t = item.tasks[oil.id];
    expect(usageRate(t)).toBe(100);
    expect(t.nextDue).toBe('2027-03-11'); // 9,000 km left / 100 per day = 90 days
    expect(countLabel(oil.schedule as CountSchedule, t)).toBe('9,000 km to go');
    expect(condition(t, '2026-12-11', oil.schedule)).toBeCloseTo(0.1);
  });
  it('is due straight away once the count is passed, and done resets it', () => {
    const { d, list, oil } = carList();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Honda' }, { readings: { [oil.id]: 50000 } }, day('2026-12-01'));
    logReading(d, item.id, oil.id, 60500, day('2026-12-20'));
    expect(item.tasks[oil.id].nextDue).toBe('2026-12-20');
    expect(countLabel(oil.schedule as CountSchedule, item.tasks[oil.id])).toBe('500 km over');
    const c = completeTask(d, item.id, oil.id, 'done', day('2026-12-21'), { reading: 60600 });
    expect(c.reading).toBe(60600);
    expect(item.tasks[oil.id].doneAt).toBe(60600);
    expect(countLabel(oil.schedule as CountSchedule, item.tasks[oil.id])).toBe('10,000 km to go');
  });
  it('predict handles no data', () => {
    expect(predictCountDue({ mode: 'count', every: 100, unit: 'km' }, { nextDue: null, periodStart: '2026-12-01' }, '2026-12-01')).toBeNull();
  });
});

describe('calendar projection', () => {
  it('repeats after-done tasks forward', () => {
    expect(projectDays({ mode: 'after', every: 7, unit: 'day' }, { nextDue: '2026-12-12', periodStart: '2026-12-05' }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-12', '2026-12-19', '2026-12-26']);
  });
  it('fixed weekly', () => {
    expect(projectDays({ mode: 'fixed', freq: 'weekly', weekdays: [1] }, { nextDue: '2026-12-14', periodStart: '2026-12-07' }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
  });
  it('overdue tasks still show where they were due', () => {
    expect(projectDays({ mode: 'after', every: 7, unit: 'day' }, { nextDue: '2026-11-28', periodStart: '2026-11-21' }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26']);
  });
});

describe('item tools', () => {
  function plants() {
    const d = emptyData();
    const list = listFromTemplate(TEMPLATES[0], 0);
    d.lists.push(list);
    const water = list.blocks.find((b) => b.type === 'repeat' && b.label === 'Water') as RepeatBlock;
    return { d, list, water };
  }
  it('archived items are hidden and silent, and come back fresh', () => {
    const { d, list, water } = plants();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Fern' }, { lastDone: { [water.id]: null } }, day('2026-12-01'));
    setArchived(d, item.id, true);
    expect(allTasks(d)).toHaveLength(0);
    expect(planTasks(d)).toHaveLength(0);
    setArchived(d, item.id, false, day('2026-12-10'));
    expect(item.tasks[water.id].nextDue).toBe('2026-12-17');
  });
  it('duplicate copies details but starts fresh', () => {
    const { d, list } = plants();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Fern', x: 1 }, {}, day('2026-12-01'));
    const copy = duplicateItem(d, item.id, day('2026-12-05'))!;
    expect(copy.values[list.titleBlockId]).toBe('Fern (copy)');
    expect(Object.values(copy.tasks)[0].periodStart).toBe('2026-12-05');
    expect(d.items.indexOf(copy)).toBe(d.items.indexOf(item) + 1);
  });
  it('complete many, then undo each', () => {
    const { d, list, water } = plants();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'A' }, { lastDone: { [water.id]: null } }, day('2026-12-01'));
    const b = addItem(d, list.id, { [list.titleBlockId]: 'B' }, { lastDone: { [water.id]: null } }, day('2026-12-01'));
    const cs = completeMany(d, [a, b].map((i) => ({ itemId: i.id, blockId: water.id })), day('2026-12-02'));
    expect(a.tasks[water.id].nextDue).toBe('2026-12-09');
    cs.forEach((c) => undoCompletion(d, c.id));
    expect(a.tasks[water.id].nextDue).toBe('2026-12-01');
    expect(d.completions).toHaveLength(0);
  });
  it('reorders lists', () => {
    const d = emptyData();
    const l1 = listFromTemplate(TEMPLATES[0], 0), l2 = listFromTemplate(TEMPLATES[1], 1);
    d.lists.push(l1, l2);
    moveList(d, l2.id, -1);
    expect(l2.order).toBe(0);
    expect(l1.order).toBe(1);
  });
});

describe('holiday mode and stats', () => {
  it('holds reminders until the holiday ends', () => {
    const d = emptyData();
    const list = listFromTemplate(TEMPLATES[0], 0);
    d.lists.push(list);
    const water = list.blocks.find((b) => b.type === 'repeat') as RepeatBlock;
    addItem(d, list.id, { [list.titleBlockId]: 'A' }, { lastDone: { [water.id]: null } }, day('2026-12-10'));
    d.settings.vacationUntil = '2026-12-20';
    expect(planTasks(d, '2026-12-10').every((t) => t.nextDue >= '2026-12-20')).toBe(true);
    expect(planTasks(d, '2026-12-21').some((t) => t.nextDue === '2026-12-10')).toBe(true);
  });
  it('counts on-time and streaks', () => {
    const d = emptyData();
    const list = listFromTemplate(TEMPLATES[0], 0);
    d.lists.push(list);
    const water = list.blocks.find((b) => b.type === 'repeat') as RepeatBlock;
    const it1 = addItem(d, list.id, { [list.titleBlockId]: 'A' }, { lastDone: { [water.id]: null } }, day('2026-12-01'));
    completeTask(d, it1.id, water.id, 'done', day('2026-12-03')); // due 1st: late
    completeTask(d, it1.id, water.id, 'done', day('2026-12-04')); // due 10th: early
    completeTask(d, it1.id, water.id, 'done', day('2026-12-05'));
    const s = stats(d, day('2026-12-05', 20));
    expect(s.doneWeek).toBe(3);
    expect(s.onTime).toBeCloseTo(2 / 3);
    expect(s.streak).toBe(3);
    expect(s.top[0].count).toBe(3);
  });
});
