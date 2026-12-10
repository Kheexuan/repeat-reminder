import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { addToDay, formatDay, formatTime, MONTH_NAMES, today, WEEKDAY_SHORT, type Day, type Unit } from '../core/dates';
import { completeTask, snoozeTask, undoCompletion, type TaskRef } from '../core/ops';
import { condition, countLabel, countStatus, dueLabel, dueState } from '../core/schedule';
import { COLORS, type Item, type List, type Schedule } from '../core/types';
import { at } from '../core/dates';
import { getData, update, usePhoto } from '../store/store';
import { go } from './router';
import { toast } from './toast';

export const colorVars = (list: List) =>
  ({ '--c-bg': COLORS[list.color]?.bg, '--c-dark': COLORS[list.color]?.dark }) as Record<string, string>;

export function itemPhotoId(list: List, item: Item): string | undefined {
  const pb = (item.blocks ?? list.blocks).find((b) => b.type === 'photo' && typeof item.values[b.id] === 'string');
  return pb ? (item.values[pb.id] as string) : undefined;
}

export function Avatar({ list, item, size }: { list: List; item?: Item; size?: 'lg' }) {
  const url = usePhoto(item ? itemPhotoId(list, item) : undefined);
  return <div class={`av ${size ?? ''}`}>{url ? <img src={url} alt="" /> : item?.emoji || list.emoji}</div>;
}

export function ConditionBar({ value }: { value: number | null }) {
  if (value === null) return null;
  const cls = value > 1.001 ? 'late' : value >= 0.6 ? 'mid' : '';
  return (
    <div class="bar" role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={Math.min(value, 1)}>
      <i class={cls} style={{ width: `${Math.max(4, Math.min(value, 1) * 100)}%` }} />
    </div>
  );
}

export function WhenLabel({ nextDue, snoozedUntil }: { nextDue: Day | null; snoozedUntil?: number }) {
  const t = today();
  if (snoozedUntil && snoozedUntil > Date.now()) {
    const sameDay = new Date(snoozedUntil).toDateString() === new Date().toDateString();
    return <div class="when">💤 Snoozed until {sameDay ? formatTime(snoozedUntil) : 'tomorrow ' + formatTime(snoozedUntil)}</div>;
  }
  const s = dueState(nextDue, t);
  return <div class={`when ${s}`}>{dueLabel(nextDue, t)}</div>;
}

/** Condition bar + "when" line for any task, including count mode ("1,200 km to go · about 3 Mar"). */
export function TaskStatus({ r }: { r: TaskRef }) {
  const t = today();
  if (r.task.paused) return <div class="when">⏸️ Paused</div>;
  if (r.schedule.mode === 'count') {
    const st = countStatus(r.schedule, r.task);
    const over = st && st.left <= 0;
    return (
      <>
        <ConditionBar value={condition(r.task, t, r.schedule)} />
        <div class={`when ${over ? 'late' : ''}`}>
          {countLabel(r.schedule, r.task)}
          {!over && r.task.nextDue && ` · about ${formatDay(r.task.nextDue, t)}`}
          {st && !r.task.nextDue && !over && ' · log readings to predict'}
        </div>
      </>
    );
  }
  return (
    <>
      <ConditionBar value={condition(r.task, t, r.schedule)} />
      <WhenLabel nextDue={r.task.nextDue} snoozedUntil={r.task.snoozedUntil} />
    </>
  );
}

/** How urgent a task is, for sorting (higher = more urgent). */
export const urgency = (r: TaskRef, t: Day = today()) => (r.task.paused ? -1 : condition(r.task, t, r.schedule) ?? -0.5);

/** One-tap done; count tasks open the item to ask for the reading. */
export function quickDone(r: TaskRef) {
  if (r.schedule.mode === 'count') go(`/item/${r.item.id}?done=${r.block.id}`);
  else markDone(r);
}

/** Marks done with an undo toast. */
export function markDone(ref: TaskRef, kind: 'done' | 'skip' = 'done', extra?: { note?: string; reading?: number }) {
  const c = update((d) => completeTask(d, ref.item.id, ref.block.id, kind, new Date(), extra));
  navigator.vibrate?.(12);
  toast(kind === 'done' ? `Done: ${ref.title}` : `Skipped: ${ref.title}`, 'Undo', () => update((d) => undoCompletion(d, c.id)));
}

export function snooze(ref: TaskRef, until: number) {
  update((d) => snoozeTask(d, ref.item.id, ref.block.id, until));
  toast(`Snoozed: ${ref.title}`, 'Undo', () => update((d) => snoozeTask(d, ref.item.id, ref.block.id, ref.task.snoozedUntil)));
}

export function snoozeOptions(): { label: string; until: number }[] {
  const now = Date.now();
  const s = getData().settings;
  const tomorrow = at(addToDay(today(), 1, 'day'), s.reminderTime);
  const opts = [
    { label: 'In 1 hour', until: now + 3600000 },
    { label: 'In 3 hours', until: now + 3 * 3600000 },
    { label: `Tomorrow at ${s.reminderTime}`, until: tomorrow },
  ];
  // Evening option only when it's still ahead.
  const evening = at(today(), '18:00');
  if (evening - now > 3 * 3600000) opts.splice(2, 0, { label: 'This evening (18:00)', until: evening });
  return opts;
}

