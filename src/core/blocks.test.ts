import { describe, expect, it } from 'vitest';
import { addItem, addItemBlock, allTasks, completeTask, emptyData, migrateData, moveItemBlock, removeItemBlock, setTaskSchedule, starterBlocks, updateItemBlock } from './ops';
import { listFromTemplate, TEMPLATES, uid } from './templates';
import type { Item, RepeatBlock } from './types';

const now = new Date(2026, 11, 10, 8, 0);

function setup(key = 'plants') {
  const d = emptyData();
  const list = listFromTemplate(TEMPLATES.find((t) => t.key === key)!, 0);
  d.lists.push(list);
  return { d, list };
}
const waterOf = (it: Item) => it.blocks.find((b) => b.type === 'repeat' && b.label === 'Water') as RepeatBlock;

describe('blocks per item', () => {
  it('migrates old items: a copy of the list blocks without the name, same ids, history kept', () => {
    const { d, list } = setup();
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    const water = waterOf(item);
    completeTask(d, item.id, water.id, 'done', now);
    delete (item as Partial<Item>).blocks; // what old saved data looks like
    migrateData(d);
    expect(item.blocks.map((b) => b.id)).toEqual(list.blocks.filter((b) => b.id !== list.titleBlockId).map((b) => b.id));
    expect(d.completions).toHaveLength(1);
    expect(allTasks(d).map((t) => t.title)).toEqual(['Water Basil', 'Fertilize Basil']);
  });

  it('the first item gets the list starter blocks', () => {
    const { d, list } = setup();
    expect(starterBlocks(d, list.id).map((b) => b.label)).toEqual(['Photo', 'Water', 'Fertilize', 'Sunlight']);
    const item = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    expect(item.blocks.some((b) => b.id === list.titleBlockId)).toBe(false);
  });

  it('a new item copies the newest item, with its own schedule', () => {
    const { d, list } = setup();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    setTaskSchedule(d, a.id, waterOf(a).id, { mode: 'after', every: 2, unit: 'day' }, now);
    const mist: RepeatBlock = { id: uid(), type: 'repeat', label: 'Mist', emoji: '🌫️', schedule: { mode: 'after', every: 3, unit: 'day' } };
    addItemBlock(d, a.id, mist, now);
    const b = addItem(d, list.id, { [list.titleBlockId]: 'Mint' }, {}, new Date(2026, 11, 11, 8, 0));
    expect(b.blocks.map((x) => x.label)).toEqual(['Photo', 'Water', 'Fertilize', 'Sunlight', 'Mist']);
    expect(waterOf(b).schedule).toEqual({ mode: 'after', every: 2, unit: 'day' });
    expect(b.tasks[waterOf(b).id].nextDue).toBe('2026-12-13');
    expect(b.values).toEqual({ [list.titleBlockId]: 'Mint' });
  });

  it('an archived newest item still counts as the one to copy', () => {
    const { d, list } = setup();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    removeItemBlock(d, a.id, waterOf(a).id);
    a.archived = true;
    const b = addItem(d, list.id, { [list.titleBlockId]: 'Mint' }, {}, now);
    expect(b.blocks.some((x) => x.label === 'Water')).toBe(false);
  });

  it('a copied one-off block has no date', () => {
    const { d, list } = setup('car');
    const ins = list.blocks.find((b) => b.type === 'repeat' && b.schedule.mode === 'once')!;
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Honda' }, { onceDates: { [ins.id]: '2027-03-15' } }, now);
    expect(a.tasks[ins.id].nextDue).toBe('2027-02-15');
    const b = addItem(d, list.id, { [list.titleBlockId]: 'Bike' }, {}, now);
    const copied = b.blocks.find((x) => x.id === ins.id) as RepeatBlock;
    expect(copied.schedule).toEqual({ mode: 'once', warn: 1, warnUnit: 'month' });
    expect(b.tasks[ins.id].nextDue).toBeNull();
  });

  it('adding a block to one item starts its task today and leaves other items alone', () => {
    const { d, list } = setup();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    const b = addItem(d, list.id, { [list.titleBlockId]: 'Mint' }, {}, now);
    const repot: RepeatBlock = { id: uid(), type: 'repeat', label: 'Repot', schedule: { mode: 'after', every: 1, unit: 'year' } };
    addItemBlock(d, a.id, repot, now);
    expect(a.tasks[repot.id].nextDue).toBe('2027-12-10');
    expect(b.blocks.some((x) => x.id === repot.id)).toBe(false);
    expect(b.tasks[repot.id]).toBeUndefined();
  });

  it('removing a block clears only that item: value, task and history', () => {
    const { d, list } = setup();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    const b = addItem(d, list.id, { [list.titleBlockId]: 'Mint' }, {}, now);
    const w = waterOf(a).id;
    completeTask(d, a.id, w, 'done', now);
    completeTask(d, b.id, w, 'done', now);
    removeItemBlock(d, a.id, w);
    expect(a.blocks.some((x) => x.id === w)).toBe(false);
    expect(a.tasks[w]).toBeUndefined();
    expect(d.completions.map((c) => c.itemId)).toEqual([b.id]);
    expect(b.tasks[w]).toBeDefined();
  });

  it('renames a block and moves it', () => {
    const { d, list } = setup();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    updateItemBlock(d, a.id, { ...waterOf(a), label: 'Water well' });
    expect(allTasks(d)[0].title).toBe('Water well Basil');
    moveItemBlock(d, a.id, a.blocks[1].id, -1);
    expect(a.blocks.map((x) => x.label).slice(0, 2)).toEqual(['Water well', 'Photo']);
  });
});

