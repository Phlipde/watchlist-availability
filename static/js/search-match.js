// The matching of the search dialog (search.js): pure, so node can test it.
// Case and accents do not count ("amelie" finds "Amélie"); a query of 5 letters or more may have one typo.
import {filmKey} from './filtering.js';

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
    .map(film => ({film, key: filmKey(film), score: Math.max(matchScore(film.title, query), matchScore(film.original_title, query), matchScore(film.local_title, query))}))
    .filter(hit => hit.score > 0 && !seen.has(hit.key) && seen.add(hit.key))
    .sort((a, b) => b.score - a.score || a.film.title.localeCompare(b.film.title))
    .slice(0, limit)
    .map(({film, key}) => ({film, key}));
}

// Directors and cast of the watchlist whose name matches: [{name, count}], most films first.
export function searchPeople(films, query, limit = 5) {
  const people = new Map();
  for (const film of films) {
    for (const name of new Set([film.director, ...(film.cast || [])].filter(Boolean))) {
      const score = matchScore(name, query);
      if (!score) continue;
      const entry = people.get(name) || {name, count: 0, score};
      entry.count += 1;
      people.set(name, entry);
    }
  }
  return [...people.values()]
    .sort((a, b) => b.score - a.score || b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({name, count}) => ({name, count}));
}
