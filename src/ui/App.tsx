import { useEffect, useState } from 'preact/hooks';
import { getItem, getList, itemName } from '../core/ops';
import { useData } from '../store/store';
import { OnceForm } from './fields';
import { createList } from './NewList';
import { BLANK, TEMPLATES } from '../core/templates';
import { ListSettings } from './ListSettings';
import { Calendar } from './Calendar';
import { History } from './History';
import { ItemView } from './ItemView';
import { Lists } from './Lists';
import { ListView } from './ListView';
import { NewList } from './NewList';
import { colorVars, Sheet } from './parts';
import { go, useRoute } from './router';
import { Settings } from './Settings';
import { Spending } from './Spending';
import { Toast } from './toast';
import { Today } from './Today';

function useTheme(theme: 'system' | 'light' | 'dark') {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1d1a16' : '#fbf6ee');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

/** "Remind me once" from the + button. */
function OnceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Remind me once">
      <div style={{ padding: '0 16px' }}>{open && <OnceForm onDone={onClose} />}</div>
    </Sheet>
  );
}

/** The + button: add to a list, or make a new one. */
function AddSheet({ open, onClose, onOnce, currentListId, itemId }: { open: boolean; onClose: () => void; onOnce: () => void; currentListId?: string; itemId?: string }) {
  const d = useData();
  const item = itemId ? getItem(d, itemId) : undefined;
  const itemList = item && getList(d, item.listId);
  if (itemList) currentListId = itemList.id;
  const lists = d.lists.filter((l) => l.kind !== 'oneoff').sort((a, b) => (a.id === currentListId ? -1 : b.id === currentListId ? 1 : a.order - b.order));
  return (
    <Sheet open={open} onClose={onClose} title="Add">
      <div class="menu" style={{ marginBottom: '14px' }}>
        <button onClick={() => (onClose(), onOnce())}>
          <span class="emo">⏰</span>
          <span>
            Remind me once<small>Something to do one time only</small>
          </span>
        </button>
      </div>
      {item && itemList && (
        <div class="menu" style={{ marginBottom: '14px' }}>
          <button onClick={() => (onClose(), go(`/item/${item.id}?addblock=1&t=${Date.now()}`))}>
            <span class="emo">🧩</span>
            <span>
              A block to {itemName(itemList, item)}
              <small>A task like watering, or a note, photo…</small>
            </span>
          </button>
        </div>
      )}
      {lists.length > 0 && (
        <>
          <div class="hint" style={{ padding: '0 22px 8px' }}>
            Add to a list
          </div>
          <div class="menu" style={{ marginBottom: '14px' }}>
            {lists.map((l) => (
              <button key={l.id} onClick={() => (onClose(), go(`/list/${l.id}?add=1&t=${Date.now()}`))}>
                <span class="emo" style={{ ...colorVars(l), background: 'var(--c-bg)', borderRadius: '10px', padding: '4px' }}>
                  {l.emoji}
                </span>
                <span>
                  A {l.itemWord || 'item'} to {l.name}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <div class="hint" style={{ padding: '0 22px 8px' }}>
        Start a new list
      </div>
      <div class="menu">
        {TEMPLATES.map((t) => (
          <button key={t.key} onClick={() => (onClose(), createList(t, go))}>
            <span class="emo">{t.emoji}</span>
            <span>
              {t.name}
              <small>{t.blurb}</small>
            </span>
          </button>
        ))}
        <button onClick={() => (onClose(), createList(BLANK, go))}>
          <span class="emo">🧱</span>
          <span>
            Build your own<small>Start with a name, then add what you need</small>
          </span>
        </button>
      </div>
    </Sheet>
  );
}

/** Re-renders when the day changes or the app comes back to the front, so Today is never stale. */
function useClock() {
  const [, setTick] = useState(0);
  useEffect(() => {
    let day = new Date().toDateString();
    const check = (force?: boolean) => {
      const now = new Date().toDateString();
      if (force || now !== day) {
        day = now;
        setTick((t) => t + 1);
      }
    };
    const id = setInterval(() => check(), 60000);
    const vis = () => document.visibilityState === 'visible' && check(true);
    document.addEventListener('visibilitychange', vis);
    return () => (clearInterval(id), document.removeEventListener('visibilitychange', vis));
  }, []);
}

export function App() {
  const d = useData();
  useClock();
  const route = useRoute();
  const [adding, setAdding] = useState(false);
  const [once, setOnce] = useState(false);
  // Other screens can open the + sheet (the empty Today points here).
  useEffect(() => {
    const open = () => setAdding(true);
    window.addEventListener('open-add', open);
    return () => window.removeEventListener('open-add', open);
  }, []);
  useTheme(d.settings.theme);
  const [p0, p1, p2] = route.parts;

  let page;
  let tab = p0;
  if (p0 === 'lists') page = <Lists />;
  else if (p0 === 'list' && p1 && p2 === 'edit') (page = <ListSettings id={p1} isNew={route.query.has('new')} />), (tab = 'lists');
  else if (p0 === 'list' && p1) (page = <ListView key={p1 + (route.query.get('t') ?? '')} id={p1} openAdd={route.query.has('add')} />), (tab = 'lists');
  else if (p0 === 'item' && p1) (page = <ItemView key={p1 + (route.query.get('t') ?? '')} id={p1} doneBlock={route.query.get('done')} openBlock={route.query.get('open')} openAdd={route.query.has('addblock')} />), (tab = 'lists');
  else if (p0 === 'new') (page = <NewList />), (tab = 'lists');
  else if (p0 === 'settings') page = <Settings />;
  else if (p0 === 'calendar') page = <Calendar />;
  else if (p0 === 'history') (page = <History />), (tab = 'settings');
  else if (p0 === 'spending') (page = <Spending />), (tab = 'today');
  else (page = <Today />), (tab = 'today');

  return (
    <div class="app">
      {page}
      <nav class="tabbar">
        <button class={tab === 'today' ? 'on' : ''} onClick={() => go('/today')}>
          <span class="ic">🏡</span>Today
        </button>
        <button class={tab === 'lists' ? 'on' : ''} onClick={() => go('/lists')}>
          <span class="ic">🗂️</span>Lists
        </button>
        <button class="plus" aria-label="Add" onClick={() => setAdding(true)}>
          +
        </button>
        <button class={tab === 'calendar' ? 'on' : ''} onClick={() => go('/calendar')}>
          <span class="ic">📅</span>Calendar
        </button>
        <button class={tab === 'settings' ? 'on' : ''} onClick={() => go('/settings')}>
          <span class="ic">⚙️</span>Me
        </button>
      </nav>
      <OnceSheet open={once} onClose={() => setOnce(false)} />
      <AddSheet open={adding} onClose={() => setAdding(false)} onOnce={() => setOnce(true)} currentListId={p0 === 'list' ? p1 : undefined} itemId={p0 === 'item' ? p1 : undefined} />
      <Toast />
    </div>
  );
}
