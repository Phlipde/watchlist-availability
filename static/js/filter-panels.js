// The panels of the filter bar for genre, runtime, year and rating (split out of filterbar.js).
// Hidden inputs hold the values (FILTER_CONTROLS); these panels show and set them. Counts use facetCounts.
import {genreLabel, t} from './i18n.js';
import {escapeHtml} from './ui.js';
import {DECADES, RUNTIME_PRESETS, RUNTIME_SPAN, cleanRange, decadesOf, ratingSummary, runtimePresetsOf} from './filters.js';
import {facetCounts} from './filtering.js';
import {runtimeText} from './endtime.js';

const YEAR_MIN = 1920;
const RUNTIME_CEILING = 600;
const RATING_SOURCES = ['lb', 'tmdb'];
const range = (min, max) => `${min}-${max}`;

export function createFilterPanels({state, onChange}) {
  const $ = id => document.getElementById(id);
  const YEAR_MAX = new Date().getFullYear() + 1;
  $('year-min').max = $('year-max').max = String(YEAR_MAX);
  $('year-max').value = String(YEAR_MAX);
  ['year-from-field', 'year-to-field'].forEach(id => { $(id).min = String(YEAR_MIN); $(id).max = String(YEAR_MAX); });
  // Presets and decades are drawn from filters.js, the one list the counts use too.
  const chip = (attr, key, label) => `<button class="chip" type="button" data-${attr}="${key}" aria-pressed="false">${escapeHtml(label)} <span class="option-count" data-${attr}-count="${key}"></span></button>`;
  $('runtime-presets').innerHTML = RUNTIME_PRESETS.map(([min, max, label]) => chip('runtime', range(min, max), label)).join('');
  $('decade-chips').innerHTML = DECADES.map(([from, to, label]) => chip('decade', range(from, to), label)).join('');

  // ---- runtime: #runtime-min and #runtime-filter (the maximum, ?max=) ----------------------------------------
  // `short`: the button's summary says "≤ 2h" where the panel says "Up to 2h".
  const rangeText = (min, max, short = false) => (min && max ? t('{min}–{max} min', {min, max}) : max ? (short ? `≤ ${runtimeText(max)}` : t('Up to {time}', {time: runtimeText(max)})) : min ? t('{min} min and longer', {min}) : '');
  function setRuntime(min, max, notify = true) {
    const [low, high] = cleanRange(min, max, 1, RUNTIME_CEILING);
    $('runtime-min').value = String(low);
    $('runtime-min').dataset.text = low ? t('{min} min', {min: low}) : '';
    $('runtime-filter').value = String(high);
    $('runtime-filter').dataset.text = high ? t('Up to {time}', {time: runtimeText(high)}) : t('Any length');
    if (notify) onChange();
  }
  $('runtime-presets').addEventListener('click', event => {
    const button = event.target.closest('[data-runtime]');
    if (!button) return;
    const [min, max] = button.dataset.runtime.split('-').map(Number);
    if (button.getAttribute('aria-pressed') === 'true') setRuntime(0, 0); else setRuntime(min, max);
  });
  // Typed values apply when the field is left or Enter is pressed, so typing "1" on the way to "120" does not filter.
  ['runtime-low-field', 'runtime-high-field'].forEach(id => $(id).addEventListener('change', () => setRuntime($('runtime-low-field').value, $('runtime-high-field').value)));
  ['runtime-low', 'runtime-high'].forEach(id => $(id).addEventListener('input', () => {
    let low = Number($('runtime-low').value);
    let high = Number($('runtime-high').value);
    if (low > high) { if (id === 'runtime-low') high = low; else low = high; }
    setRuntime(low, high < RUNTIME_SPAN ? high : 0);
  }));
  $('runtime-reset').addEventListener('click', () => setRuntime(0, 0));

  // ---- year: #year-from and #year-to -------------------------------------------------------------------------
  function setYears(from, to, notify = true) {
    const [low, high] = cleanRange(from, to, YEAR_MIN, YEAR_MAX);
    $('year-from').value = low ? String(low) : '';
    $('year-to').value = high ? String(high) : '';
    if (notify) onChange();
  }
  ['year-min', 'year-max'].forEach(id => $(id).addEventListener('input', () => {
    // The handles cannot cross: the one being moved pushes the other.
    let low = Number($('year-min').value);
    let high = Number($('year-max').value);
    if (low > high) { if (id === 'year-min') high = low; else low = high; }
    setYears(low > YEAR_MIN ? low : '', high < YEAR_MAX ? high : '');
  }));
  ['year-from-field', 'year-to-field'].forEach(id => $(id).addEventListener('change', () => setYears($('year-from-field').value, $('year-to-field').value)));
  $('decade-chips').addEventListener('click', event => {
    const button = event.target.closest('[data-decade]');
    if (!button) return;
    const [from, to] = button.dataset.decade.split('-').map(Number);
    if (button.getAttribute('aria-pressed') === 'true') setYears('', ''); else setYears(from, to);
  });
  $('year-reset').addEventListener('click', () => setYears('', ''));

  // ---- rating: two independent minimums (a film must pass each one set), votes and "only rated" ---------------
  function setRating(source, value, notify = true) {
    const input = $(`${source}-filter`);
    input.value = value;
    input.dataset.text = value ? `${value}+` : '';
    if (notify) onChange();
  }
  function setVotes(value, notify = true) {
    $('min-votes').value = value;
    if (notify) onChange();
  }
  $('rating-pop').addEventListener('click', event => {
    const button = event.target.closest('.chip');
    if (!button) return;
    if (button.dataset.votes !== undefined) { setVotes(button.dataset.votes); return; }
    const [source, value] = button.dataset.rating.split(':');
    setRating(source, button.getAttribute('aria-pressed') === 'true' ? '' : value);
  });
  RATING_SOURCES.forEach(source => $(`${source}-reset`).addEventListener('click', () => setRating(source, '')));
  $('only-rated').addEventListener('change', () => onChange());
  // Letterboxd ratings arrive with the first scan after an update; until then only TMDB is offered.
  function setRatingAvailability(rated) {
    $('rating-lb').hidden = !rated;
    if (!rated && $('lb-filter').value) setRating('lb', '', false);
  }

  // ---- genres: include ("Any of" / "All of" them) or exclude with "No" ----------------------------------------
  function buildGenres(genres) {
    $('genre-list').innerHTML = genres.map(genre => {
      const name = escapeHtml(genre);
      const excluded = state.genres.exclude.has(genre);
      return `<div class="genre-option${excluded ? ' is-excluded' : ''}" data-genre-row="${name}"><label><input type="checkbox" value="${name}"${state.genres.include.has(genre) ? ' checked' : ''}> <span>${escapeHtml(genreLabel(genre))}</span> <span class="option-count" data-genre-count="${name}"></span></label><button class="genre-exclude" type="button" data-genre="${name}" aria-pressed="${excluded}" aria-label="${escapeHtml(t('Exclude {genre}', {genre: genreLabel(genre)}))}">${escapeHtml(t('No'))}</button></div>`;
    }).join('') || `<p class="hint">${escapeHtml(t('Genres appear after the scan.'))}</p>`;
    filterGenres();
    syncGenres();
  }
  function filterGenres() {
    const query = $('genre-search').value.trim().toLowerCase();
    document.querySelectorAll('#genre-list .genre-option').forEach(row => { row.hidden = Boolean(query) && !`${row.dataset.genreRow} ${genreLabel(row.dataset.genreRow)}`.toLowerCase().includes(query); });
  }
  $('genre-search').addEventListener('input', filterGenres);
  // The summary, the chosen genres as chips on top and "Any of / All of" (only worth offering with two or more).
  function syncGenres() {
    const included = [...state.genres.include];
    const excluded = [...state.genres.exclude];
    const mode = $('genre-mode').value === 'all' ? 'all' : 'any';
    $('genre-summary').textContent = [included.length ? included.length === 1 ? genreLabel(included[0]) : mode === 'all' ? t('{n} (all)', {n: included.length}) : String(included.length) : '', excluded.length ? t('no {what}', {what: excluded.length === 1 ? genreLabel(excluded[0]) : excluded.length}) : ''].filter(Boolean).join(', ');
    $('genre-chosen').innerHTML = [...included.map(name => [name, genreLabel(name)]), ...excluded.map(name => [name, t('No {genre}', {genre: genreLabel(name)})])]
      .map(([name, text]) => `<button class="chip" type="button" aria-pressed="true" data-genre-clear="${escapeHtml(name)}" aria-label="${escapeHtml(t('Remove {name}', {name: text}))}">${escapeHtml(text)} <i class="ti ti-x" aria-hidden="true"></i></button>`).join('');
    $('genre-chosen').hidden = !included.length && !excluded.length;
    $('genre-match').hidden = included.length < 2;
    document.querySelectorAll('#genre-match input').forEach(radio => { radio.checked = radio.value === mode; });
    $('genre-reset').hidden = !included.length && !excluded.length;
  }
  function setGenre(genre, mode) {
    state.genres.include.delete(genre);
    state.genres.exclude.delete(genre);
    if (mode) state.genres[mode].add(genre);
    const row = [...document.querySelectorAll('#genre-list .genre-option')].find(item => item.querySelector('input').value === genre);
    if (row) {
      row.querySelector('input').checked = mode === 'include';
      row.classList.toggle('is-excluded', mode === 'exclude');
      row.querySelector('.genre-exclude').setAttribute('aria-pressed', String(mode === 'exclude'));
    }
    syncGenres();
    onChange();
  }
  function setGenreMode(mode, notify = true) {
    $('genre-mode').value = mode === 'all' ? 'all' : 'any';
    syncGenres();
    if (notify) onChange();
  }
  $('genre-match').addEventListener('change', event => setGenreMode(event.target.value));
  $('genre-chosen').addEventListener('click', event => {
    const button = event.target.closest('[data-genre-clear]');
    if (button) setGenre(button.dataset.genreClear, null);
  });
  $('genre-reset').addEventListener('click', () => {
    state.genres = {include: new Set(), exclude: new Set()};
    buildGenres([...document.querySelectorAll('#genre-list input')].map(input => input.value));
    setGenreMode('any');
  });
  $('genre-list').addEventListener('click', event => {
    const exclude = event.target.closest('.genre-exclude');
    if (exclude) { setGenre(exclude.dataset.genre, state.genres.exclude.has(exclude.dataset.genre) ? null : 'exclude'); return; }
    // Alt-click on a genre excludes it, as a shortcut for the "No" button.
    const label = event.target.closest('label');
    if (label && event.altKey) {
      event.preventDefault();
      const genre = label.querySelector('input').value;
      setGenre(genre, state.genres.exclude.has(genre) ? null : 'exclude');
    }
  });
  $('genre-list').addEventListener('change', event => {
    if (event.target.type === 'checkbox') setGenre(event.target.value, event.target.checked ? 'include' : null);
  });

  // ---- what the panels show, after every change, link and reset ---------------------------------------------
  const pressed = (selector, on) => document.querySelectorAll(selector).forEach(item => item.setAttribute('aria-pressed', String(on(item))));
  function sync() {
    const min = Number($('runtime-min').value) || 0;
    const max = Number($('runtime-filter').value) || 0;
    pressed('#runtime-presets [data-runtime]', item => item.dataset.runtime === range(min, max));
    $('runtime-low-field').value = min || '';
    $('runtime-high-field').value = max || '';
    $('runtime-low').value = String(Math.min(min, RUNTIME_SPAN));
    $('runtime-high').value = String(max ? Math.min(max, RUNTIME_SPAN) : RUNTIME_SPAN);
    $('runtime-summary').textContent = rangeText(min, max, true);
    $('runtime-reset').hidden = !min && !max;
    const from = Number($('year-from').value) || 0;
    const to = Number($('year-to').value) || 0;
    pressed('#decade-chips [data-decade]', item => item.dataset.decade === range(from, to));
    $('year-from-field').value = from || '';
    $('year-to-field').value = to || '';
    $('year-min').value = String(from || YEAR_MIN);
    $('year-max').value = String(to || YEAR_MAX);
    $('year-text').textContent = from || to ? t('{from} – {to}', {from: from || t('Any'), to: to || t('now')}) : t('Any year');
    $('year-summary').textContent = from || to ? `${from || ''}–${to || ''}` : '';
    $('year-reset').hidden = !(from || to);
    RATING_SOURCES.forEach(source => {
      const value = $(`${source}-filter`).value;
      pressed(`#rating-chips-${source} [data-rating]`, item => item.dataset.rating === `${source}:${value}`);
      $(`${source}-reset`).hidden = !value;
    });
    $('tmdb-note').hidden = !Number($('tmdb-filter').value);
    const votes = $('min-votes').value;
    const votesChip = document.querySelector(`#votes-chips [data-votes="${votes}"]`);
    $('min-votes').dataset.text = votes === '0' ? '' : votesChip ? votesChip.textContent.trim() : `${votes}+`;
    pressed('#votes-chips .chip', item => item.dataset.votes === votes);
    $('rating-summary').textContent = ratingSummary($('lb-filter').value, $('tmdb-filter').value, votes === '0' ? '' : $('min-votes').dataset.text);
  }
  // "What would I get if I picked this?": each panel's counts leave its own filter out.
  function updateCounts(films, filters, context) {
    const show = (counts, attr) => document.querySelectorAll(`[data-${attr}-count]`).forEach(element => {
      const count = counts.get(element.dataset[`${attr}Count`]) || 0;
      element.textContent = count;
      element.closest('.chip, .genre-option')?.classList.toggle('is-empty', count === 0);
    });
    show(facetCounts(films, filters, context, (f, c) => [{...f, genres: {include: [], exclude: []}}, c], film => film.genres || []), 'genre');
    show(facetCounts(films, filters, context, (f, c) => [{...f, maxRuntime: 0, minRuntime: 0}, c], film => runtimePresetsOf(Number(film.runtime) || 0)), 'runtime');
    show(facetCounts(films, filters, context, (f, c) => [{...f, yearFrom: 0, yearTo: 9999}, c], film => decadesOf(Number(film.year) || 0)), 'decade');
    // Each source's chips count with the other source's minimum applied, and without its own.
    RATING_SOURCES.forEach(source => {
      const keys = [...document.querySelectorAll(`#rating-chips-${source} [data-rating]`)].map(item => item.dataset.rating);
      const own = source === 'lb' ? {minLetterboxd: 0} : {minRating: 0};
      const counts = facetCounts(films, filters, context, (f, c) => [{...f, ...own}, c], film => keys
        .filter(key => Number(source === 'lb' ? film.letterboxd_rating : film.rating) >= Number(key.split(':')[1])));
      document.querySelectorAll(`[data-rating-count^="${source}:"]`).forEach(element => { element.textContent = counts.get(element.dataset.ratingCount) || 0; });
    });
    sync();
  }
  function reset() {
    setRuntime(0, 0, false);
    setRating('lb', '', false);
    setRating('tmdb', '', false);
    setVotes('0', false);
    setGenreMode('any', false);
    $('genre-search').value = '';
  }
  return {setRuntime, setYears, setRating, setGenre, setGenreMode, buildGenres, syncGenres, setRatingAvailability, sync, updateCounts, reset};
}
