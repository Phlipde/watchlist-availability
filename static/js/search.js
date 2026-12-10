// The search dialog of every page (partials/header.html): "/" or the magnifier in the header opens it.
// Groups: films of the watchlist, its people, collections and keywords (these three filter the watchlist) and
// other films from TMDB.
// app.js passes the details drawer in; on the other pages (header.js) a watchlist film opens on /watchlist and
// an other film in a small panel inside the dialog. The app never writes to Letterboxd: "Add on Letterboxd" is a link.
import {escapeHtml, numberText} from './ui.js';
import {t} from './i18n.js';
import {
  countLine, emptyState, otherFilmLine, personLine, searchCollections, searchFilms, searchKeywords, searchPeople,
  collectionHref, keywordHref, watchlistLine, withoutSearch,
} from './search-match.js';
import {wayItems} from './rendering.js';
import {wayText} from './bestway.js';
import {outsideNote, watchUrl} from './drawer.js';
import {addSeen} from './seen.js';
import {addToWatchlist} from './own-list.js';
import {local} from './profile-storage.js';
import {pushRecent} from './recent.js';

const DEBOUNCE_MS = 250;
const MIN_QUERY = 2;

// Per profile in this browser: the last 10 films opened in the drawer and the last 5 searches that led to a click.
const RECENT = {viewed: {name: 'recentFilms', cap: 10}, searches: {name: 'recentSearches', cap: 5}};
function readRecent(kind) {
  try { const list = JSON.parse(local.getItem(RECENT[kind].name)); return Array.isArray(list) ? list : []; } catch { return []; }
}
function remember(kind, item, same) {
  try { local.setItem(RECENT[kind].name, JSON.stringify(pushRecent(readRecent(kind), item, RECENT[kind].cap, same))); } catch { /* storage full or blocked */ }
}
// film-details.js announces every watchlist film it opens (a module-level listener: it needs no open dialog).
document.addEventListener('film-viewed', ({detail}) => remember('viewed', detail, (a, b) => a.key === b.key));

// Pages without the film list load it at the first search.
async function latestFilms() {
  const response = await fetch('/api/latest');
  const data = response.ok ? await response.json() : {};
  return {films: [...(data.results || []), ...(data.unavailable || [])], own: new Set(data.subscriptions || [])};
}

