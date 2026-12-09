import { useEffect, useState } from 'preact/hooks';

interface ToastMsg { id: number; text: string; action?: string; onAction?: () => void; }

let current: ToastMsg | null = null;
let n = 0;
const subs = new Set<(t: ToastMsg | null) => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, action?: string, onAction?: () => void, ms = 4500) {
  current = { id: ++n, text, action, onAction };
  subs.forEach((s) => s(current));
  clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    subs.forEach((s) => s(null));
  }, ms);
}

export function Toast() {
  const [t, setT] = useState<ToastMsg | null>(current);
  useEffect(() => {
    subs.add(setT);
    return () => void subs.delete(setT);
  }, []);
  if (!t) return null;
  return (
    <div class="toast" role="status" key={t.id}>
      <span>{t.text}</span>
      {t.action && (
        <button
          onClick={() => {
            t.onAction?.();
            current = null;
            setT(null);
          }}
        >
          {t.action}
        </button>
      )}
    </div>
  );
}
