// Every filter control and the label of its chip, in the order of the chips.
// Genres and services are not single controls; the filter bar makes their chips (filterbar.js).
export const FILTER_CONTROLS = [
  ['film-search', 'Search'], ['cost-filter', 'Cost'], ['runtime-min', 'Runtime from'], ['runtime-filter', 'Runtime'], ['lb-filter', 'Letterboxd'], ['tmdb-filter', 'TMDB'],
  ['only-rated', 'Only rated films'],
  ['year-from', 'From'], ['year-to', 'To'], ['min-votes', 'TMDB votes'], ['max-votes', 'TMDB votes up to'], ['keyword-filter', 'Keyword'],
  ['media-filter', 'Trailer'], ['change-filter', 'Changes'], ['provider-count-filter', 'Services'],
  ['age-filter', 'Age rating'],
  ['language-filter', 'Language'], ['origin-filter', 'Country'], ['show-unavailable', 'Also not available'], ['show-hidden', 'Set aside shown'], ['show-seen', 'Seen shown'],
  ['favorite-status-filter', 'Favorite status'], ['where-filter', 'Where'],
];

// The filters with one control cleared, for "Without X: n" in an empty list.
// Controls that only add films (show-unavailable, show-hidden, show-seen) have no entry.
export const WITHOUT = {
  'film-search': {query: ''}, 'cost-filter': {availability: 'available', kind: 'all'}, 'runtime-filter': {maxRuntime: 0}, 'runtime-min': {minRuntime: 0},
  'lb-filter': {minLetterboxd: 0}, 'tmdb-filter': {minRating: 0}, 'only-rated': {onlyRated: false}, 'year-from': {yearFrom: 0}, 'year-to': {yearTo: 9999},
  'min-votes': {minVotes: 0}, 'max-votes': {maxVotes: 0}, 'keyword-filter': {keyword: 'all'}, 'media-filter': {media: 'all'}, 'change-filter': {change: 'all'},
  'provider-count-filter': {minimumProviders: 0, exclusive: false}, 'age-filter': {age: 'all'}, 'language-filter': {language: 'all'},
  'origin-filter': {origin: 'all'}, 'favorite-status-filter': {favoriteStatus: 'all'}, 'where-filter': {where: 'all'},
};

// A control is set when it differs from its default (data-default), first option, empty value or "unchecked".
export function isFilterSet(input) {
  if (input.type === 'checkbox') return Boolean(input.checked);
  if (input.dataset?.default !== undefined) return input.value !== input.dataset.default;
  if (input.options) return input.value !== input.options[0]?.value;
  return Boolean(input.value);
}

export function clearFilter(input) {
  if (input.type === 'checkbox') input.checked = false;
  else if (input.dataset?.default !== undefined) input.value = input.dataset.default;
  else input.value = input.options ? input.options[0].value : '';
  if (input.dataset) delete input.dataset.pending;
}

// The chips for the set filters: [{id, label, text}].
export function activeFilters(doc) {
  return FILTER_CONTROLS.map(([id, label]) => [doc.getElementById(id), id, label])
    .filter(([input]) => input && isFilterSet(input))
    .map(([input, id, label]) => ({
      id,
      label,
      // Hidden inputs behind a custom control carry their readable value in data-text.
      text: input.type === 'checkbox' ? '' : input.dataset?.text || (input.options ? input.options[input.selectedIndex]?.text ?? input.value : input.value),
    }));
}

export function resetFilters(doc) {
  FILTER_CONTROLS.forEach(([id]) => { const input = doc.getElementById(id); if (input) clearFilter(input); });
}

// Cost (the segmented control) as the sections and offer type filtering.js knows.
// Keyword suggestions for the type-ahead: keywords on at least `min` films, those starting with the typed text
// first, then by number of films. [{word, count}], at most `limit`.
export function keywordSuggestions(films, query, {min = 3, limit = 8} = {}) {
  const counts = new Map();
  films.forEach(film => new Set(film.keywords || []).forEach(word => counts.set(word, (counts.get(word) || 0) + 1)));
  const text = String(query || '').trim().toLowerCase();
  const rank = word => (word.toLowerCase().startsWith(text) ? 0 : 1);
  return [...counts].filter(([word, count]) => count >= min && word.toLowerCase().includes(text))
    .map(([word, count]) => ({word, count}))
    .sort((a, b) => rank(a.word) - rank(b.word) || b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, limit);
}

// A runtime as people say it: 95 → "95 min", 120 → "2 h", 225 → "3 h 45".
export function durationText(minutes) {
  const total = Math.round(Number(minutes));
  if (!Number.isFinite(total) || total <= 0) return '';
  if (total < 120) return `${total} min`;
  const rest = total % 60;
  return `${Math.floor(total / 60)} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`;
}

export const COST = {all: ['available', 'all'], free: ['Free', 'all'], subscription: ['Paid', 'flatrate'], rent: ['Paid', 'rent']};

