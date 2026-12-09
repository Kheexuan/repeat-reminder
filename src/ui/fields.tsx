import { useEffect, useRef, useState } from 'preact/hooks';
import { addToDay, today, type Day } from '../core/dates';
import { addItem, repeatBlocks } from '../core/ops';
import { describeSchedule } from '../core/schedule';
import { itemWordFor } from '../core/templates';
import type { Block, List } from '../core/types';
import { deletePhoto, savePhoto, update, usePhoto } from '../store/store';
import { Seg } from './parts';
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

type LastDoneChoice = 'today' | 'yesterday' | 'week' | 'never' | 'pick';

/** Quick add: the name, plus only what a repeat really needs. Everything else is under "More details". */
export function AddItemForm({ list, onAdded, onCancel }: { list: List; onAdded?: (name: string) => void; onCancel?: () => void }) {
  const t = today();
  const repeats = repeatBlocks(list);
  const others = list.blocks.filter((b) => b.type !== 'repeat' && b.id !== list.titleBlockId);
  const titleBlock = list.blocks.find((b) => b.id === list.titleBlockId)!;
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [last, setLast] = useState<Record<string, LastDoneChoice>>({});
  const [picked, setPicked] = useState<Record<string, Day>>({});
  const [onceDates, setOnceDates] = useState<Record<string, Day>>({});
  const [readings, setReadings] = useState<Record<string, number | undefined>>({});
  const [more, setMore] = useState(false);
  const [key, setKey] = useState(0);
  const name = typeof values[list.titleBlockId] === 'string' ? (values[list.titleBlockId] as string).trim() : '';
  const word = itemWordFor(list);

  const save = (e?: Event) => {
    e?.preventDefault();
    if (!name) return;
    const lastDone: Record<string, Day | null | undefined> = {};
    for (const b of repeats) {
      if (b.schedule.mode !== 'after') continue;
      const c = last[b.id] ?? 'today';
      lastDone[b.id] = c === 'today' ? t : c === 'yesterday' ? addToDay(t, -1, 'day') : c === 'week' ? addToDay(t, -7, 'day') : c === 'never' ? null : picked[b.id] ?? t;
    }
    const readingByBlock: Record<string, number | undefined> = {};
    for (const b of repeats) if (b.schedule.mode === 'count') readingByBlock[b.id] = readings[b.schedule.unit];
    update((d) => addItem(d, list.id, { ...values, [list.titleBlockId]: name }, { lastDone, onceDates, readings: readingByBlock }));
    toast(`Added ${name}`);
    onAdded?.(name);
    // Stay open for the next one.
    setReadings({});
    setValues({});
    setLast({});
    setPicked({});
    setOnceDates({});
    setKey((k) => k + 1);
  };

  return (
    <form onSubmit={save} key={key}>
      <BlockValueInput block={titleBlock} value={values[titleBlock.id]} autoFocus onChange={(v) => setValues({ ...values, [titleBlock.id]: v })} />
      {repeats.map((b) => {
        const label = `${b.emoji ? b.emoji + ' ' : ''}${b.label || 'Repeat'}`;
        if (b.schedule.mode === 'after')
          return (
            <div key={b.id}>
              <div class="field col">
                <span class="lbl">{label} · last done</span>
                <Seg
                  left
                  value={last[b.id] ?? 'today'}
                  options={[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'A week ago'], ['never', 'Never'], ['pick', 'Pick…']]}
                  onChange={(v) => setLast({ ...last, [b.id]: v })}
                />
              </div>
              {last[b.id] === 'pick' && (
                <div class="field">
                  <span class="lbl">Last done on</span>
                  <input type="date" max={t} value={picked[b.id] ?? ''} onInput={(e) => setPicked({ ...picked, [b.id]: (e.target as HTMLInputElement).value })} />
                </div>
              )}
            </div>
          );
        if (b.schedule.mode === 'once')
          return (
            <div class="field" key={b.id}>
              <span class="lbl">{label} · date</span>
              <input type="date" min={t} value={onceDates[b.id] ?? ''} onInput={(e) => setOnceDates({ ...onceDates, [b.id]: (e.target as HTMLInputElement).value })} />
            </div>
          );
        if (b.schedule.mode === 'count') {
          // One reading per unit: two "km" tasks share the same odometer.
          const unit = b.schedule.unit;
          const first = repeats.find((x) => x.schedule.mode === 'count' && x.schedule.unit === unit);
          if (first !== b) return null;
          return (
            <div class="field" key={b.id}>
              <span class="lbl">Current reading{unit ? ` (${unit})` : ''}</span>
              <input
                type="number"
                inputMode="decimal"
                placeholder="e.g. 52,300"
                value={readings[unit] ?? ''}
                onInput={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  setReadings({ ...readings, [unit]: v === '' ? undefined : Number(v) });
                }}
              />
            </div>
          );
        }
        return (
          <div class="field" key={b.id}>
            <span class="lbl">{label}</span>
            <span class="val">{describeSchedule(b.schedule)}</span>
          </div>
        );
      })}
      {others.length > 0 &&
        (more ? (
          others.map((b) => <BlockValueInput key={b.id} block={b} value={values[b.id]} onChange={(v) => setValues({ ...values, [b.id]: v })} />)
        ) : (
          <button type="button" class="link" onClick={() => setMore(true)} style={{ display: 'block', margin: '0 auto 6px' }}>
            + More details ({others.map((b) => b.label).filter(Boolean).join(', ')})
          </button>
        ))}
      <div class="row-btns" style={{ padding: 0, marginTop: '6px' }}>
        {onCancel && (
          <button type="button" class="btn soft" onClick={onCancel}>
            Close
          </button>
        )}
        <button class="btn" type="submit" disabled={!name}>
          Add {word}
        </button>
      </div>
      <div class="hint" style={{ textAlign: 'center', paddingTop: '8px' }}>
        You can change each {word}'s schedule later on its page.
      </div>
    </form>
  );
}
