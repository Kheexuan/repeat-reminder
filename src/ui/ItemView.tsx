import { useEffect, useState } from 'preact/hooks';
import { addToDay, formatDay, toDay, today } from '../core/dates';
import {
  allTasks, deleteCompletion, logCost, deleteItem, duplicateItem, getItem, getList, historyFor, itemName, logItemReading, moveItemBlock, removeItemBlock, setArchived, setCompletionNote,
  setCompletionAmount, setNextDue, setNextReading, setPaused, setTaskAmount, setTaskSchedule, setTaskTimes, slotTimes, taskTimes, updateItemBlock, type TaskRef,
} from '../core/ops';
import { describeSchedule, formatCount, latestReading, usageRate } from '../core/schedule';
import { ITEM_EMOJIS } from '../core/templates';
import type { Block, Completion, Item, List, RepeatBlock } from '../core/types';
import { ItemSpent } from './Spending';
import { deletePhoto, getData, useData, update } from '../store/store';
import { AddBlockSheet, EmojiRow } from './AddBlock';
import { Chips, NextPicker, ScheduleEditor, TimesPicker } from './ScheduleEditor';
import { BlockValueInput } from './fields';
import { amountOf, Avatar, colorVars, doneTime, Empty, markDone, money, showsMoney, timesWord, Sheet, snooze, snoozeOptions, TaskStatus } from './parts';
import { back, canGoBack, go, replace } from './router';
import { toast } from './toast';

const cur = () => getData().settings.currency || '$';

