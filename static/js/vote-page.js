// The page of "Vote with someone" (/vote/<token>): one film at a time, yes or no, then the films you both liked.
// Buttons and the arrow keys answer; a swipe on the card is an extra, never the only way. Rules: web/api_vote.py.
import {escapeHtml, initials, numberText} from './ui.js';
import {runtimeText} from './endtime.js';
import {VOTE_TEXT as T, answered, matchedFilms, nextIndex, swipeAnswer, voteStage} from './vote.js';

const root = document.getElementById('vote');
const token = root.dataset.token;
const api = `/api/vote/${encodeURIComponent(token)}`;
const $ = id => document.getElementById(id);
const POLL_MS = 4000;

let state = null;      // the last answer of the API
let index = 0;         // the card shown
let reviewing = false; // "Previous film" or "Change my answers": step through the cards in order

function status(text) {
  $('vote-status').textContent = text || '';
  $('vote-status').hidden = !text;
}

const allAnswered = () => nextIndex(state.films, state.mine) === -1;

function stage() {
  if (state.finished && !reviewing) return 'result';
  if (state.role === 'viewer') return 'viewer';
  return reviewing || !allAnswered() ? 'vote' : 'wait';
}

function cardHtml(film) {
  const poster = film.poster_path
    ? `<img class="vote-poster" src="${escapeHtml(state.image_base.replace('/w500', '/w342') + film.poster_path)}" alt="">`
    : '<div class="vote-poster is-empty" aria-hidden="true"><i class="ti ti-movie"></i></div>';
  const facts = [numberText(film.year), runtimeText(film.runtime)].filter(Boolean).map(escapeHtml).join(' · ');
  const logo = film.logo_path
    ? `<img class="logo-sm" src="${escapeHtml(state.logo_base + film.logo_path)}" alt="">`
    : `<span class="logo-sm logo-fallback" aria-hidden="true">${escapeHtml(initials(film.service))}</span>`;
  const answer = state.mine[String(film.tmdb_id)];
  const said = answer === undefined ? '' : `<p class="vote-said">${answer ? T.liked : T.skipped}</p>`;
  return `${poster}<div class="vote-card-text"><h2 class="vote-film-title">${escapeHtml(film.title)}</h2>${facts ? `<p class="vote-facts">${facts}</p>` : ''}<p class="vote-where">${logo}<span>${escapeHtml(T.on(film.service))}</span></p>${said}</div>`;
}

// The creator opens a film in the app; the guest has no app context and gets TMDB's "where to watch" page.
function filmLink(film, main) {
  if (state.role === 'a') {
    const cls = main ? 'btn btn-accent btn-lg vote-main-button' : 'film-link';
    return `<a class="${cls}" href="/?film=${encodeURIComponent(film.key)}">${escapeHtml(main ? T.openFilm(film.title) : film.title)}</a>`;
  }
  if (!film.watch_url) return escapeHtml(film.title);
  const cls = main ? 'btn btn-accent btn-lg vote-main-button' : 'film-link';
  const text = main ? T.whereToWatch(film.title) : film.title;
  return `<a class="${cls}" href="${escapeHtml(film.watch_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)} <i class="ti ti-external-link" aria-hidden="true"></i></a>`;
}

function renderResult() {
  const films = matchedFilms(state.films, state.matches);
  $('vote-result-title').textContent = films.length ? T.bothLiked(films.length) : T.nobody;
  $('vote-main').innerHTML = films.length ? filmLink(films[0], true)
    : state.role === 'a' ? `<a class="btn btn-accent btn-lg vote-main-button" href="/?vote=new">${escapeHtml(T.startNew)}</a>` : '';
  $('vote-matches').innerHTML = films.slice(1).map(film => `<li>${filmLink(film, false)}</li>`).join('');
  $('vote-matches').hidden = films.length < 2;
  $('vote-result-hint').textContent = films.length ? '' : state.role === 'a' ? T.nobodyHint : T.nobodyGuest;
}

function render() {
  if (!state) return;
  const now = stage();
  $('vote-deck').hidden = now !== 'vote';
  $('vote-wait').hidden = now !== 'wait';
  $('vote-result').hidden = now !== 'result';
  $('vote-share').hidden = !(state.role === 'a' && now !== 'result');
  $('vote-hint').hidden = now === 'result';
  status(now === 'viewer' ? T.viewerWait : '');
  if (now === 'vote') {
    const film = state.films[index];
    $('vote-progress').textContent = T.progress(index + 1, state.films.length);
    $('vote-progress').setAttribute('aria-label', `Film ${index + 1} of ${state.films.length}, ${answered(state.films, state.mine)} answered`);
    $('vote-card').innerHTML = cardHtml(film);
    $('vote-card').style.transform = '';
    const answer = state.mine[String(film.tmdb_id)];
    $('vote-yes').setAttribute('aria-pressed', String(answer === true));
    $('vote-no').setAttribute('aria-pressed', String(answer === false));
    $('vote-back').hidden = index === 0;
  }
  if (now === 'wait') $('vote-wait-text').textContent = state.role === 'a' && !state.other_joined ? T.waitJoin : T.waitOther;
  if (now === 'result') renderResult();
}

