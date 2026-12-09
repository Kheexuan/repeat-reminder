import { render } from 'preact';
import { startAutoSync } from './notify/push';
import { loadData } from './store/store';
import { App } from './ui/App';
import './ui/styles.css';

async function start() {
  await loadData();
  render(<App />, document.getElementById('app')!);
  startAutoSync();
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker failed', e));
  }
  // Notification taps send the app to Today.
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type === 'open') location.hash = e.data.hash || '#/today';
  });
}

start();
