import { useState } from 'preact/hooks';
import { today } from '../core/dates';
import { allTasks, getList, itemName, moveList } from '../core/ops';
import { update, useData } from '../store/store';
import { Avatar, colorVars, Empty, TaskStatus, urgency } from './parts';
import { go } from './router';

/** Finds items across every list by name or any text detail. */
function SearchResults({ q }: { q: string }) {
  const d = useData();
  const t = today();
  const needle = q.toLowerCase();
  const tasks = allTasks(d, true);
  const hits = d.items
    .filter((item) => {
      const list = getList(d, item.listId);
      if (!list) return false;
      if (itemName(list, item).toLowerCase().includes(needle)) return true;
      return Object.values(item.values).some((v) => typeof v === 'string' && !v.startsWith('p-') && v.toLowerCase().includes(needle));
    })
    .slice(0, 40);
  if (!hits.length) return <div class="hint" style={{ padding: '6px 22px' }}>Nothing matches "{q}".</div>;
  return (
    <>
      {hits.map((item) => {
        const list = getList(d, item.listId)!;
        const top = tasks.filter((r) => r.item.id === item.id && !r.task.paused).sort((a, b) => urgency(b, t) - urgency(a, t))[0];
        return (
          <div class="card tap" style={{ ...colorVars(list), opacity: item.archived ? 0.6 : 1 }} onClick={() => go(`/item/${item.id}`)}>
            <Avatar list={list} item={item} />
            <div class="txt">
              <div class="t1">{itemName(list, item)}</div>
              <div class="t2">
                {list.emoji} {list.name}
                {item.archived && ' · archived'}
              </div>
              {top && !item.archived && <TaskStatus r={top} />}
            </div>
          </div>
        );
      })}
    </>
  );
}

export function Lists() {
  const d = useData();
  const t = today();
  const [q, setQ] = useState('');
  const [reorder, setReorder] = useState(false);
  const tasks = allTasks(d).filter((r) => r.task.nextDue && !r.task.paused);
  const lists = [...d.lists].sort((a, b) => a.order - b.order);
  return (
    <div class="page">
      <div class="topbar" style={{ paddingTop: '14px' }}>
        <h1 class="big" style={{ padding: '0 6px' }}>
          Your lists
        </h1>
        {lists.length > 1 && (
          <button class="link strong" onClick={() => setReorder(!reorder)}>
            {reorder ? 'Done' : 'Reorder'}
          </button>
        )}
      </div>
      {lists.length > 0 && !reorder && (
        <div class="searchbox">
          <input type="search" placeholder="Search everything…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
      )}
      {q.trim() ? (
        <SearchResults q={q.trim()} />
      ) : lists.length === 0 ? (
        <Empty emoji="🗂️" title="No lists yet" text="Lists hold the things you look after: plants, pets, the car, bills.">
          <button class="btn" onClick={() => go('/new')}>
            Make a list
          </button>
        </Empty>
      ) : reorder ? (
        <div class="menu">
          {lists.map((l, i) => (
            <div class="field" style={{ padding: '6px 14px', margin: 0, borderBottom: '1px solid var(--line)', borderRadius: 0 }} key={l.id}>
              <span style={{ fontSize: '22px' }}>{l.emoji}</span>
              <span style={{ flex: 1, fontWeight: 800 }}>{l.name}</span>
              <div class="seg">
                <button disabled={i === 0} aria-label={`Move ${l.name} up`} onClick={() => update((x) => moveList(x, l.id, -1))}>
                  ↑
                </button>
                <button disabled={i === lists.length - 1} aria-label={`Move ${l.name} down`} onClick={() => update((x) => moveList(x, l.id, 1))}>
                  ↓
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div class="grid">
          {lists.map((l) => {
            const items = d.items.filter((i) => i.listId === l.id && !i.archived).length;
            const due = tasks.filter((r) => r.list.id === l.id && r.task.nextDue! <= t).length;
            return (
              <button class="tile" style={colorVars(l)} onClick={() => go(`/list/${l.id}`)} key={l.id}>
                <span class="emo">{l.emoji}</span>
                <span>
                  <div class="name">{l.name}</div>
                  <div class="count">
                    {items} {items === 1 ? l.itemWord || 'item' : (l.itemWord || 'item') + 's'}
                    {due > 0 && (
                      <>
                        {' · '}
                        <b>{due} due</b>
                      </>
                    )}
                  </div>
                </span>
              </button>
            );
          })}
          <button class="tile add" onClick={() => go('/new')}>
            <span style={{ fontSize: '28px' }}>＋</span>New list
          </button>
        </div>
      )}
    </div>
  );
}