/** Asks for a note (and the reading, for count tasks) when marking done. */
function DoneSheet({ r, open, onClose }: { r: TaskRef; open: boolean; onClose: () => void }) {
  const isCount = r.schedule.mode === 'count';
  const last = latestReading(r.task)?.value;
  const [reading, setReading] = useState<string>(last !== undefined ? String(last) : '');
  const [note, setNote] = useState('');
  const usual = amountOf(r);
  const [amount, setAmount] = useState(usual !== undefined ? String(usual) : '');
  const t = today();
  const [day, setDay] = useState(t);
  const [picking, setPicking] = useState(false);
  const quick = [t, addToDay(t, -1, 'day'), addToDay(t, -2, 'day')];
  useEffect(() => {
    if (open) {
      setReading(last !== undefined ? String(last) : '');
      setNote('');
      setAmount(usual !== undefined ? String(usual) : '');
      setDay(today());
      setPicking(false);
    }
  }, [open]);
  const value = reading === '' ? undefined : Number(reading);
  const bad = isCount && value !== undefined && last !== undefined && value < last;
  return (
    <Sheet open={open} onClose={onClose} title={`Done: ${r.title}`}>
      <div style={{ padding: '0 16px' }}>
        {isCount && r.schedule.mode === 'count' && (
          <>
            <div class="field">
              <label>Reading now ({r.schedule.unit})</label>
              <input type="number" inputMode="decimal" value={reading} onInput={(e) => setReading((e.target as HTMLInputElement).value)} />
            </div>
            {bad && <div class="hint warn">That's lower than the last reading ({formatCount(last!, r.schedule.unit)}).</div>}
          </>
        )}
        <h4 class="mini" style={{ marginTop: 0 }}>When did you do it?</h4>
        <Chips
          value={picking || !quick.includes(day) ? 'pick' : day}
          options={[[quick[0], 'Today'], [quick[1], 'Yesterday'], [quick[2], '2 days ago'], ['pick', !quick.includes(day) ? formatDay(day, t) : 'Another day…']]}
          onChange={(k) => (k === 'pick' ? setPicking(true) : (setPicking(false), setDay(k)))}
        />
        {(picking || !quick.includes(day)) && (
          <div class="field">
            <span class="lbl">Done on</span>
            <input type="date" max={t} value={day} onInput={(e) => setDay((e.target as HTMLInputElement).value || t)} />
          </div>
        )}
        {day < t && r.schedule.mode === 'after' && <div class="hint">The next one is counted from that day.</div>}
        {showsMoney(r) && (
          <div class="field">
            <span class="lbl">Amount paid ({cur()})</span>
            <input type="number" inputMode="decimal" placeholder="Optional" value={amount} onInput={(e) => setAmount((e.target as HTMLInputElement).value)} />
          </div>
        )}
        <div class="field col">
          <label>Note (optional)</label>
          <textarea rows={2} placeholder="e.g. used half-strength feed" value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
        </div>
        <button
          class="btn block"
          disabled={bad}
          onClick={() => {
            markDone(r, 'done', { note, reading: isCount ? value : undefined, day, amount: amount === '' ? 0 : Number(amount) || 0 });
            onClose();
          }}
        >
          ✓ Mark done
        </button>
      </div>
    </Sheet>
  );
}

/** What people tend to pay for, by kind of list. */
const COST_IDEAS: Record<string, string[]> = {
  pets: ['Vet visit', 'Medicine', 'Food', 'Grooming', 'Toys', 'Insurance'],
  car: ['Fuel', 'Repair', 'Parking', 'Car wash', 'Parts'],
  plants: ['Pot', 'Soil', 'Plant food', 'New plant'],
  home: ['Supplies', 'Repair', 'Tools'],
  meds: ['Medicine', 'Doctor', 'Tests'],
  bills: ['Late fee', 'Extra charge', 'One-off payment'],
};

/** Money spent on an item that isn't one of its tasks, e.g. a vet visit when the pet is sick. */
function CostSheet({ item, list, open, onClose }: { item: Item; list: List; open: boolean; onClose: () => void }) {
  const t = today();
  const ideas = COST_IDEAS[list.kind ?? ''] ?? ['Repair', 'Supplies', 'Other'];
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(t);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (open) (setLabel(''), setAmount(''), setNote(''), setDay(today()), setPicking(false));
  }, [open]);
  const quick = [t, addToDay(t, -1, 'day')];
  const n = Number(amount);
  const ok = amount !== '' && n > 0;
  return (
    <Sheet open={open} onClose={onClose} title={`Log a cost · ${itemName(list, item)}`}>
      <form
        style={{ padding: '0 16px' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          const c = update((x) => logCost(x, item.id, { label: label || 'Cost', amount: n, day, note }));
          onClose();
          toast(`Logged ${money(n)} · ${c.label}`, 'Undo', () => update((x) => deleteCompletion(x, c.id)));
        }}
      >
        <h4 class="mini" style={{ marginTop: 0 }}>What for</h4>
        <div class="chipset">
          {ideas.map((x) => (
            <button type="button" key={x} class={label === x ? 'on' : ''} onClick={() => setLabel(label === x ? '' : x)}>
              {x}
            </button>
          ))}
        </div>
        <div class="field">
          <input class="left" placeholder="Or type it" value={ideas.includes(label) ? '' : label} onInput={(e) => setLabel((e.target as HTMLInputElement).value)} />
        </div>
        <div class="field">
          <span class="lbl">Amount ({cur()})</span>
          <input type="number" inputMode="decimal" placeholder="0" value={amount} onInput={(e) => setAmount((e.target as HTMLInputElement).value)} />
        </div>
        <h4 class="mini">When</h4>
        <Chips
          value={picking || !quick.includes(day) ? 'pick' : day}
          options={[[quick[0], 'Today'], [quick[1], 'Yesterday'], ['pick', !quick.includes(day) ? formatDay(day, t) : 'Another day…']]}
          onChange={(k) => (k === 'pick' ? setPicking(true) : (setPicking(false), setDay(k)))}
        />
        {(picking || !quick.includes(day)) && (
          <div class="field">
            <span class="lbl">Paid on</span>
            <input type="date" max={t} value={day} onInput={(e) => setDay((e.target as HTMLInputElement).value || t)} />
          </div>
        )}
        <div class="field">
          <input class="left" placeholder="Note (optional), e.g. ear infection" value={note} onInput={(e) => setNote((e.target as HTMLInputElement).value)} />
        </div>
        <button class="btn block" type="submit" disabled={!ok}>
          💰 Save cost
        </button>
      </form>
    </Sheet>
  );
}