describe('list kinds', () => {
  it('new lists remember their template; older lists get a best guess', () => {
    const { d, list } = setup('car');
    expect(list.kind).toBe('car');
    delete list.kind;
    list.name = 'Car 2';
    const own = { ...listFromTemplate(TEMPLATES[0], 1), name: 'Garden', emoji: '📋' };
    delete own.kind;
    d.lists.push(own);
    migrateData(d);
    expect(list.kind).toBe('car');
    expect(own.kind).toBe('blank');
  });
});

describe('suggestions per list', () => {
  it('every template has its own tasks and info, with no repeated names', async () => {
    const { INFO_SUGGESTIONS, TASK_SUGGESTIONS } = await import('./templates');
    for (const t of [...TEMPLATES.map((x) => x.key), 'blank']) {
      const tasks = TASK_SUGGESTIONS[t].map((b) => b.label);
      const infos = INFO_SUGGESTIONS[t].map((s) => s.block.label);
      expect(tasks.length, t).toBeGreaterThan(2);
      expect(infos.length, t).toBeGreaterThan(2);
      expect(new Set(tasks).size, t).toBe(tasks.length);
      expect(new Set(infos).size, t).toBe(infos.length);
    }
  });
});

describe('adding a task with what you know', () => {
  it('counts from the last time it was done, or makes it due today if never', () => {
    const { d, list } = setup();
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Basil' }, {}, now);
    const mist: RepeatBlock = { id: uid(), type: 'repeat', label: 'Mist', schedule: { mode: 'after', every: 3, unit: 'day' } };
    addItemBlock(d, a.id, mist, now, { lastDone: '2026-12-09' });
    expect(a.tasks[mist.id].nextDue).toBe('2026-12-12');
    expect(a.tasks[mist.id].lastDone).toBeDefined();
    const prune: RepeatBlock = { id: uid(), type: 'repeat', label: 'Prune', schedule: { mode: 'after', every: 3, unit: 'month' } };
    addItemBlock(d, a.id, prune, now, { lastDone: null });
    expect(a.tasks[prune.id].nextDue).toBe('2026-12-10');
  });
  it('keeps a one-off date on this item only, and takes the current reading', () => {
    const { d, list } = setup('car');
    const a = addItem(d, list.id, { [list.titleBlockId]: 'Honda' }, {}, now);
    const tax: RepeatBlock = { id: uid(), type: 'repeat', label: 'Road tax', schedule: { mode: 'once', date: '2027-01-20', warn: 1, warnUnit: 'week' } };
    addItemBlock(d, a.id, tax, now);
    expect(a.tasks[tax.id].nextDue).toBe('2027-01-13');
    expect((a.blocks.find((b) => b.id === tax.id) as RepeatBlock).schedule).toEqual({ mode: 'once', warn: 1, warnUnit: 'week' });
    const filter: RepeatBlock = { id: uid(), type: 'repeat', label: 'Air filter', schedule: { mode: 'count', every: 20000, unit: 'km' } };
    addItemBlock(d, a.id, filter, now, { reading: 41000 });
    expect(a.tasks[filter.id].doneAt).toBe(41000);
  });
});

describe('home chores are rooms', () => {
  it('suggests chores that fit the room first', async () => {
    const { choresFor } = await import('./templates');
    expect(choresFor('Kitchen').slice(0, 2).map((b) => b.label)).toEqual(['Wipe counters', 'Wash dishes']);
    expect(choresFor('bathroom')[0].label).toBe('Scrub toilet');
    expect(choresFor('Garage').length).toBeGreaterThan(10);
  });
  it('renames an older chores list to rooms', async () => {
    const { migrateData } = await import('./ops');
    const { listFromTemplate } = await import('./templates');
    const list = listFromTemplate(TEMPLATES.find((t) => t.key === 'home')!, 0);
    list.itemWord = 'chore';
    list.blocks.find((b) => b.id === list.titleBlockId)!.label = 'Chore';
    (list.blocks.find((b) => b.type === 'repeat') as RepeatBlock).label = '';
    const d = migrateData({ lists: [list], items: [], completions: [], settings: {} } as any);
    expect(d.lists[0].itemWord).toBe('room');
    expect(d.lists[0].blocks.find((b) => b.id === list.titleBlockId)!.label).toBe('Room');
    expect(d.lists[0].blocks.find((b) => b.type === 'repeat')!.label).toBe('Clean');
  });
});