// Runtime presets in minutes ([min, max], 0 = open); a film on a boundary (exactly 120) counts for both.
export const RUNTIME_PRESETS = [[0, 90, 'Up to 90 min'], [90, 120, '90–120 min'], [120, 150, '120–150 min'], [150, 0, '150 min and longer']];
export const RUNTIME_SPAN = 240;  // the slider's end; a typed value can go past it
// The presets a film of `minutes` falls in, as "min-max" keys (for facetCounts).
export const runtimePresetsOf = minutes => (minutes > 0
  ? RUNTIME_PRESETS.filter(([min, max]) => minutes >= min && (!max || minutes <= max)).map(([min, max]) => `${min}-${max}`) : []);

// Decades as [from, to, label] (0 = open); the last one runs to now.
export const DECADES = [[0, 1979, 'Before 1980'], [1980, 1989, '1980s'], [1990, 1999, '1990s'], [2000, 2009, '2000s'], [2010, 2019, '2010s'], [2020, 0, '2020s']];
export const decadesOf = year => (year > 0 ? DECADES.filter(([from, to]) => year >= from && (!to || year <= to)).map(([from, to]) => `${from}-${to}`) : []);

// Two typed bounds made sane: whole numbers inside [floor, ceiling], low <= high; 0 (or empty) stays "open".
export function cleanRange(low, high, floor, ceiling) {
  const fit = value => (Number(value) > 0 ? Math.min(ceiling, Math.max(floor, Math.round(Number(value)))) : 0);
  const [a, b] = [fit(low), fit(high)];
  return a && b && a > b ? [b, a] : [a, b];
}

// ?lb=3.5&tmdb=7; the old ?rating=lb:3.8 (one source) becomes the matching new value.
export function ratingFromParams(params) {
  const number = text => (/^\d+(\.\d+)?$/.test(text || '') ? text : '');
  let lb = number(params.get('lb'));
  let tmdb = number(params.get('tmdb'));
  const old = (params.get('rating') || '').match(/^(lb|tmdb):(\d+(?:\.\d+)?)$/);
  if (old && old[1] === 'lb' && !lb) lb = old[2];
  if (old && old[1] === 'tmdb' && !tmdb) tmdb = old[2];
  return {lb, tmdb};
}

// The trigger's text: "LB 3.5+", "TMDB 7+", "LB 3.5+ · TMDB 7+", with "· 10k+ votes" when set.
export function ratingSummary(lb, tmdb, votesText = '') {
  return [lb ? `LB ${lb}+` : '', tmdb ? `TMDB ${tmdb}+` : '', votesText ? `${votesText} votes` : ''].filter(Boolean).join(' · ');
}

// Reads the filter controls into a plain object for filtering.js; genres come from the filter bar.
export function readFilters(doc, favoritesOnly, genres = {include: [], exclude: []}) {
  const value = id => doc.getElementById(id)?.value ?? '';
  // "Year from 2020, to 2000" means the same range as the other way round.
  const years = [Number(value('year-from')) || 0, Number(value('year-to')) || 9999].sort((a, b) => a - b);
  const [availability, kind] = COST[value('cost-filter')] || COST.all;
  const showUnavailable = Boolean(doc.getElementById('show-unavailable')?.checked);
  return {
    query: value('film-search').toLowerCase().trim(),
    // Films that are nowhere to stream only show on request, and only without a cost filter.
    availability: availability === 'available' && showUnavailable ? 'all' : availability,
    exclusive: value('provider-count-filter') === 'only1',
    showHidden: Boolean(doc.getElementById('show-hidden')?.checked),
    showSeen: Boolean(doc.getElementById('show-seen')?.checked),
    kind,
    minRating: Number(value('tmdb-filter')) || 0,
    minVotes: Number(value('min-votes')) || 0,
    maxVotes: Number(value('max-votes')) || 0,
    // "Any of" or "All of" the included genres (#genre-mode).
    genres: {...genres, mode: value('genre-mode') === 'all' ? 'all' : 'any'},
    onlyRated: Boolean(doc.getElementById('only-rated')?.checked),
    keyword: value('keyword-filter') || 'all',
    age: doc.getElementById('age-filter')?.value ?? 'all',
    language: doc.getElementById('language-filter')?.value ?? 'all',
    origin: doc.getElementById('origin-filter')?.value ?? 'all',
    minLetterboxd: Number(value('lb-filter')) || 0,
    maxRuntime: Number(value('runtime-filter')) || 0,
    minRuntime: Number(value('runtime-min')) || 0,
    mode: value('match-mode') || 'any',
    yearFrom: years[0],
    yearTo: years[1],
    where: value('where-filter') || 'all',
    media: value('media-filter') || 'all',
    change: value('change-filter') || 'all',
    minimumProviders: Number(value('provider-count-filter')) || 0,
    favoriteStatus: value('favorite-status-filter') || 'all',
    sort: value('sort-order'),
    favoritesOnly,
  };
}
