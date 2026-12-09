// "Vote with someone": the pure parts (which card is next, what the result says, who may vote).
// The page is vote-page.js; the server rules are in web/api_vote.py. Tested in tests/js/vote.test.mjs.

// Every visible text of the vote in one place, so a translation can swap them later.
export const VOTE_TEXT = {
  loading: 'Loading the films…',
  progress: (done, total) => `${done} / ${total}`,
  bothLiked: count => (count === 1 ? 'You both liked 1 film' : `You both liked ${count} films`),
  nobody: 'Nobody matched',
  nobodyHint: 'None of the films got two hearts.',
  nobodyGuest: 'None of the films got two hearts. Ask for a new vote link.',
  startNew: 'Start a new vote',
  openFilm: title => `Open ${title}`,
  whereToWatch: title => `Where to watch ${title}`,
  viewerWait: 'Two people are already voting on this link. The result shows here once both have finished.',
  waitJoin: 'Nobody has answered on your link yet. Send it to the other person.',
  waitOther: 'The result appears here as soon as they have finished.',
  loadFailed: 'The vote could not load. Check the connection; it tries again by itself.',
  saveFailed: 'Your answer was not saved. Check the connection and try again.',
  taken: 'Two people are already voting on this link.',
  copied: 'Copied',
  copyBlocked: 'Copying is blocked here. Copy the link yourself.',
  shareTitle: 'Vote on a film with me',
  liked: 'You said yes',
  skipped: 'You said no',
  on: service => `On ${service}`,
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
