import { useState } from 'preact/hooks';
import { today } from '../core/dates';
import { allTasks, getList, itemName, type TaskRef } from '../core/ops';
import { itemWordFor } from '../core/templates';
import type { AppData, Item, List } from '../core/types';
import { useData } from '../store/store';
import { AddItemForm } from './fields';
import { Avatar, bySoonest, colorVars, Empty, TaskStatus } from './parts';
import { back, canGoBack, go } from './router';

export function ItemCard({ list, item, mine, top, dim }: { list: List; item: Item; mine: TaskRef[]; top?: TaskRef; dim?: boolean }) {
  return (
    <div class="card tap" style={{ ...colorVars(list), opacity: dim ? 0.6 : 1 }} onClick={() => go(`/item/${item.id}`)}>
      <Avatar list={list} item={item} />
      <div class="txt">
        <div class="t1">{itemName(list, item)}</div>
        {top ? (
          <>
            {top.block.label && (
              <div class="t2">
                {top.block.emoji ?? '🔁'} {top.block.label}
              </div>
            )}
            <TaskStatus r={top} />
          </>
        ) : (
          <div class="when">{dim ? '📦 Archived' : mine.some((r) => r.task.paused) ? '⏸️ Paused' : mine.length ? 'Nothing scheduled' : 'No tasks yet'}</div>
        )}
      </div>
      {/* Lists are for looking and changing; ticking off happens on Today or the item's page. */}
      <span class="chev-big" aria-hidden="true">›</span>
    </div>
  );
}

/** A list's live items with the task each shows (the soonest), soonest first. */
export function itemRows(d: AppData, list: List, t: string, match: (i: Item) => boolean = () => true) {
  const tasks = allTasks(d, true).filter((r) => r.list.id === list.id);
  return d.items
    .filter((i) => i.listId === list.id && !i.archived && match(i))
    .map((item) => {
      const mine = tasks.filter((r) => r.item.id === item.id);
      const active = mine.filter((r) => !r.task.paused && (r.task.nextDue || r.schedule.mode === 'count'));
      // The card shows whichever task comes up first.
      const top = [...active].sort(bySoonest(t))[0];
      return { item, mine, top };
    })
    .sort((a, b) => {
      if (a.top && b.top) return bySoonest(t)(a.top, b.top) || itemName(list, a.item).localeCompare(itemName(list, b.item));
      return (a.top ? 0 : 1) - (b.top ? 0 : 1) || itemName(list, a.item).localeCompare(itemName(list, b.item));
    });
}

export function ListView({ id, openAdd }: { id: string; openAdd: boolean }) {
  const d = useData();
  const list = getList(d, id);
  const [adding, setAdding] = useState(openAdd);
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  if (!list)
    return (
      <div class="page">
        <Empty emoji="🤔" title="This list is gone">
          <button class="btn" onClick={() => go('/lists')}>
            Back to lists
          </button>
        </Empty>
      </div>
    );
  const t = today();
  const word = itemWordFor(list);
  const tasks = allTasks(d, true).filter((r) => r.list.id === id);
  const listItems = d.items.filter((i) => i.listId === id);
  const live = listItems.filter((i) => !i.archived);
  const archived = listItems.filter((i) => i.archived);
  const match = (i: Item) => !q || itemName(list, i).toLowerCase().includes(q.toLowerCase());
  const rows = itemRows(d, list, t, match);
  // Everything due now that can be done in one tap (not count tasks: those need a reading).
  const dueNow = tasks.filter((r) => !r.item.archived && !r.task.paused && r.schedule.mode !== 'count' && r.task.nextDue && r.task.nextDue <= t);

  return (
    <div class="page" style={colorVars(list)}>
      <div class="topbar">
        <button class="link" onClick={() => back('/lists')}>
          ‹ {canGoBack() ? 'Back' : 'Lists'}
        </button>
        <button class="link strong" onClick={() => go(`/list/${id}/edit`)}>
          Edit list
        </button>
      </div>
      <h1 class="big">
        {list.emoji} {list.name}
      </h1>
      <div class="sub">
        {live.length} {live.length === 1 ? word : word + 's'}
        {dueNow.length > 0 && ` · ${dueNow.length} due now`}
      </div>



      {live.length > 8 && (
        <div class="searchbox">
          <input type="search" placeholder={`Find a ${word}…`} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
      )}

      {live.length === 0 && !adding && (
        <Empty emoji={list.emoji} title={`No ${word}s yet`} text={`Add your first ${word}. It comes with tasks ready to go.`} />
      )}

      {rows.map(({ item, mine, top }) => (
        <ItemCard key={item.id} list={list} item={item} mine={mine} top={top} />
      ))}

      <div class="addcard">
        {adding ? (
          <>
            <div class="h">＋ Add a {word}</div>
            <AddItemForm list={list} onCancel={() => setAdding(false)} />
          </>
        ) : (
          <button class="link strong" style={{ width: '100%', padding: '6px' }} onClick={() => setAdding(true)}>
            ＋ Add {word}
          </button>
        )}
      </div>

      {archived.length > 0 && (
        <>
          <button class="collapser" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? '▾' : '▸'} {list.kind === 'oneoff' ? 'Done' : 'Archived'} ({archived.length})
          </button>
          {showArchived &&
            archived.filter(match).map((item) => <ItemCard key={item.id} list={list} item={item} mine={[]} dim />)}
        </>
      )}
    </div>
  );
}
