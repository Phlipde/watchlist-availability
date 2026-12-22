// The matching of the search dialog (search.js): pure, so node can test it.
// Case and accents do not count ("amelie" finds "Amélie"); a query of 5 letters or more may have one typo.
import {filmKey} from './filtering.js';
import {AVAILABILITY} from './statistics.js';
import {ratingText, ratingsOf} from './rating.js';
import {numberText as year} from './ui.js';
import {plural, t} from './i18n.js';

export function fold(text) {
  return String(text || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase().replace(/\s+/g, ' ').trim();
}

// At most one letter added, dropped or changed.
export function withinOneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// 3: starts with the query, 2: a word starts with it, 1: contains it, 0.5: with one typo, 0: no match.
export function matchScore(text, query) {
  const t = fold(text);
  const q = fold(query);
  if (!q || !t) return 0;
  if (t.startsWith(q)) return 3;
  if (t.includes(` ${q}`)) return 2;
  if (t.includes(q)) return 1;
  if (q.replace(/ /g, '').length < 5) return 0;
  // One typo in the whole query: every query word is in the text, one may be a word (or a word's start) one edit away.
  const words = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let typos = 0;
  for (const part of q.split(' ')) {
    if (t.includes(part)) continue;
    const close = part.length >= 3 && words.some(word => withinOneEdit(part, word) || [-1, 0, 1].some(d => withinOneEdit(part, word.slice(0, part.length + d))));
    if (!close || ++typos > 1) return 0;
  }
  return 0.5;
}

// Watchlist films whose title or original title matches, best first: [{film, key}].
export function searchFilms(films, query, limit = 8) {
  const seen = new Set();
  return films
    .map(film => ({film, key: filmKey(film), score: Math.max(matchScore(film.title, query), matchScore(film.other_title, query), matchScore(film.original_title, query), matchScore(film.local_title, query))}))
    .filter(hit => hit.score > 0 && !seen.has(hit.key) && seen.add(hit.key))
    .sort((a, b) => b.score - a.score || a.film.title.localeCompare(b.film.title))
    .slice(0, limit)
    .map(({film, key}) => ({film, key}));
}

// Directors and cast of the watchlist whose name matches: [{name, count, roles}], most films first.
// roles: ['Director'], ['Cast'] or both, in that order.
export function searchPeople(films, query, limit = 5) {
  const people = new Map();
  for (const film of films) {
    const directed = film.director ? [film.director] : [];
    const acted = film.cast || [];
    for (const name of new Set([...directed, ...acted].filter(Boolean))) {
      const score = matchScore(name, query);
      if (!score) continue;
      const entry = people.get(name) || {name, count: 0, score, director: false, cast: false};
      entry.count += 1;
      entry.director ||= directed.includes(name);
      entry.cast ||= acted.includes(name);
      people.set(name, entry);
    }
  }
  return [...people.values()]
    .sort((a, b) => b.score - a.score || b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({name, count, director, cast}) => ({name, count, roles: [...(director ? ['Director'] : []), ...(cast ? ['Cast'] : [])]}));
}

// Names (a collection, a keyword) that `namesOf(film)` gives and that match, with the number of films: [{name, count}].
function searchNames(films, query, namesOf, limit) {
  const found = new Map();
  const counted = new Set();
  for (const film of films) {
    const key = filmKey(film);
    for (const name of new Set(namesOf(film).filter(Boolean))) {
      const score = matchScore(name, query);
      if (!score || counted.has(`${key}\n${name}`)) continue;
      counted.add(`${key}\n${name}`);
      const entry = found.get(name) || {name, count: 0, score};
      entry.count += 1;
      found.set(name, entry);
    }
  }
  return [...found.values()]
    .sort((a, b) => b.score - a.score || b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({name, count}) => ({name, count}));
}

// Film series (TMDB collections) of the watchlist whose name matches: [{name, count}].
export const searchCollections = (films, query, limit = 3) => searchNames(films, query, film => [film.collection], limit);

// TMDB keywords of the watchlist films that match: [{name, count}].
export const searchKeywords = (films, query, limit = 3) => searchNames(films, query, film => film.keywords || [], limit);

// The watchlist filtered to one collection or keyword. Every best way is allowed, so the grid shows as many films
// as the search counted (like the stats page's links).
export const collectionHref = name => `/watchlist?${new URLSearchParams({collection: name, availability: AVAILABILITY.join(',')})}`;
export const keywordHref = word => `/watchlist?${new URLSearchParams({keyword: word, availability: AVAILABILITY.join(',')})}`;

// Second lines of the results. Watchlist film: "1979 · ★ 4.2 LB"; other film: "1979 · Horror · ★ 7.2 TMDB";
// a person: "Director · 2 films in your watchlist". Only values that exist are shown.
const ROLES = {Director: () => t('Director'), Cast: () => t('Cast')};
export const watchlistLine = film => [year(film.year), ratingText(ratingsOf(film)[0])].filter(Boolean).join(' · ');
export const otherFilmLine = film => [year(film.year), (film.genres || [])[0] || '', ratingText(ratingsOf({rating: film.rating})[0])].filter(Boolean).join(' · ');
export const personLine = person => [person.roles.map(role => ROLES[role]()).join(', '), countLine(person.count)].filter(Boolean).join(' · ');
export const countLine = count => plural(count, {one: '{n} film in your watchlist', other: '{n} films in your watchlist'});

// S6: the empty state names the query and gives a hint.
export const emptyState = query => ({title: t('No results for "{query}"', {query}), hint: t('Check the spelling, try fewer words, or search for a director or actor.')});

// S5: a recent search taken out of the list (the list holds texts).
export const withoutSearch = (list, text) => list.filter(item => item !== text);
