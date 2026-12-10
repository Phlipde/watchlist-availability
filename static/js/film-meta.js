// Pure facts about a film for the details drawer (no HTML, no DOM): times, ratings, offers, links.
import {locale, genreLabel, t} from './i18n.js';
import {numberText} from './ui.js';
import {selectedChanges} from './filtering.js';
import {catalogName, serviceGroup} from './catalog.js';
import {bestWay} from './bestway.js';
import {endTime, runtimeText} from './endtime.js';
import {PLACE_ALIASES, US_STATES, CITIES, ORIGIN_AMERICAN} from './places.js';

const KIND_ORDER = ['free', 'ads', 'flatrate', 'rent', 'buy'];
const kindLabel = kind => ({free: t('Free'), ads: t('With ads'), flatrate: t('Subscription'), rent: t('Rent'), buy: t('Buy')})[kind];
const WATCH = ['free', 'ads', 'flatrate'];
const PAY = ['rent', 'buy'];

export {catalogName};
const isChannel = name => catalogName(name) !== name;

// The age rating in words an English reader knows: "Age 12+ (FSK)" in Germany, "rated PG-13" or "all ages" elsewhere.
export function certificationText(certification, country) {
  const text = String(certification ?? '').trim();
  if (!text) return '';
  if (country === 'DE') return /^\d+$/.test(text) ? t('Age {age}+ (FSK)', {age: text}) : t('FSK {rating}', {rating: text});
  return text === '0' ? t('all ages') : t('rated {rating}', {rating: text});
}

export function metaLine(film, country, now) {
  const ends = now && endTime(film.runtime, now);
  return [numberText(film.year, ''), [runtimeText(film.runtime), ends && t('ends {time}', {time: ends})].filter(Boolean).join(' · '), certificationText(film.certification, country), (film.genres || []).map(genreLabel).join(', ')]
    .filter(Boolean).join(' · ');
}

// Country, place and origin words say where a film comes from or is set, not what it is about: they leave the
// keyword chips. `countryNames` is a Set of lower-case names (all ISO countries, from Intl.DisplayNames in the browser).
export function dedupeKeywords(keywords, countryNames = new Set()) {
  const places = new Set([...countryNames, ...PLACE_ALIASES, ...US_STATES, ...CITIES]);
  const seen = new Set();
  const kept = [];
  for (const raw of keywords || []) {
    const word = String(raw).trim();
    const key = word.toLowerCase();
    if (!word || seen.has(key)) continue;
    seen.add(key);
    if (key.split(',').some(part => places.has(part.trim())) || ORIGIN_AMERICAN.test(key)) continue;
    kept.push(word);
  }
  return kept;
}

// A part of a series is released once its release date (else its year) has come; one with neither is not.
export function isReleased(item, today = new Date().toISOString().slice(0, 10)) {
  if (item.release_date) return item.release_date <= today;
  const year = Number(item.year);
  return year > 0 && year <= Number(today.slice(0, 4));
}

// The films of a series, oldest first; parts with no date and no year come last.
export function seriesOrder(items) {
  const when = item => item.release_date || (Number(item.year) ? `${item.year}-12-31` : '9999');
  return [...items].sort((a, b) => when(a).localeCompare(when(b)));
}

// {kind: [names]} → rows per offer type; "X" and "X Amazon Channel" are one row, the channel noted.
// Returns [{kind, label, rows: [{name, own, via}]}] in the order Free, With ads, Subscription, Rent, Buy.
export function catalogRows(providers, own) {
  const entries = Object.entries(providers || {});
  return KIND_ORDER.map(kind => {
    const byCatalog = new Map();
    for (const [name, kinds] of entries) {
      if (!kinds.includes(kind)) continue;
      const catalog = serviceGroup(name);
      const row = byCatalog.get(catalog) || {name: catalog, own: false, via: []};
      row.own = row.own || own.has(name) || own.has(catalog) || own.has(catalogName(name));
      if (isChannel(name)) row.via.push('Amazon Channel');
      byCatalog.set(catalog, row);
    }
    const rows = [...byCatalog.values()].sort((a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name, undefined, {sensitivity: 'base'}));
    return {kind, label: kindLabel(kind), rows};
  }).filter(group => group.rows.length);
}

// TMDB's watch page (JustWatch data); the JustWatch search when the film has no TMDB address (never an empty link).
export function watchUrl(film, country) {
  return film.tmdb_url ? `${film.tmdb_url}/watch?locale=${encodeURIComponent(country)}` : justWatchSearch(film, country);
}
export const justWatchSearch = (film, country) => `https://www.justwatch.com/${encodeURIComponent(String(country).toLowerCase())}/search?q=${encodeURIComponent(film.title)}`;

