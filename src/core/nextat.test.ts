import { describe, expect, it } from 'vitest';
import { addItem, addItemBlock, emptyData, logItemReading, setNextReading } from './ops';
import { countStatus } from './schedule';
import { listFromTemplate, uid } from './templates';
import type { CountSchedule, RepeatBlock } from './types';

const now = new Date(2026, 11, 10, 9, 0);

function setup(opts: { reading?: number; nextAt?: number } = {}) {
  const d = emptyData();
  const list = listFromTemplate({ key: 'blank', name: 'Car', emoji: '🚗', color: 'sky', itemWord: 'vehicle', blurb: '', blocks: [{ type: 'text', label: 'Name', title: true }] }, 0);
  d.lists.push(list);
  const item = addItem(d, list.id, { [list.titleBlockId]: 'Honda' }, {}, now);
  const oil: RepeatBlock = { id: uid(), type: 'repeat', label: 'Oil change', schedule: { mode: 'count', every: 10000, unit: 'km' } };
  addItemBlock(d, item.id, oil, now, opts);
  return { d, item, oil, s: oil.schedule as CountSchedule };
}

describe('next one at a reading', () => {
  it('sets how far is left from the next reading, not from today', () => {
    const { d, item, oil, s } = setup({ reading: 52300 });
    expect(countStatus(s, item.tasks[oil.id])).toEqual({ used: 0, left: 10000 });
    setNextReading(d, item.id, oil.id, 55000, now);
    expect(countStatus(s, item.tasks[oil.id])).toEqual({ used: 7300, left: 2700 });
  });

  it('takes the next reading when the block is added', () => {
    const { item, oil, s } = setup({ reading: 52300, nextAt: 54000 });
    expect(countStatus(s, item.tasks[oil.id])?.left).toBe(1700);
  });

  it('keeps the next reading when the first meter reading comes later', () => {
    const { d, item, oil, s } = setup({ nextAt: 60000 });
    logItemReading(d, item.id, 'km', 52000, now);
    expect(countStatus(s, item.tasks[oil.id])?.left).toBe(8000);
  });
});
