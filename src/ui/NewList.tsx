import { BLANK, BLOCK_INFO, listFromTemplate, TEMPLATES, type Template } from '../core/templates';
import { COLORS } from '../core/types';
import { describeSchedule } from '../core/schedule';
import { useData, update } from '../store/store';
import { back, replace } from './router';

/** Makes a list from a template and opens it, ready to add the first item. */
export function createList(t: Template, nav: (path: string) => void = replace) {
  const list = update((x) => {
      const l = listFromTemplate(t, x.lists.length);
      // Avoid two lists with the same name.
      if (x.lists.some((o) => o.name === l.name)) l.name = `${l.name} ${x.lists.filter((o) => o.name.startsWith(t.name)).length + 1}`;
      x.lists.push(l);
      return l;
    });
  nav(t === BLANK ? `/list/${list.id}/edit?new=1` : `/list/${list.id}?add=1`);
}

/** The ready-made lists, one tap each. */
export function TemplateCards() {
  const create = (t: Template) => createList(t);
  return (
    <>
      {TEMPLATES.map((t) => (
        <button class="card tap" style={{ '--c-bg': COLORS[t.color].bg, '--c-dark': COLORS[t.color].dark, width: 'calc(100% - 32px)', border: 0, textAlign: 'left' }} onClick={() => create(t)} key={t.key}>
          <div class="av">{t.emoji}</div>
          <div class="txt">
            <div class="t1">{t.name}</div>
            <div class="t2">{t.blurb}</div>
            <div class="chips">
              {t.blocks
                .filter((b) => b.type === 'repeat')
                .map((b) => (
                  <span class="chip">
                    {b.type === 'repeat' && `${b.emoji ?? '🔁'} ${b.label ? `${b.label}: ` : ''}${describeSchedule(b.schedule).replace(/ · .*/, '')}`}
                  </span>
                ))}
              {t.blocks
                .filter((b) => b.type !== 'repeat' && !b.title)
                .map((b) => (
                  <span class="chip">
                    {BLOCK_INFO[b.type].emoji} {b.label}
                  </span>
                ))}
            </div>
          </div>
        </button>
      ))}
      <button class="card tap" style={{ width: 'calc(100% - 32px)', border: '2.5px dashed var(--faint)', background: 'transparent', textAlign: 'left' }} onClick={() => create(BLANK)}>
        <div class="av">🧱</div>
        <div class="txt">
          <div class="t1">Build your own</div>
          <div class="t2">{BLANK.blurb}</div>
        </div>
      </button>
    </>
  );
}

export function NewList() {
  const d = useData();
  return (
    <div class="page">
      <div class="topbar">
        <button class="link" onClick={() => back('/lists')}>
          ‹ Back
        </button>
      </div>
      <h1 class="big">New list</h1>
      <div class="sub">Pick one to start. Each comes with tasks ready to go, and you can change anything later.</div>
      <TemplateCards />
      {d.lists.length === 0 && <div class="hint" style={{ textAlign: 'center', padding: '6px 30px' }}>Tip: start with one list. You can add more any time with the + button.</div>}
    </div>
  );
}
