// What the details drawer fetches on open, loaded ahead while a card is hovered, focused or touched.
// Each answer is used once and only while fresh, so a later open (after a scan) fetches anew.
export function createPreloader({fetchJson, limit = 2, total = 60, maxAge = 60000, saveData = false, now = () => Date.now()}) {
  const ready = new Map();  // url -> {promise, at}
  const queue = [];
  let running = 0;
  let started = 0;
  function pump() {
    while (running < limit && queue.length) {
      const url = queue.shift();
      running += 1;
      const promise = Promise.resolve().then(() => fetchJson(url)).catch(() => null).finally(() => { running -= 1; pump(); });
      ready.set(url, {promise, at: now()});
    }
  }
  return {
    want(urls) {
      if (saveData) return;
      for (const url of urls) {
        const entry = ready.get(url);
        if ((entry && now() - entry.at < maxAge) || queue.includes(url) || started >= total) continue;
        started += 1;
        queue.push(url);
      }
      pump();
    },
    // The preloaded JSON (a promise; null when it failed), or undefined: then the caller fetches as before.
    take(url) {
      const waiting = queue.indexOf(url);
      if (waiting >= 0) queue.splice(waiting, 1);
      const entry = ready.get(url);
      ready.delete(url);
      return entry && now() - entry.at < maxAge ? entry.promise : undefined;
    },
  };
}
