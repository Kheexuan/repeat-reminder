import { useState } from 'preact/hooks';
import { today } from '../core/dates';
import { allTasks, getList, itemName, moveList, type TaskRef } from '../core/ops';
import { itemWordFor } from '../core/templates';
import { ItemCard, itemRows } from './ListView';
import { update, useData } from '../store/store';
import { Avatar, colorVars, Empty, TaskMenu, TaskStatus, urgency } from './parts';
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
  const [menu, setMenu] = useState<TaskRef | null>(null);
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
        <>
          {/* Every list with its items right here, so an item is one tap away. */}
          {lists.map((l) => {
            const rows = itemRows(d, l, t);
            const word = itemWordFor(l);
            return (
              <section key={l.id}>
                <h2 class="sec">
                  <button class="link strong sec-link" onClick={() => go(`/list/${l.id}`)}>
                    {l.emoji} {l.name} ›
                  </button>
                  <span class="spacer" />
                  <button class="link" onClick={() => go(`/list/${l.id}?add=1&t=${Date.now()}`)}>
                    ＋ Add {word}
                  </button>
                </h2>
                {rows.length === 0 && <div class="hint" style={{ padding: '0 22px 12px' }}>No {word}s yet.</div>}
                {rows.map(({ item, mine, top }) => (
                  <ItemCard key={item.id} list={l} item={item} mine={mine} top={top} onMore={setMenu} />
                ))}
              </section>
            );
          })}
          <div class="addcard">
            <button class="link strong" style={{ width: '100%', padding: '6px' }} onClick={() => go('/new')}>
              ＋ New list
            </button>
          </div>
          <TaskMenu r={menu} onClose={() => setMenu(null)} />
        </>
      )}
    </div>
  );
}