export function Tick({ onDone, label }: { onDone: () => void; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      class={`tick ${done ? 'done' : ''}`}
      aria-label={`Mark done: ${label}`}
      onClick={(e) => {
        e.stopPropagation();
        if (done) return;
        setDone(true);
        setTimeout(() => {
          onDone();
          setDone(false);
        }, 380);
      }}
    >
      ✓
    </button>
  );
}

/** A task card for Today. */
export function TaskCard({ task: r, onMore }: { task: TaskRef; onMore: (r: TaskRef) => void }) {
  return (
    <div class="card tap" style={colorVars(r.list)} onClick={() => go(`/item/${r.item.id}`)}>
      <Avatar list={r.list} item={r.item} />
      <div class="txt">
        <div class="t1">
          {r.block.emoji ? r.block.emoji + ' ' : ''}
          {r.title}
        </div>
        <TaskStatus r={r} />
      </div>
      <button class="more" aria-label="More options" onClick={(e) => (e.stopPropagation(), onMore(r))}>
        ⋯
      </button>
      <Tick label={r.title} onDone={() => quickDone(r)} />
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ComponentChildren }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);
  // Swipe down to close: only starts when the sheet is scrolled to the top.
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  if (!open) return null;
  const setY = (dy: number, animate: boolean) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transition = animate ? 'transform .2s ease' : 'none';
    el.style.transform = dy ? `translateY(${dy}px)` : '';
  };
  const onTouchStart = (e: TouchEvent) => {
    if ((sheetRef.current?.scrollTop ?? 0) > 0) return;
    drag.current = { y: e.touches[0].clientY, dy: 0 };
  };
  const onTouchMove = (e: TouchEvent) => {
    if (!drag.current) return;
    const dy = Math.max(0, e.touches[0].clientY - drag.current.y);
    drag.current.dy = dy;
    setY(dy, false);
  };
  const onTouchEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.dy > 90) onClose();
    else setY(0, true);
  };
  // Drawn at the top level so it always covers the tab bar (the page's animation would trap it underneath).
  return createPortal(
    <>
      <div class="scrim" onClick={onClose} />
      <div class="sheet" role="dialog" aria-label={title} ref={sheetRef} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
        <div class="grab" />
        <button class="sheet-x" aria-label="Close" onClick={onClose}>
          ✕
        </button>
        {title && <h3>{title}</h3>}
        {children}
        <button class="sheet-cancel" onClick={onClose}>
          Cancel
        </button>
      </div>
    </>,
    document.body,
  );
}

