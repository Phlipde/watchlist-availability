import {loadOwnList} from './own-list.js';
import {loadSeen} from './seen.js';
// Favorites and the Watched / Not now flags: loading, toggling with "Undo", and the status and note fields.
import {favoriteFields} from './rendering.js';
import {filmKey} from './filtering.js';
import {plural, t} from './i18n.js';

export function createFilmFlags({state, results, showToast, renderFilms}) {
  async function loadFavorites() {
    // Both requests at once: the page redraws when they are in, and a later redraw steals the keyboard focus.
    const [response, flags, ownList, seen] = await Promise.all([
      fetch('/api/favorites'),
      fetch('/api/flags').then(answer => (answer.ok ? answer.json() : []), () => []),
      loadOwnList(),
      loadSeen(),
    ]);
    state.ownList = ownList;
    state.seen = seen;
    const favorites = await response.json();
    state.favorites = new Map(favorites.map(movie => [movie.key, movie]));
    state.flags = new Map(flags.map(entry => [entry.key, entry]));
  }
  // A Not now that ran out counts as off.
  const hasFlag = (key, flag) => { const entry = state.flags.get(key); return entry?.flag === flag && (flag === 'watched' || entry.until > Date.now() / 1000); };
  // One film's flag on the server and in the state (`kind` null takes it off); false when it failed.
  async function saveFlag(key, kind) {
    const url = `/api/flags/${encodeURIComponent(key)}`;
    const response = await (kind ? fetch(url, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({flag: kind})}) : fetch(url, {method: 'DELETE'})).catch(() => null);
    if (!response?.ok) return false;
    if (kind) state.flags.set(key, await response.json()); else state.flags.delete(key);
    return true;
  }
  // The selection bar: Hide, Not now or Favorite for several films; one redraw and one toast whose Undo puts each film back.
  // Films that already have it are left alone (setFlag would toggle them off).
  async function setMany(keys, action) {
    const films = new Map([...state.films, ...state.unavailable].map(film => [filmKey(film), film]));
    let wanted;
    let save;
    let undoOne;
    if (action === 'favorite') {
      wanted = keys.filter(key => !state.favorites.has(key) && films.has(key));
      save = async key => {
        const response = await fetch('/api/favorites', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({key, ...films.get(key)})}).catch(() => null);
        if (response?.ok) state.favorites.set(key, {...films.get(key), key, status: 'plan', notes: ''});
        return Boolean(response?.ok);
      };
      undoOne = async key => {
        const response = await fetch(`/api/favorites/${encodeURIComponent(key)}`, {method: 'DELETE'}).catch(() => null);
        if (response?.ok) state.favorites.delete(key);
        return Boolean(response?.ok);
      };
    } else {
      wanted = keys.filter(key => !hasFlag(key, action));
      const before = new Map(wanted.map(key => [key, state.flags.get(key)?.flag ?? null]));
      save = key => saveFlag(key, action);
      undoOne = key => saveFlag(key, before.get(key));
    }
    const saved = await Promise.all(wanted.map(save));
    const changed = wanted.filter((_, index) => saved[index]);
    const failed = wanted.length - changed.length;
    const n = changed.length;
    const done = {
      watched: plural(n, {one: '{n} film hidden away', other: '{n} films hidden away'}),
      not_now: plural(n, {one: '{n} film set aside for 30 days', other: '{n} films set aside for 30 days'}),
      favorite: plural(n, {one: '{n} film added to favorites', other: '{n} films added to favorites'}),
    }[action];
    const undo = changed.length ? async () => {
      const back = await Promise.all(changed.map(undoOne));
      renderFilms();
      if (back.includes(false)) showToast(t('Could not undo every change. Reload the page and try again.'), true);
    } : null;
    showToast(failed ? t('{done}; {failed} could not be saved. Reload the page and try again.', {done, failed}) : `${done}.`, failed > 0, undo);
    renderFilms();
  }
  // Watched / Not now from the card menu, the details and the keys; "Undo" puts the film back for five seconds.
  async function setFlag(key, flag) {
    const before = state.flags.get(key);
    const turnOff = hasFlag(key, flag);
    const apply = async kind => {
      if (await saveFlag(key, kind)) return true;
      showToast(t('Could not save this. Reload the page and try again.'), true);
      return false;
    };
    if (!(await apply(turnOff ? null : flag))) return;
    const title = [...state.films, ...state.unavailable].find(film => filmKey(film) === key)?.title || t('Film');
    const message = turnOff ? t('{title}: back on the list', {title}) : flag === 'watched' ? t('{title}: hidden away', {title}) : t('{title}: set aside for 30 days', {title});
    showToast(message, false, async () => { if (await apply(before?.flag ?? null)) renderFilms(); });
    renderFilms();
  }
  async function toggleFavorite(button) {
    const card = button.closest('.film');
    const key = card?.dataset.key || button.dataset.key;
    if (!key || button.disabled) return;
    const previous = state.favorites.get(key);
    const film = state.films.find(movie => filmKey(movie) === key);
    if (!previous && !film) return;
    // Disabling the button below takes the focus away, so remember it first.
    const area = button.closest('#results, #tonight-rows');  // the grid or the Tonight rows
    const hadFocus = document.activeElement === button && area !== null;
    button.disabled = true;
    let response;
    try {
      response = previous
        ? await fetch(`/api/favorites/${encodeURIComponent(key)}`, {method: 'DELETE'})
        : await fetch('/api/favorites', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({key, ...film})});
    } catch {
      response = null;
    }
    if (!response?.ok) {
      button.disabled = false;
      showToast(t('Could not save the favorite. Reload the page and try again.'), true);
      return;
    }
    if (previous) state.favorites.delete(key);
    else state.favorites.set(key, {...film, key, status: 'plan', notes: ''});
    renderFilms();
    if (previous) showToast(t('Removed “{title}” from favorites.', {title: previous.title || film?.title || t('film')}), false, () => restoreFavorite(previous));
    const fields = document.getElementById('modal-favorite-fields');
    if (fields?.dataset.key === key) fields.innerHTML = state.favorites.has(key) ? favoriteFields(key, state.favorites.get(key).title || film?.title || '', state.favorites.get(key)) : '';
    // The redraw replaces the card: put the focus back on the same star.
    if (hadFocus) area.querySelector(`.film[data-key="${CSS.escape(key)}"] .favorite`)?.focus();
    document.querySelectorAll(`.modal-favorite[data-key="${CSS.escape(key)}"]`).forEach(modalButton => {
      const active = state.favorites.has(key);
      modalButton.innerHTML = `<i class="ti ${active ? 'ti-heart-filled' : 'ti-heart'}" aria-hidden="true"></i><span class="tool-label">${t('Favorite')}</span>`;
      const label = active ? t('Remove favorite') : t('Add to favorites');
      modalButton.title = label;
      modalButton.setAttribute('aria-label', label);
      modalButton.setAttribute('aria-pressed', String(active));
      modalButton.disabled = false;
    });
    // The new heart blurs in: the swap's only motion (see .icon-swap).
    document.querySelectorAll(`.film[data-key="${CSS.escape(key)}"] .favorite i, .modal-favorite[data-key="${CSS.escape(key)}"] i`).forEach(icon => icon.classList.add('icon-swap'));
  }
  // Undo after removing: the favorite comes back with its status and note.
  async function restoreFavorite(previous) {
    try {
      const response = await fetch('/api/favorites', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(previous)});
      if (!response.ok) throw new Error();
    } catch {
      showToast(t('Could not restore the favorite.'), true);
      return;
    }
    state.favorites.set(previous.key, previous);
    renderFilms();
    showToast(t('“{title}” is back in your favorites.', {title: previous.title}));
  }
  async function updateFavoriteField(control) {
    const key = control.dataset.key || control.closest('.film')?.dataset.key;
    const field = control.classList.contains('favorite-status') ? 'status' : 'notes';
    let response;
    try {
      response = await fetch(`/api/favorites/${encodeURIComponent(key)}`, {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({[field]: control.value})});
    } catch {
      response = null;
    }
    // An unsaved note looks saved until the next redraw: mark the field until a retry works.
    control.classList.toggle('is-invalid', !response?.ok);
    if (!response?.ok) { showToast(field === 'notes' ? t('Could not save the note. It is still in the field; change it again to retry.') : t('Could not save the status. It is still in the field; change it again to retry.'), true); return; }
    const saved = state.favorites.get(key) || {key}; saved[field] = control.value; state.favorites.set(key, saved);
  }
  // The hearts on the cards: in the grid and on Tonight's rows.
  [results, document.getElementById('tonight-rows')].forEach(area => area?.addEventListener('click', event => { const favoriteButton = event.target.closest('.favorite'); if (favoriteButton) { event.preventDefault(); toggleFavorite(favoriteButton); } }));
  results.addEventListener('change', event => { if (event.target.classList.contains('favorite-status')) updateFavoriteField(event.target); });
  results.addEventListener('change', event => { if (event.target.classList.contains('favorite-note')) updateFavoriteField(event.target); });
  return {loadFavorites, setFlag, setMany, toggleFavorite, updateFavoriteField};
}
