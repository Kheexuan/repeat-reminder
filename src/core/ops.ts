// Pure operations on AppData. The store calls these, then saves and syncs.
import { addToDay, maxDay, toDay, type Day } from './dates';
import type { PlanTask } from './reminders';
import { effectiveSchedule, fixedOnOrAfter, initialTask, nextAfterDone, onceActDay, predictCountDue } from './schedule';
import { taskAmount } from './money';
import { guessKind, uid } from './templates';
import type { AppData, Block, Completion, Item, List, RepeatBlock, Schedule, Settings, TaskState } from './types';

export const DEFAULT_SETTINGS: Omit<Settings, 'deviceId'> = {
  reminderTime: '09:00',
  quietStart: '22:00',
  quietEnd: '07:00',
  notifications: false,
  serverUrl: '',
  name: '',
  theme: 'system',
};

export function emptyData(): AppData {
  return { version: 1, lists: [], items: [], completions: [], settings: { ...DEFAULT_SETTINGS, deviceId: uid() } };
}

export const getList = (d: AppData, id: string) => d.lists.find((l) => l.id === id);
export const getItem = (d: AppData, id: string) => d.items.find((i) => i.id === id);
export const repeatBlocks = (x: { blocks: Block[] }) => x.blocks.filter((b): b is RepeatBlock => b.type === 'repeat');

export function itemName(list: List, item: Item): string {
  const v = item.values[list.titleBlockId];
  return typeof v === 'string' && v.trim() ? v.trim() : 'Untitled';
}

/** "Water Basil"; a repeat block with no label just uses the item name ("Change bedsheets"). */
export function taskTitle(block: RepeatBlock, list: List, item: Item): string {
  const name = itemName(list, item);
  return block.label.trim() ? `${block.label.trim()} ${name}` : name;
}

export interface TaskRef {
  list: List;
  item: Item;
  block: RepeatBlock;
  task: TaskState;
  schedule: Schedule;
  title: string;
  key: string;
}

/** All tasks. Archived items are left out unless asked for. */
export function allTasks(d: AppData, includeArchived = false): TaskRef[] {
  const out: TaskRef[] = [];
  for (const item of d.items) {
    if (item.archived && !includeArchived) continue;
    const list = getList(d, item.listId);
    if (!list) continue;
    for (const block of repeatBlocks(item)) {
      const task = item.tasks[block.id];
      if (!task) continue;
      out.push({ list, item, block, task, schedule: effectiveSchedule(block, task), title: taskTitle(block, list, item), key: `${item.id}:${block.id}` });
    }
  }
  return out;
}

export function taskTime(d: AppData, block: RepeatBlock, task: TaskState): string {
  return task.time ?? block.time ?? d.settings.reminderTime;
}

/** Every reminder time on the due day, earliest first (one, unless it's done several times a day). */
export function taskTimes(d: AppData, block: RepeatBlock, task: TaskState): string[] {
  const many = slotTimes(block, task);
  return many.length ? many : [taskTime(d, block, task)];
}

/**
 * The times when a task is done several times on its day, earliest first; empty when it's once.
 * The item's own choice wins over the block's, including a choice of just one time.
 */
export function slotTimes(block: RepeatBlock, task: TaskState): string[] {
  const own = task.times?.length ? task.times : task.time ? [task.time] : undefined;
  const many = own ?? block.times ?? [];
  return many.length > 1 ? [...many].sort() : [];
}

/** Sets one item's times for a task; one time works like "Remind at". */
export function setTaskTimes(d: AppData, itemId: string, blockId: string, times: string[]) {
  const { item, task } = findTask(d, itemId, blockId);
  const sorted = [...new Set(times.filter(Boolean))].sort();
  const next: TaskState = { ...task, time: sorted[0], times: sorted.length > 1 ? sorted : undefined };
  if ((next.doneSlots ?? 0) >= sorted.length) next.doneSlots = undefined;
  item.tasks[blockId] = next;
}

export function onVacation(d: AppData, todayDay: Day): boolean {
  return !!d.settings.vacationUntil && d.settings.vacationUntil > todayDay;
}

