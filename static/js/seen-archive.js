// The Seen archive (/seen), pure: one entry per film from the viewings, the figures on top, sort, filters,
// groups and the texts of a row. seen-page.js draws it; node tests it (tests/js/seen-archive.test.mjs).
import {genreLabel, lang, locale, plural, t} from './i18n.js';
import {fold} from './search-match.js';

export const SORTS = [
  ['latest', t('Latest watched')],
  ['oldest', t('Oldest watched')],
  ['title', t('Title A–Z')],
  ['title-desc', t('Title Z–A')],
  ['release-new', t('Release year, newest')],
  ['release-old', t('Release year, oldest')],
  ['stars', t('Your stars')],
  ['runtime', t('Runtime, longest')],
];
export const GROUPS = [['month', t('Month')], ['year', t('Year')], ['none', t('None')]];
export const STAR_STEPS = [5, 4, 3, 2, 1];
export const UNKNOWN = 'unknown';  // the group and the "watched in" value of viewings without a day

export const emptyFilters = () => ({q: '', genres: [], decades: [], stars: 0, watched: []});

const byNewest = (a, b) => (b.seen_on || '').localeCompare(a.seen_on || '') || (b.added_at || 0) - (a.added_at || 0) || b.id - a.id;

// payload: {viewings: [store.list_seen rows], films: {tmdb id: {genres, director, cast, runtime, release_year,
// on_watchlist}}} -> one entry per film, its viewings newest first.
export function archiveFilms(payload) {
  const byFilm = new Map();
  for (const viewing of payload?.viewings || []) {
    const key = String(viewing.tmdb_id);
    if (!byFilm.has(key)) byFilm.set(key, []);
    byFilm.get(key).push(viewing);
  }
  return [...byFilm].map(([key, viewings]) => filmEntry(key, viewings.sort(byNewest), payload.films?.[key] || {}));
}

function filmEntry(key, viewings, details) {
  const newest = viewings[0];
  const dated = viewings.filter(viewing => viewing.seen_on);
  return {
    key,
    tmdb_id: newest.tmdb_id,
    title: newest.title,
    year: newest.year || details.release_year || null,
    poster_path: viewings.find(viewing => viewing.poster_path)?.poster_path || null,
    runtime: viewings.find(viewing => viewing.runtime)?.runtime || details.runtime || null,
    genres: details.genres || [],
    director: details.director || '',
    cast: details.cast || [],
    onWatchlist: Boolean(details.on_watchlist),
    viewings,
    count: viewings.length,
    last: dated[0]?.seen_on || null,  // the newest known day
    first: dated.at(-1)?.seen_on || null,
    rating: viewings.find(viewing => viewing.rating)?.rating || null,  // the newest stars given
  };
}

// The figures on top, from every viewing: films, films seen this year, hours (a rewatch counts again) and the
// average of the stars given (null without any).
export function figures(films, today) {
  const year = today.slice(0, 4);
  const viewings = films.flatMap(film => film.viewings.map(viewing => ({...viewing, runtime: film.runtime})));
  const rated = viewings.filter(viewing => viewing.rating).map(viewing => viewing.rating);
  return {
    films: films.length,
    viewings: viewings.length,
    thisYear: films.filter(film => film.viewings.some(viewing => viewing.seen_on?.startsWith(year))).length,
    hours: Math.round(viewings.reduce((sum, viewing) => sum + (viewing.runtime || 0), 0) / 60),
    stars: rated.length ? Math.round(rated.reduce((a, b) => a + b, 0) / rated.length * 10) / 10 : null,
  };
}

export const decadeOf = year => (year ? Math.floor(year / 10) * 10 : null);
const yearsWatched = film => new Set(film.viewings.map(viewing => viewing.seen_on?.slice(0, 4) || UNKNOWN));

// The search finds the title, the director and the cast; case and accents do not count.
export function matchesQuery(film, query) {
  const words = fold(query);
  if (!words) return true;
  return [film.title, film.director, ...film.cast].some(text => fold(text).includes(words));
}

export function filterFilms(films, filters) {
  return films.filter(film => matchesQuery(film, filters.q)
    && (!filters.genres.length || filters.genres.some(genre => film.genres.includes(genre)))
    && (!filters.decades.length || filters.decades.includes(decadeOf(film.year)))
    && (!filters.stars || (film.rating || 0) >= filters.stars)
    && (!filters.watched.length || filters.watched.some(year => yearsWatched(film).has(String(year)))));
}

// The choices of the filter menu with the number of films each would show (from all films, so they stay put).
export function filterOptions(films) {
  const count = (values) => {
    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
    return counts;
  };
  const genres = count(films.flatMap(film => film.genres));
  const decades = count(films.map(film => decadeOf(film.year)).filter(Boolean));
  const watched = count(films.flatMap(film => [...yearsWatched(film)]));
  return {
    genres: [...genres].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    decades: [...decades].sort((a, b) => b[0] - a[0]),
    stars: STAR_STEPS.map(step => [step, films.filter(film => (film.rating || 0) >= step).length]).filter(([, n]) => n),
    watched: [...watched].sort((a, b) => (a[0] === UNKNOWN) - (b[0] === UNKNOWN) || b[0].localeCompare(a[0])),
  };
}

export const activeCount = filters => filters.genres.length + filters.decades.length + (filters.stars ? 1 : 0) + filters.watched.length;

// The chips of the active filters: {kind, value, text}; the search has its own field.
export function filterChips(filters) {
  return [
    ...filters.genres.map(value => ({kind: 'genres', value, text: genreLabel(value)})),
    ...filters.decades.map(value => ({kind: 'decades', value, text: decadeText(value)})),
    ...(filters.stars ? [{kind: 'stars', value: filters.stars, text: starsAtLeast(filters.stars)}] : []),
    ...filters.watched.map(value => ({kind: 'watched', value, text: value === UNKNOWN ? t('Watched: day unknown') : t('Watched in {year}', {year: value})})),
  ];
}

