import { useEffect, useState } from 'preact/hooks';

export interface Route {
  parts: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, q = ''] = raw.split('?');
  return { parts: path ? path.split('/') : ['today'], query: new URLSearchParams(q) };
}

// How deep we are inside the app, so "back" never leaves it.
let depth = 0;

export function useRoute(): Route {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => {
      setR(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

export function go(path: string) {
  depth++;
  location.hash = '#' + path;
}

/** Navigate without adding a history entry. */
export function replace(path: string) {
  history.replaceState(null, '', '#' + path);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** True when "back" returns to an earlier screen in the app. */
export const canGoBack = () => depth > 0;

export function back(fallback = '/today') {
  if (depth > 0) {
    depth--;
    history.back();
  } else replace(fallback);
}