/** Tasks that should produce reminders. Holiday mode holds everything until the day it ends. */
export function planTasks(d: AppData, todayDay: Day = toDay(new Date())): PlanTask[] {
  const hold = onVacation(d, todayDay) ? d.settings.vacationUntil! : null;
  return allTasks(d)
    .filter((t) => t.task.nextDue && !t.task.paused)
    .map((t) => ({
      key: t.key,
      title: t.title,
      nextDue: hold ? maxDay(t.task.nextDue!, hold) : t.task.nextDue!,
      time: taskTimes(d, t.block, t.task)[0],
      times: taskTimes(d, t.block, t.task),
      doneSlots: t.task.doneSlots ?? 0,
      snoozedUntil: hold ? undefined : t.task.snoozedUntil,
    }));
}

/** After a schedule change, keep the cycle start and recompute the due day. */
export function reconcileTask(schedule: Schedule, task: TaskState, todayDay: Day): TaskState {
  const t = { ...task };
  if (schedule.mode === 'after') {
    const fresh = initialTask(schedule, todayDay, task.periodStart);
    t.nextDue = fresh.nextDue;
  } else if (schedule.mode === 'fixed') {
    // Already done today: the new pattern starts tomorrow, not all over again today.
    const doneToday = !!task.lastDone && toDay(new Date(task.lastDone)) === todayDay && !!task.nextDue && task.nextDue > todayDay;
    t.nextDue = fixedOnOrAfter(schedule, doneToday ? addToDay(todayDay, 1, 'day') : todayDay);
  } else if (schedule.mode === 'once') {
    t.nextDue = onceActDay(schedule);
  } else {
    t.readings ??= [];
    t.nextDue = predictCountDue(schedule, t, todayDay);
  }
  return t;
}

export interface NewItemOptions {
  emoji?: string;
  /** Per repeat block, for 'after' schedules: a day, null = never done (due today), undefined = today. */
  lastDone?: Record<string, Day | null | undefined>;
  /** Per repeat block, for 'once' schedules: the date. */
  onceDates?: Record<string, Day | undefined>;
  /** Per repeat block, for 'count' schedules: the current reading. */
  readings?: Record<string, number | undefined>;
}

export function addItem(d: AppData, listId: string, values: Record<string, unknown>, opts: NewItemOptions = {}, now = new Date()): Item {
  const list = getList(d, listId);
  if (!list) throw new Error('List not found');
  const todayDay = toDay(now);
  const blocks = starterBlocks(d, listId);
  const tasks: Record<string, TaskState> = {};
  for (const b of repeatBlocks({ blocks })) {
    let schedule: Schedule = b.schedule;
    let override: Schedule | undefined;
    if (b.schedule.mode === 'once' && opts.onceDates?.[b.id]) {
      override = { ...b.schedule, date: opts.onceDates[b.id] };
      schedule = override;
    }
    const last = opts.lastDone && b.id in opts.lastDone ? opts.lastDone[b.id] : undefined;
    tasks[b.id] = { ...initialTask(schedule, todayDay, last, opts.readings?.[b.id]), ...(override ? { schedule: override } : {}) };
    if (last) tasks[b.id].lastDone = new Date(last + 'T12:00:00').toISOString();
  }
  const item: Item = { id: uid(), listId, emoji: opts.emoji, blocks, values, tasks, createdAt: now.toISOString() };
  d.items.push(item);
  return item;
}

/** Copies an item's details (not its history) as a new item starting fresh today. */
export function duplicateItem(d: AppData, itemId: string, now = new Date()): Item | undefined {
  const src = getItem(d, itemId);
  const list = src && getList(d, src.listId);
  if (!src || !list) return;
  const values = structuredClone(src.values);
  for (const b of src.blocks) if (b.type === 'photo') delete values[b.id]; // photos are stored once per item
  values[list.titleBlockId] = `${itemName(list, src)} (copy)`;
  const tasks: Record<string, TaskState> = {};
  for (const b of repeatBlocks(src)) {
    const t = src.tasks[b.id];
    const s = t?.schedule ?? b.schedule;
    const last = t?.readings?.length ? t.readings[t.readings.length - 1].value : undefined;
    tasks[b.id] = { ...initialTask(s, toDay(now), undefined, s.mode === 'count' ? last : undefined), ...(t?.schedule ? { schedule: structuredClone(t.schedule) } : {}), ...(t?.time ? { time: t.time } : {}), ...(t?.times ? { times: [...t.times] } : {}) };
  }
  const item: Item = { id: uid(), listId: src.listId, emoji: src.emoji, blocks: structuredClone(src.blocks), values, tasks, createdAt: now.toISOString() };
  d.items.splice(d.items.indexOf(src) + 1, 0, item);
  return item;
}

