import { useState } from 'preact/hooks';
import { deleteList, getList } from '../core/ops';
import { LIST_EMOJIS } from '../core/templates';
import { COLORS, type ColorKey, type List } from '../core/types';
import { deletePhoto, useData, update } from '../store/store';
import { Empty } from './parts';
import { back, go } from './router';
import { toast } from './toast';

/** A list's name, look and delete. Blocks live on each item now. */
export function ListSettings({ id, isNew }: { id: string; isNew: boolean }) {
  const d = useData();
  const list = getList(d, id);
  const [look, setLook] = useState(isNew);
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
  const setList = (patch: Partial<List>) =>
    update((x) => {
      const l = getList(x, id);
      if (l) Object.assign(l, patch);
    });
  const items = d.items.filter((i) => i.listId === id);

  return (
    <div class="page">
      <div class="topbar">
        <span />
        <button class="link strong" onClick={() => (isNew ? go(`/list/${id}?add=1`) : back(`/list/${id}`))}>
          Done
        </button>
      </div>
      <h1 class="big">{isNew ? 'Name your list' : 'Edit list'}</h1>
      <div class="sub">Blocks like "Water every 7 days" are added on each {list.itemWord || 'item'}'s own page.</div>

      <div class="panel">
        <div class="field">
          <label>List name</label>
          <input value={list.name} onInput={(e) => setList({ name: (e.target as HTMLInputElement).value })} />
        </div>
        <div class="field">
          <label>One item is a…</label>
          <input value={list.itemWord ?? ''} placeholder="item" onInput={(e) => setList({ itemWord: (e.target as HTMLInputElement).value.trim() || undefined })} />
        </div>
        <div class="field" onClick={() => setLook(!look)} style={{ cursor: 'pointer' }}>
          <label>Icon & colour</label>
          <span class="val">
            {list.emoji} <span style={{ display: 'inline-block', width: '18px', height: '18px', borderRadius: '50%', background: COLORS[list.color].bg, verticalAlign: 'middle' }} />
          </span>
        </div>
        {look && (
          <div style={{ paddingBottom: '10px' }}>
            <div class="emoji-grid">
              {LIST_EMOJIS.map((e) => (
                <button class={list.emoji === e ? 'on' : ''} onClick={() => setList({ emoji: e })}>
                  {e}
                </button>
              ))}
            </div>
            <div class="swatches">
              {(Object.keys(COLORS) as ColorKey[]).map((c) => (
                <button class={list.color === c ? 'on' : ''} style={{ background: COLORS[c].bg }} aria-label={c} onClick={() => setList({ color: c })} />
              ))}
            </div>
          </div>
        )}
      </div>

      {!isNew && (
        <div style={{ padding: '10px 16px' }}>
          <button
            class="btn danger block"
            onClick={() => {
              if (!confirm(`Delete "${list.name}" and its ${items.length} item${items.length === 1 ? '' : 's'}? This can't be undone.`)) return;
              for (const it of items) for (const b of it.blocks) if (b.type === 'photo' && typeof it.values[b.id] === 'string') deletePhoto(it.values[b.id] as string);
              update((x) => deleteList(x, id));
              toast(`Deleted ${list.name}`);
              go('/lists');
            }}
          >
            Delete this list
          </button>
        </div>
      )}
    </div>
  );
}
