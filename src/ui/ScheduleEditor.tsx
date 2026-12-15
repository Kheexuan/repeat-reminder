import { useEffect, useState } from 'preact/hooks';
import { addToDay, formatDay, MONTH_NAMES, ordinal, today, WEEKDAY_SHORT, type Day, type Unit } from '../core/dates';
import { describeSchedule } from '../core/schedule';
import type { Schedule } from '../core/types';

type Opt<T> = [T, string];

/** A row of tap-able choices that wraps. */
export function Chips<T extends string | number>({ value, options, onChange, multi }: { value: T | T[]; options: Opt<T>[]; onChange: (v: T) => void; multi?: boolean }) {
  const on = (v: T) => (multi ? (value as T[]).includes(v) : value === v);
  return (
    <div class="chipset">
      {options.map(([v, l]) => (
        <button type="button" key={String(v)} class={on(v) ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

function NumberInput({ value, onChange, min = 1, max = 9999999, width = '80px' }: { value: number; onChange: (n: number) => void; min?: number; max?: number; width?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      type="number"
      inputMode="numeric"
      value={text}
      style={{ maxWidth: width }}
      onInput={(e) => {
        const v = (e.target as HTMLInputElement).value;
        setText(v);
        const n = parseInt(v, 10);
        if (n >= min && n <= max) onChange(n);
      }}
    />
  );
}

const plural = (n: number, u: string) => `${n} ${u}${n === 1 ? '' : 's'}`;

/** Common gaps for "after each time". */
const AFTER_PRESETS: [number, Unit][] = [
  [1, 'day'], [2, 'day'], [3, 'day'], [4, 'day'], [5, 'day'], [1, 'week'], [10, 'day'], [2, 'week'], [3, 'week'],
  [1, 'month'], [6, 'week'], [2, 'month'], [3, 'month'], [6, 'month'], [1, 'year'], [2, 'year'],
];
const WARN_PRESETS: [number, Unit][] = [[0, 'day'], [1, 'day'], [3, 'day'], [1, 'week'], [2, 'week'], [1, 'month'], [2, 'month'], [3, 'month']];
const COUNT_PRESETS = [500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 30000];
const COUNT_UNITS = ['km', 'miles', 'hours', 'uses', 'pages'];
const UNIT_OPTS: Opt<Unit>[] = [['day', 'days'], ['week', 'weeks'], ['month', 'months'], ['year', 'years']];

const MODES: { mode: Schedule['mode']; emoji: string; name: string; hint: string }[] = [
  { mode: 'after', emoji: '🔁', name: 'After each time', hint: 'Every 3 days, every 2 weeks — the clock restarts when you do it' },
  { mode: 'fixed', emoji: '📆', name: 'On set days', hint: 'Every day, every Monday, the 1st of each month, every 5 May' },
  { mode: 'once', emoji: '📌', name: 'Once, on a date', hint: 'A renewal, an expiry, an appointment' },
  { mode: 'count', emoji: '📏', name: 'By usage', hint: 'Every 5,000 km or 300 hours, from readings you log' },
];

function defaultFor(m: Schedule['mode']): Schedule {
  const now = new Date();
  if (m === 'after') return { mode: 'after', every: 1, unit: 'week' };
  if (m === 'fixed') return { mode: 'fixed', freq: 'monthly', day: now.getDate() };
  if (m === 'once') return { mode: 'once', warn: 1, warnUnit: 'week' };
  return { mode: 'count', every: 5000, unit: 'km' };
}

/**
 * How often a task repeats, as plain choices. `verb` is the task's name ("Water"),
 * so it reads "Water every 1 week".
 */
export function ScheduleEditor({ value, onChange, allowOnceDate = true, verb }: { value: Schedule; onChange: (s: Schedule) => void; allowOnceDate?: boolean; verb?: string }) {
  const t = today();
  const v = (verb || 'Do it').trim();
  const [switching, setSwitching] = useState(false);
  const [customAfter, setCustomAfter] = useState(false);
  const [customCount, setCustomCount] = useState(false);

  return (
    <div class="sched">
      {value.mode === 'after' && (() => {
        // 7 days is the same as the "1 week" chip.
        const [ev, eu]: [number, Unit] = value.unit === 'day' && value.every % 7 === 0 && AFTER_PRESETS.some(([n, u]) => u === 'week' && n === value.every / 7) ? [value.every / 7, 'week'] : [value.every, value.unit];
        const preset = AFTER_PRESETS.some(([n, u]) => n === ev && u === eu);
        const showCustom = customAfter || !preset;
        return (
          <>
            <h4 class="mini">{v} every</h4>
            <Chips
              value={showCustom ? 'other' : `${ev}-${eu}`}
              options={[...AFTER_PRESETS.map(([n, u]) => [`${n}-${u}`, plural(n, u)] as Opt<string>), ['other', 'Other…']]}
              onChange={(k) => {
                if (k === 'other') return setCustomAfter(true);
                setCustomAfter(false);
                const [n, u] = k.split('-');
                onChange({ mode: 'after', every: Number(n), unit: u as Unit });
              }}
            />
            {showCustom && (
              <div class="field">
                <span class="lbl">Every</span>
                <span style={{ flex: 1 }} />
                <NumberInput value={value.every} max={999} width="60px" onChange={(n) => onChange({ ...value, every: n })} />
                <Chips value={value.unit} options={UNIT_OPTS} onChange={(u) => onChange({ ...value, unit: u })} />
              </div>
            )}
            <div class="hint">The next one is counted from when you tick it off, so doing it late or early moves it along.</div>
          </>
        );
      })()}

      {value.mode === 'fixed' && (
        <>
          <h4 class="mini">{v}</h4>
          <Chips
            value={value.freq}
            options={[['daily', 'Every day'], ['weekly', 'On weekdays I pick'], ['monthly', 'Every month'], ['yearly', 'Every year']]}
            onChange={(f) => {
              const now = new Date();
              if (f === value.freq) return;
              if (f === 'daily') onChange({ mode: 'fixed', freq: 'daily' });
              if (f === 'weekly') onChange({ mode: 'fixed', freq: 'weekly', weekdays: [now.getDay()] });
              if (f === 'monthly') onChange({ mode: 'fixed', freq: 'monthly', day: now.getDate() });
              if (f === 'yearly') onChange({ mode: 'fixed', freq: 'yearly', month: now.getMonth(), day: now.getDate() });
            }}
          />
          {value.freq === 'weekly' && (
            <>
              <h4 class="mini">On</h4>
              <Chips
                multi
                value={value.weekdays}
                options={[1, 2, 3, 4, 5, 6, 0].map((w) => [w, WEEKDAY_SHORT[w]] as Opt<number>)}
                onChange={(w) => {
                  const next = value.weekdays.includes(w) ? value.weekdays.filter((x) => x !== w) : [...value.weekdays, w];
                  if (next.length) onChange({ ...value, weekdays: next });
                }}
              />
              <div class="chipset quick">
                <button type="button" onClick={() => onChange({ ...value, weekdays: [1, 2, 3, 4, 5] })}>Mon–Fri</button>
                <button type="button" onClick={() => onChange({ ...value, weekdays: [6, 0] })}>Weekends</button>
                <button type="button" onClick={() => onChange({ ...value, weekdays: [0, 1, 2, 3, 4, 5, 6] })}>Every day</button>
              </div>
            </>
          )}
          {value.freq === 'monthly' && (
            <>
              <h4 class="mini">On the</h4>
              <div class="daygrid">
                {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
                  <button type="button" class={value.day === n ? 'on' : ''} onClick={() => onChange({ ...value, day: n })}>
                    {n}
                  </button>
                ))}
              </div>
              {value.day > 28 && <div class="hint">In shorter months it falls on the last day.</div>}
            </>
          )}
          {value.freq === 'yearly' && (
            <>
              <h4 class="mini">Month</h4>
              <Chips value={value.month} options={MONTH_NAMES.map((m, i) => [i, m.slice(0, 3)] as Opt<number>)} onChange={(m) => onChange({ ...value, month: m })} />
              <h4 class="mini">Day</h4>
              <div class="daygrid">
                {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
                  <button type="button" class={value.day === n ? 'on' : ''} onClick={() => onChange({ ...value, day: n })}>
                    {n}
                  </button>
                ))}
              </div>
            </>
          )}
          <div class="hint">
            Follows the calendar
            {value.freq === 'monthly' ? `: the ${ordinal(value.day)} of every month` : ''}, even if you do it late.
          </div>
        </>
      )}

      {value.mode === 'once' && (
        <>
          {allowOnceDate && (
            <div class="field">
              <span class="lbl">{v} is on</span>
              <input type="date" value={value.date ?? ''} min={t} onInput={(e) => onChange({ ...value, date: (e.target as HTMLInputElement).value || undefined })} />
            </div>
          )}
          <h4 class="mini">Remind me</h4>
          <Chips
            value={`${value.warn}-${value.warnUnit}`}
            options={WARN_PRESETS.map(([n, u]) => [`${n}-${u}`, n === 0 ? 'On the day' : `${plural(n, u)} before`] as Opt<string>)}
            onChange={(k) => {
              const [n, u] = k.split('-');
              onChange({ ...value, warn: Number(n), warnUnit: u as Unit });
            }}
          />
          {!allowOnceDate && <div class="hint">Each {v.toLowerCase()} gets its own date.</div>}
        </>
      )}

      {value.mode === 'count' && (() => {
        const showCustom = customCount || !COUNT_PRESETS.includes(value.every);
        return (
          <>
            <h4 class="mini">{v} every</h4>
            <Chips
              value={showCustom ? -1 : value.every}
              options={[...COUNT_PRESETS.map((n) => [n, n.toLocaleString()] as Opt<number>), [-1, 'Other…']]}
              onChange={(n) => {
                if (n === -1) return setCustomCount(true);
                setCustomCount(false);
                onChange({ ...value, every: n });
              }}
            />
            {showCustom && (
              <div class="field">
                <span class="lbl">Every</span>
                <span style={{ flex: 1 }} />
                <NumberInput value={value.every} onChange={(n) => onChange({ ...value, every: n })} width="110px" />
              </div>
            )}
            <h4 class="mini">Counted in</h4>
            <Chips
              value={COUNT_UNITS.includes(value.unit) ? value.unit : 'other'}
              options={[...COUNT_UNITS.map((u) => [u, u] as Opt<string>), ['other', 'Other…']]}
              onChange={(u) => onChange({ ...value, unit: u === 'other' ? '' : u })}
            />
            {!COUNT_UNITS.includes(value.unit) && (
              <div class="field">
                <span class="lbl">Unit</span>
                <input value={value.unit} placeholder="e.g. cycles" onInput={(e) => onChange({ ...value, unit: (e.target as HTMLInputElement).value })} />
              </div>
            )}
            <div class="hint">You log the reading (like the odometer) now and then, and the app works out the date.</div>
          </>
        );
      })()}

      <div class="sched-sum">✓ {describeSchedule(value, t)}</div>

      <button type="button" class="link" style={{ padding: '4px 2px' }} onClick={() => setSwitching(!switching)}>
        {switching ? '▾' : '▸'} Change how it repeats
      </button>
      {switching && (
        <div class="menu" style={{ margin: '4px 0 8px' }}>
          {MODES.map((m) => (
            <button
              type="button"
              key={m.mode}
              onClick={() => {
                if (m.mode !== value.mode) onChange(defaultFor(m.mode));
                setSwitching(false);
              }}
            >
              <span class="emo">{m.emoji}</span>
              <span>
                {m.name}
                {m.mode === value.mode && ' ✓'}
                <small>{m.hint}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const TIME_DEFAULTS: Record<number, string[]> = {
  2: ['08:00', '20:00'],
  3: ['08:00', '14:00', '20:00'],
  4: ['08:00', '12:00', '16:00', '20:00'],
  5: ['08:00', '11:00', '14:00', '17:00', '20:00'],
  6: ['07:00', '10:00', '13:00', '16:00', '19:00', '22:00'],
};

/** How many times on the day, and at what times. One time works like "Remind me at". */
export function TimesPicker({ times, onChange }: { times: string[]; onChange: (t: string[]) => void }) {
  const n = times.length;
  return (
    <div>
      <h4 class="mini">How many times that day</h4>
      <Chips
        value={n}
        options={[[1, 'Once'], [2, 'Twice'], [3, '3 times'], [4, '4 times'], [5, '5 times'], [6, '6 times']]}
        onChange={(k) => onChange(k === 1 ? [times[0]] : TIME_DEFAULTS[k])}
      />
      <div class="times">
        {times.map((tm, i) => (
          <div class="field" key={i}>
            <span class="lbl">{n === 1 ? 'Remind me at' : `${ordinalWord(i)} time`}</span>
            <input
              type="time"
              value={tm}
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                if (!v) return;
                const next = [...times];
                next[i] = v;
                onChange(next);
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
const ordinalWord = (i: number) => ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'][i] ?? `${i + 1}th`;

/** When the next one is: as planned, or a quick pick, or any date. */
export function NextPicker({ value, auto, bare, onChange }: { value?: Day; auto?: Day; bare?: boolean; onChange: (d: Day | undefined) => void }) {
  const t = today();
  const [picking, setPicking] = useState(false);
  const quick: [number, string][] = bare ? [[0, 'Today'], [1, 'Tomorrow'], [3, 'In 3 days'], [7, 'In a week']] : [[0, 'Today'], [1, 'Tomorrow'], [2, 'In 2 days'], [3, 'In 3 days'], [7, 'In a week'], [14, 'In 2 weeks']];
  const days = quick.map(([n]) => addToDay(t, n, 'day'));
  const opts: Opt<string>[] = [];
  if (auto) opts.push(['auto', `As planned · ${auto === t ? 'today' : formatDay(auto, t)}`]);
  quick.forEach(([, l], i) => opts.push([days[i], l]));
  opts.push(['pick', value && !days.includes(value) && value !== auto ? formatDay(value, t) : 'Pick a date…']);
  const current = picking ? 'pick' : value === undefined ? 'auto' : days.includes(value) && value !== auto ? value : value === auto ? 'auto' : 'pick';
  return (
    <div>
      {!bare && <h4 class="mini">Next one{(value ?? auto) ? ` · ${(value ?? auto) === t ? 'today' : formatDay((value ?? auto)!, t)}` : ''}</h4>}
      <Chips
        value={current}
        options={opts}
        onChange={(k) => {
          if (k === 'pick') return setPicking(true);
          setPicking(false);
          onChange(k === 'auto' ? undefined : k);
        }}
      />
      {(picking || current === 'pick') && (
        <div class="field">
          <span class="lbl">Next one on</span>
          <input type="date" min={t} value={value ?? ''} onInput={(e) => onChange((e.target as HTMLInputElement).value || undefined)} />
        </div>
      )}
    </div>
  );
}