export function setArchived(d: AppData, itemId: string, archived: boolean, now = new Date()) {
  const item = getItem(d, itemId);
  const list = item && getList(d, item.listId);
  if (!item || !list) return;
  item.archived = archived || undefined;
  if (!archived) {
    // Coming back: start fresh so nothing is instantly overdue.
    for (const b of repeatBlocks(item)) {
      const t = item.tasks[b.id];
      if (!t || t.paused) continue;
      const s = effectiveSchedule(b, t);
      if (s.mode === 'after' || s.mode === 'fixed') item.tasks[b.id] = { ...t, ...initialTask(s, toDay(now)), snoozedUntil: undefined, doneSlots: undefined };
    }
  }
}

/** Blocks a new item starts with: the newest item's blocks (with its own schedules), or the list's starter blocks. */
export function starterBlocks(d: AppData, listId: string): Block[] {
  const list = getList(d, listId);
  if (!list) return [];
  let newest: Item | undefined;
  for (const it of d.items) if (it.listId === listId && it.blocks && (!newest || it.createdAt >= newest.createdAt)) newest = it;
  if (!newest) return structuredClone(list.blocks.filter((b) => b.id !== list.titleBlockId));
  return newest.blocks.map((b) => {
    const c = structuredClone(b);
    if (c.type !== 'repeat') return c;
    const t = newest!.tasks[b.id];
    const s = structuredClone(t ? effectiveSchedule(c, t) : c.schedule);
    if (s.mode === 'once') delete s.date;
    c.schedule = s;
    // The item's own times replace the block's, including going back to just one.
    if (t?.times?.length || t?.time) {
      c.time = t.time ?? t.times![0];
      c.times = t.times && t.times.length > 1 ? [...t.times] : undefined;
    }
    return c;
  });
}

/** Old data kept blocks on the list only: give each item its own copy (same ids, so history stays attached). */
export function migrateData(d: AppData): AppData {
  for (const list of d.lists) {
    list.kind ??= guessKind(list);
    // Home chores used to hold one chore per item; now each item is a room with its chores.
    if (list.kind === 'home' && list.itemWord === 'chore') {
      list.itemWord = 'room';
      const title = list.blocks.find((b) => b.id === list.titleBlockId);
      if (title && title.label === 'Chore') title.label = 'Room';
      for (const b of list.blocks) if (b.type === 'repeat' && !b.label) b.label = 'Clean';
    }
  }
  for (const item of d.items) {
    if (Array.isArray(item.blocks)) continue;
    const list = getList(d, item.listId);
    item.blocks = list ? structuredClone(list.blocks.filter((b) => b.id !== list.titleBlockId)) : [];
  }
  return d;
}

/**
 * Adds a block to one item. For a task: `lastDone` (a day, or null = never, due today) for "after each time",
 * `reading` for "by usage". A one-off date is kept on this item's task, so copies start without it.
 */
export function addItemBlock(d: AppData, itemId: string, block: Block, now = new Date(), opts: { lastDone?: Day | null; reading?: number; nextDue?: Day; nextAt?: number } = {}) {
  const item = getItem(d, itemId);
  if (!item) return;
  if (block.type !== 'repeat') {
    item.blocks.push(block);
    return;
  }
  const s = block.schedule;
  const dated = s.mode === 'once' && s.date ? s : undefined;
  const b: RepeatBlock = dated ? { ...block, schedule: { mode: 'once', warn: dated.warn, warnUnit: dated.warnUnit } } : block;
  item.blocks.push(b);
  // Without a last-done day, a new task starts a fresh cycle today, so it's not instantly overdue.
  const task = initialTask(s, toDay(now), opts.lastDone, opts.reading);
  if (dated) task.schedule = dated;
  if (opts.lastDone) task.lastDone = new Date(opts.lastDone + 'T12:00:00').toISOString();
  if (opts.nextDue && s.mode !== 'count' && s.mode !== 'once') task.nextDue = opts.nextDue;
  item.tasks[b.id] = task;
  if (opts.nextAt !== undefined && s.mode === 'count') setNextReading(d, itemId, b.id, opts.nextAt, now);
}

