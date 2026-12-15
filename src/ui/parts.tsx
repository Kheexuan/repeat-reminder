import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { addToDay, formatDay, formatTime, MONTH_NAMES, today, WEEKDAY_SHORT, type Day, type Unit } from '../core/dates';
import { completeTask, getItem, slotTimes, snoozeTask, undoCompletion, type TaskRef } from '../core/ops';
import { condition, countLabel, countStatus, dueLabel, dueState } from '../core/schedule';
import { COLORS, type Item, type List, type Schedule } from '../core/types';
import { at } from '../core/dates';
import { getData, update, usePhoto } from '../store/store';
import { formatMoney, taskAmount } from '../core/money';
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
  const times = slotTimes(r.block, r.task);
  const n = times.length;
  const done = r.task.doneSlots ?? 0;
  return (
    <>
      <ConditionBar value={condition(r.task, t, r.schedule)} />
      <WhenLabel nextDue={r.task.nextDue} snoozedUntil={r.task.snoozedUntil} />
      {n > 0 && r.task.nextDue && (
        <div class="t2 slots">
          {times.map((tm, i) => (
            <span class={i < done && r.task.nextDue! <= t ? 'slot done' : 'slot'}>{i < done && r.task.nextDue! <= t ? '✓ ' : ''}{tm}</span>
          ))}
          {r.task.nextDue <= t && <span class="slot-sum">{done} of {n} done</span>}
        </div>
      )}
    </>
  );
}

/** "twice a day", "3 times a day" — empty for once. */
export function timesWord(n: number): string {
  return n === 2 ? 'twice' : n > 2 ? `${n} times` : '';
}

/** How urgent a task is, for sorting (higher = more urgent). */
export const urgency = (r: TaskRef, t: Day = today()) => (r.task.paused ? -1 : condition(r.task, t, r.schedule) ?? -0.5);

/** Soonest due first; things with no day yet (waiting on a reading) go by how used up they are. */
export const bySoonest = (t: Day) => (a: TaskRef, b: TaskRef) => {
  const x = a.task.nextDue ?? '9999', y = b.task.nextDue ?? '9999';
  return x < y ? -1 : x > y ? 1 : urgency(b, t) - urgency(a, t);
};

/** Time of day something was done; blank when it was logged afterwards for an earlier day. */
export const doneTime = (c: { at: string; noTime?: boolean }) => (c.noTime ? '' : new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

/** One-tap done; count tasks open the item to ask for the reading. */
export function quickDone(r: TaskRef) {
  if (r.schedule.mode === 'count') go(`/item/${r.item.id}?done=${r.block.id}`);
  else markDone(r);
}

/** Marks done with an undo toast. */
export function markDone(ref: TaskRef, kind: 'done' | 'skip' = 'done', extra?: { note?: string; reading?: number; day?: Day; amount?: number }) {
  // An earlier day is logged at midday that day, and the next one counts from it.
  const when = extra?.day && extra.day < today() ? new Date(extra.day + 'T12:00:00') : new Date();
  const c = update((d) => {
    const x = completeTask(d, ref.item.id, ref.block.id, kind, when, extra);
    if (extra?.day && extra.day < today()) x.noTime = true;
    return x;
  });
  navigator.vibrate?.(12);
  // Count what's left from the task as it is now, after this one was ticked.
  const after = getItem(getData(), ref.item.id)?.tasks[ref.block.id];
  const left = after?.doneSlots ? slotTimes(ref.block, after).length - after.doneSlots : 0;
  toast(`${kind === 'done' ? 'Done' : 'Skipped'}: ${ref.title}${left > 0 ? ` · ${left} more today` : ''}`, 'Undo', () => update((d) => undoCompletion(d, c.id)));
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

/** Money in the user's currency. */
export const money = (n: number) => formatMoney(n, getData().settings.currency || '$');

/** Lists where a cost makes sense; others show it only once one is set. */
const MONEY_KINDS = ['bills', 'pets', 'car', 'meds', 'oneoff', 'blank'];
export const showsMoney = (r: TaskRef) => taskAmount(r.item, r.block, r.task) !== undefined || MONEY_KINDS.includes(r.list.kind ?? 'blank');
export const amountOf = (r: TaskRef) => taskAmount(r.item, r.block, r.task);

/** Opens a task in place on its item's page. */
export const openTask = (r: TaskRef) => go(`/item/${r.item.id}?open=${r.block.id}`);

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
