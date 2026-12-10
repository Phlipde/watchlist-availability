// Settings -> Data: export, import with a preview, and the hidden films (count and unhide all).
import {favoritesCsv, filmsCsv, importLine, importPreview, parseFavorites} from './exports.js';
import {escapeHtml} from './ui.js';
import {plural, t} from './i18n.js';

function download(name, data, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], {type}));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
const getJson = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(t('Could not load the data.'));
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
    if (!preview.found) throw new Error(t('No valid favorites found in this file.'));
    pending = preview.valid;
    previewText.textContent = importLine(preview);
    goButton.hidden = false;
  } catch (error) {
    pending = [];
    previewText.textContent = error.message || t('Could not read this file.');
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
      if (!response.ok) throw new Error(t('Could not import “{title}”.', {title: movie.title}));
    }
    previewText.textContent = plural(pending.length, {one: 'Imported {n} favorite.', other: 'Imported {n} favorites.'});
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
    ? `${plural(total, {one: '{n} film is hidden', other: '{n} films are hidden'})}${favorites ? ` ${t('({count} as favorites)', {count: favorites})}` : ''}. ${t('They stay in the list, only paler.')}`
    : t('No film is hidden. Letterboxd is where you log what you watched.');
  await showList();
}

// The hidden films one by one, each with its own Unhide.
const list = document.getElementById('hidden-list');
async function showList() {
  const flags = (await (await fetch('/api/flags')).json()).filter(item => item.flag === 'watched');
  const titles = new Map(((await (await fetch('/api/latest')).json()).results || []).map(film => [film.key, film.title]));
  list.innerHTML = flags.map(item => `<li><span>${escapeHtml(titles.get(item.key) || item.key)}</span> <button class="btn btn-sm btn-outline-secondary" type="button" data-unhide="${escapeHtml(item.key)}">${escapeHtml(t('Unhide'))}</button></li>`).join('');
}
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
    const parts = [plural(done.flags, {one: '{n} films unhidden', other: '{n} films unhidden'})];
    if (done.favorites) parts.push(plural(done.favorites, {one: '{n} favorites set back to Plan', other: '{n} favorites set back to Plan'}));
    text.textContent = t('Reset: {details}.', {details: parts.join(', ')});
    button.disabled = true;
    showList();
  }
});

refresh();

// Add a watchlist or films seen: the server finds the films on TMDB and says what it would add; the button saves them.
const postJson = async (url, body) => {
  const response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || t('Could not read this file.'));
  return data;
};
function wireImport({input, text, go, api, addLabel, saved}) {
  let found = [];
  document.getElementById(input)?.addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    found = [];
    go.hidden = true;
    text.hidden = false;
    text.textContent = t('Finding the films on TMDB…');
    try {
      const preview = await postJson(`${api}/import/preview`, {csv: await file.text()});
      found = preview.new;
      const list = preview.missing.slice(0, 10).join(', ') + (preview.missing.length > 10 ? ` ${t('and {count} more', {count: preview.missing.length - 10})}` : '');
      const missing = preview.missing.length ? ` ${t('Not found: {list}.', {list})}` : '';
      text.textContent = t('{found} found · {already} already there · {fresh} new.', {found: preview.found, already: preview.already, fresh: preview.new.length}) + missing;
      go.textContent = addLabel(found.length);
      go.hidden = !found.length;
    } catch (error) {
      text.textContent = error.message;
    }
  });
  go?.addEventListener('click', async () => {
    go.disabled = true;
    try {
      const answer = await postJson(`${api}/import`, {films: found});
      found = [];
      go.hidden = true;
      text.textContent = await saved(answer);
    } catch (error) {
      text.textContent = error.message;
    }
    go.disabled = false;
  });
}
wireImport({
  input: 'import-watchlist', text: document.getElementById('watchlist-preview'), go: document.getElementById('watchlist-go'),
  api: '/api/watchlist', addLabel: n => plural(n, {one: 'Add {n} film', other: 'Add {n} films'}),
  saved: async ({added}) => {
    // The films need their offers: a scan fetches them (it reconnects to one already running).
    const scan = await fetch('/api/scan', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
    return `${plural(added, {one: 'Added {n} film.', other: 'Added {n} films.'})} ${scan.ok ? t('A scan has started; they show on the watchlist when it is done.') : t('They show after the next scan.')}`;
  },
});
wireImport({
  input: 'import-seen', text: document.getElementById('seen-preview'), go: document.getElementById('seen-go'),
  api: '/api/seen', addLabel: n => plural(n, {one: 'Add {n} viewing', other: 'Add {n} viewings'}),
  saved: async ({added, dated}) => `${plural(added, {one: 'Added {n} viewing', other: 'Added {n} viewings'})}${dated ? `; ${plural(dated, {one: '{n} viewing got its day', other: '{n} viewings got its day'})}` : ''}. ${t('They are on the Seen page.')}`,
});
