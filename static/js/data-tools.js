// Settings -> Data: export, import with a preview, and the hidden films (count and unhide all).
import {favoritesCsv, filmsCsv, importLine, importPreview, parseFavorites} from './exports.js';
import {escapeHtml} from './ui.js';
import {viewingText} from './seen.js';

function download(name, data, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], {type}));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
const getJson = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load the data.');
  return response.json();
};

document.querySelectorAll('[data-export]').forEach(button => button.addEventListener('click', async () => {
  const what = button.dataset.export;
  try {
    if (what.startsWith('films')) {
      const snapshot = await getJson('/api/latest');
      const films = snapshot.results || [];
      if (what === 'films-json') download('watchlist.json', JSON.stringify(films, null, 2), 'application/json');
      else download('watchlist.csv', filmsCsv(films), 'text/csv');
    } else {
      const favorites = await getJson('/api/favorites');
      if (what === 'favorites-json') download('favorites.json', JSON.stringify(favorites, null, 2), 'application/json');
      else download('favorites.csv', favoritesCsv(favorites), 'text/csv');
    }
  } catch (error) {
    document.getElementById('import-preview').textContent = error.message;
    document.getElementById('import-preview').hidden = false;
  }
}));

// Import: read the file, say what would happen, and change nothing until "Import" is pressed.
let pending = [];
const previewText = document.getElementById('import-preview');
const goButton = document.getElementById('import-go');
document.getElementById('import-favorites')?.addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const records = parseFavorites(await file.text(), file.name);
    const existing = new Set((await getJson('/api/favorites')).map(favorite => String(favorite.key)));
    const preview = importPreview(records, existing);
    if (!preview.found) throw new Error('No valid favorites found in this file.');
    pending = preview.valid;
    previewText.textContent = importLine(preview);
    goButton.hidden = false;
  } catch (error) {
    pending = [];
    previewText.textContent = error.message || 'Could not read this file.';
    goButton.hidden = true;
  }
  previewText.hidden = false;
  event.target.value = '';
});
goButton?.addEventListener('click', async () => {
  goButton.disabled = true;
  try {
    for (const movie of pending) {
      const status = ['plan', 'watching', 'watched'].includes(movie.status) ? movie.status : 'plan';
      const response = await fetch('/api/favorites', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({...movie, status, notes: String(movie.notes || '')})});
      if (!response.ok) throw new Error(`Could not import “${movie.title}”.`);
    }
    previewText.textContent = `Imported ${pending.length} favorite${pending.length === 1 ? '' : 's'}.`;
    pending = [];
    goButton.hidden = true;
  } catch (error) {
    previewText.textContent = error.message;
  }
  goButton.disabled = false;
});

const text = document.getElementById('greyouts-text');
const button = document.getElementById('greyouts-reset');

async function refresh() {
  const response = await fetch('/api/greyouts');
  if (!response.ok) return;
  const {flags, favorites} = await response.json();
  const total = flags + favorites;
  button.disabled = total === 0;
  text.textContent = total
    ? `${total} ${total === 1 ? 'film is' : 'films are'} hidden${favorites ? ` (${favorites} as favorites)` : ''}. They stay in the list, only paler.`
    : 'No film is hidden. Letterboxd is where you log what you watched.';
  await showList();
}

// The hidden films one by one, each with its own Unhide.
const list = document.getElementById('hidden-list');
const seenList = document.getElementById('seen-list');
const seenSection = document.getElementById('seen-section');
async function showList() {
  const flags = (await (await fetch('/api/flags')).json()).filter(item => item.flag === 'watched');
  const titles = new Map(((await (await fetch('/api/latest')).json()).results || []).map(film => [film.key, film.title]));
  const seen = await (await fetch('/api/seen')).json();
  seenSection.hidden = seen.length === 0;
  seenList.innerHTML = seen.map(item => `<li><span>${escapeHtml(item.title)}${item.year ? ` (${Number(item.year)})` : ''} · ${escapeHtml(viewingText(item))}</span> <button class="btn btn-sm btn-outline-secondary" type="button" data-seen-remove="${Number(item.id)}">Remove</button></li>`).join('');
  list.innerHTML = flags.map(item => `<li><span>${escapeHtml(titles.get(item.key) || item.key)}</span> <button class="btn btn-sm btn-outline-secondary" type="button" data-unhide="${escapeHtml(item.key)}">Unhide</button></li>`).join('');
}
seenList?.addEventListener('click', async event => {
  const remove = event.target.closest('[data-seen-remove]');
  if (!remove) return;
  const response = await fetch(`/api/seen/${Number(remove.dataset.seenRemove)}`, {method: 'DELETE'});
  if (response.ok) showList();
});
list?.addEventListener('click', async event => {
  const unhide = event.target.closest('[data-unhide]');
  if (!unhide) return;
  const response = await fetch(`/api/flags/${encodeURIComponent(unhide.dataset.unhide)}`, {method: 'DELETE'});
  if (response.ok) refresh();
});

button?.addEventListener('click', async () => {
  const response = await fetch('/api/greyouts/reset', {method: 'POST'});
  if (response.ok) {
    const done = await response.json();
    text.textContent = `Reset: ${done.flags} films unhidden${done.favorites ? `, ${done.favorites} favorites set back to Plan` : ''}.`;
    button.disabled = true;
    showList();
  }
});

refresh();

// Add a watchlist: the server finds the films on TMDB and says what it would add; "Add" saves them.
let watchlistNew = [];
const watchlistText = document.getElementById('watchlist-preview');
const watchlistGo = document.getElementById('watchlist-go');
const postJson = async (url, body) => {
  const response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not read this file.');
  return data;
};
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
document.getElementById('import-watchlist')?.addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  watchlistNew = [];
  watchlistGo.hidden = true;
  watchlistText.hidden = false;
  watchlistText.textContent = 'Finding the films on TMDB…';
  try {
    const preview = await postJson('/api/watchlist/import/preview', {csv: await file.text()});
    watchlistNew = preview.new;
    const missing = preview.missing.length
      ? ` Not found: ${preview.missing.slice(0, 10).join(', ')}${preview.missing.length > 10 ? ` and ${preview.missing.length - 10} more` : ''}.`
      : '';
    watchlistText.textContent = `${preview.found} found · ${preview.already} already there · ${preview.new.length} new.${missing}`;
    watchlistGo.textContent = `Add ${plural(watchlistNew.length, 'film')}`;
    watchlistGo.hidden = !watchlistNew.length;
  } catch (error) {
    watchlistText.textContent = error.message;
  }
});
watchlistGo?.addEventListener('click', async () => {
  watchlistGo.disabled = true;
  try {
    const {added} = await postJson('/api/watchlist/import', {films: watchlistNew});
    watchlistNew = [];
    watchlistGo.hidden = true;
    // The films need their offers: a scan fetches them (it reconnects to one already running).
    const scan = await fetch('/api/scan', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
    watchlistText.textContent = `Added ${plural(added, 'film')}. ${scan.ok ? 'A scan has started; they show on the watchlist when it is done.' : 'They show after the next scan.'}`;
  } catch (error) {
    watchlistText.textContent = error.message;
  }
  watchlistGo.disabled = false;
});