export function updateItemBlock(d: AppData, itemId: string, block: Block, now = new Date()) {
  const item = getItem(d, itemId);
  const idx = item ? item.blocks.findIndex((b) => b.id === block.id) : -1;
  if (!item || idx < 0) return;
  const old = item.blocks[idx];
  item.blocks[idx] = block;
  const t = item.tasks[block.id];
  if (block.type === 'repeat' && old.type === 'repeat' && t && !t.schedule && JSON.stringify(old.schedule) !== JSON.stringify(block.schedule))
    item.tasks[block.id] = reconcileTask(block.schedule, t, toDay(now));
}

/** Removes a block from one item, with its value, task and history. */
export function removeItemBlock(d: AppData, itemId: string, blockId: string) {
  const item = getItem(d, itemId);
  if (!item) return;
  item.blocks = item.blocks.filter((b) => b.id !== blockId);
  delete item.values[blockId];
  delete item.tasks[blockId];
  d.completions = d.completions.filter((c) => !(c.itemId === itemId && c.blockId === blockId));
}

export function moveItemBlock(d: AppData, itemId: string, blockId: string, delta: number) {
  const item = getItem(d, itemId);
  if (!item) return;
  const i = item.blocks.findIndex((b) => b.id === blockId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= item.blocks.length) return;
  [item.blocks[i], item.blocks[j]] = [item.blocks[j], item.blocks[i]];
}

/** Moves a list up or down in the Lists screen. */
export function moveList(d: AppData, listId: string, delta: number) {
  const sorted = [...d.lists].sort((a, b) => a.order - b.order);
  const i = sorted.findIndex((l) => l.id === listId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= sorted.length) return;
  [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  sorted.forEach((l, k) => (l.order = k));
}

export function deleteList(d: AppData, listId: string) {
  const ids = new Set(d.items.filter((i) => i.listId === listId).map((i) => i.id));
  d.lists = d.lists.filter((l) => l.id !== listId);
  d.items = d.items.filter((i) => i.listId !== listId);
  d.completions = d.completions.filter((c) => !ids.has(c.itemId));
}

export function deleteItem(d: AppData, itemId: string) {
  d.items = d.items.filter((i) => i.id !== itemId);
  d.completions = d.completions.filter((c) => c.itemId !== itemId);
}

function findTask(d: AppData, itemId: string, blockId: string) {
  const item = getItem(d, itemId);
  const list = item && getList(d, item.listId);
  const block = item && repeatBlocks(item).find((b) => b.id === blockId);
  const task = item?.tasks[blockId];
  if (!item || !list || !block || !task) throw new Error('Task not found');
  return { item, list, block, task };
}

const MAX_READINGS = 12;
function withReading(task: TaskState, day: Day, value: number): TaskState {
  const readings = [...(task.readings ?? []).filter((r) => r.day !== day), { day, value }].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)).slice(-MAX_READINGS);
  return { ...task, readings };
}

/** Count mode: records the meter (e.g. odometer) and re-predicts the due day. */
export function logReading(d: AppData, itemId: string, blockId: string, value: number, now = new Date()) {
  const { item, block, task } = findTask(d, itemId, blockId);
  const s = effectiveSchedule(block, task);
  const todayDay = toDay(now);
  let next = withReading(task, todayDay, value);
  if (next.doneAt === undefined) next.doneAt = value;
  if (s.mode === 'count') next.nextDue = predictCountDue(s, next, todayDay);
  item.tasks[blockId] = next;
}

/** Logs one reading (e.g. the odometer) for every count task on the item that uses this unit. */
export function logItemReading(d: AppData, itemId: string, unit: string, value: number, now = new Date()) {
  const item = getItem(d, itemId);
  const list = item && getList(d, item.listId);
  if (!item || !list) return;
  for (const b of repeatBlocks(item)) {
    const t = item.tasks[b.id];
    const s = t && effectiveSchedule(b, t);
    if (s?.mode === 'count' && s.unit === unit) logReading(d, itemId, b.id, value, now);
  }
}

