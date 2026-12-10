// The Seen page: the archive of films seen, drawn here from #seen-data. One row per film (all its viewings
// behind the row), figures on top, sort and grouping (kept per device), filters as chips, remove with Undo
// and a Select mode for removing several. The logic is pure in seen-archive.js.
import {addSeen, removeSeen, stars, today as localToday} from './seen.js';
import {escapeHtml} from './ui.js';
import {genreLabel, locale, plural, t} from './i18n.js';
import {local} from './profile-storage.js';
import {
  GROUPS, SORTS, UNKNOWN, activeCount, archiveFilms, dayText, decadeText, emptyFilters, figures, filterChips, filterFilms,
  filterOptions, groupFilms, groupText, monthFromHash, readPrefs, sortFilms, starsAtLeast, subline, toggleFilter,
  validGroup, validSort, watchedText,
} from './seen-archive.js';

const PREFS = 'seenArchive';
const page = document.querySelector('.seen-page');
const dataElement = document.getElementById('seen-data');
const $ = id => document.getElementById(id);

const esc = escapeHtml;
const state = {
  viewings: [],
  details: {},
  films: [],
  filters: emptyFilters(),
  ...readPrefs(local.getItem(PREFS)),
  jump: monthFromHash(location.hash),  // a month link from the Stats page groups by month once
  selecting: false,
  selected: new Set(),
  expanded: new Set(),
  closed: new Set(),  // folded groups, for this visit
};

function init() {
  try {
    const payload = JSON.parse(dataElement.textContent);
    state.viewings = payload.viewings || [];
    state.details = payload.films || {};
  } catch { /* an empty archive */ }
  state.films = archiveFilms({viewings: state.viewings, films: state.details});
  drawMenus();
  wire();
  draw();
  if (state.jump) {
    const group = $(`seen-${state.jump}`);
    if (group) { group.open = true; group.scrollIntoView({block: 'start'}); }
  }
}

function rebuild() {
  state.films = archiveFilms({viewings: state.viewings, films: state.details});
  const keys = new Set(state.films.map(film => film.key));
  state.selected = new Set([...state.selected].filter(key => keys.has(key)));
  drawMenus();  // the filter choices and their counts follow the films (no menu is open: a row or the toast acted)
}

function savePrefs() {
  try { local.setItem(PREFS, JSON.stringify({sort: state.sort, group: state.group})); } catch { /* storage blocked */ }
}

// ----- drawing -----

function draw() {
  const all = state.films;
  $('seen-empty').hidden = all.length > 0;
  for (const id of ['seen-figures', 'seen-tools', 'seen-list']) $(id).hidden = !all.length;
  if (!all.length) {
    $('seen-none').hidden = true;
    $('seen-active').hidden = true;
    $('seen-selectbar').hidden = true;
    $('seen-shown').textContent = '';
    return;
  }
  drawFigures(figures(all, page.dataset.today || localToday()));
  drawFilterState();
  const shown = sortFilms(filterFilms(all, state.filters), state.sort);
  const filtered = activeCount(state.filters) > 0 || state.filters.q.trim();
  $('seen-shown').textContent = filtered ? plural(all.length, {one: '{shown} of {n} film match', other: '{shown} of {n} films match'}, {shown: shown.length}) : '';
  $('seen-none').hidden = shown.length > 0;
  const group = state.jump ? 'month' : state.group;
  $('seen-list').innerHTML = groupFilms(shown, group, state.sort, state.jump).map(item => groupHtml(item, group)).join('');
  drawSelection();
}

function drawFigures(numbers) {
  const year = (page.dataset.today || localToday()).slice(0, 4);
  const tiles = [
    [t('Films'), numbers.films, plural(numbers.viewings, {one: '{n} viewing', other: '{n} viewings'})],
    [t('In {year}', {year}), numbers.thisYear, plural(numbers.thisYear, {one: 'film', other: 'films'})],
    [t('Hours'), numbers.hours, t('where the runtime is known')],
    ...(numbers.stars === null ? [] : [[t('Your stars'), numbers.stars.toLocaleString(locale()), t('on average, out of 5')]]),
  ];
  $('seen-figures').innerHTML = tiles.map(([label, value, note]) => `<div class="seen-figure"><dt>${esc(label)}</dt><dd><strong>${esc(String(value))}</strong><small>${esc(note)}</small></dd></div>`).join('');
}

