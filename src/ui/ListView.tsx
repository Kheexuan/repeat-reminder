import { useState } from 'preact/hooks';
import { formatDay, today } from '../core/dates';
import { allTasks, completeMany, getList, itemName, undoCompletion, type TaskRef } from '../core/ops';
import { scheduleChip } from '../core/schedule';
import { itemWordFor } from '../core/templates';
import type { Item, List } from '../core/types';
import { update, useData } from '../store/store';
import { AddItemForm } from './fields';
import { Avatar, colorVars, Empty, quickDone, Seg, TaskMenu, TaskStatus, Tick, urgency } from './parts';
import { back, canGoBack, go } from './router';
import { toast } from './toast';

function chipsFor(list: List, item: Item, tasks: TaskRef[]): string[] {
  const t = today();
  const out: string[] = [];
  for (const r of tasks) out.push(`${r.block.emoji ?? '🔁'} ${scheduleChip(r.schedule, t)}`);
  for (const b of list.blocks) {
    if (b.id === list.titleBlockId) continue;
    const v = item.values[b.id];
    if (v === undefined || v === '' || v === null) continue;
    if (b.type === 'choice') out.push(`${b.label}: ${v}`);
    else if (b.type === 'number') out.push(`${b.label}: ${v}${b.unit ? ' ' + b.unit : ''}`);
    else if (b.type === 'text' && String(v).length <= 20) out.push(String(v));
    else if (b.type === 'date') out.push(`${b.label}: ${formatDay(String(v), t)}`);
  }
  return out;
}

type Sort = 'due' | 'name' | 'new';

function ItemCard({ list, item, mine, top, onMore, dim }: { list: List; item: Item; mine: TaskRef[]; top?: TaskRef; onMore: (r: TaskRef) => void; dim?: boolean }) {
  return (
    <div class="card tap" style={{ ...colorVars(list), opacity: dim ? 0.6 : 1 }} onClick={() => go(`/item/${item.id}`)}>
      <Avatar list={list} item={item} />
      <div class="txt">
        <div class="t1">{itemName(list, item)}</div>
        <div class="chips">
          {chipsFor(list, item, mine).map((c) => (
            <span class="chip">{c}</span>
          ))}
        </div>
        {top ? (
          <>
            <TaskStatus r={top} />
            {mine.length > 1 && <div class="t2">{top.block.label || 'Next'}</div>}
          </>
        ) : (
          <div class="when">{dim ? '📦 Archived' : mine.some((r) => r.task.paused) ? '⏸️ Paused' : mine.length ? 'Nothing scheduled' : ''}</div>
        )}
      </div>
      {top && !dim && (
        <>
          <button class="more" aria-label="More options" onClick={(e) => (e.stopPropagation(), onMore(top))}>
            ⋯
          </button>
          <Tick label={top.title} onDone={() => quickDone(top)} />
        </>
      )}
    </div>
  );
}

export function ListView({ id, openAdd }: { id: string; openAdd: boolean }) {
  const d = useData();
  const list = getList(d, id);
  const [adding, setAdding] = useState(openAdd);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<TaskRef | null>(null);
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('sort-' + id) as Sort) || 'due');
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
  const rows = live
    .filter(match)
    .map((item) => {
      const mine = tasks.filter((r) => r.item.id === item.id);
      const active = mine.filter((r) => !r.task.paused && (r.task.nextDue || r.schedule.mode === 'count'));
      const top = [...active].sort((a, b) => urgency(b, t) - urgency(a, t))[0];
      return { item, mine, top };
    })
    .sort((a, b) => {
      if (sort === 'name') return itemName(list, a.item).localeCompare(itemName(list, b.item));
      if (sort === 'new') return a.item.createdAt < b.item.createdAt ? 1 : -1;
      return (b.top ? urgency(b.top, t) : -2) - (a.top ? urgency(a.top, t) : -2) || itemName(list, a.item).localeCompare(itemName(list, b.item));
    });
  // Everything due now that can be done in one tap (not count tasks: those need a reading).
  const dueNow = tasks.filter((r) => !r.item.archived && !r.task.paused && r.schedule.mode !== 'count' && r.task.nextDue && r.task.nextDue <= t);
  const dueLabels = [...new Set(dueNow.map((r) => r.block.label || 'Do'))];

  const doAll = () => {
    const cs = update((x) => completeMany(x, dueNow.map((r) => ({ itemId: r.item.id, blockId: r.block.id }))));
    navigator.vibrate?.(20);
    toast(`Done: ${cs.length} ${cs.length === 1 ? word : word + 's'}`, 'Undo', () => update((x) => cs.forEach((c) => undoCompletion(x, c.id))));
  };

  return (
    <div class="page" style={colorVars(list)}>
      <div class="topbar">
        <button class="link" onClick={() => back('/lists')}>
          ‹ {canGoBack() ? 'Back' : 'Lists'}
        </button>
        <button class="link strong" onClick={() => go(`/list/${id}/edit`)}>
          Edit blocks
        </button>
      </div>
      <h1 class="big">
        {list.emoji} {list.name}
      </h1>
      <div class="sub">
        {live.length} {live.length === 1 ? word : word + 's'}
        {dueNow.length > 0 && ` · ${dueNow.length} due now`}
      </div>

      {live.length > 1 && (
        <div class="toolbar">
          {dueNow.length > 1 && (
            <button class="btn" onClick={doAll}>
              ✓ {dueLabels.length === 1 ? dueLabels[0] : 'Do'} all {dueNow.length}
            </button>
          )}
          <span class="spacer" />
          <Seg
            value={sort}
            options={[['due', 'Due'], ['name', 'A–Z'], ['new', 'New']]}
            onChange={(v) => {
              setSort(v);
              localStorage.setItem('sort-' + id, v);
            }}
          />
        </div>
      )}

      {live.length > 8 && (
        <div class="searchbox">
          <input type="search" placeholder={`Find a ${word}…`} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
      )}

      {live.length === 0 && !adding && (
        <Empty emoji={list.emoji} title={`No ${word}s yet`} text={`Add your first ${word}. You only need a name — the schedule comes from this list.`} />
      )}

      {rows.map(({ item, mine, top }) => (
        <ItemCard key={item.id} list={list} item={item} mine={mine} top={top} onMore={setMenu} />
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
            {showArchived ? '▾' : '▸'} Archived ({archived.length})
          </button>
          {showArchived &&
            archived.filter(match).map((item) => <ItemCard key={item.id} list={list} item={item} mine={[]} onMore={setMenu} dim />)}
        </>
      )}
      <TaskMenu r={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
