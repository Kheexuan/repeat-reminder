import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { formatDay, MONTH_NAMES, toDay, today } from '../core/dates';
import { monthMoney, period, spending } from '../core/money';
import { getItem, getList, itemName, repeatBlocks } from '../core/ops';
import { useData } from '../store/store';
import { Avatar, colorVars, Empty, money, Seg } from './parts';
import { back, go } from './router';

/** Where the money went: by month or year, per list and per item. */
export function Spending() {
  const d = useData();
  const t = today();
  const [kind, setKind] = useState<'month' | 'year'>('month');
  const [n, setN] = useState(0);
  const p = period(kind, t, n);
  const s = spending(d, p.from, p.to);
  const label = kind === 'year' ? p.from.slice(0, 4) : `${MONTH_NAMES[Number(p.from.slice(5, 7)) - 1]}${p.from.slice(0, 4) === t.slice(0, 4) ? '' : ' ' + p.from.slice(0, 4)}`;
  const now = monthMoney(d);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div class="page">
      <div class="topbar">
        <button class="link" onClick={() => back('/today')}>
          ‹ Back
        </button>
      </div>
      <h1 class="big">Spending</h1>

      <div class="toolbar" style={{ justifyContent: 'space-between' }}>
        <Seg left value={kind} options={[['month', 'Month'], ['year', 'Year']]} onChange={(k) => (setKind(k), setN(0))} />
      </div>

      <div class="spend-head">
        <button class="nav" aria-label="Earlier" onClick={() => setN(n - 1)}>
          ‹
        </button>
        <div>
          <span>{label}</span>
          <b>{money(s.total)}</b>
          {kind === 'month' && n === 0 && now.toPay > 0 && <small>{money(now.toPay)} still to pay</small>}
        </div>
        <button class="nav" aria-label="Later" disabled={n >= 0} onClick={() => setN(n + 1)}>
          ›
        </button>
      </div>

      {s.entries.length === 0 && <Empty emoji="💰" title="Nothing paid" text="Costs show up here when you tick off a task with an amount, or log a cost on an item's page." />}

      {s.lists.map((l) => (
        <div class="spend-list" key={l.list.id} style={colorVars(l.list)}>
          <div class="spend-row head">
            <span class="emo">{l.list.emoji}</span>
            <span class="t">{l.list.name}</span>
            <span class="v">{money(l.total)}</span>
          </div>
          {l.items.map((i) => (
            <Fragment key={i.item.id}>
              <button class="spend-row" onClick={() => setOpen(open === i.item.id ? null : i.item.id)}>
                <Avatar list={l.list} item={i.item} />
                <span class="t">{itemName(l.list, i.item)}</span>
                <span class="v">{money(i.total)}</span>
                <span class="chev">{open === i.item.id ? '▾' : '›'}</span>
              </button>
              {open === i.item.id && (
                <div class="spend-entries">
                  {s.entries
                    .filter((c) => c.itemId === i.item.id)
                    .map((c) => {
                      const b = repeatBlocks(i.item).find((x) => x.id === c.blockId);
                      return (
                        <div class="spend-entry" key={c.id}>
                          <span class="emo">{c.kind === 'cost' ? '💰' : b?.emoji ?? '✓'}</span>
                          <span class="t">{c.kind === 'cost' ? c.label : b?.label || 'Done'}</span>
                          <span class="d">{formatDay(toDay(new Date(c.at)), t)}</span>
                          <span class="v">{money(c.amount!)}</span>
                        </div>
                      );
                    })}
                  <button class="link strong" style={{ padding: '6px 0 2px' }} onClick={() => go(`/item/${i.item.id}`)}>
                    Open {itemName(l.list, i.item)} ›
                  </button>
                </div>
              )}
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Small "spent" line for an item's page. */
export function ItemSpent({ itemId }: { itemId: string }) {
  const d = useData();
  const t = today();
  const item = getItem(d, itemId);
  if (!item || !getList(d, item.listId)) return null;
  const y = period('year', t);
  const m = period('month', t);
  const year = spending(d, y.from, y.to, itemId).total;
  if (!year) return null;
  const month = spending(d, m.from, m.to, itemId).total;
  return (
    <button class="spent-line" onClick={() => go('/spending')}>
      💰 {money(year)} spent this year{month && month !== year ? ` · ${money(month)} this month` : ''} <span class="chev">›</span>
    </button>
  );
}