function groupHtml(group, mode) {
  const rows = `<ul class="seen-rows">${group.films.map(rowHtml).join('')}</ul>`;
  if (mode === 'none') return rows;
  const open = !state.closed.has(group.key) || group.key === state.jump;
  return `<details class="seen-group" id="seen-${esc(group.key)}" data-group="${esc(group.key)}"${open ? ' open' : ''}>`
    + `<summary class="seen-group-head"><h2 class="seen-group-title">${esc(group.label)}</h2><span class="seen-group-meta">${esc(groupText(group))}</span></summary>${rows}</details>`;
}

function posterHtml(film) {
  return film.poster_path
    ? `<img class="seen-poster" src="${esc(page.dataset.posterBase || '')}${esc(film.poster_path)}" alt="" loading="lazy" width="48" height="72">`
    : `<span class="seen-poster seen-poster-none" aria-hidden="true"><i class="ti ti-movie"></i></span>`;
}

const starsHtml = rating => (rating ? `<span class="seen-stars" aria-label="${esc(plural(rating, {one: '{n} star', other: '{n} stars'}, {n: rating.toLocaleString(locale())}))}">${stars(rating)}</span>` : '');
const tmdbUrl = film => `https://www.themoviedb.org/movie/${encodeURIComponent(film.tmdb_id)}`;

function rowHtml(film) {
  const key = esc(film.key);
  const open = state.expanded.has(film.key) && !state.selecting;
  const checked = state.selected.has(film.key);
  const removeText = film.count > 1 ? plural(film.count, {one: 'Remove all {n} viewings', other: 'Remove all {n} viewings'}) : t('Remove from Seen');
  return `<li class="seen-row${checked ? ' is-selected' : ''}" data-key="${key}">`
    + `<div class="seen-row-main">`
    + (state.selecting ? `<input class="seen-check" type="checkbox" data-check="${key}" aria-label="${esc(t('Select {title}', {title: film.title}))}"${checked ? ' checked' : ''}>` : '')
    + `<button class="seen-row-open" type="button" data-open="${key}" aria-expanded="${open}" aria-controls="seen-more-${key}">`
    + posterHtml(film)
    + `<span class="seen-row-text"><span class="seen-row-title">${esc(film.title)}</span>`
    + `<span class="seen-row-sub">${esc(subline(film))}</span>`
    + `<span class="seen-row-meta">${starsHtml(film.rating)}<span class="seen-row-day">${esc(watchedText(film))}</span></span></span></button>`
    + `<details class="card-menu seen-row-menu"><summary class="btn btn-ghost btn-icon seen-row-more-button" aria-label="${esc(t('Actions for {title}', {title: film.title}))}"><i class="ti ti-dots" aria-hidden="true"></i></summary>`
    + `<div class="menu filter-menu seen-row-actions">`
    + `<button class="menu-item" type="button" data-again="${key}"><i class="ti ti-repeat" aria-hidden="true"></i>${esc(t('Watched again today'))}</button>`
    + (film.onWatchlist ? `<a class="menu-item" href="/watchlist?film=${encodeURIComponent(film.key)}"><i class="ti ti-info-circle" aria-hidden="true"></i>${esc(t('Open details'))}</a>` : '')
    + `<a class="menu-item" href="${tmdbUrl(film)}" target="_blank" rel="noreferrer"><i class="ti ti-external-link" aria-hidden="true"></i>${esc(t('Open on TMDB'))}</a>`
    + `<button class="menu-item" type="button" data-remove-film="${key}"><i class="ti ti-trash" aria-hidden="true"></i>${esc(removeText)}</button>`
    + `</div></details></div>`
    + `<div class="seen-row-more" id="seen-more-${key}"${open ? '' : ' hidden'}>${open ? moreHtml(film) : ''}</div></li>`;
}

