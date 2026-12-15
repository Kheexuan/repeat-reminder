import { useEffect, useState } from 'preact/hooks';
import { addToDay, formatDay, toDay, today } from '../core/dates';
import {
  allTasks, deleteCompletion, deleteItem, duplicateItem, getItem, getList, historyFor, itemName, logItemReading, moveItemBlock, removeItemBlock, setArchived, setCompletionNote,
  setNextDue, setNextReading, setPaused, setTaskSchedule, setTaskTimes, slotTimes, taskTimes, updateItemBlock, type TaskRef,
} from '../core/ops';
import { describeSchedule, formatCount, latestReading, usageRate } from '../core/schedule';
import { ITEM_EMOJIS } from '../core/templates';
import type { Block, Completion, RepeatBlock } from '../core/types';
import { deletePhoto, useData, update } from '../store/store';
import { AddBlockSheet, EmojiRow } from './AddBlock';
import { Chips, NextPicker, ScheduleEditor, TimesPicker } from './ScheduleEditor';
import { BlockValueInput } from './fields';
import { Avatar, colorVars, doneTime, Empty, markDone, Seg, timesWord, Sheet, snooze, snoozeOptions, TaskStatus } from './parts';
import { back, canGoBack, go, replace } from './router';
import { toast } from './toast';

