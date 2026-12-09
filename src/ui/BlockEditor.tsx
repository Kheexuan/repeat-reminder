import { useEffect, useRef, useState } from 'preact/hooks';
import { addBlock, deleteList, getList, moveBlock, removeBlock, updateBlock } from '../core/ops';
import { BLOCK_INFO, LIST_EMOJIS, uid } from '../core/templates';
import { COLORS, type Block, type BlockType, type ColorKey, type List } from '../core/types';
import { deletePhoto, useData, update } from '../store/store';
import { Empty, ScheduleEditor, Sheet } from './parts';
import { back, go } from './router';
import { toast } from './toast';

function newBlock(type: BlockType): Block {
  const id = uid();
  const label = { text: 'Text', photo: 'Photo', number: 'Number', choice: 'Choice', date: 'Date', note: 'Note', repeat: 'Task' }[type];
  switch (type) {
    case 'choice':
      return { id, type, label, options: ['Option 1', 'Option 2'] };
    case 'repeat':
      return { id, type, label, emoji: '🔁', schedule: { mode: 'after', every: 1, unit: 'week' } };
    default:
      return { id, type, label } as Block;
  }
}

function ChoiceOptions({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !options.includes(v)) onChange([...options, v]);
    setDraft('');
  };
  return (
    <div>
      <div class="chips" style={{ marginBottom: '8px' }}>
        {options.map((o) => (
          <span class="chip" style={{ background: 'var(--bg)', fontSize: '14px', padding: '4px 4px 4px 10px' }}>
            {o}
            <button class="link" style={{ padding: '0 6px' }} aria-label={`Remove ${o}`} onClick={() => options.length > 1 && onChange(options.filter((x) => x !== o))}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div class="field">
        <input class="left" placeholder="Add an option" value={draft} onInput={(e) => setDraft((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button class="link strong" onClick={add}>
          Add
        </button>
      </div>
    </div>
  );
}

function BlockCard({ list, block, index, fresh }: { list: List; block: Block; index: number; fresh?: boolean }) {
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (fresh) {
      nameRef.current?.focus();
      nameRef.current?.select();
    }
  }, [fresh]);
  const isTitle = block.id === list.titleBlockId;
  const info = BLOCK_INFO[block.type];
  const set = (b: Block) => update((d) => updateBlock(d, list.id, b));
  const [emojiOpen, setEmojiOpen] = useState(false);
  return (
    <div class="blockcard">
      <div class="head">
        {block.type === 'repeat' ? (
          <button class="kind" style={{ border: 0, background: 'none', padding: 0 }} onClick={() => setEmojiOpen(true)} aria-label="Change icon">
            {block.emoji ?? info.emoji}
          </button>
        ) : (
          <span class="kind">{info.emoji}</span>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div class="tag">{isTitle ? 'Item name' : info.name}</div>
          <input ref={nameRef} class="name" value={block.label} placeholder={block.type === 'repeat' ? 'Task name, e.g. Water' : 'Label'} onInput={(e) => set({ ...block, label: (e.target as HTMLInputElement).value } as Block)} />
        </div>
        <div class="tools">
          <button aria-label="Move up" disabled={index === 0} onClick={() => update((d) => moveBlock(d, list.id, block.id, -1))}>
            ↑
          </button>
          <button aria-label="Move down" disabled={index === list.blocks.length - 1} onClick={() => update((d) => moveBlock(d, list.id, block.id, 1))}>
            ↓
          </button>
          {!isTitle && (
            <button
              aria-label="Delete block"
              onClick={() => {
                const used = block.type === 'repeat' ? 'Its schedule and history will be removed from every item.' : 'Its value will be removed from every item.';
                if (confirm(`Delete "${block.label || info.name}"? ${used}`)) update((d) => removeBlock(d, list.id, block.id));
              }}
            >
              🗑️
            </button>
          )}
        </div>
      </div>
      {block.type === 'repeat' && (
        <div class="body">
          <ScheduleEditor value={block.schedule} allowOnceDate={false} onChange={(s) => set({ ...block, schedule: s })} />
          <div class="field">
            <span class="lbl">Remind at</span>
            <input type="time" value={block.time ?? ''} onInput={(e) => set({ ...block, time: (e.target as HTMLInputElement).value || undefined })} />
          </div>
          <div class="hint">{block.time ? '' : 'Empty = your default reminder time. '}Each item can change its own schedule later.</div>
        </div>
      )}
      {block.type === 'choice' && (
        <div class="body">
          <ChoiceOptions options={block.options} onChange={(o) => set({ ...block, options: o })} />
        </div>
      )}
      {block.type === 'number' && (
        <div class="body">
          <div class="field">
            <span class="lbl">Unit (optional)</span>
            <input value={block.unit ?? ''} placeholder="cm, kg, $" onInput={(e) => set({ ...block, unit: (e.target as HTMLInputElement).value || undefined })} />
          </div>
        </div>
      )}
      <Sheet open={emojiOpen} onClose={() => setEmojiOpen(false)} title="Task icon">
        <div style={{ padding: '0 16px' }}>
          <div class="emoji-grid">
            {['🔁', '💧', '🧪', '💊', '🩺', '🧽', '🛢️', '📄', '💳', '🧹', '🛏️', '🧺', '✂️', '🦷', '🐾', '🌿', '🔋', '🗑️', '🚿', '🍽️', '📞', '🎂', '🏃', '⭐'].map((e) => (
              <button class={block.type === 'repeat' && block.emoji === e ? 'on' : ''} onClick={() => (set({ ...block, emoji: e } as Block), setEmojiOpen(false))}>
                {e}
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}

export function BlockEditor({ id, isNew }: { id: string; isNew: boolean }) {
  const d = useData();
  const list = getList(d, id);
  const [picker, setPicker] = useState(false);
  const [look, setLook] = useState(isNew);
  const [fresh, setFresh] = useState<string | null>(null);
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
  const itemCount = d.items.filter((i) => i.listId === id).length;

  return (
    <div class="page">
      <div class="topbar">
        <span />
        <button class="link strong" onClick={() => (isNew ? go(`/list/${id}?add=1`) : back(`/list/${id}`))}>
          Done
        </button>
      </div>
      <h1 class="big">{isNew ? 'Build your list' : 'Edit blocks'}</h1>
      <div class="sub">Each block is a slot every item in this list gets. Repeat blocks make reminders.</div>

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

      <h2 class="sec">Blocks</h2>
      {list.blocks.map((b, i) => (
        <BlockCard key={b.id} list={list} block={b} index={i} fresh={b.id === fresh} />
      ))}
      <div class="addcard" style={{ textAlign: 'center' }}>
        <button class="link strong" style={{ width: '100%' }} onClick={() => setPicker(true)}>
          ＋ Add block
        </button>
      </div>

      {!isNew && (
        <div style={{ padding: '10px 16px' }}>
          <button
            class="btn danger block"
            onClick={() => {
              if (!confirm(`Delete "${list.name}" and its ${itemCount} item${itemCount === 1 ? '' : 's'}? This can't be undone.`)) return;
              const photoBlocks = list.blocks.filter((b) => b.type === 'photo').map((b) => b.id);
              for (const it of d.items.filter((i) => i.listId === id))
                for (const b of photoBlocks) if (typeof it.values[b] === 'string') deletePhoto(it.values[b] as string);
              update((x) => deleteList(x, id));
              toast(`Deleted ${list.name}`);
              go('/lists');
            }}
          >
            Delete this list
          </button>
        </div>
      )}

      <Sheet open={picker} onClose={() => setPicker(false)} title="Add a block">
        <div class="menu">
          {(['repeat', 'text', 'number', 'choice', 'date', 'photo', 'note'] as BlockType[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                const nb = newBlock(t);
                update((x) => addBlock(x, id, nb));
                setFresh(nb.id);
                setPicker(false);
              }}
            >
              <span class="emo">{BLOCK_INFO[t].emoji}</span>
              <span>
                {BLOCK_INFO[t].name}
                <small>{BLOCK_INFO[t].hint}</small>
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