// Behind the row: every viewing (day, stars, note, its own Remove), director and cast, the links.
function moreHtml(film) {
  const visits = film.viewings.map(viewing => `<li><span class="seen-visit-day">${esc(dayText(viewing.seen_on))}</span>${starsHtml(viewing.rating)}`
    + `${viewing.note ? `<span class="seen-visit-note">${esc(viewing.note)}</span>` : ''}`
    + `<button class="btn btn-sm btn-ghost seen-visit-remove" type="button" data-remove-viewing="${esc(String(viewing.id))}" aria-label="${esc(t('Remove the viewing of {day}', {day: dayText(viewing.seen_on)}))}">${esc(t('Remove'))}</button></li>`).join('');
  const credits = [
    film.director ? esc(t('Directed by {name}', {name: film.director})) : '',
    film.cast.length ? esc(t('With {names}', {names: film.cast.slice(0, 4).join(', ')})) : '',
  ].filter(Boolean).join(' · ');
  const links = [
    film.onWatchlist ? `<a class="film-link" href="/watchlist?film=${encodeURIComponent(film.key)}">${esc(t('Open details on the watchlist'))}</a>` : '',
    `<a class="film-link" href="${tmdbUrl(film)}" target="_blank" rel="noreferrer">${esc(t('Open on TMDB'))} ↗</a>`,
  ].filter(Boolean).join('');
  return `<p class="seen-visits-head">${esc(film.count === 1 ? t('Watched once') : t('Watched {count}×', {count: film.count}))}</p><ul class="seen-visits">${visits}</ul>`
    + (credits ? `<p class="seen-credits">${credits}</p>` : '')
    + `<p class="seen-links">${links}</p>`;
}

// The sort and group menus are radios; the filter menu holds toggle chips. Drawn once: a redraw while a
// menu is open would detach the clicked element and popovers.js would close the menu.
function drawMenus() {
  const radios = (name, options, current) => options.map(([value, label]) => `<label class="sort-option"><input type="radio" name="${name}" value="${esc(value)}"${value === current ? ' checked' : ''}><span class="sort-name">${esc(label)}</span></label>`).join('');
  $('seen-sort-menu').innerHTML = radios('seen-sort', SORTS, state.sort);
  $('seen-group-menu').innerHTML = radios('seen-group', GROUPS, state.group);
  const options = filterOptions(state.films);
  const chip = (kind, value, text, count) => `<button class="chip" type="button" data-filter="${kind}" data-value="${esc(String(value))}" aria-pressed="false">${esc(text)}<span class="option-count">${count}</span></button>`;
  const section = (title, chips) => (chips.length ? `<p class="menu-group">${esc(title)}</p><div class="seen-filter-chips">${chips.join('')}</div>` : '');
  $('seen-filter-menu').innerHTML = [
    section(t('Genre'), options.genres.map(([genre, n]) => chip('genres', genre, genreLabel(genre), n))),
    section(t('Released'), options.decades.map(([decade, n]) => chip('decades', decade, decadeText(decade), n))),
    section(t('Your stars'), options.stars.map(([step, n]) => chip('stars', step, starsAtLeast(step), n))),
    section(t('Watched in'), options.watched.map(([year, n]) => chip('watched', year, year === UNKNOWN ? t('Day unknown') : year, n))),
  ].join('') || `<p class="hint">${esc(t('Nothing to filter by yet.'))}</p>`;
}

function drawFilterState() {
  const filters = state.filters;
  document.querySelectorAll('#seen-filter-menu [data-filter]').forEach(button => {
    const {filter: kind, value} = button.dataset;
    const on = kind === 'stars' ? String(filters.stars) === value : filters[kind].map(String).includes(value);
    button.setAttribute('aria-pressed', String(on));
  });
  const count = activeCount(filters);
  $('seen-filter-count').textContent = count ? ` (${count})` : '';
  $('seen-filter-pop').toggleAttribute('data-active', count > 0);
  const chips = filterChips(filters);
  $('seen-active').hidden = !chips.length && !filters.q.trim();
  $('seen-chips').innerHTML = chips.map(({kind, value, text}) => `<span class="filter-chip"><span class="chip-open">${esc(text)}</span><button class="chip-remove" type="button" data-filter="${kind}" data-value="${esc(String(value))}" aria-label="${esc(t('Remove filter {name}', {name: text}))}"><i class="ti ti-x" aria-hidden="true"></i></button></span>`).join('');
  $('seen-sort-summary').textContent = SORTS.find(([value]) => value === state.sort)[1];
  $('seen-group-summary').textContent = GROUPS.find(([value]) => value === (state.jump ? 'month' : state.group))[1];
}