// The main button: the best way (bestWay, the same as on the card) in words, or why there is none. `primary` is
// true only for something watchable on an own service (the only gold button).
export function primaryAction(film, own, country, regionName = country, today = new Date().toISOString().slice(0, 10), whose = null) {
  const href = watchUrl(film, country);
  const way = bestWay(film, {own, whose});
  const label = {free: t('Free'), flatrate: t('Subscription'), ads: t('With ads')};
  switch (way.kind) {
    case 'free':
    case 'flatrate':
    case 'ads': {
      // Together names whose service it is ("your", "Anna's"); a shared one has no owner word.
      const owner = whose ? whose(way.service) : '';
      const kind = label[way.kind];
      const text = !owner ? t('Watch on {service} · {kind}', {service: way.service, kind})
        : owner === 'your' ? t('Watch on your {service} · {kind}', {service: way.service, kind})
          : t("Watch on {name}'s {service} · {kind}", {name: owner.replace(/'s$/, ''), service: way.service, kind});
      return {primary: true, text, service: way.service, href};
    }
    case 'rent': return {primary: false, text: t('Rent on {service}', {service: way.service}), service: way.service, href};
    case 'buy': return {primary: false, text: t('Buy on {service}', {service: way.service}), service: way.service, href};
    case 'foreign': return {primary: false, text: t('On {service} (not your service)', {service: way.service}), service: way.service, href};
    default: {
      // A film still in the cinema or not out yet has nothing to stream: say when it comes instead.
      const cinema = film.cinema_date && film.cinema_date >= today ? film.cinema_date : '';
      const text = cinema ? t('In cinemas {date}', {date: cinema.split('-').reverse().join('.')}) : t('Not streaming in {region}', {region: regionName});
      return {primary: false, text, service: null, href: '', disabled: true};
    }
  }
}

// More own services that carry it for nothing extra, besides the one on the button.
export function alternatives(film, own, primaryService) {
  const names = new Map();
  for (const [name, offered] of Object.entries(film.providers || {})) {
    const catalog = catalogName(name);
    if (catalog === primaryService || !(own.has(name) || own.has(catalog))) continue;
    const kind = WATCH.find(item => offered.includes(item));
    if (kind && (!names.has(catalog) || WATCH.indexOf(kind) < WATCH.indexOf(names.get(catalog)))) names.set(catalog, kind);
  }
  return [...names].map(([name, kind]) => ({name, kind})).sort((a, b) => a.name.localeCompare(b.name));
}

// "12 Nov" from epoch seconds (the app's dates are English everywhere: "27 Nov 2026").
const shortDate = seconds => new Date(seconds * 1000).toLocaleDateString(locale(), {day: 'numeric', month: 'short'});

// "New on Netflix · noticed 12 Nov" / "Gone from Prime Video · noticed 14 Nov", only for the services that count.
// The app only knows the scan that noticed a change, not when it happened: "noticed", never "since".
// `main` is the service of the drawer's main button: a film new on another one says "Also new on …", so
// "New on Prime Video" above "Watch on Netflix" does not read like a contradiction.
export function statusBadges(film, selected, main = '') {
  const {added, removed} = selectedChanges(film, selected);
  const since = film.provider_changes?.since;
  const when = since ? ` · ${t('noticed {date}', {date: shortDate(since)})}` : '';
  return [
    ...removed.map(name => ({tone: 'gone', text: `${t('Gone from {service}', {service: name})}${when}`})),
    ...added.map(name => ({tone: 'new', text: `${main && serviceGroup(main) !== serviceGroup(name) ? t('Also new on {service}', {service: name}) : t('New on {service}', {service: name})}${when}`})),
  ];
}

// Letterboxd redirects /tmdb/<id> to the film page; the search is only the way out when there is no id.
export function letterboxdUrl(film) {
  return film.tmdb_id ? `https://letterboxd.com/tmdb/${encodeURIComponent(film.tmdb_id)}/` : `https://letterboxd.com/search/${encodeURIComponent(`${film.title} ${film.year || ''}`.trim())}/`;
}

// "Source: TMDB (JustWatch data), DE, as of 22.11.2026 23:40"; the date is that of the last scan.
export function sourceText(country, seconds) {
  const when = seconds ? new Date(seconds * 1000) : null;
  const two = number => String(number).padStart(2, '0');
  if (!when) return t('Source: TMDB (JustWatch data), {country}', {country});
  const stamp = `${two(when.getDate())}.${two(when.getMonth() + 1)}.${when.getFullYear()} ${two(when.getHours())}:${two(when.getMinutes())}`;
  return t('Source: TMDB (JustWatch data), {country}, as of {when}', {country, when: stamp});
}

// "Same director" / "Same cast": films of the own watchlist (no TMDB request) that share the director or a lead
// actor, without the film itself and the films in `skip` (keys of the series and similar rows). The cast row also
// leaves out the director row. Director row oldest first; cast row the most shared actors first, then oldest.
export function sameCredits(film, films, keyOf, skip = new Set(), limit = 6) {
  const key = keyOf(film);
  const year = item => Number(item.year) || 9999;
  const pool = (films || []).filter(item => item !== film && keyOf(item) !== key && !skip.has(keyOf(item)));
  const director = film.director
    ? pool.filter(item => item.director === film.director).sort((a, b) => year(a) - year(b)).slice(0, limit)
    : [];
  const taken = new Set(director.map(keyOf));
  const cast = new Set(film.cast || []);
  const shared = item => (item.cast || []).filter(name => cast.has(name)).length;
  const castRow = cast.size
    ? pool.filter(item => !taken.has(keyOf(item)) && shared(item))
      .sort((a, b) => shared(b) - shared(a) || year(a) - year(b)).slice(0, limit)
    : [];
  return {director, cast: castRow};
}

// The tail of the folded "Other services" line: " · 3 abroad" (empty without countries).
export const abroadSummary = count => (count ? ` · ${t('{n} abroad', {n: count})}` : '');