/** Marks a task done (or skipped). Returns the completion, which can be undone. */
export function completeTask(d: AppData, itemId: string, blockId: string, kind: 'done' | 'skip' = 'done', now = new Date(), extra: { note?: string; reading?: number; amount?: number } = {}): Completion {
  const { item, block, task: before } = findTask(d, itemId, blockId);
  const todayDay = toDay(now);
  const schedule = effectiveSchedule(block, before);
  const prev = structuredClone(before);
  // Several times a day: stay due until the last one that day is done.
  const slots = taskTimes(d, block, before).length;
  let task = before;
  // Overdue from an earlier day, and today is a day for it too: the missed times are gone, today starts fresh.
  if (slots > 1 && before.nextDue && before.nextDue < todayDay) {
    const dueToday = schedule.mode === 'after' || (schedule.mode === 'fixed' && fixedOnOrAfter(schedule, todayDay) === todayDay);
    if (dueToday) task = { ...before, nextDue: todayDay, doneSlots: 0 };
  }
  if (slots > 1 && task.nextDue && schedule.mode !== 'count' && (task.doneSlots ?? 0) + 1 < slots) {
    item.tasks[blockId] = { ...task, doneSlots: (task.doneSlots ?? 0) + 1, snoozedUntil: undefined, ...(kind === 'done' ? { lastDone: now.toISOString() } : {}) };
    const c: Completion = { id: uid(), itemId, blockId, at: now.toISOString(), kind, dueWas: before.nextDue, prev };
    if (extra.note?.trim()) c.note = extra.note.trim();
    d.completions.push(c);
    return c;
  }
  let next: TaskState = { ...task, nextDue: nextAfterDone(schedule, task, todayDay), periodStart: todayDay, snoozedUntil: undefined, doneSlots: undefined, nextPinned: undefined };
  if (kind === 'done') next.lastDone = now.toISOString();
  if (schedule.mode === 'once' && task.schedule?.mode === 'once') {
    // Finished: clear the date so the next one can be set.
    next.schedule = { ...task.schedule, date: undefined };
  }
  if (schedule.mode === 'count') {
    const reading = extra.reading ?? next.readings?.[next.readings.length - 1]?.value;
    if (reading !== undefined) {
      next = withReading(next, todayDay, reading);
      next.doneAt = reading;
    }
    next.nextDue = predictCountDue(schedule, next, todayDay);
  }
  item.tasks[blockId] = next;
  // One meter per item: a reading given here counts for its other tasks with the same unit.
  if (schedule.mode === 'count' && extra.reading !== undefined) {
    for (const b of repeatBlocks(item)) {
      const s2 = b.id !== blockId && item.tasks[b.id] ? effectiveSchedule(b, item.tasks[b.id]) : null;
      if (s2?.mode === 'count' && s2.unit === schedule.unit) logReading(d, itemId, b.id, extra.reading, now);
    }
  }
  const c: Completion = { id: uid(), itemId, blockId, at: now.toISOString(), kind, dueWas: before.nextDue, prev };
  if (extra.note?.trim()) c.note = extra.note.trim();
  if (schedule.mode === 'count' && next.doneAt !== undefined) c.reading = next.doneAt;
  const amt = kind === 'done' ? extra.amount ?? taskAmount(item, block, before) : undefined;
  if (amt) c.amount = amt;
  // A one-off reminder is finished: it leaves the lists and stays in the history.
  if (schedule.mode === 'once' && getList(d, item.listId)?.kind === ONEOFF) item.archived = true;
  d.completions.push(c);
  return c;
}

/** Marks several tasks done at once (e.g. water every thirsty plant). Returns the completions for one undo. */
export function completeMany(d: AppData, refs: { itemId: string; blockId: string }[], now = new Date()): Completion[] {
  return refs.map((r) => completeTask(d, r.itemId, r.blockId, 'done', now));
}

export function undoCompletion(d: AppData, completionId: string): boolean {
  const c = d.completions.find((x) => x.id === completionId);
  const item = c && getItem(d, c.itemId);
  if (!c || !item || !c.prev) return false;
  item.tasks[c.blockId] = c.prev;
  if (getList(d, item.listId)?.kind === ONEOFF) item.archived = false;
  d.completions = d.completions.filter((x) => x.id !== completionId);
  return true;
}

export function setCompletionNote(d: AppData, completionId: string, note: string) {
  const c = d.completions.find((x) => x.id === completionId);
  if (!c) return;
  if (note.trim()) c.note = note.trim();
  else delete c.note;
}