function drawSelection() {
  const count = state.selected.size;
  $('seen-select').setAttribute('aria-pressed', String(state.selecting));
  $('seen-selectbar').hidden = !state.selecting;
  page.classList.toggle('is-selecting', state.selecting);
  $('seen-selected').textContent = plural(count, {one: '{n} selected', other: '{n} selected'});
  const remove = $('seen-remove-many');
  remove.disabled = count === 0;
  remove.textContent = count ? t('Remove {count}', {count}) : t('Remove');
}

// ----- the toast (no Bootstrap JS on this page: the class "show" is enough) -----

let toastTimer = 0;
let toastUndo = null;
function toast(message, {error = false, undo = null} = {}) {
  const element = $('seen-toast');
  $('seen-toast-message').textContent = message;
  element.classList.toggle('toast-error', error);
  element.setAttribute('role', error ? 'alert' : 'status');
  toastUndo = undo;
  $('seen-toast-undo').hidden = !undo;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, error ? 6000 : undo ? 6000 : 2400);
}
function hideToast() {
  toastUndo = null;
  $('seen-toast').classList.remove('show');
}

// ----- changes -----

const filmOf = key => state.films.find(film => film.key === key);

// Removes viewings on the server, then from the page; Undo stores them again (with their day, stars, note).
async function removeViewings(viewings, message) {
  const done = [];
  try {
    for (const viewing of viewings) {
      await removeSeen(viewing.id);
      done.push(viewing);
    }
  } catch (error) {
    toast(error.message, {error: true});
  }
  if (!done.length) return;
  const gone = new Set(done.map(viewing => viewing.id));
  state.viewings = state.viewings.filter(viewing => !gone.has(viewing.id));
  rebuild();
  draw();
  if (done.length === viewings.length) toast(message, {undo: () => restore(done)});
}

async function restore(viewings) {
  try {
    for (const viewing of viewings) {
      const saved = await addSeen(viewing, {seen_on: viewing.seen_on, rating: viewing.rating, note: viewing.note, added_at: viewing.added_at, source: viewing.source});
      state.viewings.push({...viewing, id: saved.id});
    }
    toast(viewings.length === 1 ? t('The viewing is back.') : t('The viewings are back.'));
  } catch (error) {
    toast(error.message, {error: true});
  }
  rebuild();
  draw();
}

async function watchedAgain(film) {
  try {
    const saved = await addSeen(film, {seen_on: localToday()});
    const viewing = {id: saved.id, tmdb_id: film.tmdb_id, title: saved.title, year: saved.year, poster_path: saved.poster_path, runtime: saved.runtime, seen_on: saved.seen_on, rating: null, note: '', added_at: saved.added_at};
    state.viewings.push(viewing);
    rebuild();
    draw();
    toast(t('Logged {title} as watched today.', {title: film.title}), {undo: () => removeViewings([viewing], t('The viewing for today is gone.'))});
  } catch (error) {
    toast(error.message, {error: true});
  }
}

async function removeSelected() {
  const films = [...state.selected].map(filmOf).filter(Boolean);
  const viewings = films.flatMap(film => film.viewings);
  if (!films.length) return;
  const filmsText = plural(films.length, {one: '{n} film', other: '{n} films'});
  const question = viewings.length > films.length
    ? t('Remove {films} ({viewings}) from Seen?', {films: filmsText, viewings: plural(viewings.length, {one: '{n} viewing', other: '{n} viewings'})})
    : t('Remove {films} from Seen?', {films: filmsText});
  if (!confirm(question)) return;
  state.selected.clear();
  state.selecting = false;
  $('seen-select').focus();
  await removeViewings(viewings, t('Removed {films} from Seen.', {films: filmsText}));
}

// Focus stays near where it was after a redraw: the same row's control, else the search.
function refocus(key, selector) {
  const row = [...document.querySelectorAll('.seen-row')].find(item => item.dataset.key === key);
  (row?.querySelector(selector) || $('seen-search'))?.focus();
}

// ----- wiring -----

