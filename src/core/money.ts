// Amounts on tasks (bills, vet visits…) and the month's totals.
import { addToDay, toDay, type Day } from './dates';
import { allTasks } from './ops';
import { projectDays } from './schedule';
import type { AppData, Completion, Item, List, RepeatBlock, TaskState } from './types';
import { getItem, getList } from './ops';

/** The usual amount for a task. Older bills keep it in an "Amount" number detail, used by the item's first task. */
export function taskAmount(item: Item, block: RepeatBlock, task: TaskState | undefined): number | undefined {
  if (task?.amount !== undefined) return task.amount;
  const first = item.blocks.find((b) => b.type === 'repeat');
  if (first?.id !== block.id) return undefined;
  const nb = item.blocks.find((b) => b.type === 'number' && /amount|cost|price|fee/i.test(b.label));
  const v = nb ? item.values[nb.id] : undefined;
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function formatMoney(n: number, currency = '$'): string {
  return currency + n.toLocaleString(undefined, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

export interface MonthMoney {
  /** 'YYYY-MM' */
  month: string;
  paid: number;
  /** Still to pay this month, overdue ones included. */
  toPay: number;
  /** Any task has an amount, or something was paid: worth showing. */
  any: boolean;
}

const monthEnd = (m: string): Day => addToDay(addToDay(m + '-01', 1, 'month'), -1, 'day');

export function monthMoney(d: AppData, now = new Date()): MonthMoney {
  const t = toDay(now);
  const month = t.slice(0, 7);
  const end = monthEnd(month);
  let paid = 0;
  for (const c of d.completions) if (isPaid(c) && toDay(new Date(c.at)).startsWith(month)) paid += c.amount!;
  let toPay = 0;
  let any = paid > 0;
  for (const r of allTasks(d)) {
    const amt = taskAmount(r.item, r.block, r.task);
    if (!amt) continue;
    any = true;
    if (!r.task.nextDue || r.task.paused) continue;
    const from = r.task.nextDue < t ? r.task.nextDue : t;
    toPay += amt * projectDays(r.schedule, r.task, from, end).length;
  }
  return { month, paid: round(paid), toPay: round(toPay), any };
}

/** Paid per month, newest first: [['2026-12', 420], …]. */
export function paidByMonth(d: AppData): [string, number][] {
  const m = new Map<string, number>();
  for (const c of d.completions) if (isPaid(c)) {
    const k = toDay(new Date(c.at)).slice(0, 7);
    m.set(k, (m.get(k) ?? 0) + c.amount!);
  }
  return [...m].map(([k, v]) => [k, round(v)] as [string, number]).sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Money that went out: a task done with an amount, or a cost logged on its own. */
export const isPaid = (c: Completion) => (c.kind === 'done' || c.kind === 'cost') && !!c.amount;

export interface Spending {
  total: number;
  /** Per list, biggest first, each with its items, biggest first. */
  lists: { list: List; total: number; items: { item: Item; total: number }[] }[];
  /** Every payment in the period, newest first. */
  entries: Completion[];
}

/** Money paid between two days (inclusive), optionally for one item. */
export function spending(d: AppData, from: Day, to: Day, itemId?: string): Spending {
  const entries = d.completions
    .filter((c) => isPaid(c) && (!itemId || c.itemId === itemId))
    .filter((c) => {
      const day = toDay(new Date(c.at));
      return day >= from && day <= to;
    })
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const byList = new Map<string, { list: List; total: number; items: Map<string, { item: Item; total: number }> }>();
  let total = 0;
  for (const c of entries) {
    const item = getItem(d, c.itemId);
    const list = item && getList(d, item.listId);
    if (!item || !list) continue;
    total += c.amount!;
    const l = byList.get(list.id) ?? { list, total: 0, items: new Map() };
    l.total += c.amount!;
    const it = l.items.get(item.id) ?? { item, total: 0 };
    it.total += c.amount!;
    l.items.set(item.id, it);
    byList.set(list.id, l);
  }
  const lists = [...byList.values()]
    .map((l) => ({ list: l.list, total: round(l.total), items: [...l.items.values()].map((i) => ({ ...i, total: round(i.total) })).sort((a, b) => b.total - a.total) }))
    .sort((a, b) => b.total - a.total);
  return { total: round(total), lists, entries };
}

/** First and last day of the month or year that holds a day, moved by n periods. */
export function period(kind: 'month' | 'year', day: Day, n = 0): { from: Day; to: Day } {
  if (kind === 'year') {
    const y = Number(day.slice(0, 4)) + n;
    return { from: `${y}-01-01`, to: `${y}-12-31` };
  }
  const from = addToDay(day.slice(0, 7) + '-01', n, 'month');
  return { from, to: monthEnd(from.slice(0, 7)) };
}
