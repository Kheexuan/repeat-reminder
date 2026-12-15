import { useEffect, useRef, useState } from 'preact/hooks';
import { addToDay, formatDay, today } from '../core/dates';
import { addItem, addOneOff, repeatBlocks, setTaskAmount } from '../core/ops';
import { ROOMS, itemWordFor } from '../core/templates';
import type { Block, List } from '../core/types';
import { deletePhoto, getData, savePhoto, update, usePhoto } from '../store/store';
import { Seg } from './parts';
import { Chips } from './ScheduleEditor';
import { go } from './router';
import { toast } from './toast';

/** Input for one non-repeat block value. */
export function BlockValueInput({ block, value, onChange, autoFocus }: { block: Block; value: unknown; onChange: (v: unknown) => void; autoFocus?: boolean }) {
  const str = typeof value === 'string' ? value : value == null ? '' : String(value);
  const focusRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) focusRef.current?.focus();
  }, []);
  switch (block.type) {
    case 'text':
      return (
        <div class="field">
          <label>{block.label || 'Text'}</label>
          <input ref={focusRef} class={autoFocus ? 'left' : ''} value={str} enterKeyHint="done" placeholder={autoFocus ? 'Type a name' : '…'} onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
        </div>
      );
    case 'number':
      return (
        <div class="field">
          <label>{block.label || 'Number'}</label>
          <input
            type="number"
            inputMode="decimal"
            value={str}
            placeholder="0"
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              onChange(v === '' ? undefined : Number(v));
            }}
          />
          {block.unit && <span class="lbl">{block.unit}</span>}
        </div>
      );
    case 'choice':
      return (
        <div class={block.options.length > 3 ? 'field col' : 'field'}>
          <label>{block.label || 'Choice'}</label>
          <Seg left={block.options.length > 3} value={str} options={block.options.map((o) => [o, o] as [string, string])} onChange={(v) => onChange(v === str ? undefined : v)} />
        </div>
      );
    case 'date':
      return (
        <div class="field">
          <label>{block.label || 'Date'}</label>
          <input type="date" value={str} onInput={(e) => onChange((e.target as HTMLInputElement).value || undefined)} />
        </div>
      );
    case 'note':
      return (
        <div class="field col">
          <label>{block.label || 'Note'}</label>
          <textarea value={str} rows={3} onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)} />
        </div>
      );
    case 'photo':
      return <PhotoInput label={block.label || 'Photo'} value={typeof value === 'string' ? value : undefined} onChange={onChange} />;
    default:
      return null;
  }
}

function PhotoInput({ label, value, onChange }: { label: string; value?: string; onChange: (v: unknown) => void }) {
  const url = usePhoto(value);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div class="field">
      <label>{label}</label>
      <span style={{ flex: 1 }} />
      {url && <img src={url} alt="" style={{ width: '44px', height: '44px', borderRadius: '12px', objectFit: 'cover' }} />}
      <button type="button" class="link strong" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? 'Saving…' : url ? 'Change' : 'Add photo'}
      </button>
      {url && (
        <button
          type="button"
          class="link"
          onClick={() => {
            if (value) deletePhoto(value);
            onChange(undefined);
          }}
        >
          Remove
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          if (!f) return;
          setBusy(true);
          try {
            const id = await savePhoto(f);
            if (value) deletePhoto(value);
            onChange(id);
          } catch {
            toast("Couldn't read that photo");
          } finally {
            setBusy(false);
            (e.target as HTMLInputElement).value = '';
          }
        }}
      />
    </div>
  );
}

/** Add an item: just a name. It starts with the blocks of the item added before it; you change them on its page. */
export function AddItemForm({ list, onCancel }: { list: List; onCancel?: () => void }) {
  if (list.kind === 'oneoff') return <OnceForm onDone={() => onCancel?.()} onCancel={onCancel} />;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const isBill = list.kind === 'bills';
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const word = itemWordFor(list);
  const save = (e?: Event) => {
    e?.preventDefault();
    const n = name.trim();
    if (!n) return;
    const amt = Number(amount);
    const item = update((d) => {
      const it = addItem(d, list.id, { [list.titleBlockId]: n });
      const first = repeatBlocks(it)[0];
      if (first && amt > 0) setTaskAmount(d, it.id, first.id, amt);
      return it;
    });
    toast(`Added ${n}`);
    // Open its first task, ready to set when and how much.
    const first = repeatBlocks(item)[0];
    go(`/item/${item.id}${first ? `?open=${first.id}` : ''}`);
  };
  return (
    <form onSubmit={save}>
      <div class="field">
        <input ref={ref} class="left" value={name} enterKeyHint="done" placeholder={`Name of the ${word}`} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </div>
      {list.kind === 'home' && (
        <div class="chipset" style={{ marginBottom: '10px' }}>
          {ROOMS.map((r) => (
            <button type="button" key={r} class={name === r ? 'on' : ''} onClick={() => setName(r)}>
              {r}
            </button>
          ))}
        </div>
      )}
      {isBill && (
        <div class="field">
          <span class="lbl">Amount ({getData().settings.currency || '$'})</span>
          <input type="number" inputMode="decimal" placeholder="Optional" value={amount} onInput={(e) => setAmount((e.target as HTMLInputElement).value)} />
        </div>
      )}
      <div class="row-btns" style={{ padding: 0, marginTop: '6px' }}>
        {onCancel && (
          <button type="button" class="btn soft" onClick={onCancel}>
            Close
          </button>
        )}
        <button class="btn" type="submit" disabled={!name.trim()}>
          Add {word}
        </button>
      </div>
    </form>
  );
}

/** A one-time reminder: a name, a day and a time. */
export function OnceForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const t = today();
  const nextHour = `${String(Math.min(new Date().getHours() + 1, 23)).padStart(2, '0')}:00`;
  const [name, setName] = useState('');
  const [day, setDay] = useState(t);
  const [picking, setPicking] = useState(false);
  const [time, setTime] = useState(nextHour);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const quick = [t, addToDay(t, 1, 'day'), addToDay(t, 7, 'day')];
  const save = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    update((x) => addOneOff(x, { name, date: day, time }));
    onDone();
    toast(`Reminder set: ${day === t ? 'today' : formatDay(day, t)} at ${time}`);
  };
  return (
    <form onSubmit={save}>
      <div class="field">
        <input ref={ref} class="left" placeholder="e.g. Call the bank" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </div>
      <h4 class="mini">When</h4>
      <Chips
        value={picking || !quick.includes(day) ? 'pick' : day}
        options={[[quick[0], 'Today'], [quick[1], 'Tomorrow'], [quick[2], 'In a week'], ['pick', !quick.includes(day) ? formatDay(day, t) : 'Pick a date…']]}
        onChange={(k) => (k === 'pick' ? setPicking(true) : (setPicking(false), setDay(k)))}
      />
      {(picking || !quick.includes(day)) && (
        <div class="field">
          <span class="lbl">Date</span>
          <input type="date" min={t} value={day} onInput={(e) => setDay((e.target as HTMLInputElement).value || t)} />
        </div>
      )}
      <div class="field">
        <span class="lbl">Time</span>
        <input type="time" value={time} onInput={(e) => setTime((e.target as HTMLInputElement).value || getData().settings.reminderTime)} />
      </div>
      <div class="row-btns" style={{ padding: 0, marginTop: '6px' }}>
        {onCancel && (
          <button type="button" class="btn soft" onClick={onCancel}>
            Close
          </button>
        )}
        <button class="btn" type="submit" disabled={!name.trim()}>
          ⏰ Set reminder
        </button>
      </div>
    </form>
  );
}
