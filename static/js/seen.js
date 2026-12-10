// Films seen: one entry per viewing (/api/seen). The page keys them by the film key, which is the TMDB id.
import {locale, t} from './i18n.js';
import {send} from './own-list.js';

// Today in the local time zone, as YYYY-MM-DD (the date field's format).
export function today(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// 3.5 -> "★★★½"
export function stars(rating) {
  if (!rating) return '';
  return '★'.repeat(Math.floor(rating)) + (rating % 1 ? '½' : '');
}

// "Watched 14 Jan 2027 · ★★★★" or "Watched some day".
export function viewingText(entry) {
  const day = entry.seen_on
    ? new Date(`${entry.seen_on}T12:00:00`).toLocaleDateString(locale(), {day: 'numeric', month: 'short', year: 'numeric'})
    : t('some day');
  return [t('Watched {day}', {day}), stars(entry.rating)].filter(Boolean).join(' · ');
}

// Map of film key -> viewings, newest first (the server's order).
export function bySeenKey(entries) {
  const map = new Map();
  for (const entry of entries) map.set(String(entry.tmdb_id), [...(map.get(String(entry.tmdb_id)) || []), entry]);
  return map;
}

export async function loadSeen() {
  return bySeenKey(await send('/api/seen', {}, t('The watched films could not be loaded.')).catch(() => []));
}

// {…entry, id, left_watchlist}: left_watchlist says the film came off the watchlist kept here.
// added_at and source are only sent by an undo on the Seen page, so a viewing put back keeps its place and origin.
export const addSeen = (film, {seen_on = today(), rating = null, note = '', added_at = undefined, source = undefined} = {}) => send('/api/seen', {
  method: 'POST',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({
    tmdb_id: film.tmdb_id, title: film.title, year: film.year, poster_path: film.poster_path, runtime: film.runtime,
    seen_on: seen_on || null, rating: rating ? Number(rating) : null, note, added_at, source,
  }),
}, t('Could not save this.'));

export const removeSeen = id => send(`/api/seen/${Number(id)}`, {method: 'DELETE'}, t('Could not remove this.'));