function NoteSheet({ c, onClose }: { c: Completion | null; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  useEffect(() => (setNote(c?.note ?? ''), setAmount(c?.amount ? String(c.amount) : '')), [c?.id]);
  return (
    <Sheet open={!!c} onClose={onClose} title={c ? `${c.kind === 'cost' ? c.label ?? 'Cost' : c.kind === 'done' ? 'Done' : 'Skipped'} ${formatDay(toDay(new Date(c.at)), today())}` : ''}>
      {c && (
        <div style={{ padding: '0 16px' }}>
          <div class="field col">
            <label>Note</label>
            <textarea rows={3} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
          </div>
          {c.kind !== 'skip' && (
            <div class="field">
              <span class="lbl">Amount paid ({cur()})</span>
              <input type="number" inputMode="decimal" placeholder="None" value={amount} onInput={(e) => setAmount((e.target as HTMLInputElement).value)} />
            </div>
          )}
          <div class="row-btns" style={{ padding: 0 }}>
            <button
              class="btn soft"
              onClick={() => {
                if (!confirm('Remove this entry from the history? The schedule stays as it is.')) return;
                update((x) => deleteCompletion(x, c.id));
                onClose();
              }}
            >
              Remove entry
            </button>
            <button
              class="btn"
              onClick={() => {
                update((x) => (setCompletionNote(x, c.id, note), setCompletionAmount(x, c.id, Number(amount) || undefined)));
                onClose();
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function ReadingBox({ r }: { r: TaskRef }) {
  const [v, setV] = useState('');
  if (r.schedule.mode !== 'count') return null;
  const unit = r.schedule.unit;
  const last = latestReading(r.task);
  const rate = usageRate(r.task);
  const n = v === '' ? NaN : Number(v);
  return (
    <div style={{ marginTop: '10px' }}>
      <div class="field" style={{ background: 'var(--bg)' }}>
        <span class="lbl">New reading</span>
        <input type="number" inputMode="decimal" placeholder={last ? String(last.value) : '0'} value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} />
        <button
          class="link strong"
          disabled={Number.isNaN(n)}
          onClick={() => {
            if (last && n < last.value && !confirm(`That's lower than the last reading (${formatCount(last.value, unit)}). Save anyway?`)) return;
            update((x) => logItemReading(x, r.item.id, unit, n));
            setV('');
            toast(`Saved ${formatCount(n, unit)}`);
          }}
        >
          Save
        </button>
      </div>
      <div class="hint">
        {last ? `Last: ${formatCount(last.value, unit)} on ${formatDay(last.day, today())}` : 'No readings yet.'}
        {rate ? ` · about ${formatCount(rate * 30, unit)} a month` : last ? ' · log another on a later day to predict the date' : ''}
      </div>
    </div>
  );
}


/** Everything for one task, opened in place under it: quick actions, its settings in one group, its own history. */
function TaskPanel({ r, onDoneNote, onPickHistory }: { r: TaskRef; onDoneNote: () => void; onPickHistory: (c: Completion) => void }) {
  const d = useData();
  const t = today();
  const [icons, setIcons] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  type Part = 'next' | 'often' | 'times' | 'name';
  const [part, setPart] = useState<null | Part>(null);
  const isCount = r.schedule.mode === 'count';
  const isOnce = r.schedule.mode === 'once';
  const canAct = !r.task.paused && (r.task.nextDue || isCount);
  const setBlock = (patch: Partial<RepeatBlock>) => update((x) => updateItemBlock(x, r.item.id, { ...r.block, ...patch }));
  const times = taskTimes(d, r.block, r.task);
  const toggle = (p: Part) => setPart(part === p ? null : p);
  const dayText = (v: string) => (v === t ? 'Today' : formatDay(v, t));
  // A row that opens its settings underneath.
  const Row = ({ p, label, value }: { p: Part; label: string; value: string }) => (
    <button type="button" class={`setrow${part === p ? ' open' : ''}`} onClick={() => toggle(p)}>
      <span class="lbl">{label}</span>
      <span class="val">{value}</span>
      <span class="chev">{part === p ? '▾' : '›'}</span>
    </button>
  );
  const showNext = r.task.nextDue && !isCount && !isOnce && !r.task.paused;
  return (
    <div class="taskpanel" onClick={(e) => e.stopPropagation()}>
      {canAct && (
        <div class="quick3">
          {r.task.nextDue && (
            <button type="button" class={snoozing ? 'on' : ''} onClick={() => setSnoozing(!snoozing)}>
              <span>💤</span>Snooze
            </button>
          )}
          {!isCount && (
            <button type="button" onClick={() => markDone(r, 'skip')}>
              <span>⏭️</span>Skip
            </button>
          )}
          <button type="button" onClick={onDoneNote}>
            <span>✏️</span>
            {isCount ? 'Add reading' : 'Done earlier'}
          </button>
        </div>
      )}
      {snoozing && (
        <div class="optlist">
          {snoozeOptions().map((o) => (
            <button type="button" key={o.label} onClick={() => (snooze(r, o.until), setSnoozing(false))}>
              {o.label}
            </button>
          ))}
        </div>
      )}

      <div class="setgroup">
        {showNext && <Row p="next" label="Next one" value={dayText(r.task.nextDue!)} />}
        {part === 'next' && showNext && (
          <div class="setpanel">
            <NextPicker bare value={r.task.nextDue!} onChange={(v) => v && (update((x) => setNextDue(x, r.item.id, r.block.id, v)), setPart(null))} />
          </div>
        )}
        {isOnce && (
          <label class="setrow">
            <span class="lbl">Date</span>
            <input
              type="date"
              value={r.schedule.mode === 'once' ? r.schedule.date ?? '' : ''}
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                const s0 = r.schedule.mode === 'once' ? r.schedule : null;
                if (s0) update((x) => setTaskSchedule(x, r.item.id, r.block.id, { ...s0, date: v || undefined }));
              }}
            />
          </label>
        )}
        {isCount && r.schedule.mode === 'count' && (
          <label class="setrow">
            <span class="lbl">Next one at{r.schedule.unit ? ` (${r.schedule.unit})` : ''}</span>
            <input
              type="number"
              inputMode="decimal"
              placeholder="e.g. 60,000"
              key={r.task.doneAt}
              defaultValue={r.task.doneAt !== undefined ? String(r.task.doneAt + r.schedule.every) : ''}
              enterKeyHint="done"
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              onBlur={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                if ((e.target as HTMLInputElement).value !== '' && Number.isFinite(v)) update((x) => setNextReading(x, r.item.id, r.block.id, v));
              }}
            />
          </label>
        )}

        <Row p="often" label={isOnce ? 'Heads-up' : 'How often'} value={isOnce ? describeSchedule(r.schedule, t).replace(/^.* · /, '') : scheduleText(r)} />
        {part === 'often' && (
          <div class="setpanel">
            <ScheduleEditor verb={r.block.label || itemName(r.list, r.item)} value={r.schedule} allowOnceDate={false} onChange={(s) => update((x) => setTaskSchedule(x, r.item.id, r.block.id, s))} />
          </div>
        )}
        {!isCount && <Row p="times" label={times.length > 1 ? 'Times' : 'Time'} value={times.join(' · ')} />}
        {part === 'times' && (
          <div class="setpanel">
            <TimesPicker times={times} onChange={(ts) => update((x) => setTaskTimes(x, r.item.id, r.block.id, ts))} />
          </div>
        )}
        <Row p="name" label="Name and icon" value={`${r.block.emoji ?? '🔁'} ${r.block.label || itemName(r.list, r.item)}`} />
        {part === 'name' && (
          <div class="setpanel">
            <div class="field">
              <button type="button" class="emo-btn" aria-label="Change icon" onClick={() => setIcons(!icons)}>
                {r.block.emoji ?? '🔁'}
              </button>
              <input class="left" value={r.block.label} placeholder="Task name" onInput={(e) => setBlock({ label: (e.target as HTMLInputElement).value })} />
            </div>
            {icons && <EmojiRow value={r.block.emoji} onPick={(e) => (setBlock({ emoji: e }), setIcons(false))} />}
          </div>
        )}
        {showsMoney(r) && (
          <label class="setrow">
            <span class="lbl">{r.list.kind === 'bills' ? 'Amount' : 'Usual cost'}</span>
            <span class="val">{cur()}</span>
            <input
              type="number"
              inputMode="decimal"
              class="amt"
              placeholder="None"
              key={String(amountOf(r))}
              defaultValue={amountOf(r) !== undefined ? String(amountOf(r)) : ''}
              enterKeyHint="done"
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              onBlur={(e) => {
                const v = (e.target as HTMLInputElement).value;
                const n = v === '' ? undefined : Number(v);
                if (n === undefined || Number.isFinite(n)) update((x) => setTaskAmount(x, r.item.id, r.block.id, n));
              }}
            />
          </label>
        )}
        <label class="setrow">
          <span class="lbl">Reminders</span>
          <span class="val muted">{r.task.paused ? 'Paused' : 'On'}</span>
          <input
            type="checkbox"
            class="switch"
            checked={!r.task.paused}
            onChange={(e) => update((x) => setPaused(x, r.item.id, r.block.id, !(e.target as HTMLInputElement).checked))}
          />
        </label>
      </div>

      <h4 class="mini">History</h4>
      <HistoryList itemId={r.item.id} blockId={r.block.id} name={r.block.label || itemName(r.list, r.item)} onPick={onPickHistory} />

      <button
        type="button"
        class="link danger-link"
        style={{ display: 'block', margin: '4px auto 0' }}
        onClick={() => {
          if (!confirm(`Remove "${r.block.label || 'this task'}" from ${itemName(r.list, r.item)}? Its history goes too.`)) return;
          update((x) => removeItemBlock(x, r.item.id, r.block.id));
        }}
      >
        Remove this task
      </button>
    </div>
  );
}

/** "Twice a day", "Every 3 days · twice that day", or the plain schedule. */
function scheduleText(r: TaskRef): string {
  const n = slotTimes(r.block, r.task).length;
  const s = r.schedule;
  const base = describeSchedule(s, today());
  if (n < 2) return base;
  const daily = (s.mode === 'fixed' && s.freq === 'daily') || (s.mode === 'after' && s.every === 1 && s.unit === 'day');
  const w = timesWord(n);
  return daily ? `${w[0].toUpperCase()}${w.slice(1)} a day` : `${base} · ${w} that day`;
}

function TaskRow({ r, editing, first, last, open, onOpen, onDone, onDoneNote, onPickHistory }: { r: TaskRef; editing: boolean; first: boolean; last: boolean; open: boolean; onOpen: () => void; onDone: () => void; onDoneNote: () => void; onPickHistory: (c: Completion) => void }) {
  const isCount = r.schedule.mode === 'count';
  const canAct = !r.task.paused && (r.task.nextDue || isCount);
  return (
    <div id={'task-' + r.block.id} class={`taskbox tap${open ? ' open' : ''}`} onClick={editing ? undefined : onOpen}>
      <div class="head">
        <span class="emo">{r.block.emoji ?? '🔁'}</span>
        <div class="txt" style={{ flex: 1, minWidth: 0 }}>
          <div class="t1">{r.block.label || itemName(r.list, r.item)}</div>
          <div class="t2">{scheduleText(r)}</div>
        </div>
        {!editing && <span class="chev-big" aria-hidden="true">{open ? '▾' : '›'}</span>}
        {editing ? (
          <BlockTools itemId={r.item.id} blockId={r.block.id} label={r.block.label} first={first} last={last} />
        ) : (
          canAct && !open && (
            <button class="done-btn" onClick={(e) => (e.stopPropagation(), onDone())}>
              ✓ Done
            </button>
          )
        )}
      </div>
      <TaskStatus r={r} />
      {!editing && r.schedule.mode === 'once' && !r.schedule.date && !r.task.paused && (
        <button class="btn soft block" style={{ marginTop: '10px' }} onClick={(e) => (e.stopPropagation(), open || onOpen())}>
          📅 Set the date
        </button>
      )}
      {open && !editing && <TaskPanel r={r} onDoneNote={onDoneNote} onPickHistory={onPickHistory} />}
    </div>
  );
}

function BlockTools({ itemId, blockId, label, first, last }: { itemId: string; blockId: string; label: string; first: boolean; last: boolean }) {
  return (
    <div class="tools">
      <button aria-label="Move up" disabled={first} onClick={() => update((x) => moveItemBlock(x, itemId, blockId, -1))}>
        ↑
      </button>
      <button aria-label="Move down" disabled={last} onClick={() => update((x) => moveItemBlock(x, itemId, blockId, 1))}>
        ↓
      </button>
      <button aria-label="Remove block" onClick={() => confirm(`Remove "${label || 'this block'}"? What it holds goes too.`) && update((x) => removeItemBlock(x, itemId, blockId))}>
        🗑️
      </button>
    </div>
  );
}

function HistoryList({ itemId, blockId, name, onPick }: { itemId: string; blockId?: string; name: string; onPick: (c: Completion) => void }) {
  const d = useData();
  const t = today();
  const [all, setAll] = useState(false);
  const item = getItem(d, itemId)!;
  const entries = historyFor(d, itemId, blockId);
  const max = blockId ? 5 : 10;
  if (!entries.length)
    return <div class="hint" style={blockId ? { padding: '0 2px 8px' } : { padding: '0 22px 14px' }}>{blockId ? 'Not done yet.' : 'Nothing yet. Tap ✓ Done on a task and it shows up here.'}</div>;
  const shown = all ? entries : entries.slice(0, max);
  return (
    <div class={`panel history-list${blockId ? ' inner' : ''}`}>
      {shown.map((c) => {
        const b = item.blocks.find((x) => x.id === c.blockId);
        const unit = b?.type === 'repeat' && b.schedule.mode === 'count' ? b.schedule.unit : '';
        const day = toDay(new Date(c.at));
        return (
          <button key={c.id} class="hrow" onClick={() => onPick(c)}>
            <span class="emo">{c.kind === 'cost' ? '💰' : c.kind === 'skip' ? '⏭️' : b?.type === 'repeat' ? b.emoji ?? '✓' : '✓'}</span>
            <span class="txt">
              <b>
                {c.kind === 'skip' ? 'Skipped ' : ''}
                {c.kind === 'cost' ? c.label : b?.label || name}
              </b>
              {c.reading !== undefined && ` · ${formatCount(c.reading, unit)}`}
              {c.amount ? ` · ${money(c.amount)}` : ''}
              {c.kind === 'done' && c.dueWas && day > c.dueWas && <em> · late</em>}
              {c.note && <small>📝 {c.note}</small>}
            </span>
            <span class="when">
              {day === t ? 'Today' : day === addToDay(t, -1, 'day') ? 'Yesterday' : formatDay(day, t)}
              <small>{doneTime(c)}</small>
            </span>
          </button>
        );
      })}
      {entries.length > max && (
        <button class="link" style={{ width: '100%' }} onClick={() => setAll(!all)}>
          {all ? 'Show less' : `Show all ${entries.length}`}
        </button>
      )}
    </div>
  );
}

export function ItemView({ id, doneBlock, openBlock, openAdd }: { id: string; doneBlock?: string | null; openBlock?: string | null; openAdd?: boolean }) {
  const d = useData();
  const item = getItem(d, id);
  const list = item && getList(d, item.listId);
  const [sheet, setSheet] = useState<null | 'menu' | 'icon' | 'add' | 'rename' | 'cost'>(openAdd ? 'add' : null);
  const [open, setOpen] = useState<string | null>(openBlock ?? null); // task opened in place, by block id
  const [doneFor, setDoneFor] = useState<string | null>(doneBlock ?? null);
  const [noteFor, setNoteFor] = useState<Completion | null>(null);
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState('');
  // Clear ?done= so going back and forth doesn't reopen the sheet.
  useEffect(() => {
    if (doneBlock || openAdd || openBlock) history.replaceState(null, '', `#/item/${id}`);
    if (openBlock) setTimeout(() => document.getElementById('task-' + openBlock)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  }, []);
  if (!item || !list)
    return (
      <div class="page">
        <Empty emoji="🤔" title="This item is gone">
          <button class="btn" onClick={() => go('/today')}>
            Back to Today
          </button>
        </Empty>
      </div>
    );
  const tasks = allTasks(d, true).filter((r) => r.item.id === id);
  const byBlock = (bid: string | null) => tasks.find((r) => r.block.id === bid) ?? null;
  const infos = item.blocks.filter((b) => b.type !== 'repeat');
  const name = itemName(list, item);
  const word = list.itemWord || 'item';
  const setValue = (blockId: string, v: unknown) =>
    update((x) => {
      const it = getItem(x, id);
      if (!it) return;
      if (v === undefined) delete it.values[blockId];
      else it.values[blockId] = v;
    });
  const doneR = byBlock(doneFor);

  return (
    <div class="page">
      <div class="topbar">
        <button class="link" onClick={() => back(`/list/${list.id}`)}>
          ‹ {canGoBack() ? 'Back' : list.name}
        </button>
        <button class="more big-more" aria-label="More" onClick={() => setSheet('menu')}>
          ⋯
        </button>
      </div>
      <div style={{ display: 'flex', gap: '16px', alignItems: 'center', padding: '4px 22px 14px' }}>
        <button style={{ ...colorVars(list), background: 'var(--c-bg)', border: 0, padding: 0, borderRadius: '26px' }} onClick={() => setSheet('icon')} aria-label="Change picture">
          <Avatar list={list} item={item} size="lg" />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 class="big" style={{ padding: 0, overflowWrap: 'anywhere' }}>
            {name}
          </h1>
          <button class="link" style={{ padding: 0 }} onClick={() => go(`/list/${list.id}`)}>
            {list.emoji} {list.name}
          </button>
          <ItemSpent itemId={id} />
        </div>
      </div>

      {item.archived && (
        <div class="banner">
          <span>📦</span>
          <div>
            <b>Archived</b>
            Hidden from Today and no reminders. Its history is kept.
          </div>
          <button class="link strong" onClick={() => (update((x) => setArchived(x, id, false)), toast(`${name} is back`))}>
            Restore
          </button>
        </div>
      )}

      {!item.archived &&
        [...new Set(tasks.filter((r) => r.schedule.mode === 'count').map((r) => (r.schedule as { unit: string }).unit))].map((unit) => (
          <div class="taskbox" key={'u-' + unit}>
            <div class="head">
              <span class="emo">📏</span>
              <div class="t1">Reading ({unit || 'count'})</div>
            </div>
            <ReadingBox r={tasks.find((r) => r.schedule.mode === 'count' && r.schedule.unit === unit)!} />
          </div>
        ))}

      <h2 class="sec">
        {tasks.length ? 'To do' : 'Details'}
        <span class="spacer" />
        {item.blocks.length > 0 && (
          <button class="link strong" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit'}
          </button>
        )}
      </h2>
      {tasks.map((r, i) => (
        <TaskRow
          key={r.key}
          r={r}
          editing={editing}
          first={i === 0}
          last={i === tasks.length - 1}
          open={open === r.block.id}
          onOpen={() => setOpen(open === r.block.id ? null : r.block.id)}
          onDone={() => (r.schedule.mode === 'count' ? setDoneFor(r.block.id) : markDone(r))}
          onDoneNote={() => setDoneFor(r.block.id)}
          onPickHistory={setNoteFor}
        />
      ))}
      {infos.length > 0 && tasks.length > 0 && <h2 class="sec">Details</h2>}
      {infos.length > 0 && (
        <div class="panel">
          {infos.map((b, i) =>
            editing ? (
              <div class="field" key={b.id}>
                <input
                  class="left"
                  value={b.label}
                  placeholder="Name"
                  onInput={(e) => update((x) => updateItemBlock(x, id, { ...b, label: (e.target as HTMLInputElement).value } as Block))}
                />
                <BlockTools itemId={id} blockId={b.id} label={b.label} first={i === 0} last={i === infos.length - 1} />
              </div>
            ) : (
              <BlockValueInput key={b.id} block={b} value={item.values[b.id]} onChange={(v) => setValue(b.id, v)} />
            ),
          )}
        </div>
      )}
      {item.blocks.length === 0 && <div class="hint" style={{ padding: '0 22px 10px' }}>Nothing here yet. Add a task like Water every week, and you'll get reminders.</div>}
      <div class="addcard" style={{ textAlign: 'center' }}>
        <button class="link strong" style={{ width: '100%', padding: '6px' }} onClick={() => setSheet('add')}>
          ＋ Add a task or detail
        </button>
      </div>

      <h2 class="sec">
        History
        <span class="spacer" />
        <button class="link strong" onClick={() => setSheet('cost')}>
          💰 Log a cost
        </button>
      </h2>
      <HistoryList itemId={id} name={name} onPick={setNoteFor} />

      {doneR && <DoneSheet r={doneR} open onClose={() => setDoneFor(null)} />}
      <NoteSheet c={noteFor} onClose={() => setNoteFor(null)} />
      <AddBlockSheet item={item} list={list} open={sheet === 'add'} onClose={() => setSheet(null)} />
      <CostSheet item={item} list={list} open={sheet === 'cost'} onClose={() => setSheet(null)} />

      <Sheet open={sheet === 'menu'} onClose={() => setSheet(null)} title={name}>
        <div class="menu">
          <button onClick={() => (setNewName(name), setSheet('rename'))}>
            <span class="emo">✏️</span>Rename
          </button>
          <button onClick={() => setSheet('icon')}>
            <span class="emo">🙂</span>Change icon
          </button>
          <button
            onClick={() => {
              setSheet(null);
              const copy = update((x) => duplicateItem(x, id));
              if (copy) {
                toast(`Made a copy of ${name}`);
                replace(`/item/${copy.id}`);
              }
            }}
          >
            <span class="emo">⧉</span>Duplicate
          </button>
          {!item.archived && (
            <button
              onClick={() => {
                setSheet(null);
                update((x) => setArchived(x, id, true));
                toast(`Archived ${name}`, 'Undo', () => update((x) => setArchived(x, id, false)));
                back(`/list/${list.id}`);
              }}
            >
              <span class="emo">📦</span>
              <span>
                Archive<small>Hide it and stop reminders, keep its history</small>
              </span>
            </button>
          )}
          <button
            class="danger-text"
            onClick={() => {
              if (!confirm(`Delete ${name}? Its history goes too. This can't be undone. (Archive keeps it.)`)) return;
              setSheet(null);
              for (const b of item.blocks) if (b.type === 'photo' && typeof item.values[b.id] === 'string') deletePhoto(item.values[b.id] as string);
              update((x) => deleteItem(x, id));
              toast(`Deleted ${name}`);
              back(`/list/${list.id}`);
            }}
          >
            <span class="emo">🗑️</span>Delete {word}
          </button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'rename'} onClose={() => setSheet(null)} title={`Rename ${word}`}>
        <form
          style={{ padding: '0 16px' }}
          onSubmit={(e) => {
            e.preventDefault();
            const n = newName.trim();
            if (n) setValue(list.titleBlockId, n);
            setSheet(null);
          }}
        >
          <div class="field">
            <input class="left" value={newName} onInput={(e) => setNewName((e.target as HTMLInputElement).value)} />
          </div>
          <button class="btn block" type="submit" disabled={!newName.trim()}>
            Save
          </button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'icon'} onClose={() => setSheet(null)} title="Pick an icon">
        <div style={{ padding: '0 16px' }}>
          <div class="hint">Shown when there's no photo.</div>
          <div class="emoji-grid">
            {[list.emoji, ...ITEM_EMOJIS.filter((e) => e !== list.emoji)].map((e) => (
              <button
                class={(item.emoji || list.emoji) === e ? 'on' : ''}
                onClick={() => {
                  update((x) => {
                    const it = getItem(x, id);
                    if (it) it.emoji = e;
                  });
                  setSheet(null);
                }}
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}
