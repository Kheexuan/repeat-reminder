import { useState } from 'preact/hooks';
import { addToDay, daysInMonth, formatDay, MONTH_NAMES, parseDay, toDay, today, type Day } from '../core/dates';
import { allTasks, getItem, getList, itemName, repeatBlocks, taskTitle, type TaskRef } from '../core/ops';
import { projectDays } from '../core/schedule';
import { COLORS, type Completion } from '../core/types';
import { useData } from '../store/store';
import { Avatar, colorVars, Empty, quickDone, Tick } from './parts';
import { go } from './router';

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function Calendar() {
  const d = useData();
  const t = today();
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<Day>(t);
  const now = parseDay(t);
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const y = first.getFullYear(), m = first.getMonth();
  const monthStart = toDay(first);
  const monthEnd = toDay(new Date(y, m, daysInMonth(y, m)));

  // Expected due days this month, assuming things are done on time. Overdue ones sit on today.
  const tasks = allTasks(d).filter((r) => !r.task.paused && r.task.nextDue);
  const due = new Map<Day, TaskRef[]>();
  const add = (day: Day, r: TaskRef) => due.set(day, [...(due.get(day) ?? []), r]);
  for (const r of tasks) {
    if (r.task.nextDue! < t) {
      if (t >= monthStart && t <= monthEnd) add(t, r);
      for (const day of projectDays(r.schedule, r.task, t > monthStart ? addToDay(t, 1, 'day') : monthStart, monthEnd)) if (day > t) add(day, r);
    } else for (const day of projectDays(r.schedule, r.task, monthStart, monthEnd)) add(day, r);
  }
  const done = new Map<Day, Completion[]>();
  for (const c of d.completions) {
    if (c.kind !== 'done') continue;
    const day = toDay(new Date(c.at));
    if (day >= monthStart && day <= monthEnd) done.set(day, [...(done.get(day) ?? []), c]);
  }

  const lead = (first.getDay() + 6) % 7; // Monday first
  const cells: (Day | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth(y, m) }, (_, i) => toDay(new Date(y, m, i + 1)))];
  while (cells.length % 7) cells.push(null);

  const pickedDue = (due.get(picked) ?? []).sort((a, b) => a.title.localeCompare(b.title));
  const pickedDone = (done.get(picked) ?? d.completions.filter((c) => c.kind === 'done' && toDay(new Date(c.at)) === picked)).sort((a, b) => (a.at < b.at ? -1 : 1));

  if (d.lists.length === 0)
    return (
      <div class="page">
        <h1 class="big" style={{ paddingTop: '14px' }}>
          Calendar
        </h1>
        <Empty emoji="📅" title="Nothing to show yet" text="Make a list first, and what's coming up shows here." />
      </div>
    );

  return (
    <div class="page">
      <div class="topbar">
        <button class="link" aria-label="Previous month" onClick={() => setOffset(offset - 1)}>
          ‹ {MONTH_NAMES[(m + 11) % 12].slice(0, 3)}
        </button>
        {offset !== 0 && (
          <button
            class="link strong"
            onClick={() => {
              setOffset(0);
              setPicked(t);
            }}
          >
            Today
          </button>
        )}
        <button class="link" aria-label="Next month" onClick={() => setOffset(offset + 1)}>
          {MONTH_NAMES[(m + 1) % 12].slice(0, 3)} ›
        </button>
      </div>
      <h1 class="big">
        {MONTH_NAMES[m]} {y !== now.getFullYear() ? y : ''}
      </h1>

      <div class="cal">
        {WEEK.map((w) => (
          <div class="wd">{w}</div>
        ))}
        {cells.map((day) => {
          if (!day) return <div />;
          const items = due.get(day) ?? [];
          const did = done.get(day)?.length ?? 0;
          const cls = ['cell', day === t ? 'today' : '', day === picked ? 'on' : '', day < t ? 'past' : ''].join(' ');
          return (
            <button class={cls} onClick={() => setPicked(day)} aria-label={`${formatDay(day, t)}: ${items.length} due, ${did} done`}>
              <span class="n">{parseDay(day).getDate()}</span>
              <span class="dots">
                {items.slice(0, 4).map((r) => (
                  <i style={{ background: COLORS[r.list.color].ink }} />
                ))}
                {items.length > 4 && <b>+</b>}
              </span>
              {did > 0 && <span class="did">✓{did > 1 ? did : ''}</span>}
            </button>
          );
        })}
      </div>

      <h2 class="sec">{picked === t ? 'Today' : formatDay(picked, t)}</h2>
      {pickedDue.length === 0 && pickedDone.length === 0 && <div class="hint" style={{ padding: '0 22px' }}>{picked < t ? 'Nothing done that day.' : 'Nothing due.'}</div>}
      {pickedDue.map((r) => (
        <div class="card tap" style={colorVars(r.list)} onClick={() => go(`/item/${r.item.id}`)}>
          <Avatar list={r.list} item={r.item} />
          <div class="txt">
            <div class="t1">
              {r.block.emoji ? r.block.emoji + ' ' : ''}
              {r.title}
            </div>
            <div class="when">{r.task.nextDue! < t && picked === t ? 'Overdue' : picked > (r.task.nextDue ?? t) ? 'Expected, if done on time' : 'Due'}</div>
          </div>
          {picked === t && <Tick label={r.title} onDone={() => quickDone(r)} />}
        </div>
      ))}
      {pickedDone.length > 0 && (
        <>
          <div class="hint" style={{ padding: '6px 22px 6px', fontWeight: 700 }}>
            Done
          </div>
          {pickedDone.map((c) => {
            const item = getItem(d, c.itemId);
            const list = item && getList(d, item.listId);
            const block = list && repeatBlocks(list).find((b) => b.id === c.blockId);
            if (!item || !list || !block) return null;
            return (
              <div class="card tap" style={{ ...colorVars(list), opacity: 0.75 }} onClick={() => go(`/item/${item.id}`)}>
                <Avatar list={list} item={item} />
                <div class="txt">
                  <div class="t1">✓ {taskTitle(block, list, item) || itemName(list, item)}</div>
                  <div class="t2">
                    {new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {c.note && ` · 📝 ${c.note}`}
                  </div>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
