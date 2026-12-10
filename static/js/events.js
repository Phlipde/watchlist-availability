// What changed on the ticked services and what the Tonight page shows. Pure functions, tested with node.
import {filmKey, sortFilms} from './filtering.js';
import {endsBefore} from './endtime.js';
import {MOODS, hasMood} from './moods.js';
import {t} from './i18n.js';

const WATCH_KINDS = ['free', 'ads', 'flatrate'];  // watchable without paying per film
const FREE_KINDS = ['free', 'ads'];
const DAY = 24 * 3600;
const KIND_NAMES = {free: t('free'), ads: t('with ads'), flatrate: t('subscription'), rent: t('rent')};

// Ticked services on which the film can be watched without paying per film.
export function watchableOn(film, services) {
  return Object.entries(film.providers || {})
    .filter(([service, kinds]) => services.has(service) && kinds.some(kind => WATCH_KINDS.includes(kind)))
    .map(([service]) => service);
}

// New on your services: an "added" on a ticked service within `days`. A switch from one ticked
// service to another (an "added" and a "removed" on ticked services at once) is no news.
export function newOnServices(films, services, now, days = 14) {
  return films.filter(film => {
    const changes = film.provider_changes;
    if (!changes || changes.since < now - days * DAY) return false;
    const added = (changes.added || []).filter(service => services.has(service) && watchableOn(film, new Set([service])).length);
    const removed = (changes.removed || []).filter(service => services.has(service));
    return added.length > 0 && removed.length === 0;
  });
}

// Recently gone from your services: one entry per film, newest first, with where it runs now.
// Films still watchable on another ticked service are left out (a switch, nothing lost).
export function recentlyGone(changes, films, services, now, days = 30) {
  const byKey = new Map(films.map(film => [filmKey(film), film]));
  const byFilm = new Map();
  (changes || [])
    .filter(change => change.change === 'removed' && services.has(change.provider) && change.created >= now - days * DAY)
    .sort((a, b) => b.created - a.created)
    .forEach(change => {
      const known = byFilm.get(change.film_key);
      if (known) { if (!known.providers.includes(change.provider)) known.providers.push(change.provider); return; }
      byFilm.set(change.film_key, {key: change.film_key, title: change.title, year: change.year, created: change.created, providers: [change.provider]});
    });
  return [...byFilm.values()]
    .filter(entry => !(byKey.get(entry.key) && watchableOn(byKey.get(entry.key), services).length))
    .map(entry => {
      const film = byKey.get(entry.key);
      // Where it runs now: the cheapest way per service, watchable ways first.
      const nowOn = Object.entries(film?.providers || {})
        .map(([service, kinds]) => [service, ['free', 'ads', 'flatrate', 'rent'].find(kind => kinds.includes(kind))])
        .filter(([, kind]) => kind)
        .sort((a, b) => Number(b[1] !== 'rent') - Number(a[1] !== 'rent') || a[0].localeCompare(b[0]));
      return {...entry, film, nowOn: nowOn.map(([service, kind]) => ({service, kind: KIND_NAMES[kind]}))};
    });
}

// "now on Prime Video (subscription)", "rent only on Apple TV", "not streaming anywhere".
export function nowOnText(entry) {
  if (!entry.nowOn.length) return t('not streaming anywhere');
  const watch = entry.nowOn.filter(item => item.kind !== 'rent');
  if (!watch.length) return t('rent only on {services}', {services: entry.nowOn.map(item => item.service).slice(0, 2).join(', ')});
  return t('now on {services}', {services: watch.slice(0, 2).map(item => `${item.service} (${item.kind})`).join(', ')});
}

// Quick filters of the Tonight page; a check gets the film and {services, now, tonightEnd}.
export const TONIGHT_CHIPS = [
  ['fits', t('Fits tonight'), (film, {now, tonightEnd}) => endsBefore(film.runtime, now, tonightEnd)],
  ['tonight', t('Under 2 h'), film => film.runtime > 0 && film.runtime <= 120],
  ['week', t('New this week'), (film, {services, now}) => newOnServices([film], services, now, 7).length > 0],
  ['rated', t('Highly rated'), film => (Number(film.letterboxd_rating) ? Number(film.letterboxd_rating) >= 3.7 : Number(film.rating) >= 7.5)],
  ['free', t('Free only'), null],
  ...Object.entries(MOODS).map(([mood, {label}]) => [`mood-${mood}`, label, film => hasMood(film, mood)]),
];

