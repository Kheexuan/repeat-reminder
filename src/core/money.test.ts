import { describe, expect, it } from 'vitest';
import { monthMoney, paidByMonth, taskAmount } from './money';
import { addItem, addOneOff, allTasks, completeTask, emptyData, setTaskAmount, undoCompletion } from './ops';
import { listFromTemplate, TEMPLATES } from './templates';

const day = (n: number, h = 9) => new Date(2026, 11, n, h, 0);
const bills = () => {
  const d = emptyData();
  const list = listFromTemplate(TEMPLATES.find((t) => t.key === 'bills')!, 0);
  d.lists.push(list);
  return { d, list };
};

describe('amounts and month totals', () => {
  it('reads an older bill amount from its Amount detail', () => {
    const { d, list } = bills();
    // Bills lists made before amounts lived on the task had an Amount detail.
    const amountBlock = { id: 'amt', type: 'number' as const, label: 'Amount' };
    list.blocks.splice(1, 0, amountBlock);
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Power', [amountBlock.id]: 85 }, {}, day(1));
    const r = allTasks(d)[0];
    expect(taskAmount(item, r.block, r.task)).toBe(85);
  });

  it('logs the usual amount when done, and counts paid and still to pay', () => {
    const { d, list } = bills();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Power' }, {}, day(1));
    const b = addItem(d, list.id, { [list.titleBlockId]: 'Phone' }, {}, day(1));
    const [ra, rb] = allTasks(d);
    setTaskAmount(d, a.id, ra.block.id, 85);
    setTaskAmount(d, b.id, rb.block.id, 30);
    // Both due on the 1st; pay Power on the 10th.
    const c = completeTask(d, a.id, ra.block.id, 'done', day(10));
    expect(c.amount).toBe(85);
    const m = monthMoney(d, day(15));
    expect(m).toMatchObject({ month: '2026-12', paid: 85, toPay: 30, any: true });
    expect(paidByMonth(d)).toEqual([['2026-12', 85]]);
  });

  it('takes a different amount when given, and none for a skip', () => {
    const { d, list } = bills();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Power' }, {}, day(1));
    const r = allTasks(d)[0];
    setTaskAmount(d, a.id, r.block.id, 85);
    expect(completeTask(d, a.id, r.block.id, 'done', day(2), { amount: 92.5 }).amount).toBe(92.5);
    expect(completeTask(d, a.id, r.block.id, 'skip', day(3)).amount).toBeUndefined();
  });

  it('shows nothing when no task has an amount', () => {
    const { d, list } = bills();
    addItem(d, list.id, { [list.titleBlockId]: 'Power' }, {}, day(1));
    expect(monthMoney(d, day(5)).any).toBe(false);
  });
});

describe('remind me once', () => {
  it('makes one Reminders list and one task on that date and time', () => {
    const d = emptyData();
    addOneOff(d, { name: 'Call the bank', date: '2026-12-20', time: '15:00' }, day(10));
    addOneOff(d, { name: 'Return library book', date: '2026-12-12' }, day(10));
    expect(d.lists.filter((l) => l.kind === 'oneoff')).toHaveLength(1);
    const [a, b] = allTasks(d);
    expect(a.task.nextDue).toBe('2026-12-20');
    expect(a.block.time).toBe('15:00');
    expect(a.item.blocks).toHaveLength(1);
    expect(b.task.nextDue).toBe('2026-12-12');
    expect(b.block.time).toBeUndefined();
  });

  it('leaves the list once done, and comes back on undo', () => {
    const d = emptyData();
    const item = addOneOff(d, { name: 'Call the bank', date: '2026-12-10' }, day(10));
    const r = allTasks(d)[0];
    const c = completeTask(d, item.id, r.block.id, 'done', day(10));
    expect(item.archived).toBe(true);
    expect(allTasks(d)).toHaveLength(0);
    undoCompletion(d, c.id);
    expect(item.archived).toBe(false);
    expect(allTasks(d)[0].task.nextDue).toBe('2026-12-10');
  });
});

describe('spending', () => {
  it('adds task payments and loose costs, by list and by item', async () => {
    const { spending, period } = await import('./money');
    const { logCost } = await import('./ops');
    const d = emptyData();
    const pets = listFromTemplate(TEMPLATES.find((t) => t.key === 'pets')!, 0);
    d.lists.push(pets);
    const milo = addItem(d, pets.id, { [pets.titleBlockId]: 'Milo' }, {}, day(1));
    const luna = addItem(d, pets.id, { [pets.titleBlockId]: 'Luna' }, {}, day(1));
    const vet = allTasks(d).find((r) => r.item.id === milo.id && r.block.label === 'Vet check-up')!;
    completeTask(d, milo.id, vet.block.id, 'done', day(3), { amount: 120 });
    logCost(d, milo.id, { label: 'Medicine', amount: 30, day: '2026-12-05' }, day(10));
    logCost(d, luna.id, { label: 'Grooming', amount: 45 }, day(10));
    logCost(d, luna.id, { label: 'Food', amount: 20 }, new Date(2026, 10, 20)); // November
    const dec = period('month', '2026-12-15');
    expect(dec).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    const s = spending(d, dec.from, dec.to);
    expect(s.total).toBe(195);
    expect(s.lists[0].total).toBe(195);
    expect(s.lists[0].items.map((i) => [i.item.id, i.total])).toEqual([[milo.id, 150], [luna.id, 45]]);
    expect(spending(d, '2026-01-01', '2026-12-31', luna.id).total).toBe(65);
    expect(period('month', '2026-12-15', -1)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(period('year', '2026-12-15')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(monthMoney(d, day(15)).paid).toBe(195);
  });
});