/** Asks for a note (and the reading, for count tasks) when marking done. */
function DoneSheet({ r, open, onClose }: { r: TaskRef; open: boolean; onClose: () => void }) {
  const isCount = r.schedule.mode === 'count';
  const last = latestReading(r.task)?.value;
  const [reading, setReading] = useState<string>(last !== undefined ? String(last) : '');
  const [note, setNote] = useState('');
  const t = today();
  const [day, setDay] = useState(t);
  const [picking, setPicking] = useState(false);
  const quick = [t, addToDay(t, -1, 'day'), addToDay(t, -2, 'day')];
  useEffect(() => {
    if (open) {
      setReading(last !== undefined ? String(last) : '');
      setNote('');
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
        <div class="field col">
          <label>Note (optional)</label>
          <textarea rows={2} placeholder="e.g. used half-strength feed" value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
        </div>
        <button
          class="btn block"
          disabled={bad}
          onClick={() => {
            markDone(r, 'done', { note, reading: isCount ? value : undefined, day });
            onClose();
          }}
        >
          ✓ Mark done
        </button>
      </div>
    </Sheet>
  );
}

function NoteSheet({ c, onClose }: { c: Completion | null; onClose: () => void }) {
  const [note, setNote] = useState('');
  useEffect(() => setNote(c?.note ?? ''), [c?.id]);
  return (
    <Sheet open={!!c} onClose={onClose} title={c ? `${c.kind === 'done' ? 'Done' : 'Skipped'} ${formatDay(toDay(new Date(c.at)), today())}` : ''}>
      {c && (
        <div style={{ padding: '0 16px' }}>
          <div class="field col">
            <label>Note</label>
            <textarea rows={3} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
          </div>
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
                update((x) => setCompletionNote(x, c.id, note));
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


/** Everything for one task: do it, snooze it, change how often, remove it. */
function TaskSheet({ r, onClose, onDoneNote, onSnooze }: { r: TaskRef | null; onClose: () => void; onDoneNote: () => void; onSnooze: () => void }) {
  const d = useData();
  const t = today();
  const [icons, setIcons] = useState(false);
  const [part, setPart] = useState<null | 'often' | 'times' | 'name'>(null);
  useEffect(() => (setIcons(false), setPart(null)), [r?.key]);
  if (!r) return <Sheet open={false} onClose={onClose} children={null} />;
  const isCount = r.schedule.mode === 'count';
  const isOnce = r.schedule.mode === 'once';
  const canAct = !r.task.paused && (r.task.nextDue || isCount);
  const setBlock = (patch: Partial<RepeatBlock>) => update((x) => updateItemBlock(x, r.item.id, { ...r.block, ...patch }));
  const times = taskTimes(d, r.block, r.task);
  const toggle = (p: 'often' | 'times' | 'name') => setPart(part === p ? null : p);
  // A row that opens its settings underneath.
  const Row = ({ p, label, value }: { p: 'often' | 'times' | 'name'; label: string; value: string }) => (
    <button type="button" class={`field setrow${part === p ? ' open' : ''}`} onClick={() => toggle(p)}>
      <span class="lbl">{label}</span>
      <span class="val">{value}</span>
      <span class="chev">{part === p ? '▾' : '›'}</span>
    </button>
  );
  return (
    <Sheet open onClose={onClose} title={`${r.block.emoji ?? '🔁'} ${r.block.label || itemName(r.list, r.item)}`}>
      {r.task.nextDue && !isCount && !isOnce && !r.task.paused && (
        <div style={{ padding: '0 16px 6px' }}>
          <NextPicker value={r.task.nextDue} onChange={(v) => v && update((x) => setNextDue(x, r.item.id, r.block.id, v))} />
        </div>
      )}
      {canAct && (
        <div class="menu" style={{ marginBottom: '14px' }}>
          <button onClick={() => (isCount ? onDoneNote() : (markDone(r), onClose()))}>
            <span class="emo">✅</span>Done
          </button>
          {!isCount && (
            <button onClick={onDoneNote}>
              <span class="emo">✏️</span>
              <span>
                Done earlier, or with a note<small>Say it was yesterday or another day, and add a note</small>
              </span>
            </button>
          )}
          {r.task.nextDue && (
            <button onClick={onSnooze}>
              <span class="emo">💤</span>Snooze
            </button>
          )}
          {!isCount && (
            <button onClick={() => (markDone(r, 'skip'), onClose())}>
              <span class="emo">⏭️</span>
              <span>
                Skip this time<small>Moves to the next date without counting it as done</small>
              </span>
            </button>
          )}
        </div>
      )}
      <div style={{ padding: '0 16px' }}>
        {isOnce && (
          <div class="field">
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
          </div>
        )}
        {isCount && r.schedule.mode === 'count' && (
          <div class="field">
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
          </div>
        )}

        <h4 class="mini">Settings</h4>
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
        <div class="field">
          <span class="lbl">Reminders</span>
          <span style={{ flex: 1 }} />
          <Seg value={r.task.paused ? 'off' : 'on'} options={[['on', 'On'], ['off', 'Paused']]} onChange={(v) => update((x) => setPaused(x, r.item.id, r.block.id, v === 'off'))} />
        </div>
        <button
          class="link danger-link"
          style={{ display: 'block', margin: '6px auto 0' }}
          onClick={() => {
            if (!confirm(`Remove "${r.block.label || 'this task'}" from ${itemName(r.list, r.item)}? Its history goes too.`)) return;
            update((x) => removeItemBlock(x, r.item.id, r.block.id));
            onClose();
          }}
        >
          Remove this block
        </button>
      </div>
    </Sheet>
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

function TaskRow({ r, editing, first, last, onOpen, onDone }: { r: TaskRef; editing: boolean; first: boolean; last: boolean; onOpen: () => void; onDone: () => void }) {
  const t = today();
  const isCount = r.schedule.mode === 'count';
  const canAct = !r.task.paused && (r.task.nextDue || isCount);
  return (
    <div class="taskbox tap" onClick={editing ? undefined : onOpen}>
      <div class="head">
        <span class="emo">{r.block.emoji ?? '🔁'}</span>
        <div class="txt" style={{ flex: 1, minWidth: 0 }}>
          <div class="t1">{r.block.label || itemName(r.list, r.item)}</div>
          <div class="t2">{scheduleText(r)}</div>
        </div>
        {editing ? (
          <BlockTools itemId={r.item.id} blockId={r.block.id} label={r.block.label} first={first} last={last} />
        ) : (
          canAct && (
            <button class="done-btn" onClick={(e) => (e.stopPropagation(), onDone())}>
              ✓ Done
            </button>
          )
        )}
      </div>
      <TaskStatus r={r} />
      {!editing && r.schedule.mode === 'once' && !r.schedule.date && !r.task.paused && (
        <button class="btn soft block" style={{ marginTop: '10px' }} onClick={(e) => (e.stopPropagation(), onOpen())}>
          📅 Set the date
        </button>
      )}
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

function HistoryList({ itemId, name, onPick }: { itemId: string; name: string; onPick: (c: Completion) => void }) {
  const d = useData();
  const t = today();
  const [all, setAll] = useState(false);
  const item = getItem(d, itemId)!;
  const entries = historyFor(d, itemId);
  if (!entries.length) return <div class="hint" style={{ padding: '0 22px 14px' }}>Nothing yet. Tap ✓ Done on a task and it shows up here.</div>;
  const shown = all ? entries : entries.slice(0, 10);
  return (
    <div class="panel history-list">
      {shown.map((c) => {
        const b = item.blocks.find((x) => x.id === c.blockId);
        const unit = b?.type === 'repeat' && b.schedule.mode === 'count' ? b.schedule.unit : '';
        const day = toDay(new Date(c.at));
        return (
          <button key={c.id} class="hrow" onClick={() => onPick(c)}>
            <span class="emo">{c.kind === 'skip' ? '⏭️' : b?.type === 'repeat' ? b.emoji ?? '✓' : '✓'}</span>
            <span class="txt">
              <b>
                {c.kind === 'skip' ? 'Skipped ' : ''}
                {b?.label || name}
              </b>
              {c.reading !== undefined && ` · ${formatCount(c.reading, unit)}`}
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
      {entries.length > 10 && (
        <button class="link" style={{ width: '100%' }} onClick={() => setAll(!all)}>
          {all ? 'Show less' : `Show all ${entries.length}`}
        </button>
      )}
    </div>
  );
}

export function ItemView({ id, doneBlock, openAdd }: { id: string; doneBlock?: string | null; openAdd?: boolean }) {
  const d = useData();
  const item = getItem(d, id);
  const list = item && getList(d, item.listId);
  const [sheet, setSheet] = useState<null | 'menu' | 'icon' | 'add' | 'rename'>(openAdd ? 'add' : null);
  const [open, setOpen] = useState<string | null>(null); // task sheet, by block id
  const [doneFor, setDoneFor] = useState<string | null>(doneBlock ?? null);
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<Completion | null>(null);
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState('');
  // Clear ?done= so going back and forth doesn't reopen the sheet.
  useEffect(() => {
    if (doneBlock || openAdd) history.replaceState(null, '', `#/item/${id}`);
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
  const snoozeR = byBlock(snoozeFor);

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
          onOpen={() => setOpen(r.block.id)}
          onDone={() => (r.schedule.mode === 'count' ? setDoneFor(r.block.id) : markDone(r))}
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

      <h2 class="sec">History</h2>
      <HistoryList itemId={id} name={name} onPick={setNoteFor} />

      <TaskSheet
        r={byBlock(open)}
        onClose={() => setOpen(null)}
        onDoneNote={() => (setDoneFor(open), setOpen(null))}
        onSnooze={() => (setSnoozeFor(open), setOpen(null))}
      />
      {doneR && <DoneSheet r={doneR} open onClose={() => setDoneFor(null)} />}
      <Sheet open={!!snoozeR} onClose={() => setSnoozeFor(null)} title={snoozeR ? `Snooze ${snoozeR.title}` : ''}>
        <div class="menu">
          {snoozeOptions().map((o) => (
            <button key={o.label} onClick={() => (snoozeR && snooze(snoozeR, o.until), setSnoozeFor(null))}>
              <span class="emo">💤</span>
              {o.label}
            </button>
          ))}
        </div>
      </Sheet>
      <NoteSheet c={noteFor} onClose={() => setNoteFor(null)} />
      <AddBlockSheet item={item} list={list} open={sheet === 'add'} onClose={() => setSheet(null)} />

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