function wire() {
  let typing = 0;
  $('seen-search').addEventListener('input', event => {
    clearTimeout(typing);
    typing = setTimeout(() => { state.filters = {...state.filters, q: event.target.value}; draw(); }, 120);
  });
  $('seen-sort-menu').addEventListener('change', event => {
    state.sort = validSort(event.target.value);
    savePrefs();
    draw();
    $('seen-sort-pop').open = false;
    $('seen-sort-button').focus();
  });
  $('seen-group-menu').addEventListener('change', event => {
    state.group = validGroup(event.target.value);
    state.jump = null;
    savePrefs();
    draw();
    $('seen-group-pop').open = false;
    $('seen-group-button').focus();
  });
  $('seen-filter-menu').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    const {filter: kind, value} = button.dataset;
    state.filters = toggleFilter(state.filters, kind, kind === 'genres' || kind === 'watched' ? value : Number(value));
    draw();
  });
  $('seen-chips').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    const {filter: kind, value} = button.dataset;
    state.filters = toggleFilter(state.filters, kind, kind === 'genres' || kind === 'watched' ? value : Number(value));
    draw();
    ($('seen-chips').querySelector('.chip-remove') || $('seen-filter-button')).focus();
  });
  const clear = () => {
    state.filters = emptyFilters();
    $('seen-search').value = '';
    draw();
    $('seen-search').focus();
  };
  $('seen-clear').addEventListener('click', clear);
  $('seen-none-clear').addEventListener('click', clear);
  $('seen-select').addEventListener('click', () => {
    state.selecting = !state.selecting;
    state.selected.clear();
    draw();
  });
  $('seen-select-done').addEventListener('click', () => {
    state.selecting = false;
    state.selected.clear();
    draw();
    $('seen-select').focus();
  });
  $('seen-select-all').addEventListener('click', () => {
    document.querySelectorAll('#seen-list .seen-row').forEach(row => state.selected.add(row.dataset.key));
    draw();
  });
  $('seen-remove-many').addEventListener('click', removeSelected);
  $('seen-toast-undo').addEventListener('click', () => {
    const undo = toastUndo;
    hideToast();
    undo?.();
  });
  // Folding a group is remembered for this visit, so a redraw keeps it.
  $('seen-list').addEventListener('toggle', event => {
    const group = event.target.closest?.('.seen-group');
    if (!group || event.target !== group) return;
    if (group.open) state.closed.delete(group.dataset.group); else state.closed.add(group.dataset.group);
  }, true);
  $('seen-list').addEventListener('change', event => {
    const check = event.target.closest('[data-check]');
    if (!check) return;
    if (check.checked) state.selected.add(check.dataset.check); else state.selected.delete(check.dataset.check);
    check.closest('.seen-row').classList.toggle('is-selected', check.checked);
    drawSelection();
  });
  $('seen-list').addEventListener('click', async event => {
    const opener = event.target.closest('[data-open]');
    if (opener) {
      const key = opener.dataset.open;
      if (state.selecting) {  // in Select mode a tap on the row ticks it
        if (state.selected.has(key)) state.selected.delete(key); else state.selected.add(key);
        draw();
        refocus(key, '[data-open]');
        return;
      }
      if (state.expanded.has(key)) state.expanded.delete(key); else state.expanded.add(key);
      draw();
      refocus(key, '[data-open]');
      return;
    }
    const again = event.target.closest('[data-again]');
    if (again) {
      const film = filmOf(again.dataset.again);
      if (film) { await watchedAgain(film); refocus(film.key, '.seen-row-more-button'); }
      return;
    }
    const removeFilm = event.target.closest('[data-remove-film]');
    if (removeFilm) {
      const film = filmOf(removeFilm.dataset.removeFilm);
      if (film) await removeViewings(film.viewings, t('Removed {title} from Seen.', {title: film.title}));
      $('seen-search').focus();
      return;
    }
    const removeViewing = event.target.closest('[data-remove-viewing]');
    if (removeViewing) {
      const id = Number(removeViewing.dataset.removeViewing);
      const viewing = state.viewings.find(item => item.id === id);
      const key = removeViewing.closest('.seen-row')?.dataset.key;
      if (viewing) await removeViewings([viewing], t('Removed the viewing of {day}.', {day: dayText(viewing.seen_on)}));
      refocus(key, '.seen-visit-remove');
    }
  });
}

if (dataElement) init();
