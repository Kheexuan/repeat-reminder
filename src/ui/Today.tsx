import { useState } from 'preact/hooks';
import { diffDays, formatDay, formatLongToday, toDay, today } from '../core/dates';
import { allTasks, type TaskRef } from '../core/ops';
import { isIOS, isStandalone, pushSupport, serverUrl } from '../notify/push';
import { update, useData } from '../store/store';
import { Empty, TaskCard, TaskMenu, urgency } from './parts';
import { go } from './router';

function greeting(name: string) {
  const h = new Date().getHours();
  const g = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return `${g}${name ? ', ' + name : ''} ${h < 18 && h >= 5 ? '☀️' : '🌙'}`;
}


const hiddenUntil = (k: string) => Number(localStorage.getItem(k) ?? 0) > Date.now();
const hideFor = (k: string, days: number) => localStorage.setItem(k, String(Date.now() + days * 864e5));

/** iPhone in Safari: the Home Screen app keeps its own data, and Safari may clear a website's after a week unused. */
function InstallNotice({ hasData }: { hasData: boolean }) {
  const [hide, setHide] = useState(() => hiddenUntil('hide-install-until'));
  if (hide || !isIOS() || isStandalone()) return null;
  return (
    <div class="banner">
      <span>📲</span>
      <div>
        <b>Add to your Home Screen first</b>
        Tap <b style={{ display: 'inline' }}>Share → Add to Home Screen</b>, then open the app from there. Lists made here in Safari don't move over by themselves, and Safari can clear them after a week unused.
        {hasData && ' Already have lists here? Save a backup in Me, then restore it in the Home Screen app.'}
        <div style={{ marginTop: '8px' }}>
          <button class="link" style={{ padding: 0 }} onClick={() => (hideFor('hide-install-until', 3), setHide(true))}>
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

/** Everything lives on this phone only, so nudge a backup about once a month. */
function BackupNotice() {
  const d = useData();
  const [hide, setHide] = useState(() => hiddenUntil('hide-backup-until'));
  if (hide || d.items.length === 0) return null;
  const last = d.settings.lastBackupAt;
  const oldest = Math.min(...d.items.map((i) => Date.parse(i.createdAt)));
  const due = last ? Date.now() - last > 30 * 864e5 : Date.now() - oldest > 7 * 864e5;
  if (!due) return null;
  return (
    <div class="banner">
      <span>💾</span>
      <div>
        <b>{last ? 'Time for a fresh backup' : 'Save a backup'}</b>
        Your lists and history live only on this phone. A backup file keeps them safe if the phone or the app goes.
        <div style={{ marginTop: '8px', display: 'flex', gap: '14px' }}>
          <button class="link strong" style={{ padding: 0 }} onClick={() => go('/settings')}>
            Go to backup
          </button>
          <button class="link" style={{ padding: 0 }} onClick={() => (hideFor('hide-backup-until', 7), setHide(true))}>
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

export function Today() {
  const d = useData();
  const [menu, setMenu] = useState<TaskRef | null>(null);
  const [hideBanner, setHideBanner] = useState(() => Number(localStorage.getItem('hide-banner-until') ?? 0) > Date.now());
  const t = today();
  const now = Date.now();

  if (d.lists.length === 0)
    return (
      <div class="page">
        <div class="hello">{greeting(d.settings.name)}</div>
        <InstallNotice hasData={false} />
        <Empty emoji="🌱" title="Let's set up your first list" text="Pick a ready-made list like Plants or Pets, or build your own from blocks. It takes a minute.">
          <button class="btn" onClick={() => go('/new')}>
            Make a list
          </button>
        </Empty>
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

  const support = pushSupport();
  // No point asking before there's a reminder server to send them.
  const showBanner = !hideBanner && !d.settings.notifications && support !== 'unsupported' && !!serverUrl(d);

  return (
    <div class="page">
      <div class="hello">
        {greeting(d.settings.name)} · {formatLongToday()}
      </div>
      <h1 class="big">{needs.length ? `${needs.length} thing${needs.length > 1 ? 's' : ''} today` : 'All caught up'}</h1>

      <InstallNotice hasData={d.items.length > 0} />
      <BackupNotice />

      {d.settings.vacationUntil && d.settings.vacationUntil > t && (
        <div class="banner">
          <span>🏖️</span>
          <div>
            <b>Holiday mode until {formatDay(d.settings.vacationUntil, t)}</b>
            No reminders until then. Things still show here.
          </div>
          <button class="link strong" onClick={() => update((x) => (x.settings.vacationUntil = null))}>
            I'm back
          </button>
        </div>
      )}

      {showBanner && (
        <div class="banner">
          <span>🔔</span>
          <div>
            <b>Turn on reminders</b>
            {support === 'needs-install' ? 'Add this app to your Home Screen, then switch on notifications in Me.' : 'Get a nudge on your phone when something is due.'}
            <div style={{ marginTop: '8px', display: 'flex', gap: '14px' }}>
              <button class="link strong" style={{ padding: 0 }} onClick={() => go('/settings')}>
                Set up
              </button>
              <button
                class="link"
                style={{ padding: 0 }}
                onClick={() => {
                  localStorage.setItem('hide-banner-until', String(Date.now() + 7 * 864e5));
                  setHideBanner(true);
                }}
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      )}

      {needs.length > 0 ? (
        <>
          <h2 class="sec">
            Needs you now <span class="pill">{needs.length}</span>
          </h2>
          {needs.map((r) => (
            <TaskCard key={r.key} task={r} onMore={setMenu} />
          ))}
        </>
      ) : (
        <div class="done-today">
          <div class="emo">🎉</div>
          <b>Nothing due right now</b>
          {doneToday > 0 ? (
            <>
              You did {doneToday} thing{doneToday > 1 ? 's' : ''} today.{' '}
              <button class="link strong" style={{ padding: 0 }} onClick={() => go('/history')}>
                See history
              </button>
            </>
          ) : (
            'Enjoy your day.'
          )}
        </div>
      )}

      {soon.length > 0 && (
        <>
          <h2 class="sec">Coming up</h2>
          {soon.map((r) => (
            <TaskCard key={r.key} task={r} onMore={setMenu} />
          ))}
        </>
      )}

      {staleReadings.size > 0 && (
        <>
          <h2 class="sec">Quick check-in</h2>
          {[...staleReadings.values()].map((x) => (
            <button class="card tap" style={{ width: 'calc(100% - 32px)', border: 0, textAlign: 'left' }} onClick={() => go(`/item/${x.itemId}`)}>
              <div class="av">{x.emoji}</div>
              <div class="txt">
                <div class="t1">📏 Log the {x.unit || 'reading'} for {x.name}</div>
                <div class="t2">Keeps the due dates accurate</div>
              </div>
            </button>
          ))}
        </>
      )}

      {snoozed.length > 0 && (
        <>
          <h2 class="sec">Snoozed</h2>
          {snoozed.map((r) => (
            <TaskCard key={r.key} task={r} onMore={setMenu} />
          ))}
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

      <TaskMenu r={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