export function initSearch({films = null, own = null, openFilm = null, openOutside = null, logos = {}, whyNotShown = () => ''} = {}) {
  const dialog = document.getElementById('search-dialog');
  if (!dialog) return;
  const input = document.getElementById('search-input');
  const list = document.getElementById('search-results');
  const status = document.getElementById('search-status');
  const panel = document.getElementById('search-panel');
  const imageBase = dialog.dataset.imageBase || '';
  let loaded = null;  // Promise of {films, own}
  let opener = null;
  let timer = 0;
  let other = {state: 'idle', films: [], query: ''};  // idle | loading | done | error
  const searches = new Map();  // query -> TMDB answer, for this page visit
  const outsideFilms = new Map();  // tmdb id -> film with offers

  const load = () => (films ? Promise.resolve({films: films(), own: own()}) : (loaded ||= latestFilms().catch(() => ({films: [], own: new Set()}))));

  function open() {
    if (dialog.open || document.querySelector('.modal.show')) return;
    opener = document.activeElement;
    panel.hidden = true;
    list.hidden = false;
    dialog.showModal();
    input.select();
    render();
  }
  function close() { if (dialog.open) dialog.close(); }
  dialog.addEventListener('close', () => { clearTimeout(timer); opener?.focus?.(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });  // the backdrop
  document.querySelectorAll('#search-open, .nav-search').forEach(button => button.addEventListener('click', open));
  document.addEventListener('keydown', event => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (event.target.closest?.('input, select, textarea, [contenteditable], dialog') || document.querySelector('dialog[open], .modal.show')) return;
    event.preventDefault();
    open();
  });

  const thumb = path => (path ? `<img class="search-thumb" src="${escapeHtml(imageBase + path)}" alt="" loading="lazy">` : '<span class="search-thumb is-empty" aria-hidden="true"><i class="ti ti-movie"></i></span>');
  function wayHtml(film, mine, logoPaths) {
    const {way, items} = wayItems(film, {selected: mine, providerLogos: logoPaths, logoBaseUrl: imageBase});
    const logo = items[0]?.logo || (logoPaths[way.service] ? imageBase + logoPaths[way.service] : '');
    return `<span class="search-way${way.muted ? ' is-muted' : ''}">${logo ? `<img class="search-logo" src="${escapeHtml(logo)}" alt="">` : ''}<span>${escapeHtml(wayText(way))}</span></span>`;
  }
  let optionId = 0;
  const option = (attrs, picture, title, sub, extra = '', kind = '', note = '') => `<div class="search-option${kind ? ` is-${kind}` : ''}" role="option" id="search-option-${optionId++}" aria-selected="false" ${attrs}>${picture}<span class="search-text"><span class="search-title">${escapeHtml(title)}</span><span class="search-sub">${sub}</span>${note ? `<span class="search-why"><i class="ti ti-eye-off" aria-hidden="true"></i>${escapeHtml(note)}</span>` : ''}</span>${extra}</div>`;
  // S1: a heading with the number of results on the right; a quiet line above every group but the first.
  const group = (id, heading, options, tool = '') => `<div class="search-group" role="group" aria-labelledby="search-group-${id}"><div class="search-heading" role="presentation"><span id="search-group-${id}">${heading}</span><span class="search-count" aria-hidden="true">${options.length}</span>${tool}</div>${options.join('')}</div>`;
  const yearText = year => (year ? numberText(year) : '');
  const icon = name => `<span class="search-thumb is-icon" aria-hidden="true"><i class="ti ti-${name}"></i></span>`;

  async function render() {
    const query = input.value.trim();
    const {films: all, own: mine} = await load();
    if (input.value.trim() !== query) return;  // typed on meanwhile; a newer render follows
    const short = query.length < MIN_QUERY;
    const hits = short ? [] : searchFilms(all, query);
    const people = short ? [] : searchPeople(all, query);
    const collections = short ? [] : searchCollections(all, query);
    const keywords = short ? [] : searchKeywords(all, query);
    const others = other.query === query && other.state === 'done' ? other.films : [];
    const groups = [];
    if (hits.length) groups.push(group('watchlist', t('In your watchlist'), hits.map(({film, key}) => option(`data-key="${escapeHtml(key)}"`, thumb(film.poster_path), film.title, escapeHtml(watchlistLine(film)), wayHtml(film, mine, logos), '', whyNotShown(key)))));
    if (people.length) groups.push(group('people', t('People'), people.map(person => option(`data-person="${escapeHtml(person.name)}"`, icon('user'), person.name, escapeHtml(personLine(person)), '', 'compact'))));
    if (collections.length) groups.push(group('collections', t('Collections'), collections.map(item => option(`data-collection="${escapeHtml(item.name)}"`, icon('stack-2'), item.name, escapeHtml(countLine(item.count)), '', 'compact'))));
    if (keywords.length) groups.push(group('keywords', t('Keywords'), keywords.map(item => option(`data-keyword="${escapeHtml(item.name)}"`, icon('tag'), item.name, escapeHtml(countLine(item.count)), '', 'compact'))));
    if (others.length) groups.push(group('other', t('Other films'), others.map(film => option(`data-tmdb="${escapeHtml(film.tmdb_id)}"`, thumb(film.poster_path), film.title, escapeHtml(otherFilmLine(film))))));
    if (!query) {
      const viewed = readRecent('viewed');
      const searched = readRecent('searches');
      const clear = (kind, label) => `<button class="search-clear" type="button" data-clear="${kind}" aria-label="${escapeHtml(label)}">${escapeHtml(t('Clear'))}</button>`;
      // S5: each recent search has its own remove button (Tab reaches it; Delete removes the highlighted one).
      const remove = text => `<button class="search-remove" type="button" data-remove="${escapeHtml(text)}" aria-label="${escapeHtml(t('Remove "{text}" from recent searches', {text}))}"><i class="ti ti-x" aria-hidden="true"></i></button>`;
      if (viewed.length) groups.push(group('viewed', t('Recently viewed'), viewed.map(film => option(`data-key="${escapeHtml(film.key)}"`, thumb(film.poster_path), film.title, yearText(film.year))), clear('viewed', t('Clear recently viewed'))));
      if (searched.length) groups.push(group('searches', t('Recent searches'), searched.map(text => option(`data-search="${escapeHtml(text)}"`, icon('history'), text, '', remove(text), 'compact')), clear('searches', t('Clear recent searches'))));
    }
    list.innerHTML = groups.join('');
    input.setAttribute('aria-expanded', String(groups.length > 0));
    input.removeAttribute('aria-activedescendant');
    const loading = !short && other.query === query && other.state === 'loading';
    const error = other.query === query && other.state === 'error' ? other.message : '';
    const empty = !short && !groups.length && !loading ? emptyState(query) : null;
    status.innerHTML = [
      loading ? `<span class="search-loading">${escapeHtml(t('Searching other films on TMDB…'))}</span>` : '',
      empty ? `<span class="search-empty"><span class="search-empty-title">${escapeHtml(empty.title)}</span><span class="search-empty-hint">${escapeHtml(empty.hint)}</span></span>` : '',
      error ? `<span class="search-error">${escapeHtml(error)}</span>` : '',
    ].filter(Boolean).join('');
    status.hidden = !status.innerHTML;
  }

  async function searchOther(query) {
    let answer = searches.get(query.toLowerCase());
    if (!answer) {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        const data = await response.json();
        answer = response.ok ? {state: 'done', films: data.films || []} : {state: 'error', films: [], message: data.error || t('The search failed.')};
      } catch {
        answer = {state: 'error', films: [], message: t('Other films could not be loaded (offline?).')};
      }
      if (answer.state === 'done') searches.set(query.toLowerCase(), answer);
    }
    if (other.query !== query) return;  // typed on meanwhile: this answer is only kept in the cache
    other = {...answer, query};
    render();
  }
  input.addEventListener('input', () => {
    const query = input.value.trim();
    clearTimeout(timer);
    const cached = searches.get(query.toLowerCase());
    if (query.length < MIN_QUERY) other = {state: 'idle', films: [], query};
    else if (cached) other = {...cached, query};
    else {
      other = {state: 'loading', films: [], query};
      timer = setTimeout(() => searchOther(query), DEBOUNCE_MS);
    }
    render();
  });

  // Arrow keys move through the results while the focus stays in the field (aria-activedescendant); Enter opens.
  const options = () => [...list.querySelectorAll('[role="option"]')];
  function setActive(next) {
    const all = options();
    all.forEach((item, index) => { item.classList.toggle('is-active', index === next); item.setAttribute('aria-selected', String(index === next)); });
    if (all[next]) { input.setAttribute('aria-activedescendant', all[next].id); all[next].scrollIntoView({block: 'nearest'}); }
  }
  input.addEventListener('keydown', event => {
    const all = options();
    const current = all.findIndex(item => item.classList.contains('is-active'));
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!all.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(current < 0 ? (step > 0 ? 0 : all.length - 1) : (current + step + all.length) % all.length);
    } else if (event.key === 'Delete' && all[current]?.dataset.search !== undefined && !input.value) {
      // The field is empty while the recent searches show, so Delete has nothing else to do there.
      event.preventDefault();
      forgetSearch(all[current].dataset.search, current);
    } else if (event.key === 'Enter' && all.length && (current >= 0 || input.value.trim())) {
      event.preventDefault();
      choose(all[Math.max(current, 0)]);
    }
  });
  // S5: take one recent search out. From the keyboard (`active`, the highlighted row's index) the highlight stays
  // on the row that moves up; from a remove button the focus goes to the next remove button, else to the field.
  async function forgetSearch(text, active = -1) {
    const fromButton = active < 0;
    const index = [...list.querySelectorAll('[data-remove]')].findIndex(button => button.dataset.remove === text);
    try { local.setItem(RECENT.searches.name, JSON.stringify(withoutSearch(readRecent('searches'), text))); } catch { /* storage blocked */ }
    await render();
    const buttons = [...list.querySelectorAll('[data-remove]')];
    if (fromButton && buttons.length) buttons[Math.min(index, buttons.length - 1)].focus();
    else input.focus();
    if (!fromButton && options().length) setActive(Math.min(active, options().length - 1));
  }
  list.addEventListener('click', event => {
    const clear = event.target.closest('[data-clear]');
    if (clear) { local.removeItem(RECENT[clear.dataset.clear].name); render(); input.focus(); return; }
    const remove = event.target.closest('[data-remove]');
    if (remove) { forgetSearch(remove.dataset.remove); return; }
    const item = event.target.closest('[role="option"]');
    if (item) choose(item);
  });

  async function choose(item) {
    if (item.dataset.search) {  // a recent search: run it again
      input.value = item.dataset.search;
      input.dispatchEvent(new Event('input'));
      return;
    }
    const query = input.value.trim();
    if (query.length >= MIN_QUERY) remember('searches', query);
    if (item.dataset.key) {
      if (openFilm) { close(); openFilm(item.dataset.key, opener); } else location.href = `/watchlist?film=${encodeURIComponent(item.dataset.key)}`;
    } else if (item.dataset.person) {
      location.href = `/watchlist?q=${encodeURIComponent(item.dataset.person)}`;
    } else if (item.dataset.collection) {
      location.href = collectionHref(item.dataset.collection);
    } else if (item.dataset.keyword) {
      location.href = keywordHref(item.dataset.keyword);
    } else if (item.dataset.tmdb) {
      const film = await outsideFilm(item);
      if (!film) return;
      if (openOutside) { close(); openOutside(film, opener); } else showPanel(film);
    }
  }
  // Where an other film streams: asked for only when it is opened (one TMDB request, cached by the server).
  async function outsideFilm(item) {
    const id = item.dataset.tmdb;
    if (outsideFilms.has(id)) return outsideFilms.get(id);
    const sub = item.querySelector('.search-sub');
    const before = sub.innerHTML;
    sub.textContent = t('Loading where it streams…');
    try {
      const response = await fetch(`/api/film/${encodeURIComponent(id)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t('This film could not be loaded.'));
      outsideFilms.set(id, data);
      return data;
    } catch (error) {
      status.textContent = error.message.startsWith('Failed') ? t('This film could not be loaded (offline?).') : error.message;
      status.hidden = false;
      return null;
    } finally {
      sub.innerHTML = before;
    }
  }
  // Pages without the drawer: the best way, the offers page and Letterboxd, right in the dialog.
  async function showPanel(film) {
    const {own: mine} = await load();
    panel.innerHTML = `<button class="film-link search-back" type="button"><i class="ti ti-chevron-left" aria-hidden="true"></i> ${escapeHtml(t('Back to the results'))}</button>`
      + `<div class="search-film">${thumb(film.poster_path)}<span class="search-text"><span class="search-title">${escapeHtml(film.title)}</span><span class="search-sub">${yearText(film.year)}</span></span></div>`
      + `<p class="search-panel-way">${wayHtml(film, mine, film.logos || {})}</p>`
      + `<p><a class="film-link" href="${escapeHtml(watchUrl(film, document.getElementById('country-select').value))}" target="_blank" rel="noreferrer">${escapeHtml(t('Where to watch ↗'))}</a></p>`
      + outsideNote(film);
    list.hidden = true;
    status.hidden = true;
    panel.hidden = false;
    panel.querySelector('.search-back').focus();
  }
  panel.addEventListener('click', async event => {
    // No drawer on this page: "Mark watched" saves a viewing for today (no stars, no note).
    const seen = event.target.closest('.modal-seen');
    if (seen) {
      seen.disabled = true;
      try {
        await addSeen(outsideFilms.get(seen.dataset.tmdb));
        seen.outerHTML = `<span class="pill pill-ok">${escapeHtml(t('Watched today'))}</span>`;
      } catch (error) {
        status.textContent = error.message;
        status.hidden = false;
        seen.disabled = false;
      }
      return;
    }
    const add = event.target.closest('[data-watchlist-add]');
    if (add) {
      add.disabled = true;
      try {
        await addToWatchlist(add.dataset.watchlistAdd);
        add.closest('.outside-note').innerHTML = `<span class="pill pill-ok">${escapeHtml(t('On your watchlist'))}</span>`;
      } catch (error) {
        status.textContent = error.message;
        status.hidden = false;
        add.disabled = false;
      }
      return;
    }
    if (!event.target.closest('.search-back')) return;
    panel.hidden = true;
    list.hidden = false;
    input.focus();
    render();
  });
}
