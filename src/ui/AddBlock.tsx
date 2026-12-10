import { useEffect, useState } from 'preact/hooks';
import { addItemBlock, starterBlocks } from '../core/ops';
import { BLOCK_INFO, uid } from '../core/templates';
import type { Block, BlockType, Item, List, RepeatBlock } from '../core/types';
import { update, useData } from '../store/store';
import { ScheduleEditor, Sheet } from './parts';

export const TASK_EMOJIS = ['🔁', '💧', '🧪', '🪴', '✂️', '🌿', '💊', '🩺', '🧽', '🧹', '🛏️', '🧺', '🛢️', '🛞', '📄', '💳', '🦷', '🐾', '🔋', '🗑️', '🚿', '🍽️', '📞', '⭐'];

/** Common tasks offered when adding a block. */
const COMMON: Omit<RepeatBlock, 'id'>[] = [
  { type: 'repeat', label: 'Water', emoji: '💧', schedule: { mode: 'after', every: 7, unit: 'day' } },
  { type: 'repeat', label: 'Fertilize', emoji: '🧪', schedule: { mode: 'after', every: 1, unit: 'month' } },
  { type: 'repeat', label: 'Repot', emoji: '🪴', schedule: { mode: 'after', every: 1, unit: 'year' } },
  { type: 'repeat', label: 'Clean', emoji: '🧽', schedule: { mode: 'after', every: 1, unit: 'week' } },
  { type: 'repeat', label: 'Medicine', emoji: '💊', schedule: { mode: 'fixed', freq: 'daily' } },
  { type: 'repeat', label: 'Check-up', emoji: '🩺', schedule: { mode: 'after', every: 1, unit: 'year' } },
  { type: 'repeat', label: 'Pay', emoji: '💳', schedule: { mode: 'fixed', freq: 'monthly', day: 1 } },
  { type: 'repeat', label: 'Renew', emoji: '📄', schedule: { mode: 'once', warn: 1, warnUnit: 'month' } },
];

export function newBlock(type: BlockType): Block {
  const id = uid();
  const label = { text: 'Text', photo: 'Photo', number: 'Number', choice: 'Choice', date: 'Date', note: 'Note', repeat: '' }[type];
  switch (type) {
    case 'choice':
      return { id, type, label, options: ['Option 1', 'Option 2'] };
    case 'repeat':
      return { id, type, label, emoji: '🔁', schedule: { mode: 'after', every: 1, unit: 'week' } };
    default:
      return { id, type, label } as Block;
  }
}

export function ChoiceOptions({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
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

export function EmojiRow({ value, onPick }: { value?: string; onPick: (e: string) => void }) {
  return (
    <div class="emoji-grid">
      {TASK_EMOJIS.map((e) => (
        <button type="button" class={value === e ? 'on' : ''} onClick={() => onPick(e)}>
          {e}
        </button>
      ))}
    </div>
  );
}

/** Fields for a block's own settings (name, icon, how often…). Used when adding a block. */
function DraftEditor({ block, onChange }: { block: Block; onChange: (b: Block) => void }) {
  const [icons, setIcons] = useState(false);
  return (
    <div>
      <div class="field">
        {block.type === 'repeat' && (
          <button type="button" class="emo-btn" aria-label="Change icon" onClick={() => setIcons(!icons)}>
            {block.emoji ?? '🔁'}
          </button>
        )}
        <input
          class="left"
          value={block.label}
          placeholder={block.type === 'repeat' ? 'What to do, e.g. Water' : 'Name, e.g. Pot size'}
          onInput={(e) => onChange({ ...block, label: (e.target as HTMLInputElement).value } as Block)}
        />
      </div>
      {icons && block.type === 'repeat' && <EmojiRow value={block.emoji} onPick={(e) => (onChange({ ...block, emoji: e }), setIcons(false))} />}
      {block.type === 'repeat' && (
        <ScheduleEditor value={block.schedule} onChange={(s) => onChange({ ...block, schedule: s })} />
      )}
      {block.type === 'choice' && <ChoiceOptions options={block.options} onChange={(o) => onChange({ ...block, options: o })} />}
      {block.type === 'number' && (
        <div class="field">
          <span class="lbl">Unit (optional)</span>
          <input value={block.unit ?? ''} placeholder="cm, kg, $" onInput={(e) => onChange({ ...block, unit: (e.target as HTMLInputElement).value || undefined })} />
        </div>
      )}
    </div>
  );
}

/** Two steps: pick a block, then set it up (for a task: name, icon, how often). */
export function AddBlockSheet({ item, list, open, onClose }: { item: Item; list: List; open: boolean; onClose: () => void }) {
  const d = useData();
  const [draft, setDraft] = useState<Block | null>(null);
  useEffect(() => {
    if (open) setDraft(null);
  }, [open]);

  const have = new Set(item.blocks.filter((b) => b.type === 'repeat').map((b) => b.label.trim().toLowerCase()));
  const seen = new Set<string>();
  const suggestions: Omit<RepeatBlock, 'id'>[] = [];
  const others = [...d.items.filter((i) => i.listId === list.id && i.id !== item.id).flatMap((i) => i.blocks), ...starterBlocks(d, list.id), ...COMMON];
  for (const b of others) {
    if (b.type !== 'repeat') continue;
    const k = b.label.trim().toLowerCase();
    if (!k || have.has(k) || seen.has(k)) continue;
    seen.add(k);
    const { id: _id, ...rest } = b as RepeatBlock;
    suggestions.push(rest);
  }

  const start = (b: Block) => setDraft(b);
  const save = () => {
    if (!draft) return;
    const b = { ...draft, label: draft.label.trim() } as Block;
    if (b.type !== 'repeat' && !b.label) b.label = BLOCK_INFO[b.type].name;
    update((x) => addItemBlock(x, item.id, b));
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={draft ? (draft.type === 'repeat' ? 'New task' : `New ${BLOCK_INFO[draft.type].name.toLowerCase()}`) : 'Add a block'}>
      {!draft ? (
        <>
          <div class="hint" style={{ padding: '0 22px 8px' }}>
            Tasks that repeat and remind you
          </div>
          <div class="menu" style={{ marginBottom: '14px' }}>
            {suggestions.slice(0, 8).map((s) => (
              <button key={s.label} onClick={() => start({ ...structuredClone(s), id: uid() } as Block)}>
                <span class="emo">{s.emoji ?? '🔁'}</span>
                {s.label}
              </button>
            ))}
            <button onClick={() => start(newBlock('repeat'))}>
              <span class="emo">＋</span>
              <span>
                Your own task<small>Name it and say how often</small>
              </span>
            </button>
          </div>
          <div class="hint" style={{ padding: '0 22px 8px' }}>
            Info to keep
          </div>
          <div class="menu">
            {(['photo', 'note', 'number', 'choice', 'date', 'text'] as BlockType[]).map((t) => (
              <button key={t} onClick={() => start(newBlock(t))}>
                <span class="emo">{BLOCK_INFO[t].emoji}</span>
                <span>
                  {BLOCK_INFO[t].name}
                  <small>{BLOCK_INFO[t].hint}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div style={{ padding: '0 16px' }}>
          <DraftEditor block={draft} onChange={setDraft} />
          <div class="row-btns" style={{ padding: 0, marginTop: '8px' }}>
            <button class="btn soft" onClick={() => setDraft(null)}>
              ‹ Back
            </button>
            <button class="btn" disabled={draft.type === 'repeat' && !draft.label.trim()} onClick={save}>
              Add block
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
