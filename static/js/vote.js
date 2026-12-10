// "Vote with someone": the pure parts (which card is next, what the result says, who may vote).
// The page is vote-page.js; the server rules are in web/api_vote.py. Tested in tests/js/vote.test.mjs.
import {plural, t} from './i18n.js';

// Every visible text of the vote in one place (read when the module loads: the page's catalog is already in the page).
export const VOTE_TEXT = {
  loading: t('Loading the films…'),
  progress: (done, total) => `${done} / ${total}`,
  bothLiked: count => plural(count, {one: 'You both liked {n} film', other: 'You both liked {n} films'}),
  nobody: t('Nobody matched'),
  nobodyHint: t('None of the films got two hearts.'),
  nobodyGuest: t('None of the films got two hearts. Ask for a new vote link.'),
  startNew: t('Start a new vote'),
  openFilm: title => t('Open {title}', {title}),
  whereToWatch: title => t('Where to watch {title}', {title}),
  viewerWait: t('Two people are already voting on this link. The result shows here once both have finished.'),
  waitJoin: t('Nobody has answered on your link yet. Send it to the other person.'),
  waitOther: t('The result appears here as soon as they have finished.'),
  loadFailed: t('The vote could not load. Check the connection; it tries again by itself.'),
  saveFailed: t('Your answer was not saved. Check the connection and try again.'),
  taken: t('Two people are already voting on this link.'),
  copied: t('Copied'),
  copyBlocked: t('Copying is blocked here. Copy the link yourself.'),
  linkToCopy: t('Link to copy'),
  cardLabel: (number, total, done) => t('Film {number} of {total}, {done} answered', {number, total, done}),
  shareTitle: t('Vote on a film with me'),
  liked: t('You said yes'),
  skipped: t('You said no'),
  on: service => t('On {service}', {service}),
};

const idOf = film => String(film.tmdb_id);

// How many of the films this voter has answered.
export function answered(films, mine) {
  return films.filter(film => Object.hasOwn(mine || {}, idOf(film))).length;
}

// The index of the first film without an answer, or -1 when every film has one.
export function nextIndex(films, mine) {
  return films.findIndex(film => !Object.hasOwn(mine || {}, idOf(film)));
}

// The films both liked, in the order of the vote; [] until the server says both have finished.
export function matchedFilms(films, matches) {
  const wanted = new Set((matches || []).map(String));
  return films.filter(film => wanted.has(idOf(film)));
}

// What the page shows: 'vote' (cards), 'wait' (you are done, the other is not), 'result', or 'viewer'
// (a third device while the two are still voting).
export function voteStage(state) {
  if (state.finished) return 'result';
  if (state.role === 'viewer') return 'viewer';
  return state.done ? 'wait' : 'vote';
}

// A swipe: far enough sideways (and more sideways than down) counts as an answer; else null.
export function swipeAnswer(dx, dy, threshold = 80) {
  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx > 0;
}
