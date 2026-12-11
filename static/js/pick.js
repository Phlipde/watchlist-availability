// "Pick for me": a weighted random film, a memory of skipped ones and the reason line. Pure, no browser needed.
import {filmKey} from './filtering.js';
import {t} from './i18n.js';
import {runtimeText} from './endtime.js';
import {ratingText, ratingsOf} from './rating.js';

const DAY = 86400;
export const WEIGHT_FAVORITE = 3;
export const WEIGHT_GONE = 2;  // left one of your services recently (there are no real end dates)
export const WEIGHT_RATED = 1.5;
export const WEIGHT_BOTH = 3;  // Together: on every list
export const WEIGHT_SKIPPED = 0.2;
export const SKIP_DAYS = 7;
export const RATED_LETTERBOXD = 3.8;
export const RATED_TMDB = 7.5;  // used when the film has no Letterboxd rating
export const WEIGHT_UNRATED = 0.5;  // no rating at all: possible, but less likely than a good film

const letterboxd = film => Number(film.letterboxd_rating) || 0;
export const isHighlyRated = film => (letterboxd(film) ? letterboxd(film) >= RATED_LETTERBOXD : Number(film.rating) >= RATED_TMDB);

// Below "highly rated" the chance falls with the cube of the rating: Letterboxd 3.0 ~0.5, 2.2 ~0.2; highly rated 1.
export function ratingWeight(film) {
  const score = letterboxd(film) ? letterboxd(film) / RATED_LETTERBOXD : (Number(film.rating) || 0) / RATED_TMDB;
  return score > 0 ? Math.min(1, score) ** 3 : WEIGHT_UNRATED;
}

// Skipped films {key: seconds}, without the ones older than SKIP_DAYS; bad data gives {}.
export function pruneSkipped(raw, now) {
  const kept = {};
  if (raw && typeof raw === 'object') {
    Object.entries(raw).forEach(([key, at]) => { if (Number(at) > now - SKIP_DAYS * DAY && Number(at) <= now + DAY) kept[key] = Number(at); });
  }
  return kept;
}

// options: favorites (Map), gone (Map film key -> services it left), skipped ({key: seconds}).
export function pickWeight(film, {favorites = new Map(), gone = new Map(), skipped = {}} = {}) {
  const key = filmKey(film);
  let weight = film.group === 'both' ? WEIGHT_BOTH : 1;
  if (favorites.has(key)) weight *= WEIGHT_FAVORITE;
  if (gone.has(key)) weight *= WEIGHT_GONE;
  weight *= isHighlyRated(film) ? WEIGHT_RATED : ratingWeight(film);
  if (Object.hasOwn(skipped, key)) weight *= WEIGHT_SKIPPED;
  return weight;
}

// A film that was not picked yet in this visit (all of them when none is left), by weight; `random` is injectable.
export function pickFilm(candidates, picked, random = Math.random, options = {}) {
  const fresh = candidates.filter(film => !picked.has(filmKey(film)));
  const pool = fresh.length ? fresh : candidates;
  if (!pool.length) return null;
  const weights = pool.map(film => pickWeight(film, options));
  let point = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < pool.length; index += 1) {
    point -= weights[index];
    if (point < 0) return pool[index];
  }
  return pool[pool.length - 1];
}

// What sets a film apart for this person: "On both lists · Favorite · Left Netflix recently" (empty for a plain film).
export function pickNotes(film, bothText = t('On both lists'), {favorites = new Map(), gone = new Map()} = {}) {
  const key = filmKey(film);
  const parts = film.group === 'both' ? [bothText] : [];
  if (favorites.has(key)) parts.push(t('Favorite'));
  if (gone.has(key)) parts.push(t('Left {services} recently', {services: gone.get(key).slice(0, 2).join(', ')}));
  return parts;
}

// Why this film was picked, from data only: "Favorite · Left Netflix recently · ★ 4.3 LB · 1h 47m · on Netflix".
// `bothText` names the Together row of a film on every list ("On everyone's list" with three or more).
// options: favorites (Map), gone (Map film key -> services), rating (false where the rating is already shown: the cards).
export function pickReason(film, serviceText, bothText = t('On both lists'), {favorites = new Map(), gone = new Map(), rating = true} = {}) {
  const parts = pickNotes(film, bothText, {favorites, gone});
  if (rating && isHighlyRated(film)) parts.push(ratingText(ratingsOf(film)[0]) || t('Highly rated'));
  if (runtimeText(film.runtime)) parts.push(runtimeText(film.runtime));
  if (serviceText) parts.push(serviceText);
  return parts.join(' · ');
}

// Up to `count` different films by weight, the most likely first ("Vote with someone" sends these).
export function pickSeveral(candidates, count, random = Math.random, options = {}) {
  const chosen = [];
  const taken = new Set();
  while (chosen.length < count) {
    const rest = candidates.filter(film => !taken.has(filmKey(film)));
    if (!rest.length) break;
    const film = pickFilm(rest, taken, random, options);
    chosen.push(film);
    taken.add(filmKey(film));
  }
  return chosen;
}
