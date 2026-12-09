// "Help me decide" on Tonight: the answers (time, mood, where, extras) narrow the list, then up to three films are picked.
// Pure functions, tested with node.
import {filmKey} from './filtering.js';
import {endsBefore} from './endtime.js';
import {hasMood} from './moods.js';
import {TONIGHT_CHIPS, pickFilm, watchableOn} from './events.js';

const TIME_CHECKS = {
  any: () => true,
  short: film => film.runtime > 0 && film.runtime <= 120,
  tonight: (film, {now, tonightEnd}) => endsBefore(film.runtime, now, tonightEnd),
};

// "Anything else?": the checks of Tonight's old quick chips of the same name.
const EXTRA_CHECKS = Object.fromEntries(TONIGHT_CHIPS.filter(([id]) => ['rated', 'week'].includes(id)).map(([id, , check]) => [id, check]));
const freeOn = (film, services) => Object.entries(film.providers || {})
  .some(([service, kinds]) => services.has(service) && kinds.some(kind => ['free', 'ads'].includes(kind)));

// The ticked services that rent the film out (only asked for with "Also rent").
export function rentOn(film, services) {
  return Object.entries(film.providers || {})
    .filter(([service, kinds]) => services.has(service) && kinds.includes('rent'))
    .map(([service]) => service);
}

// The films that fit the answers. answers: {time: any|short|tonight, mood: any|<MOODS key>, where: mine|rent|free,
// extras: [rated, week]}.
export function decideCandidates(films, answers, {services, skip = new Set(), now, tonightEnd}) {
  const fitsTime = TIME_CHECKS[answers.time] || TIME_CHECKS.any;
  const extras = (answers.extras || []).map(id => EXTRA_CHECKS[id]).filter(Boolean);
  return films.filter(film => !skip.has(filmKey(film))
    && fitsTime(film, {now, tonightEnd})
    && (answers.mood === 'any' || !answers.mood || hasMood(film, answers.mood))
    && extras.every(check => check(film, {services, now, tonightEnd}))
    && (answers.where === 'free' ? freeOn(film, services)
      : watchableOn(film, services).length || (answers.where === 'rent' && rentOn(film, services).length)));
}

// Up to `count` different films from the candidates; films in `seen` (earlier rolls) come last, so
// "Roll again" shows new ones until none are left. Adds the picked films to `seen`.
export function decidePicks(candidates, seen, count = 3, random = Math.random) {
  const picks = [];
  const taken = new Set();
  while (picks.length < count) {
    const film = pickFilm(candidates.filter(item => !taken.has(filmKey(item))), seen, random);
    if (!film) break;
    taken.add(filmKey(film));
    seen.add(filmKey(film));
    picks.push(film);
  }
  return picks;
}