/** Done / skip / snooze menu for one task. */
export function TaskMenu({ r, onClose }: { r: TaskRef | null; onClose: () => void }) {
  return (
    <Sheet open={!!r} onClose={onClose} title={r?.title}>
      {r && (
        <div class="menu">
          <button onClick={() => (onClose(), quickDone(r))}>
            <span class="emo">✅</span>Done
          </button>
          {snoozeOptions().map((o) => (
            <button key={o.label} onClick={() => (onClose(), snooze(r, o.until))}>
              <span class="emo">💤</span>Snooze · {o.label}
            </button>
          ))}
          <button onClick={() => (onClose(), markDone(r, 'skip'))}>
            <span class="emo">⏭️</span>
            <span>
              Skip this time<small>Moves to the next date without counting it as done</small>
            </span>
          </button>
          <button onClick={() => (onClose(), go(`/item/${r.item.id}`))}>
            <span class="emo">📄</span>Open {r.title.replace(r.block.label, '').trim() || 'item'}
          </button>
        </div>
      )}
    </Sheet>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, left }: { value: T; options: [T, string][]; onChange: (v: T) => void; left?: boolean }) {
  return (
    <div class={`seg ${left ? 'left' : ''}`}>
      {options.map(([v, l]) => (
        <button type="button" key={String(v)} class={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

const UNITS: [Unit, string][] = [
  ['day', 'days'],
  ['week', 'weeks'],
  ['month', 'months'],
  ['year', 'years'],
];

function NumberField({ value, onChange, min = 1, max = 999 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text}
      style={{ maxWidth: '70px' }}
      onInput={(e) => {
        const v = (e.target as HTMLInputElement).value;
        setText(v);
        const n = parseInt(v, 10);
        if (n >= min && n <= max) onChange(n);
      }}
    />
  );
}

/** Edits any schedule: after done / fixed calendar / one date. */
export function ScheduleEditor({ value, onChange, allowOnceDate = true }: { value: Schedule; onChange: (s: Schedule) => void; allowOnceDate?: boolean }) {
  const t = today();
  const setMode = (m: Schedule['mode']) => {
    if (m === value.mode) return;
    if (m === 'after') onChange({ mode: 'after', every: 7, unit: 'day' });
    if (m === 'fixed') onChange({ mode: 'fixed', freq: 'monthly', day: new Date().getDate() });
    if (m === 'once') onChange({ mode: 'once', warn: 1, warnUnit: 'month' });
    if (m === 'count') onChange({ mode: 'count', every: 5000, unit: 'km' });
  };
  return (
    <div>
      <div class="field col">
        <span class="lbl">Repeats</span>
        <Seg left value={value.mode} onChange={setMode} options={[['after', 'After done'], ['fixed', 'On dates'], ['once', 'One date'], ['count', 'By usage']]} />
      </div>
      {value.mode === 'count' && (
        <>
          <div class="field">
            <span class="lbl">Every</span>
            <span style={{ flex: 1 }} />
            <NumberField value={value.every} max={10000000} onChange={(n) => onChange({ ...value, every: n })} />
            <input value={value.unit} style={{ maxWidth: '80px', textAlign: 'left' }} placeholder="km" onInput={(e) => onChange({ ...value, unit: (e.target as HTMLInputElement).value })} />
          </div>
          <div class="hint">For things like an oil change every 5,000 km or a filter every 300 hours. You log the reading now and then, and the app predicts when it's due.</div>
        </>
      )}
      {value.mode === 'after' && (
        <>
          <div class="field">
            <span class="lbl">Every</span>
            <span style={{ flex: 1 }} />
            <NumberField value={value.every} onChange={(n) => onChange({ ...value, every: n })} />
            <select value={value.unit} style={{ flex: '0 0 auto', textAlign: 'left' }} onChange={(e) => onChange({ ...value, unit: (e.target as HTMLSelectElement).value as Unit })}>
              {UNITS.map(([u, l]) => (
                <option value={u}>{value.every === 1 ? u : l}</option>
              ))}
            </select>
          </div>
          <div class="hint">Counted from when you last did it. Good for plants and chores.</div>
        </>
      )}
      {value.mode === 'fixed' && (
        <>
          <div class="field col">
            <span class="lbl">How often</span>
            <Seg
              left
              value={value.freq}
              options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']]}
              onChange={(f) => {
                const now = new Date();
                if (f === 'daily') onChange({ mode: 'fixed', freq: 'daily' });
                if (f === 'weekly') onChange({ mode: 'fixed', freq: 'weekly', weekdays: [now.getDay()] });
                if (f === 'monthly') onChange({ mode: 'fixed', freq: 'monthly', day: now.getDate() });
                if (f === 'yearly') onChange({ mode: 'fixed', freq: 'yearly', month: now.getMonth(), day: now.getDate() });
              }}
            />
          </div>
          {value.freq === 'weekly' && (
            <div class="field col">
              <span class="lbl">On</span>
              <div class="seg left">
                {[1, 2, 3, 4, 5, 6, 0].map((w) => (
                  <button
                    type="button"
                    class={value.weekdays.includes(w) ? 'on' : ''}
                    onClick={() => {
                      const has = value.weekdays.includes(w);
                      const next = has ? value.weekdays.filter((x) => x !== w) : [...value.weekdays, w];
                      if (next.length) onChange({ ...value, weekdays: next });
                    }}
                  >
                    {WEEKDAY_SHORT[w].slice(0, 2)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {value.freq === 'monthly' && (
            <div class="field">
              <span class="lbl">Day of the month</span>
              <span style={{ flex: 1 }} />
              <NumberField value={value.day} min={1} max={31} onChange={(n) => onChange({ ...value, day: n })} />
            </div>
          )}
          {value.freq === 'yearly' && (
            <div class="field">
              <span class="lbl">On</span>
              <span style={{ flex: 1 }} />
              <NumberField value={value.day} min={1} max={31} onChange={(n) => onChange({ ...value, day: n })} />
              <select value={value.month} style={{ flex: '0 0 auto' }} onChange={(e) => onChange({ ...value, month: Number((e.target as HTMLSelectElement).value) })}>
                {MONTH_NAMES.map((m, i) => (
                  <option value={i}>{m}</option>
                ))}
              </select>
            </div>
          )}
          <div class="hint">Follows the calendar, whenever you last did it. Good for bills and medicine.</div>
        </>
      )}
      {value.mode === 'once' && (
        <>
          {allowOnceDate && (
            <div class="field">
              <span class="lbl">Date</span>
              <input type="date" value={value.date ?? ''} min={t} onInput={(e) => onChange({ ...value, date: (e.target as HTMLInputElement).value || undefined })} />
            </div>
          )}
          <div class="field">
            <span class="lbl">Remind me</span>
            <span style={{ flex: 1 }} />
            <NumberField value={value.warn} min={0} onChange={(n) => onChange({ ...value, warn: n })} />
            <select value={value.warnUnit} style={{ flex: '0 0 auto' }} onChange={(e) => onChange({ ...value, warnUnit: (e.target as HTMLSelectElement).value as Unit })}>
              {UNITS.map(([u, l]) => (
                <option value={u}>{value.warn === 1 ? u : l}</option>
              ))}
            </select>
            <span class="lbl">before</span>
          </div>
          <div class="hint">For things like a passport, licence or insurance. Each item gets its own date.</div>
        </>
      )}
    </div>
  );
}

export function Empty({ emoji, title, text, children }: { emoji: string; title: string; text?: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <div class="emo">{emoji}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
