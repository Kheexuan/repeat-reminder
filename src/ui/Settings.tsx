import { useRef, useState } from 'preact/hooks';
import { formatTime, today } from '../core/dates';
import { go } from './router';
import { disablePush, enablePush, isIOS, isStandalone, pushSupport, sendTest, serverUrl, syncNow } from '../notify/push';
import { exportBackup, importBackup, useData, update } from '../store/store';
import { Seg } from './parts';
import { toast } from './toast';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function Settings() {
  const d = useData();
  const s = d.settings;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showServer, setShowServer] = useState(!serverUrl());
  const file = useRef<HTMLInputElement>(null);
  const support = pushSupport();
  const set = (patch: Partial<typeof s>) => update((x) => Object.assign(x.settings, patch));

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="page">
      <h1 class="big" style={{ paddingTop: '14px' }}>
        Me
      </h1>

      <div class="panel">
        <div class="field">
          <label>Your name</label>
          <input value={s.name} placeholder="For the greeting" onInput={(e) => set({ name: (e.target as HTMLInputElement).value })} />
        </div>
        <div class="field">
          <label>Look</label>
          <Seg value={s.theme} options={[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(v) => set({ theme: v })} />
        </div>
        <button class="field" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }} onClick={() => go('/history')}>
          <label style={{ cursor: 'pointer' }}>📖 History & stats</label>
          <span class="val">›</span>
        </button>
      </div>

      <h2 class="sec">Holiday mode</h2>
      <div class="panel">
        <div class="field">
          <label>🏖️ Away until</label>
          <input
            type="date"
            min={today()}
            value={s.vacationUntil ?? ''}
            onInput={(e) => set({ vacationUntil: (e.target as HTMLInputElement).value || null })}
          />
        </div>
        {s.vacationUntil && s.vacationUntil > today() && (
          <div class="field">
            <span class="lbl">No reminders until then.</span>
            <button class="link strong" onClick={() => set({ vacationUntil: null })}>
              I'm back
            </button>
          </div>
        )}
      </div>

      <h2 class="sec">Reminders</h2>
      {isIOS() && !isStandalone() && (
        <div class="banner">
          <span>📲</span>
          <div>
            <b>Add to Home Screen first</b>
            iPhones only send notifications to apps on the Home Screen. In Safari tap <b style={{ display: 'inline' }}>Share → Add to Home Screen</b>, then open the app from there and come back here.
          </div>
        </div>
      )}
      <div class="panel">
        <div class="field">
          <label>Notifications</label>
          <span class="val" style={{ fontWeight: 700 }}>
            {s.notifications ? '✅ On' : support === 'denied' ? '🚫 Blocked' : 'Off'}
          </span>
        </div>
        {s.notifications && (
          <div class="field">
            <label>Last synced</label>
            <span class="val" style={{ fontWeight: 500, fontSize: '14px' }}>
              {s.lastSyncError ? <span style={{ color: 'var(--red-ink)' }}>⚠️ {s.lastSyncError}</span> : s.lastSyncAt ? `${new Date(s.lastSyncAt).toLocaleDateString()} ${formatTime(s.lastSyncAt)}` : 'Not yet'}
            </span>
          </div>
        )}
        <div class="field">
          <label>Remind me at</label>
          <input type="time" value={s.reminderTime} onInput={(e) => (e.target as HTMLInputElement).value && set({ reminderTime: (e.target as HTMLInputElement).value })} />
        </div>
        <div class="field">
          <label>Quiet hours</label>
          <Seg
            value={s.quietStart ? 'on' : 'off'}
            options={[['on', 'On'], ['off', 'Off']]}
            onChange={(v) => set(v === 'on' ? { quietStart: '22:00', quietEnd: '07:00' } : { quietStart: null, quietEnd: null })}
          />
        </div>
        {s.quietStart && (
          <div class="field" style={{ flexWrap: 'wrap' }}>
            <label>Quiet from</label>
            <input type="time" value={s.quietStart} style={{ maxWidth: '130px', textAlign: 'center' }} onInput={(e) => (e.target as HTMLInputElement).value && set({ quietStart: (e.target as HTMLInputElement).value })} />
            <span class="lbl">to</span>
            <input type="time" value={s.quietEnd ?? '07:00'} style={{ maxWidth: '130px', textAlign: 'center' }} onInput={(e) => (e.target as HTMLInputElement).value && set({ quietEnd: (e.target as HTMLInputElement).value })} />
          </div>
        )}
      </div>
      <div class="hint" style={{ padding: '0 22px 10px' }}>
        You get one reminder on the day something is due. If it's still not done, one a day for a week, then once a week, so nothing piles up.
      </div>
      {err && <div class="hint warn" style={{ padding: '0 22px 10px' }}>{err}</div>}
      <div class="row-btns" style={{ marginBottom: '10px' }}>
        {s.notifications ? (
          <>
            <button class="btn soft" disabled={busy} onClick={() => run(sendTest, 'Test sent — it should arrive within a few seconds')}>
              Send a test
            </button>
            <button class="btn soft" disabled={busy} onClick={() => run(disablePush, 'Reminders off')}>
              Turn off
            </button>
          </>
        ) : (
          <button class="btn block" disabled={busy || support === 'unsupported' || support === 'needs-install'} onClick={() => run(enablePush, 'Reminders are on 🎉')}>
            {busy ? 'Setting up…' : 'Turn on reminders'}
          </button>
        )}
      </div>
      {s.notifications && (
        <div style={{ textAlign: 'center', marginBottom: '6px' }}>
          <button class="link" disabled={busy} onClick={() => run(() => syncNow(true), 'Reminders updated')}>
            Sync reminders now
          </button>
        </div>
      )}
      {support === 'unsupported' && <div class="hint" style={{ padding: '0 22px 10px' }}>This browser can't receive notifications. Due things still show on the Today screen.</div>}

      <div style={{ textAlign: 'center' }}>
        <button class="link" onClick={() => setShowServer(!showServer)}>
          {showServer ? 'Hide' : 'Show'} server setting
        </button>
      </div>
      {showServer && (
        <div class="panel">
          <div class="field col">
            <label>Reminder server address</label>
            <input class="left" type="url" placeholder="https://reminders.yourname.workers.dev" value={s.serverUrl} onInput={(e) => set({ serverUrl: (e.target as HTMLInputElement).value.trim() })} />
          </div>
          <div class="hint">The small server that sends your notifications. See the README for the 10-minute setup. Leave empty to use the built-in one{serverUrl() ? ` (${serverUrl()})` : ' (none set)'}.</div>
        </div>
      )}

      <h2 class="sec">Money</h2>
      <div class="panel">
        <div class="field">
          <label>Currency symbol</label>
          <input value={s.currency ?? '$'} maxLength={4} placeholder="$" onInput={(e) => set({ currency: (e.target as HTMLInputElement).value.trim() || undefined })} />
        </div>
      </div>
      <div class="hint" style={{ padding: '6px 22px 0' }}>Shown on bills and costs, e.g. $, RM, S$, €.</div>

      <h2 class="sec">Backup</h2>
      <div class="panel">
        <div class="hint" style={{ paddingTop: '10px' }}>
          Your lists live only on this phone. Save a backup file now and then (for example to iCloud Drive), so you can restore them on a new phone.
        </div>
      </div>
      <div class="row-btns">
        <button
          class="btn soft"
          onClick={() =>
            run(async () => {
              const blob = await exportBackup();
              const name = `reminders-backup-${new Date().toISOString().slice(0, 10)}.json`;
              const f = new File([blob], name, { type: 'application/json' });
              if (navigator.canShare?.({ files: [f] })) {
                await navigator.share({ files: [f] }).catch(() => {});
              } else {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = name;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 2000);
              }
              set({ lastBackupAt: Date.now() });
            })
          }
        >
          Save backup
        </button>
        <button class="btn soft" onClick={() => file.current?.click()}>
          Restore…
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            (e.target as HTMLInputElement).value = '';
            if (!f) return;
            if (!confirm('Replace everything on this phone with this backup?')) return;
            run(async () => importBackup(await f.text()), 'Backup restored');
          }}
        />
      </div>

      <p class="hint" style={{ textAlign: 'center', padding: '24px 22px 0' }}>
        {plural(d.lists.length, 'list')} · {plural(d.items.length, 'item')} · {plural(d.completions.filter((c) => c.kind === 'done').length, 'thing')} done
        <br />
Last backup: {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleDateString() : 'never'}
        <br />
        Repeat Reminder v0.1
      </p>
    </div>
  );
}
