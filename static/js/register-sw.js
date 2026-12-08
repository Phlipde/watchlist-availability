// Registers the service worker (offline use and installing the app). It needs https or localhost; elsewhere it is skipped.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// The lasting "Offline" note in the header (every page). The browser says when the network is gone; the film
// pages also call showOffline when the worker answered from its copy (the app is down but the network is up).
// shortcut: pages without the film list only learn of the network, not of a stopped app; enough for a home server.
export function showOffline(text = 'Offline') {
  const note = document.getElementById('offline-note');
  if (!note) return;
  note.querySelector('span').textContent = text;
  note.title = text;
  note.hidden = false;
}
const hideOffline = () => { const note = document.getElementById('offline-note'); if (note) note.hidden = true; };
addEventListener('offline', () => showOffline());
addEventListener('online', hideOffline);
if (!navigator.onLine) document.readyState === 'loading' ? addEventListener('DOMContentLoaded', () => showOffline()) : showOffline();

// Asks the worker to forget the saved pages and data (another profile sees other data under the same URLs).
// Waits for its answer, at most a second: an older worker without the handler never answers.
export async function clearPages(timeout = 1000) {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return;
  const channel = new MessageChannel();
  const answered = new Promise(resolve => { channel.port1.onmessage = resolve; });
  worker.postMessage({type: 'clear-pages'}, [channel.port2]);
  await Promise.race([answered, new Promise(resolve => setTimeout(resolve, timeout))]);
}
