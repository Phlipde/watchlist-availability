import {t} from './i18n.js';

// Select mode in the watchlist grid: a click, tap, Space or Enter ticks a card instead of opening it,
// and the bar below hides, sets aside or favorites all ticked films at once (one Undo).
export function createBulkSelect({results, setMany, compare}) {
  const toggle = document.getElementById('select-toggle');
  const bar = document.getElementById('select-bar');
  if (!toggle || !bar) return {mark() {}};
  document.getElementById('tabs-view-slot').prepend(toggle);  // beside the view switch; the view tools are appended after it
  const picked = new Set();
  let on = false;
  const cards = () => [...results.querySelectorAll('article.film[data-key]')];
  // Redraws replace the cards: put the ticks back after each one and forget films that are no longer drawn.
  function mark() {
    const shown = new Set(cards().map(card => card.dataset.key));
    [...picked].filter(key => !shown.has(key)).forEach(key => picked.delete(key));
    for (const card of cards()) {
      const chosen = on && picked.has(card.dataset.key);
      card.classList.toggle('is-picked', chosen);
      const link = card.querySelector('.film-open');
      if (on) { link?.setAttribute('role', 'button'); link?.setAttribute('aria-pressed', String(chosen)); }
      else { link?.removeAttribute('role'); link?.removeAttribute('aria-pressed'); }
      let tick = card.querySelector('.pick-mark');
      if (on && !tick) {
        tick = document.createElement('i');
        tick.className = 'pick-mark ti ti-check';
        tick.setAttribute('aria-hidden', 'true');
        (card.querySelector('.poster') || card).append(tick);
      } else if (!on) tick?.remove();
    }
    toggle.hidden = !on && !cards().length;  // cards only, not the table
    document.getElementById('select-count').textContent = t('{n} selected', {n: picked.size});
    bar.querySelectorAll('[data-bulk]').forEach(button => { button.disabled = picked.size === 0; });
    const compareButton = bar.querySelector('[data-bulk="compare"]');
    if (compareButton) compareButton.disabled = picked.size < 2 || picked.size > 4;  // the table fits 2 to 4 films
  }
  function setMode(value) {
    on = value;
    picked.clear();
    toggle.setAttribute('aria-pressed', String(on));
    bar.hidden = !on;
    document.body.classList.toggle('select-mode', on);
    mark();
  }
  const pick = card => {
    if (picked.has(card.dataset.key)) picked.delete(card.dataset.key); else picked.add(card.dataset.key);
    mark();
  };
  toggle.addEventListener('click', () => setMode(!on));
  // Capture: ahead of the drawer, the heart, the card menu and the compare box, which all listen on the way up.
  results.addEventListener('click', event => {
    const card = on && event.button === 0 && event.target.closest('article.film[data-key]');
    if (!card) return;
    event.preventDefault();
    event.stopPropagation();
    pick(card);
  }, true);
  // Space on the focused title ticks it too (a link only reacts to Enter, which arrives as a click).
  results.addEventListener('keydown', event => {
    const card = on && event.key === ' ' && event.target.matches('.film-open') && event.target.closest('article.film[data-key]');
    if (!card) return;
    event.preventDefault();
    pick(card);
  });
  document.addEventListener('keydown', event => {
    if (!on || event.key !== 'Escape') return;
    // Escape belongs to an open dialog, menu or the phone filter sheet first.
    if (document.querySelector('.modal.show, dialog[open], details.filter-pop[open]:not(.is-moved)') || document.body.classList.contains('tools-open')) return;
    if (bar.contains(document.activeElement)) toggle.focus();
    setMode(false);
  });
  document.getElementById('select-cancel').addEventListener('click', () => { toggle.focus(); setMode(false); });
  // Every card drawn right now (the filters decide which); no data-bulk, so it stays usable at 0 selected.
  document.getElementById('select-all').addEventListener('click', () => { cards().forEach(card => picked.add(card.dataset.key)); mark(); });
  bar.addEventListener('click', event => {
    const action = event.target.closest('[data-bulk]')?.dataset.bulk;
    if (!action || !picked.size) return;
    const keys = [...picked];
    toggle.focus();  // the bar goes away with the mode
    setMode(false);
    if (action === 'compare') compare(keys);
    else setMany(keys, action);
  });
  return {mark};
}
