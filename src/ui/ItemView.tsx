import { useEffect, useState } from 'preact/hooks';
import { formatDay, toDay, today } from '../core/dates';
import {
  allTasks, deleteCompletion, deleteItem, duplicateItem, getItem, getList, historyFor, itemName, logItemReading, setArchived, setCompletionNote, setNextDue, setPaused,
  setTaskSchedule, setTaskTime, taskTime, type TaskRef,
} from '../core/ops';
import { describeSchedule, formatCount, latestReading, usageRate } from '../core/schedule';
import { ITEM_EMOJIS } from '../core/templates';
import type { Completion } from '../core/types';
import { deletePhoto, useData, update } from '../store/store';
import { BlockValueInput } from './fields';
import { Avatar, colorVars, Empty, markDone, ScheduleEditor, Sheet, snooze, snoozeOptions, TaskStatus } from './parts';
import { back, canGoBack, go, replace } from './router';
import { toast } from './toast';

/** Asks for a note (and the reading, for count tasks) when marking done. */
function DoneSheet({ r, open, onClose }: { r: TaskRef; open: boolean; onClose: () => void }) {
  const isCount = r.schedule.mode === 'count';
  const last = latestReading(r.task)?.value;
  const [reading, setReading] = useState<string>(last !== undefined ? String(last) : '');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) {
      setReading(last !== undefined ? String(last) : '');
      setNote('');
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
        <div class="field col">
          <label>Note (optional)</label>
          <textarea rows={2} placeholder="e.g. used half-strength feed" value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
        </div>
        <button
          class="btn block"
          disabled={bad}
          onClick={() => {
            markDone(r, 'done', { note, reading: isCount ? value : undefined });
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

function TaskBox({ r, openDone }: { r: TaskRef; openDone: boolean }) {
  const d = useData();
  const t = today();
  const [editing, setEditing] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const [doneOpen, setDoneOpen] = useState(openDone);
  const [noteFor, setNoteFor] = useState<Completion | null>(null);
  const [showAll, setShowAll] = useState(false);
  const allHistory = historyFor(d, r.item.id, r.block.id);
  const history = showAll ? allHistory : allHistory.slice(0, 5);
  const custom = !!r.task.schedule;
  const time = taskTime(d, r.block, r.task);
  const blankOnce = r.schedule.mode === 'once' && !r.schedule.date;
  const isCount = r.schedule.mode === 'count';
  const canAct = !r.task.paused && (r.task.nextDue || isCount);

  return (
    <div class="taskbox">
      <div class="head">
        <span class="emo">{r.block.emoji ?? '🔁'}</span>
        <div class="txt">
          <div class="t1">{r.block.label || 'Repeat'}</div>
          <div class="t2">
            {describeSchedule(r.schedule, t)}
            {!isCount && ` · at ${time}`}
            {custom && ' · just this one'}
          </div>
        </div>
      </div>
      <TaskStatus r={r} />
      {!r.task.paused && r.task.nextDue && !isCount && <div class="t2">Next: {formatDay(r.task.nextDue, t)}</div>}

      {canAct && (
        <div class="actions">
          <button class="primary" onClick={() => (isCount ? setDoneOpen(true) : markDone(r))}>
            ✓ Done
          </button>
          {!isCount && <button onClick={() => setDoneOpen(true)}>✎ Done + note</button>}
          {r.task.nextDue && <button onClick={() => setSnoozing(true)}>💤 Snooze</button>}
          {!isCount && <button onClick={() => markDone(r, 'skip')}>⏭️ Skip</button>}
        </div>
      )}
      {r.schedule.mode === 'once' && !r.task.paused && (
        <div class="field" style={{ background: 'var(--bg)', marginTop: '10px' }}>
          <span class="lbl">{blankOnce ? 'Set the date' : 'Date'}</span>
          <input
            type="date"
            value={r.schedule.date ?? ''}
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              const s0 = r.schedule.mode === 'once' ? r.schedule : null;
              if (s0) update((x) => setTaskSchedule(x, r.item.id, r.block.id, { ...s0, date: v || undefined }));
            }}
          />
        </div>
      )}
      {history.length > 0 && (
        <div class="history">
          {history.map((c) => (
            <button key={c.id} class="hist" onClick={() => setNoteFor(c)}>
              <span>
                {c.kind === 'done' ? '✓ Done' : '⏭️ Skipped'} {formatDay(toDay(new Date(c.at)), t)} · {new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {c.reading !== undefined && r.schedule.mode === 'count' && ` · ${formatCount(c.reading, r.schedule.unit)}`}
                {c.dueWas && c.kind === 'done' && toDay(new Date(c.at)) > c.dueWas && <em> · late</em>}
              </span>
              {c.note ? <small>📝 {c.note}</small> : <small class="add">+ note</small>}
            </button>
          ))}
          {allHistory.length > 5 && (
            <button class="link" style={{ paddingLeft: 0 }} onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show less' : `Show all ${allHistory.length}`}
            </button>
          )}
        </div>
      )}

      <button class="link" style={{ paddingLeft: 0, marginTop: '6px' }} onClick={() => setEditing(!editing)}>
        {editing ? 'Close settings' : 'Change schedule, time, pause…'}
      </button>

      {editing && (
        <div style={{ marginTop: '6px' }}>
          <div class="field" style={{ background: 'var(--bg)' }}>
            <span class="lbl">Schedule</span>
            <div class="seg">
              <button class={!custom ? 'on' : ''} onClick={() => update((x) => setTaskSchedule(x, r.item.id, r.block.id, undefined))}>
                List default
              </button>
              <button class={custom ? 'on' : ''} onClick={() => !custom && update((x) => setTaskSchedule(x, r.item.id, r.block.id, structuredClone(r.block.schedule)))}>
                Just this one
              </button>
            </div>
          </div>
          {custom ? (
            <ScheduleEditor value={r.task.schedule!} allowOnceDate={false} onChange={(s) => update((x) => setTaskSchedule(x, r.item.id, r.block.id, s))} />
          ) : (
            <div class="hint">Uses the list's schedule: {describeSchedule(r.block.schedule, t)}. Pick "Just this one" to give this item its own.</div>
          )}
          <div class="field" style={{ background: 'var(--bg)' }}>
            <span class="lbl">Remind at</span>
            <input type="time" value={time} onInput={(e) => update((x) => setTaskTime(x, r.item.id, r.block.id, (e.target as HTMLInputElement).value || undefined))} />
          </div>
          {r.task.nextDue && !isCount && (
            <div class="field" style={{ background: 'var(--bg)' }}>
              <span class="lbl">Next time is on</span>
              <input
                type="date"
                value={r.task.nextDue}
                onInput={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  if (v) update((x) => setNextDue(x, r.item.id, r.block.id, v));
                }}
              />
            </div>
          )}
          <div class="field" style={{ background: 'var(--bg)' }}>
            <span class="lbl">Reminders</span>
            <div class="seg">
              <button class={!r.task.paused ? 'on' : ''} onClick={() => r.task.paused && update((x) => setPaused(x, r.item.id, r.block.id, false))}>
                Active
              </button>
              <button class={r.task.paused ? 'on' : ''} onClick={() => !r.task.paused && update((x) => setPaused(x, r.item.id, r.block.id, true))}>
                Paused
              </button>
            </div>
          </div>
        </div>
      )}

      <Sheet open={snoozing} onClose={() => setSnoozing(false)} title={`Snooze ${r.title}`}>
        <div class="menu">
          {snoozeOptions().map((o) => (
            <button key={o.label} onClick={() => (setSnoozing(false), snooze(r, o.until))}>
              <span class="emo">💤</span>
              {o.label}
            </button>
          ))}
        </div>
      </Sheet>
      <DoneSheet r={r} open={doneOpen} onClose={() => setDoneOpen(false)} />
      <NoteSheet c={noteFor} onClose={() => setNoteFor(null)} />
    </div>
  );
}

export function ItemView({ id, doneBlock }: { id: string; doneBlock?: string | null }) {
  const d = useData();
  const item = getItem(d, id);
  const list = item && getList(d, item.listId);
  const [emojiOpen, setEmojiOpen] = useState(false);
  // Clear ?done= so going back and forth doesn't reopen the sheet.
  useEffect(() => {
    if (doneBlock) history.replaceState(null, '', `#/item/${id}`);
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
  const name = itemName(list, item);
  const setValue = (blockId: string, v: unknown) =>
    update((x) => {
      const it = getItem(x, id);
      if (!it) return;
      if (v === undefined) delete it.values[blockId];
      else it.values[blockId] = v;
    });

  return (
    <div class="page">
      <div class="topbar">
        <button class="link" onClick={() => back(`/list/${list.id}`)}>
          ‹ {canGoBack() ? 'Back' : list.name}
        </button>
      </div>
      <div style={{ display: 'flex', gap: '16px', alignItems: 'center', padding: '4px 22px 18px' }}>
        <button style={{ ...colorVars(list), background: 'var(--c-bg)', border: 0, padding: 0, borderRadius: '26px' }} onClick={() => setEmojiOpen(true)} aria-label="Change picture">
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

      {tasks.length === 0 && <div class="hint" style={{ padding: '0 22px 12px' }}>This list has no repeat blocks yet. Add one in Edit blocks to get reminders.</div>}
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
      {!item.archived &&
        tasks.map((r) => (
          <TaskBox key={r.key} r={r} openDone={doneBlock === r.block.id} />
        ))}

      <h2 class="sec">Details</h2>
      <div class="panel">
        {list.blocks
          .filter((b) => b.type !== 'repeat')
          .map((b) => (
            <BlockValueInput key={b.id} block={b} value={item.values[b.id]} onChange={(v) => setValue(b.id, v)} />
          ))}
      </div>

      <div class="row-btns" style={{ marginBottom: '10px' }}>
        <button
          class="btn soft"
          onClick={() => {
            const copy = update((x) => duplicateItem(x, id));
            if (copy) {
              toast(`Made a copy of ${name}`);
              replace(`/item/${copy.id}`);
            }
          }}
        >
          ⧉ Duplicate
        </button>
        {!item.archived && (
          <button
            class="btn soft"
            onClick={() => {
              update((x) => setArchived(x, id, true));
              toast(`Archived ${name}`, 'Undo', () => update((x) => setArchived(x, id, false)));
              back(`/list/${list.id}`);
            }}
          >
            📦 Archive
          </button>
        )}
      </div>
      <div style={{ padding: '0 16px 10px' }}>
        <button
          class="btn danger block"
          onClick={() => {
            if (!confirm(`Delete ${name}? Its history goes too. This can't be undone. (Archive keeps it.)`)) return;
            for (const b of list.blocks) if (b.type === 'photo' && typeof item.values[b.id] === 'string') deletePhoto(item.values[b.id] as string);
            update((x) => deleteItem(x, id));
            toast(`Deleted ${name}`);
            back(`/list/${list.id}`);
          }}
        >
          Delete {list.itemWord || 'item'}
        </button>
      </div>

      <Sheet open={emojiOpen} onClose={() => setEmojiOpen(false)} title="Pick an icon">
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
                  setEmojiOpen(false);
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