export function deleteCompletion(d: AppData, completionId: string) {
  d.completions = d.completions.filter((x) => x.id !== completionId);
}

export function snoozeTask(d: AppData, itemId: string, blockId: string, until: number | undefined) {
  const { item, task } = findTask(d, itemId, blockId);
  item.tasks[blockId] = { ...task, snoozedUntil: until };
}

export function setPaused(d: AppData, itemId: string, blockId: string, paused: boolean, now = new Date()) {
  const { item, block, task } = findTask(d, itemId, blockId);
  if (paused) item.tasks[blockId] = { ...task, paused: true, snoozedUntil: undefined };
  else {
    const s = effectiveSchedule(block, task);
    if (s.mode === 'count') item.tasks[blockId] = { ...task, paused: false, nextDue: predictCountDue(s, task, toDay(now)) };
    // Resuming starts a fresh cycle from today.
    else item.tasks[blockId] = { ...task, ...initialTask(s, toDay(now)), paused: false, doneSlots: undefined, nextPinned: undefined };
  }
}

/** Sets or clears (undefined) an item's own schedule for one task. */
export function setTaskSchedule(d: AppData, itemId: string, blockId: string, schedule: Schedule | undefined, now = new Date()) {
  const { item, block, task } = findTask(d, itemId, blockId);
  const s = schedule ?? block.schedule;
  const next = reconcileTask(s, task, toDay(now));
  // You picked the next date yourself: keep it (on a fixed pattern, the first matching day from it).
  if (task.nextPinned && task.nextDue && !task.paused) {
    if (s.mode === 'after') next.nextDue = task.nextDue;
    else if (s.mode === 'fixed') next.nextDue = fixedOnOrAfter(s, task.nextDue > toDay(now) ? task.nextDue : toDay(now));
    else next.nextPinned = undefined;
  }
  item.tasks[blockId] = { ...next, schedule };
}

/** Sets or clears the usual amount for a task. */
export function setTaskAmount(d: AppData, itemId: string, blockId: string, amount: number | undefined) {
  const { item, task } = findTask(d, itemId, blockId);
  item.tasks[blockId] = { ...task, amount: amount && amount > 0 ? amount : undefined };
}

export function setCompletionAmount(d: AppData, completionId: string, amount: number | undefined) {
  const c = d.completions.find((x) => x.id === completionId);
  if (!c) return;
  if (amount && amount > 0) c.amount = amount;
  else delete c.amount;
}

/** Logs money spent on an item that isn't one of its tasks. */
export function logCost(d: AppData, itemId: string, o: { label: string; amount: number; day?: Day; note?: string }, now = new Date()): Completion {
  const when = o.day && o.day < toDay(now) ? new Date(o.day + 'T12:00:00') : now;
  const c: Completion = { id: uid(), itemId, blockId: '', at: when.toISOString(), kind: 'cost', amount: o.amount, label: o.label.trim() || 'Cost' };
  if (o.day && o.day < toDay(now)) c.noTime = true;
  if (o.note?.trim()) c.note = o.note.trim();
  d.completions.push(c);
  return c;
}

export const ONEOFF = 'oneoff';

/** "Remind me once": one item in the built-in Reminders list, made on first use. */
export function addOneOff(d: AppData, o: { name: string; date: Day; time?: string; amount?: number }, now = new Date()): Item {
  let list = d.lists.find((l) => l.kind === ONEOFF);
  if (!list) {
    const name = { id: uid(), type: 'text' as const, label: 'Reminder' };
    list = {
      id: uid(), name: 'Reminders', emoji: '⏰', color: 'lavender', kind: ONEOFF, itemWord: 'reminder', titleBlockId: name.id,
      blocks: [name, { id: uid(), type: 'repeat', label: '', emoji: '⏰', schedule: { mode: 'once', warn: 0, warnUnit: 'day' } }],
      createdAt: now.toISOString(), order: Math.max(-1, ...d.lists.map((l) => l.order)) + 1,
    };
    d.lists.push(list);
  }
  const item = addItem(d, list.id, { [list.titleBlockId]: o.name.trim() }, {}, now);
  // Exactly one task, on that date and time, whatever the newest reminder looked like.
  const b: RepeatBlock = { id: uid(), type: 'repeat', label: '', emoji: '⏰', schedule: { mode: 'once', warn: 0, warnUnit: 'day', date: o.date } };
  if (o.time) b.time = o.time;
  item.blocks = [b];
  item.tasks = { [b.id]: { ...initialTask(b.schedule, toDay(now)), ...(o.amount ? { amount: o.amount } : {}) } };
  return item;
}