async function load() {
  const response = await fetch(api, {headers: {Accept: 'application/json'}});
  if (response.status === 404) { location.reload(); return; }  // expired: the page says so
  if (!response.ok) throw new Error(String(response.status));
  const fresh = await response.json();
  const first = state === null;
  state = fresh;
  if (first) index = Math.max(nextIndex(state.films, state.mine), 0);
  render();
}

const refresh = () => load().catch(() => status(T.loadFailed));

// One answer: shown at once, sent in order (the guest's first answer brings the cookie the next ones need).
let queue = Promise.resolve();
let pending = 0;
function answer(like) {
  if (!state || stage() !== 'vote') return;
  const film = state.films[index];
  const id = String(film.tmdb_id);
  const before = state.mine[id];
  state.mine = {...state.mine, [id]: like};
  navigator.vibrate?.(10);
  // The next card: in order while stepping through, else the first without an answer.
  if (reviewing) index += 1; else index = nextIndex(state.films, state.mine);
  if (index < 0 || index >= state.films.length) { reviewing = false; index = Math.max(nextIndex(state.films, state.mine), 0); }
  render();
  pending += 1;
  queue = queue.then(() => send(film, like, before)).finally(() => { pending -= 1; });
}

async function send(film, like, before) {
  const id = String(film.tmdb_id);
  let error = '';
  try {
    const response = await fetch(api, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({tmdb_id: film.tmdb_id, like})});
    if (response.status === 404) { location.reload(); return; }
    if (response.status === 403) {
      error = T.taken;
      state = null;  // someone else took the second place: load again as a viewer
      await load();
    } else {
      if (!response.ok) throw new Error(String(response.status));
      const fresh = await response.json();
      state = {...fresh, mine: {...fresh.mine, ...state?.mine}};  // answers still on their way stay
    }
  } catch {
    error = state ? T.saveFailed : T.loadFailed;
    if (state) {
      state.mine = {...state.mine};
      if (before === undefined) delete state.mine[id]; else state.mine[id] = before;
      index = state.films.findIndex(item => item.tmdb_id === film.tmdb_id);
    }
  }
  render();
  if (error) status(error);
}

$('vote-yes').addEventListener('click', () => answer(true));
$('vote-no').addEventListener('click', () => answer(false));
$('vote-back').addEventListener('click', () => {
  index = Math.max(index - 1, 0);
  reviewing = true;
  render();
});
$('vote-change').addEventListener('click', () => {
  index = 0;
  reviewing = true;
  render();
  $('vote-yes').focus();
});
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, textarea, select')) return;
  if (event.key === 'ArrowRight') { event.preventDefault(); answer(true); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); answer(false); }
});

// A swipe on the card: right = yes, left = no. The card follows the finger unless motion is reduced.
const card = $('vote-card');
let start = null;
card.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  start = {x: event.clientX, y: event.clientY, id: event.pointerId};
  card.setPointerCapture?.(event.pointerId);
});
card.addEventListener('pointermove', event => {
  if (!start || event.pointerId !== start.id || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = event.clientX - start.x;
  card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
});
const endSwipe = event => {
  if (!start || event.pointerId !== start.id) return;
  const like = swipeAnswer(event.clientX - start.x, event.clientY - start.y);
  start = null;
  card.style.transform = '';
  if (like !== null && event.type === 'pointerup') answer(like);
};
card.addEventListener('pointerup', endSwipe);
card.addEventListener('pointercancel', endSwipe);

// Share: the system sheet where there is one, else copy the link.
async function copyLink() {
  const note = document.querySelector('#vote-share .copy-state');
  try {
    await navigator.clipboard.writeText(location.href);
    note.textContent = T.copied;
    setTimeout(() => { note.textContent = ''; }, 2400);
  } catch {
    let field = document.querySelector('#vote-share .copy-field');
    if (!field) {
      field = Object.assign(document.createElement('input'), {className: 'form-control form-control-sm copy-field', readOnly: true, value: location.href});
      field.setAttribute('aria-label', 'Link to copy');
      note.before(field);
    }
    field.select();
    note.textContent = T.copyBlocked;
  }
}
const shareButton = $('vote-share-button');
shareButton.hidden = !navigator.share;
shareButton.addEventListener('click', () => {
  navigator.share({title: T.shareTitle, url: location.href}).catch(() => {});  // cancelled: nothing to do
});
$('vote-copy').addEventListener('click', copyLink);

// While waiting, ask every few seconds (only while the page is visible) and whenever it comes back.
setInterval(() => {
  if (document.visibilityState === 'visible' && pending === 0 && (!state || ['wait', 'viewer'].includes(stage()))) refresh();
}, POLL_MS);
window.addEventListener('focus', () => { if (state && pending === 0) refresh(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state && pending === 0) refresh(); });

status(T.loading);
refresh();
