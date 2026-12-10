// The Seen page: the archive of films seen, drawn here from #seen-data. One row per film (all its viewings
// behind the row), figures on top, sort and grouping (kept per device), filters as chips, remove with Undo
// and a Select mode for removing several. The logic is pure in seen-archive.js.
import {addSeen, removeSeen, stars, today as localToday} from './seen.js';
import {escapeHtml} from './ui.js';
import {local} from './profile-storage.js';
import {
  GROUPS, SORTS, UNKNOWN, activeCount, archiveFilms, dayText, emptyFilters, figures, filterChips, filterFilms,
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
  $('seen-shown').textContent = filtered ? `${shown.length} of ${all.length} film${all.length === 1 ? '' : 's'} match` : '';
  $('seen-none').hidden = shown.length > 0;
  const group = state.jump ? 'month' : state.group;
  $('seen-list').innerHTML = groupFilms(shown, group, state.sort, state.jump).map(item => groupHtml(item, group)).join('');
  drawSelection();
}

function drawFigures(numbers) {
  const year = (page.dataset.today || localToday()).slice(0, 4);
  const tiles = [
    ['Films', numbers.films, `${numbers.viewings} viewing${numbers.viewings === 1 ? '' : 's'}`],
    [`In ${year}`, numbers.thisYear, numbers.thisYear === 1 ? 'film' : 'films'],
    ['Hours', numbers.hours, 'where the runtime is known'],
    ...(numbers.stars === null ? [] : [['Your stars', numbers.stars, 'on average, out of 5']]),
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

const starsHtml = rating => (rating ? `<span class="seen-stars" aria-label="${esc(String(rating))} stars">${stars(rating)}</span>` : '');
const tmdbUrl = film => `https://www.themoviedb.org/movie/${encodeURIComponent(film.tmdb_id)}`;

function rowHtml(film) {
  const key = esc(film.key);
  const open = state.expanded.has(film.key) && !state.selecting;
  const checked = state.selected.has(film.key);
  const removeText = film.count > 1 ? `Remove all ${film.count} viewings` : 'Remove from Seen';
  return `<li class="seen-row${checked ? ' is-selected' : ''}" data-key="${key}">`
    + `<div class="seen-row-main">`
    + (state.selecting ? `<input class="seen-check" type="checkbox" data-check="${key}" aria-label="Select ${esc(film.title)}"${checked ? ' checked' : ''}>` : '')
    + `<button class="seen-row-open" type="button" data-open="${key}" aria-expanded="${open}" aria-controls="seen-more-${key}">`
    + posterHtml(film)
    + `<span class="seen-row-text"><span class="seen-row-title">${esc(film.title)}</span>`
    + `<span class="seen-row-sub">${esc(subline(film))}</span>`
    + `<span class="seen-row-meta">${starsHtml(film.rating)}<span class="seen-row-day">${esc(watchedText(film))}</span></span></span></button>`
    + `<details class="card-menu seen-row-menu"><summary class="btn btn-ghost btn-icon seen-row-more-button" aria-label="Actions for ${esc(film.title)}"><i class="ti ti-dots" aria-hidden="true"></i></summary>`
    + `<div class="menu filter-menu seen-row-actions">`
    + `<button class="menu-item" type="button" data-again="${key}"><i class="ti ti-repeat" aria-hidden="true"></i>Watched again today</button>`
    + (film.onWatchlist ? `<a class="menu-item" href="/watchlist?film=${encodeURIComponent(film.key)}"><i class="ti ti-info-circle" aria-hidden="true"></i>Open details</a>` : '')
    + `<a class="menu-item" href="${tmdbUrl(film)}" target="_blank" rel="noreferrer"><i class="ti ti-external-link" aria-hidden="true"></i>Open on TMDB</a>`
    + `<button class="menu-item" type="button" data-remove-film="${key}"><i class="ti ti-trash" aria-hidden="true"></i>${removeText}</button>`
    + `</div></details></div>`
    + `<div class="seen-row-more" id="seen-more-${key}"${open ? '' : ' hidden'}>${open ? moreHtml(film) : ''}</div></li>`;
}

// Behind the row: every viewing (day, stars, note, its own Remove), director and cast, the links.
function moreHtml(film) {
  const visits = film.viewings.map(viewing => `<li><span class="seen-visit-day">${esc(dayText(viewing.seen_on))}</span>${starsHtml(viewing.rating)}`
    + `${viewing.note ? `<span class="seen-visit-note">${esc(viewing.note)}</span>` : ''}`
    + `<button class="btn btn-sm btn-ghost seen-visit-remove" type="button" data-remove-viewing="${esc(String(viewing.id))}" aria-label="Remove the viewing of ${esc(dayText(viewing.seen_on))}">Remove</button></li>`).join('');
  const credits = [
    film.director ? `Directed by ${esc(film.director)}` : '',
    film.cast.length ? `With ${esc(film.cast.slice(0, 4).join(', '))}` : '',
  ].filter(Boolean).join(' · ');
  const links = [
    film.onWatchlist ? `<a class="film-link" href="/watchlist?film=${encodeURIComponent(film.key)}">Open details on the watchlist</a>` : '',
    `<a class="film-link" href="${tmdbUrl(film)}" target="_blank" rel="noreferrer">Open on TMDB ↗</a>`,
  ].filter(Boolean).join('');
  return `<p class="seen-visits-head">${film.count === 1 ? 'Watched once' : `Watched ${film.count}×`}</p><ul class="seen-visits">${visits}</ul>`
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
  const section = (title, chips) => (chips.length ? `<p class="menu-group">${title}</p><div class="seen-filter-chips">${chips.join('')}</div>` : '');
  $('seen-filter-menu').innerHTML = [
    section('Genre', options.genres.map(([genre, n]) => chip('genres', genre, genre, n))),
    section('Released', options.decades.map(([decade, n]) => chip('decades', decade, `${decade}s`, n))),
    section('Your stars', options.stars.map(([step, n]) => chip('stars', step, starsAtLeast(step), n))),
    section('Watched in', options.watched.map(([year, n]) => chip('watched', year, year === UNKNOWN ? 'Day unknown' : year, n))),
  ].join('') || '<p class="hint">Nothing to filter by yet.</p>';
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
  $('seen-chips').innerHTML = chips.map(({kind, value, text}) => `<span class="filter-chip"><span class="chip-open">${esc(text)}</span><button class="chip-remove" type="button" data-filter="${kind}" data-value="${esc(String(value))}" aria-label="Remove filter ${esc(text)}"><i class="ti ti-x" aria-hidden="true"></i></button></span>`).join('');
  $('seen-sort-summary').textContent = SORTS.find(([value]) => value === state.sort)[1];
  $('seen-group-summary').textContent = GROUPS.find(([value]) => value === (state.jump ? 'month' : state.group))[1];
}

function drawSelection() {
  const count = state.selected.size;
  $('seen-select').setAttribute('aria-pressed', String(state.selecting));
  $('seen-selectbar').hidden = !state.selecting;
  page.classList.toggle('is-selecting', state.selecting);
  $('seen-selected').textContent = `${count} selected`;
  const remove = $('seen-remove-many');
  remove.disabled = count === 0;
  remove.textContent = count ? `Remove ${count}` : 'Remove';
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
      const saved = await addSeen(viewing, {seen_on: viewing.seen_on, rating: viewing.rating, note: viewing.note, added_at: viewing.added_at});
      state.viewings.push({...viewing, id: saved.id});
    }
    toast(viewings.length === 1 ? 'The viewing is back.' : 'The viewings are back.');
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
    toast(`Logged ${film.title} as watched today.`, {undo: () => removeViewings([viewing], 'The viewing for today is gone.')});
  } catch (error) {
    toast(error.message, {error: true});
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function removeSelected() {
  const films = [...state.selected].map(filmOf).filter(Boolean);
  const viewings = films.flatMap(film => film.viewings);
  if (!films.length) return;
  const more = viewings.length > films.length ? ` (${plural(viewings.length, 'viewing')})` : '';
  if (!confirm(`Remove ${plural(films.length, 'film')}${more} from Seen?`)) return;
  state.selected.clear();
  await removeViewings(viewings, `Removed ${plural(films.length, 'film')} from Seen.`);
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
  });
  $('seen-group-menu').addEventListener('change', event => {
    state.group = validGroup(event.target.value);
    state.jump = null;
    savePrefs();
    draw();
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
      if (film) await removeViewings(film.viewings, `Removed ${film.title} from Seen.`);
      $('seen-search').focus();
      return;
    }
    const removeViewing = event.target.closest('[data-remove-viewing]');
    if (removeViewing) {
      const id = Number(removeViewing.dataset.removeViewing);
      const viewing = state.viewings.find(item => item.id === id);
      const key = removeViewing.closest('.seen-row')?.dataset.key;
      if (viewing) await removeViewings([viewing], `Removed the viewing of ${dayText(viewing.seen_on)}.`);
      refocus(key, '.seen-visit-remove');
    }
  });
}

if (dataElement) init();
