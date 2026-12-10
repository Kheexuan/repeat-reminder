import { useEffect, useState } from 'preact/hooks';
import { addToDay, today } from '../core/dates';
import { addItemBlock, itemName, starterBlocks } from '../core/ops';
import { describeSchedule } from '../core/schedule';
import { BLOCK_INFO, INFO_SUGGESTIONS, TASK_SUGGESTIONS, uid, type InfoSuggestion } from '../core/templates';
import type { Block, BlockType, Item, List, RepeatBlock } from '../core/types';
import { update, useData } from '../store/store';
import { Sheet } from './parts';
import { Chips, ScheduleEditor } from './ScheduleEditor';
import { toast } from './toast';

export const TASK_EMOJIS = ['🔁', '💧', '🧪', '🪴', '✂️', '🌿', '💊', '🩺', '🧽', '🧹', '🛏️', '🧺', '🛢️', '🛞', '📄', '💳', '🦷', '🐾', '🔋', '🗑️', '🚿', '🍽️', '📞', '⭐'];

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
        <ScheduleEditor verb={block.label} value={block.schedule} onChange={(s) => onChange({ ...block, schedule: s })} />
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

/** Pick a block made for this list. Info is added in one tap; a task asks how often first. */
export function AddBlockSheet({ item, list, open, onClose }: { item: Item; list: List; open: boolean; onClose: () => void }) {
  const d = useData();
  const [draft, setDraft] = useState<Block | null>(null);
  const [more, setMore] = useState(false);
  const [last, setLast] = useState<string>('today');
  const [picked, setPicked] = useState('');
  const [reading, setReading] = useState('');
  useEffect(() => {
    if (open) (setDraft(null), setMore(false), setLast('today'), setPicked(''), setReading(''));
  }, [open]);
  const t = today();
  const kind = list.kind ?? 'blank';
  const word = list.itemWord || 'item';
  const key = (b: { label: string }) => b.label.trim().toLowerCase();
  const have = new Set(item.blocks.map(key));
  // Blocks used on this list's other items come first, then the ready-made ones for this kind of list.
  const fromList = [...d.items.filter((i) => i.listId === list.id && i.id !== item.id).flatMap((i) => i.blocks), ...starterBlocks(d, list.id)];

  const seen = new Set<string>();
  const tasks: Omit<RepeatBlock, 'id'>[] = [];
  for (const b of [...fromList, ...(TASK_SUGGESTIONS[kind] ?? TASK_SUGGESTIONS.blank)]) {
    if (b.type !== 'repeat' || !key(b) || have.has(key(b)) || seen.has(key(b))) continue;
    seen.add(key(b));
    const { id: _id, ...rest } = b as RepeatBlock;
    tasks.push(rest);
  }
  const infos: InfoSuggestion[] = [];
  for (const b of fromList) {
    if (b.type === 'repeat' || !key(b) || have.has(key(b)) || seen.has(key(b))) continue;
    seen.add(key(b));
    const { id: _id, ...rest } = b;
    infos.push({ emoji: BLOCK_INFO[b.type].emoji, block: rest });
  }
  for (const s of INFO_SUGGESTIONS[kind] ?? INFO_SUGGESTIONS.blank) {
    if (have.has(key(s.block)) || seen.has(key(s.block))) continue;
    seen.add(key(s.block));
    infos.push(s);
  }

  const addNow = (b: Block) => {
    const lastDone = last === 'never' ? null : last === 'pick' ? picked || undefined : addToDay(t, -Number(last === 'today' ? 0 : last), 'day');
    const r = reading === '' ? undefined : Number(reading);
    update((x) => addItemBlock(x, item.id, b, new Date(), b.type === 'repeat' ? { lastDone: b.schedule.mode === 'after' ? lastDone : undefined, reading: r } : {}));
    toast(`Added ${b.label || 'block'}`);
    onClose();
  };
  const save = () => {
    if (!draft) return;
    const b = { ...draft, label: draft.label.trim() } as Block;
    if (b.type !== 'repeat' && !b.label) b.label = BLOCK_INFO[b.type].name;
    addNow(b);
  };

  return (
    <Sheet open={open} onClose={onClose} title={draft ? (draft.type === 'repeat' ? 'New task' : `New ${BLOCK_INFO[draft.type].name.toLowerCase()}`) : `Add to ${itemName(list, item)}`}>
      {!draft ? (
        <>
          <div class="hint" style={{ padding: '0 22px 8px' }}>
            Tasks for {list.name} · they repeat and remind you
          </div>
          <div class="menu" style={{ marginBottom: '14px' }}>
            {tasks.slice(0, 12).map((s) => (
              <button key={s.label} onClick={() => setDraft({ ...structuredClone(s), id: uid() } as Block)}>
                <span class="emo">{s.emoji ?? '🔁'}</span>
                <span>
                  {s.label}
                  <small>{describeSchedule(s.schedule, t).replace(/ · .*/, '')}</small>
                </span>
              </button>
            ))}
            <button onClick={() => setDraft(newBlock('repeat'))}>
              <span class="emo">＋</span>
              <span>
                Your own task<small>Name it and say how often</small>
              </span>
            </button>
          </div>
          {infos.length > 0 && (
            <>
              <div class="hint" style={{ padding: '0 22px 8px' }}>
                Info about this {word} · one tap to add
              </div>
              <div class="menu" style={{ marginBottom: '14px' }}>
                {infos.map((s) => (
                  <button key={s.block.label} onClick={() => addNow({ ...structuredClone(s.block), id: uid() } as Block)}>
                    <span class="emo">{s.emoji}</span>
                    <span>
                      {s.block.label}
                      {s.hint && <small>{s.hint}</small>}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {more ? (
            <div class="menu">
              {(['text', 'number', 'choice', 'date', 'photo', 'note'] as BlockType[]).map((ty) => (
                <button key={ty} onClick={() => setDraft(newBlock(ty))}>
                  <span class="emo">{BLOCK_INFO[ty].emoji}</span>
                  <span>
                    Your own {BLOCK_INFO[ty].name.toLowerCase()}
                    <small>{BLOCK_INFO[ty].hint}</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <button class="link" style={{ display: 'block', margin: '0 auto' }} onClick={() => setMore(true)}>
              ＋ Something else (your own text, number, choice…)
            </button>
          )}
        </>
      ) : (
        <div style={{ padding: '0 16px' }}>
          <DraftEditor block={draft} onChange={setDraft} />
          {draft.type === 'repeat' && draft.schedule.mode === 'after' && (
            <>
              <h4 class="mini">When was it last done?</h4>
              <Chips
                value={last}
                options={[['today', 'Today'], ['1', 'Yesterday'], ['2', '2 days ago'], ['3', '3 days ago'], ['7', 'A week ago'], ['14', '2 weeks ago'], ['30', 'A month ago'], ['pick', 'Pick a date…'], ['never', 'Not yet']]}
                onChange={setLast}
              />
              {last === 'pick' && (
                <div class="field">
                  <span class="lbl">Last done on</span>
                  <input type="date" max={t} value={picked} onInput={(e) => setPicked((e.target as HTMLInputElement).value)} />
                </div>
              )}
              <div class="hint">{last === 'never' ? "It'll be due today." : 'The next one is counted from then.'}</div>
            </>
          )}
          {draft.type === 'repeat' && draft.schedule.mode === 'count' && (
            <div class="field">
              <span class="lbl">Reading now{draft.schedule.unit ? ` (${draft.schedule.unit})` : ''}</span>
              <input type="number" inputMode="decimal" placeholder="e.g. 52,300" value={reading} onInput={(e) => setReading((e.target as HTMLInputElement).value)} />
            </div>
          )}
          {draft.type === 'repeat' && draft.schedule.mode !== 'count' && (
            <div class="field">
              <span class="lbl">Remind me at</span>
              <input type="time" value={draft.time ?? d.settings.reminderTime} onInput={(e) => setDraft({ ...draft, time: (e.target as HTMLInputElement).value || undefined })} />
            </div>
          )}
          <div class="row-btns" style={{ padding: 0, marginTop: '8px' }}>
            <button class="btn soft" onClick={() => setDraft(null)}>
              ‹ Back
            </button>
            <button class="btn" disabled={!draft.label.trim()} onClick={save}>
              Add block
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