export const decadeText = decade => t('{decade}s', {decade});  // 1990 -> "1990s"
export const starsAtLeast = step => (step >= 5 ? '★ 5' : `★ ${step}+`);

// A chip toggles its value; stars hold one value (the same again clears it).
export function toggleFilter(filters, kind, value) {
  if (kind === 'stars') return {...filters, stars: filters.stars === value ? 0 : value};
  const list = filters[kind];
  return {...filters, [kind]: list.includes(value) ? list.filter(item => item !== value) : [...list, value]};
}

const byTitle = (a, b) => a.title.localeCompare(b.title, lang(), {sensitivity: 'base', numeric: true});
// Films without the value go last in either direction.
const missingLast = (a, b, pick, desc) => {
  const x = pick(a), y = pick(b);
  if (x == null || y == null) return (x == null) - (y == null);
  return desc ? (y > x) - (y < x) : (x > y) - (x < y);
};
const COMPARE = {
  latest: (a, b) => missingLast(a, b, film => film.last, true),
  oldest: (a, b) => missingLast(a, b, film => film.first, false),
  title: byTitle,
  'title-desc': (a, b) => byTitle(b, a),
  'release-new': (a, b) => missingLast(a, b, film => film.year, true),
  'release-old': (a, b) => missingLast(a, b, film => film.year, false),
  stars: (a, b) => missingLast(a, b, film => film.rating, true) || missingLast(a, b, film => film.last, true),
  runtime: (a, b) => missingLast(a, b, film => film.runtime, true),
};
export const validSort = sort => (COMPARE[sort] ? sort : 'latest');
export const validGroup = group => (GROUPS.some(([value]) => value === group) ? group : 'month');

export function sortFilms(films, sort) {
  const compare = COMPARE[validSort(sort)];
  return [...films].sort((a, b) => compare(a, b) || byTitle(a, b) || a.key.localeCompare(b.key));
}

const MONTH = new Intl.DateTimeFormat(locale(), {month: 'long', year: 'numeric', timeZone: 'UTC'});
export const monthLabel = month => MONTH.format(new Date(`${month}-01T12:00:00Z`));

// Groups by the newest day watched ("Day unknown" last); newest first, oldest first when sorted by oldest.
// Each: {key, label, films, minutes}. Inside a group the films keep the sort. `jump` (a month "YYYY-MM" from a
// Stats link) puts each film with a viewing in that month into that month, so the link finds its films.
export function groupFilms(films, group, sort, jump = null) {
  if (validGroup(group) === 'none') return [{key: 'all', label: '', films, minutes: minutesOf(films)}];
  const groups = new Map();
  for (const film of films) {
    const inJump = jump && film.viewings.some(viewing => viewing.seen_on?.startsWith(jump));
    const day = inJump ? jump : sort === 'oldest' ? film.first : film.last;
    const key = day ? (group === 'year' ? day.slice(0, 4) : day.slice(0, 7)) : UNKNOWN;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(film);
  }
  const older = sort === 'oldest';
  return [...groups]
    .sort(([a], [b]) => (a === UNKNOWN) - (b === UNKNOWN) || (older ? a.localeCompare(b) : b.localeCompare(a)))
    .map(([key, list]) => ({
      key,
      label: key === UNKNOWN ? t('Day unknown') : group === 'year' ? key : monthLabel(key),
      films: list,
      minutes: minutesOf(list),
    }));
}
const minutesOf = films => films.reduce((sum, film) => sum + (film.runtime || 0), 0);

// 121 -> "2h 1m", 45 -> "45m", 120 -> "2h".
export function runtimeText(minutes) {
  if (!minutes) return '';
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return t('{m}m', {m: rest});
  return rest ? t('{h}h {m}m', {h: hours, m: rest}) : t('{h}h', {h: hours});
}
// A group's time: "45 min", "3 h" (rounded); empty without any runtime.
export function hoursText(minutes) {
  if (!minutes) return '';
  return minutes < 60 ? t('{n} min', {n: minutes}) : t('{n} h', {n: Math.round(minutes / 60)});
}
export const groupText = group => [plural(group.films.length, {one: '{n} film', other: '{n} films'}), hoursText(group.minutes)].filter(Boolean).join(' · ');

const DAY = new Intl.DateTimeFormat(locale(), {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
export const dayText = day => (day ? DAY.format(new Date(`${day}T12:00:00Z`)) : t('Day unknown'));

// "1995 · Crime · 2h 50m": only the parts that are known.
export const subline = film => [film.year, film.genres[0] && genreLabel(film.genres[0]), runtimeText(film.runtime)].filter(Boolean).join(' · ');
// "Watched 3× · last 2 Nov 2026", or the one day.
export function watchedText(film) {
  if (film.count === 1) return dayText(film.last);
  return t('Watched {count}× · last {day}', {count: film.count, day: film.last ? dayText(film.last) : t('day unknown')});
}

// The view kept per device: sort and grouping.
export function readPrefs(text) {
  try {
    const value = JSON.parse(text || '{}');
    return {sort: validSort(value?.sort), group: validGroup(value?.group)};
  } catch {
    return {sort: 'latest', group: 'month'};
  }
}

// "#seen-2026-11" (the links of the Stats page) -> "2026-11"; anything else -> null.
export const monthFromHash = hash => (/^#seen-(\d{4}-\d{2})$/.exec(hash || '') || [])[1] || null;