export function setTaskTime(d: AppData, itemId: string, blockId: string, time: string | undefined) {
  const { item, task } = findTask(d, itemId, blockId);
  item.tasks[blockId] = { ...task, time };
}

/** Sets the due day by hand ("next time is on…"). */
/** Count mode: the next one is due when the meter reaches `at` (e.g. oil change at 55,000 km). */
export function setNextReading(d: AppData, itemId: string, blockId: string, at: number, now = new Date()) {
  const { item, block, task } = findTask(d, itemId, blockId);
  const s = effectiveSchedule(block, task);
  if (s.mode !== 'count') return;
  const next: TaskState = { ...task, doneAt: at - s.every };
  if (next.readings?.length) next.nextDue = predictCountDue(s, next, toDay(now));
  item.tasks[blockId] = next;
}

export function setNextDue(d: AppData, itemId: string, blockId: string, day: Day, now = new Date()) {
  const { item, task } = findTask(d, itemId, blockId);
  const todayDay = toDay(now);
  item.tasks[blockId] = { ...task, nextDue: day, periodStart: day < todayDay ? day : task.periodStart > day ? todayDay : task.periodStart, snoozedUntil: undefined, doneSlots: undefined, nextPinned: true };
}

export function historyFor(d: AppData, itemId: string, blockId?: string): Completion[] {
  return d.completions
    .filter((c) => c.itemId === itemId && (!blockId || c.blockId === blockId))
    .sort((a, b) => (a.at < b.at ? 1 : -1));
}

export interface Stats {
  doneWeek: number;
  doneMonth: number;
  /** Share done on or before their due day, last 30 days. Null with nothing to measure. */
  onTime: number | null;
  /** Days in a row (ending today or yesterday) with at least one thing done. */
  streak: number;
  /** Most-done tasks in the last 90 days. */
  top: { itemId: string; blockId: string; count: number }[];
}

export function stats(d: AppData, now = new Date()): Stats {
  const t = toDay(now);
  const done = d.completions.filter((c) => c.kind === 'done');
  const dayOf = (c: Completion) => toDay(new Date(c.at));
  const since = (n: number) => addToDay(t, -n, 'day');
  const week = done.filter((c) => dayOf(c) > since(7));
  const month = done.filter((c) => dayOf(c) > since(30));
  const measured = month.filter((c) => c.dueWas);
  const onTime = measured.length ? measured.filter((c) => dayOf(c) <= c.dueWas!).length / measured.length : null;
  const days = new Set(done.map(dayOf));
  let streak = 0;
  let cur = days.has(t) ? t : addToDay(t, -1, 'day');
  while (days.has(cur)) {
    streak++;
    cur = addToDay(cur, -1, 'day');
  }
  const counts = new Map<string, number>();
  for (const c of done.filter((c) => dayOf(c) > since(90))) counts.set(`${c.itemId}:${c.blockId}`, (counts.get(`${c.itemId}:${c.blockId}`) ?? 0) + 1);
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, count]) => {
      const [itemId, blockId] = k.split(':');
      return { itemId, blockId, count };
    });
  return { doneWeek: week.length, doneMonth: month.length, onTime, streak, top };
}

/** Basic shape check for imported backups. */
export function validateData(x: unknown): x is AppData {
  const d = x as AppData;
  return !!d && d.version === 1 && Array.isArray(d.lists) && Array.isArray(d.items) && Array.isArray(d.completions) && !!d.settings;
}

/** Keeps the completion log from growing forever: drop undo snapshots older than a day, entries older than 2 years. */
export function pruneCompletions(d: AppData, now = new Date()) {
  const dayAgo = now.getTime() - 86400000;
  const cutoff = now.getTime() - 2 * 365 * 86400000;
  d.completions = d.completions.filter((c) => Date.parse(c.at) > cutoff);
  for (const c of d.completions) if (c.prev && Date.parse(c.at) < dayAgo) delete c.prev;
}