// The rows of the Tonight page: new → free → one per subscription (most films first). Empty rows are left out.
// options: services (Set), favorites (Map), skip (Set of watched keys), chips (Set of chip ids), now.
const offeredAs = (film, service, kinds) => (film.providers?.[service] || []).some(kind => kinds.includes(kind));
// The films the quick chips let through that run on the services without paying per film (free ones only with "Free only").
function watchableFor(films, {services, skip, chips, now, tonightEnd}) {
  const checks = TONIGHT_CHIPS.filter(([id, , check]) => chips.has(id) && check).map(([, , check]) => check);
  const wanted = films.filter(film => !skip.has(filmKey(film)) && checks.every(check => check(film, {services, now, tonightEnd})));
  return wanted.filter(film => chips.has('free')
    ? [...services].some(service => offeredAs(film, service, FREE_KINDS))
    : watchableOn(film, services).length);
}

// "Top picks for tonight": highly rated films that end before the "Fits tonight" time, in watchlist order.
const TOP_PICKS = 10;
const isRated = TONIGHT_CHIPS.find(([id]) => id === 'rated')[2];

export function tonightRows(films, {services, favorites = new Map(), skip = new Set(), chips = new Set(), now, tonightEnd}) {
  const freeOnly = chips.has('free');
  const watchable = watchableFor(films, {services, skip, chips, now, tonightEnd});
  const sorted = list => sortFilms(list, 'priority', {favorites});
  // Each film shows once, in the first row that has it; the service rows are sized by the films left for them.
  const shown = new Set();
  const take = list => list.filter(film => !shown.has(filmKey(film))).map(film => { shown.add(filmKey(film)); return film; });
  // `total` counts a linked row's films before that: the number its "See all" opens, not the cards it keeps.
  const linked = list => ({films: take(sorted(list)), total: list.length});
  const rows = [
    {id: 'top', title: t('Top picks for tonight'), films: take(sorted(watchable.filter(film => tonightEnd && isRated(film) && endsBefore(film.runtime, now, tonightEnd))).slice(0, TOP_PICKS)), href: ''},
    {id: 'new', title: t('New on your services'), ...linked(newOnServices(watchable, services, now)), href: '/watchlist?changes=added'},
    {id: 'free', title: t('Free'), ...linked(watchable.filter(film => [...services].some(service => offeredAs(film, service, FREE_KINDS)))), href: '/watchlist?cost=free'},
  ];
  if (!freeOnly) {
    const left = [...services].map(service => { const films = watchable.filter(film => offeredAs(film, service, ['flatrate'])); return {service, films, total: films.length}; });
    while (left.length) {
      left.forEach(row => { row.films = row.films.filter(film => !shown.has(filmKey(film))); });
      left.sort((a, b) => b.films.length - a.films.length || a.service.localeCompare(b.service));
      const row = left.shift();
      if (!row.films.length) break;
      rows.push({
        id: `service:${row.service}`, title: t('On {service}', {service: row.service}), service: row.service, films: take(sorted(row.films)), total: row.total,
        href: `/watchlist?providers=${encodeURIComponent(row.service)}&cost=subscription`,
      });
    }
  }
  return {rows: rows.filter(row => row.films.length), available: watchable};
}

// The rows Tonight draws now and the ones that load as you scroll near the end (Top picks and two more at first).
export const FIRST_ROWS = 3;
export const ROW_BATCH = 2;
export function splitRows(rows, shown = FIRST_ROWS) {
  return [rows.slice(0, shown), rows.slice(shown)];
}

// How many rows after the next scroll batch: never fewer than at first, never more than there are.
export const moreRowsShown = (shown, total, batch = ROW_BATCH) => Math.min(Math.max(shown, FIRST_ROWS) + batch, total);

// Together (films from /api/together, each with `group`): "On both lists" and "One of you, unseen", with the same
// quick chips and skip as tonightRows. Both rows are always returned, so the page can say when one is empty.
// options: services (the members' services together), members (how many), plus those of tonightRows.
export function togetherRows(films, {services, members = 2, favorites = new Map(), skip = new Set(), chips = new Set(), now, tonightEnd}) {
  const watchable = watchableFor(films, {services, skip, chips, now, tonightEnd});
  const sorted = list => sortFilms(list, 'priority', {favorites});
  const rows = [
    {id: 'both', title: members > 2 ? t("On everyone's list") : t('On both lists'), films: sorted(watchable.filter(film => film.group === 'both')), href: ''},
    {id: 'one', title: members > 2 ? t('Some of you, unseen') : t('One of you, unseen'), films: sorted(watchable.filter(film => film.group !== 'both')), href: ''},
  ];
  return {rows, available: watchable};
}

export {pickFilm, pickReason} from './pick.js';
