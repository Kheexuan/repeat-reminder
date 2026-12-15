import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { diffDays, formatDay, formatLongToday, formatTime, MONTH_NAMES, parseDay, toDay, today, WEEKDAY_LONG } from '../core/dates';
import { monthMoney } from '../core/money';
import { allTasks, type TaskRef } from '../core/ops';
import type { AppData } from '../core/types';
import { isIOS, isStandalone, pushSupport, serverUrl } from '../notify/push';
import { update, useData } from '../store/store';
import { amountOf, Avatar, colorVars, markDone, money, openTask, quickDone, TaskStatus, urgency } from './parts';
import { go } from './router';
function greeting(name: string) {
  const h = new Date().getHours();
  const g = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return `${g}${name ? ', ' + name : ''} ${h < 18 && h >= 5 ? '☀️' : '🌙'}`;
}


const hiddenUntil = (k: string) => Number(localStorage.getItem(k) ?? 0) > Date.now();
const hideFor = (k: string, days: number) => localStorage.setItem(k, String(Date.now() + days * 864e5));

/** A small notice with an action and a "Later". */
function Notice({ emoji, title, go: goLabel, onGo, onHide, children }: { emoji: string; title: string; go?: string; onGo?: () => void; onHide: () => void; children: ComponentChildren }) {
  return (
    <div class="banner">
      <span>{emoji}</span>
      <div>
        <b>{title}</b>
        {children}
        <div style={{ marginTop: '8px', display: 'flex', gap: '14px' }}>
          {goLabel && (
            <button class="link strong" style={{ padding: 0 }} onClick={onGo}>
              {goLabel}
            </button>
          )}
          <button class="link" style={{ padding: 0 }} onClick={onHide}>
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

/** iPhone in Safari: the Home Screen app keeps its own data, and Safari may clear a website's after a week unused. */
const installDue = () => !hiddenUntil('hide-install-until') && isIOS() && !isStandalone();

function InstallNotice({ hasData, onHide }: { hasData: boolean; onHide: () => void }) {
  if (!installDue()) return null;
  return (
    <Notice emoji="📲" title="Add to your Home Screen first" onHide={onHide}>
      Tap <b style={{ display: 'inline' }}>Share → Add to Home Screen</b>, then open the app from there. Lists made here in Safari don't move over by themselves, and Safari can clear them after a week unused.
      {hasData && ' Already have lists here? Save a backup in Me, then restore it in the Home Screen app.'}
    </Notice>
  );
}

/** Everything lives on this phone only, so nudge a backup about once a month. */
function backupDue(d: AppData): boolean {
  if (hiddenUntil('hide-backup-until') || d.items.length === 0) return false;
  const last = d.settings.lastBackupAt;
  const oldest = Math.min(...d.items.map((i) => Date.parse(i.createdAt)));
  return last ? Date.now() - last > 30 * 864e5 : Date.now() - oldest > 7 * 864e5;
}

function BackupNotice({ last, onHide }: { last?: number; onHide: () => void }) {
  return (
    <Notice emoji="💾" title={last ? 'Time for a fresh backup' : 'Save a backup'} go="Go to backup" onGo={() => go('/settings')} onHide={onHide}>
      Your lists and history live only on this phone. A backup file keeps them safe if the phone or the app goes.
    </Notice>
  );
}

export function Today() {
  const d = useData();
  const [showSnoozed, setShowSnoozed] = useState(false);
  const [, rerender] = useState(0);
  const t = today();
  const now = Date.now();

  if (d.lists.length === 0)
    return (
      <div class="page">
        <div class="hello">{greeting(d.settings.name)}</div>
        <InstallNotice hasData={false} onHide={() => rerender((n) => n + 1)} />
        <div class="start">
          <div class="emo">🌱</div>
          <b>Nothing to do yet</b>
          <p>Everything new starts from the + button: a list for plants, pets or bills, or a one-time reminder.</p>
          <button class="btn" onClick={() => window.dispatchEvent(new Event('open-add'))}>
            ＋ Get started
          </button>
          <div class="point">↓</div>
        </div>
      </div>
    );

  const tasks = allTasks(d).filter((r) => r.task.nextDue && !r.task.paused);
  const snoozed = tasks.filter((r) => r.task.snoozedUntil && r.task.snoozedUntil > now);
  const active = tasks.filter((r) => !(r.task.snoozedUntil && r.task.snoozedUntil > now));
  const needs = active.filter((r) => r.task.nextDue! <= t).sort((a, b) => urgency(b, t) - urgency(a, t) || a.title.localeCompare(b.title));
  const soon = active
    .filter((r) => r.task.nextDue! > t && diffDays(t, r.task.nextDue!) <= 7)
    .sort((a, b) => (a.task.nextDue! < b.task.nextDue! ? -1 : a.task.nextDue! > b.task.nextDue! ? 1 : a.title.localeCompare(b.title)));
  const later = active.filter((r) => diffDays(t, r.task.nextDue!) > 7).length;
  // Count tasks whose last reading is over 30 days old: predictions go stale without new readings.
  const staleReadings = new Map<string, { itemId: string; name: string; unit: string; emoji: string }>();
  for (const r of allTasks(d)) {
    if (r.schedule.mode !== 'count' || r.task.paused) continue;
    const last = r.task.readings?.[r.task.readings.length - 1];
    if (last && diffDays(last.day, t) < 30) continue;
    const k = r.item.id + r.schedule.unit;
    if (!staleReadings.has(k)) staleReadings.set(k, { itemId: r.item.id, name: r.title.replace(r.block.label, '').trim(), unit: r.schedule.unit, emoji: r.item.emoji || r.list.emoji });
  }
  const doneToday = d.completions.filter((c) => c.kind === 'done' && toDay(new Date(c.at)) === t).length;
  const m = monthMoney(d);

  // One notice at a time, most useful first.
  const support = pushSupport();
  const onHoliday = !!d.settings.vacationUntil && d.settings.vacationUntil > t;
  const notice = onHoliday
    ? 'holiday'
    : installDue()
      ? 'install'
      : backupDue(d)
        ? 'backup'
        : !hiddenUntil('hide-banner-until') && !d.settings.notifications && support !== 'unsupported' && serverUrl(d)
          ? 'push'
          : null;
  const hide = (k: string, days: number) => (hideFor(k, days), rerender((n) => n + 1));

  // Coming up, grouped by day.
  const byDay = new Map<string, TaskRef[]>();
  for (const r of soon) byDay.set(r.task.nextDue!, [...(byDay.get(r.task.nextDue!) ?? []), r]);
  const dayName = (x: string) => (diffDays(t, x) === 1 ? 'Tomorrow' : diffDays(t, x) < 7 ? WEEKDAY_LONG[parseDay(x).getDay()] : formatDay(x, t));

  return (
    <div class="page">
      <div class="hello">{formatLongToday()}</div>
      <h1 class="big">{needs.length ? `${needs.length} thing${needs.length > 1 ? 's' : ''} today` : 'All caught up 🎉'}</h1>

      {notice === 'holiday' && (
        <div class="banner">
          <span>🏖️</span>
          <div>
            <b>Holiday mode until {formatDay(d.settings.vacationUntil!, t)}</b>
            No reminders until then.
          </div>
          <button class="link strong" onClick={() => update((x) => (x.settings.vacationUntil = null))}>
            I'm back
          </button>
        </div>
      )}
      {notice === 'install' && <InstallNotice hasData={d.items.length > 0} onHide={() => hide('hide-install-until', 3)} />}
      {notice === 'backup' && <BackupNotice last={d.settings.lastBackupAt} onHide={() => hide('hide-backup-until', 7)} />}
      {notice === 'push' && (
        <Notice emoji="🔔" title="Turn on reminders" go="Set up" onGo={() => go('/settings')} onHide={() => hide('hide-banner-until', 7)}>
          {support === 'needs-install' ? 'Add this app to your Home Screen, then switch on notifications in Me.' : 'Get a nudge on your phone when something is due.'}
        </Notice>
      )}

      {m.any && (
        <button class="moneybar" onClick={() => go('/spending')}>
          <span class="emo">💰</span>
          <span class="txt">
            <b>{MONTH_NAMES[Number(m.month.slice(5)) - 1]}</b>
            <span>
              {m.toPay || m.paid ? `${money(m.toPay)} to pay · ${money(m.paid)} paid` : 'Nothing to pay this month'}
            </span>
          </span>
          <span class="chev">›</span>
        </button>
      )}

      {needs.map((r) => (
        <DueCard key={r.key} r={r} />
      ))}
      {needs.length === 0 && (
        <div class="hint" style={{ padding: '0 22px 6px' }}>
          {doneToday > 0 ? `You did ${doneToday} thing${doneToday > 1 ? 's' : ''} today. ` : 'Nothing due right now. '}
          {doneToday > 0 && (
            <button class="link strong" style={{ padding: 0, fontSize: '13px' }} onClick={() => go('/history')}>
              See history
            </button>
          )}
        </div>
      )}

      {soon.length > 0 && (
        <>
          <h2 class="sec">Coming up</h2>
          <div class="uplist">
            {[...byDay].map(([day, rs]) => (
              <div class="upday" key={day}>
                <div class="upwhen">{dayName(day)}</div>
                <div class="uprows">
                  {rs.map((r) => (
                    <UpRow key={r.key} r={r} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {staleReadings.size > 0 && (
        <div class="uplist" style={{ marginTop: '12px' }}>
          {[...staleReadings.values()].map((x) => (
            <button class="uprow" onClick={() => go(`/item/${x.itemId}`)}>
              <span class="emo">📏</span>
              <span class="t">Log the {x.unit || 'reading'} for {x.name}</span>
              <span class="chev">›</span>
            </button>
          ))}
        </div>
      )}

      {snoozed.length > 0 && (
        <>
          <button class="collapser" onClick={() => setShowSnoozed(!showSnoozed)}>
            {showSnoozed ? '▾' : '▸'} {snoozed.length} snoozed
          </button>
          {showSnoozed && (
            <div class="uplist">
              {snoozed.map((r) => (
                <UpRow key={r.key} r={r} note={`💤 ${new Date(r.task.snoozedUntil!).toDateString() === new Date().toDateString() ? '' : 'tomorrow '}${formatTime(r.task.snoozedUntil!)}`} />
              ))}
            </div>
          )}
        </>
      )}

      {later > 0 && (
        <p class="hint" style={{ textAlign: 'center', padding: '8px 22px' }}>
          + {later} more later on.{' '}
          <button class="link strong" style={{ padding: 0, fontSize: '13px' }} onClick={() => go('/calendar')}>
            See the calendar
          </button>
        </p>
      )}
    </div>
  );
}

/** A task due now: tap it to open, one clear Done button. */
function DueCard({ r }: { r: TaskRef }) {
  const amt = amountOf(r);
  // Skip the task icon when it's the same as the picture beside it (one-off reminders).
  const icon = r.block.emoji && r.block.emoji !== (r.item.emoji || r.list.emoji) ? r.block.emoji + ' ' : '';
  return (
    <div class="card tap duecard" style={colorVars(r.list)} onClick={() => openTask(r)}>
      <Avatar list={r.list} item={r.item} />
      <div class="txt">
        <div class="t1">
          {icon}
          {r.title}
        </div>
        <TaskStatus r={r} />
        {amt !== undefined && <div class="t2 amt">{money(amt)}</div>}
      </div>
      {r.schedule.mode === 'count' ? (
        <button class="done-btn" onClick={(e) => (e.stopPropagation(), quickDone(r))}>
          ✓ Done
        </button>
      ) : (
        <DoneButton r={r} />
      )}
    </div>
  );
}

function DoneButton({ r }: { r: TaskRef }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      class={`done-btn${busy ? ' busy' : ''}`}
      aria-label={`Mark done: ${r.title}`}
      onClick={(e) => {
        e.stopPropagation();
        if (busy) return;
        setBusy(true);
        navigator.vibrate?.(8);
        setTimeout(() => (markDone(r), setBusy(false)), 300);
      }}
    >
      {busy ? '✓' : '✓ Done'}
    </button>
  );
}

/** One line in Coming up: icon, name, amount. */
function UpRow({ r, note }: { r: TaskRef; note?: string }) {
  const amt = amountOf(r);
  return (
    <button class="uprow" onClick={() => openTask(r)}>
      <span class="emo">{r.block.emoji || r.item.emoji || r.list.emoji}</span>
      <span class="t">{r.title}</span>
      {note ? <span class="v">{note}</span> : amt !== undefined && <span class="v">{money(amt)}</span>}
      <span class="chev">›</span>
    </button>
  );
}
