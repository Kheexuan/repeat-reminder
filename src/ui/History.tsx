import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { formatDay, toDay, today, type Day } from '../core/dates';
import { getItem, getList, itemName, repeatBlocks, stats, taskTitle } from '../core/ops';
import { formatCount } from '../core/schedule';
import type { Completion } from '../core/types';
import { useData } from '../store/store';
import { paidByMonth } from '../core/money';
import { Avatar, colorVars, doneTime, Empty, money } from './parts';
import { MONTH_NAMES } from '../core/dates';
import { back, go } from './router';

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div class="stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

export function History() {
  const d = useData();
  const t = today();
  const [listId, setListId] = useState<string>('all');
  const [limit, setLimit] = useState(60);
  const s = stats(d);
  const paid = paidByMonth(d).slice(0, 6);

  const entries = d.completions
    .filter((c) => {
      if (listId === 'all') return true;
      return getItem(d, c.itemId)?.listId === listId;
    })
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const shown = entries.slice(0, limit);
  const byDay = new Map<Day, Completion[]>();
  for (const c of shown) {
    const day = toDay(new Date(c.at));
    byDay.set(day, [...(byDay.get(day) ?? []), c]);
  }
  const dayName = (day: Day) => (day === t ? 'Today' : day === toDay(new Date(Date.now() - 86400000)) ? 'Yesterday' : formatDay(day, t));

  return (
    <div class="page">
      <div class="topbar">
        <button class="link" onClick={() => back('/settings')}>
          ‹ Back
        </button>
      </div>
      <h1 class="big">History</h1>

      <div class="stats">
        <Stat value={String(s.doneWeek)} label="done this week" />
        <Stat value={String(s.doneMonth)} label="in 30 days" />
        <Stat value={s.onTime === null ? '–' : `${Math.round(s.onTime * 100)}%`} label="on time" />
        <Stat value={`${s.streak}🔥`} label={s.streak === 1 ? 'day streak' : 'days streak'} />
      </div>

      {paid.length > 0 && (
        <button class="moneybar" onClick={() => go('/spending')}>
          <span class="emo">💰</span>
          <span class="txt">
            <b>Spending</b>
            <span>
              {MONTH_NAMES[Number(paid[0][0].slice(5)) - 1]}: {money(paid[0][1])} · by list and by item
            </span>
          </span>
          <span class="chev">›</span>
        </button>
      )}

      {s.top.length > 0 && (
        <>
          <h2 class="sec">Most done (90 days)</h2>
          <div class="panel">
            {s.top.map((x) => {
              const item = getItem(d, x.itemId);
              const list = item && getList(d, item.listId);
              const block = list && repeatBlocks(item).find((b) => b.id === x.blockId);
              if (!item || !list || !block) return null;
              return (
                <button class="field" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }} onClick={() => go(`/item/${item.id}`)}>
                  <span>
                    {block.emoji ?? list.emoji} {taskTitle(block, list, item)}
                  </span>
                  <span class="val">{x.count}×</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {d.lists.length > 1 && (
        <div class="toolbar" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>
          <div class="seg left" style={{ flexWrap: 'nowrap' }}>
            <button class={listId === 'all' ? 'on' : ''} onClick={() => setListId('all')}>
              All
            </button>
            {d.lists.map((l) => (
              <button class={listId === l.id ? 'on' : ''} style={{ whiteSpace: 'nowrap' }} onClick={() => setListId(l.id)}>
                {l.emoji} {l.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {entries.length === 0 && <Empty emoji="📖" title="Nothing yet" text="Things you mark done show up here." />}
      {[...byDay.entries()].map(([day, cs]) => (
        <Fragment key={day}>
          <h2 class="sec">
            {dayName(day)} <span class="pill">{cs.filter((c) => c.kind === 'done').length}</span>
          </h2>
          {cs.map((c) => {
            const item = getItem(d, c.itemId);
            const list = item && getList(d, item.listId);
            const block = list && repeatBlocks(item).find((b) => b.id === c.blockId);
            if (item && list && c.kind === 'cost')
              return (
                <div class="card tap" style={{ ...colorVars(list), padding: '10px 14px' }} onClick={() => go(`/item/${item.id}`)}>
                  <Avatar list={list} item={item} />
                  <div class="txt">
                    <div class="t1">
                      💰 {c.label} · {itemName(list, item)}
                    </div>
                    <div class="t2">
                      {doneTime(c)}
                      {doneTime(c) ? ' · ' : ''}
                      {money(c.amount ?? 0)}
                    </div>
                    {c.note && <div class="t2" style={{ opacity: 1 }}>📝 {c.note}</div>}
                  </div>
                </div>
              );
            if (!item || !list || !block) return null;
            const late = c.kind === 'done' && c.dueWas && day > c.dueWas;
            return (
              <div class="card tap" style={{ ...colorVars(list), padding: '10px 14px' }} onClick={() => go(`/item/${item.id}`)}>
                <Avatar list={list} item={item} />
                <div class="txt">
                  <div class="t1">
                    {c.kind === 'done' ? '✓' : '⏭️'} {taskTitle(block, list, item) || itemName(list, item)}
                  </div>
                  <div class="t2">
                    {doneTime(c)}
                    {c.kind === 'skip' && ' · skipped'}
                    {late && ' · late'}
                    {c.reading !== undefined && block.schedule.mode === 'count' && ` · ${formatCount(c.reading, block.schedule.unit)}`}
                    {c.amount ? ` · ${money(c.amount)}` : ''}
                  </div>
                  {c.note && <div class="t2" style={{ opacity: 1 }}>📝 {c.note}</div>}
                </div>
              </div>
            );
          })}
        </Fragment>
      ))}
      {entries.length > limit && (
        <div style={{ textAlign: 'center' }}>
          <button class="link strong" onClick={() => setLimit(limit + 100)}>
            Show more
          </button>
        </div>
      )}
    </div>
  );
}
