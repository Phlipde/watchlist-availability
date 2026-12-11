// Tonight (the start page): rows of films, a context line, quick chips, "Pick for me" and the films that just left.
import {locale, plural, t} from './i18n.js';
import {local} from './profile-storage.js';
import {ago, escapeHtml, initials, numberText} from './ui.js';
import {showDeadlines} from './deadlines.js';
import {FIRST_ROWS, TONIGHT_CHIPS, moreRowsShown, nowOnText, pickFilm, pickReason, recentlyGone, splitRows, togetherRows, tonightRows} from './events.js';
import {ownerText, ownersOf, whose} from './owners.js';
import {filmCard, filmHref} from './rendering.js';
import {filmKey, sortFilms} from './filtering.js';
import {pickNotes, pickSeveral, pruneSkipped} from './pick.js';
import {runtimeText} from './endtime.js';
import {ratingText, ratingsOf} from './rating.js';
import {decideCandidates, decidePicks, rentOn} from './decide.js';
import {serviceLinksHtml} from './service-links.js';

const filmCount = n => plural(n, {one: '{n} film', other: '{n} films'});
const serviceCount = n => plural(n, {one: '{n} service', other: '{n} services'});
// Poster as surface: a blurred copy of a poster already on the page behind a block. The same src, srcset and sizes
// pick the same file, so no new request; no poster, no layer.
function setGlow(id, from) {
  const glow = document.getElementById(id);
  if (!glow) return;
  glow.replaceChildren();
  glow.hidden = !from;
  if (!from) return;
  const img = document.createElement('img');
  img.alt = '';
  for (const name of ['sizes', 'srcset', 'src']) if (from.getAttribute(name)) img.setAttribute(name, from.getAttribute(name));
  glow.append(img);
}
const tonightGlow = () => setGlow('tonight-glow', document.querySelector('#tonight-rows .film img'));

export function createTonightPage({state, imageBaseUrl, view: VIEW, regionLabel, drawViews, ensureAbroad, abroadOnFor, abroadCandidates, abroadFor, abroadList, watchedKeys, hiddenKeys, includedOn, applyTonightRoving, showFilmDetails, showToast, detailsOpener}) {
  // Only "Fits tonight" is left on the page; older saved chips (moods, "Free only", ...) would filter with no way off.
  const tonightChips = new Set(JSON.parse(local.getItem('tonightChips') || '[]').filter(id => id === 'fits'));
  // Rows drawn so far: the rest loads as you scroll near the end. Kept across redraws (a heart or flag redraws the
  // page, which must not jump back up), not saved. Without IntersectionObserver every row is drawn at once.
  let shownRows = FIRST_ROWS;
  let rowObserver = null;
  const picked = new Set(JSON.parse(sessionStorage.getItem('pickedFilms') || '[]'));
  const tonightEnd = window.WATCHLIST_CONFIG.tonightEnd;  // the "Fits tonight" cutoff from Settings
  let tonightAvailable = [];
  // ---- Together: the lists of other profiles merged with yours (/api/together), remembered in this browser ----
  const TOGETHER_KEY = 'togetherWith';  // per profile, see profile-storage.js
  const picks = () => [...document.querySelectorAll('.together-pick')];
  const togetherIds = () => picks().filter(box => box.checked).map(box => Number(box.value));
  const savedIds = new Set(JSON.parse(local.getItem(TOGETHER_KEY) || '[]'));
  picks().forEach(box => { box.checked = savedIds.has(Number(box.value)); });  // ids of deleted profiles drop out
  let together = null;    // the answer of /api/together for `togetherFor`
  let togetherFor = '';   // "2,3|<time of your last scan>": a new scan of yours loads it again
  function loadTogether() {
    const ids = togetherIds();
    const wanted = ids.length ? `${ids.join(',')}|${state.lastScan}` : '';
    if (wanted === togetherFor) return;
    togetherFor = wanted;
    together = null;
    if (!wanted) return;
    fetch(`/api/together?with=${ids.join(',')}`)
      .then(response => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then(data => { if (togetherFor === wanted) { together = data; renderTonightPage(); } }, () => {
        if (togetherFor !== wanted) return;
        setTogether([]);
        showToast(t('Together could not load. Showing your list.'), true);
      });
  }
  function setTogether(ids) {
    picks().forEach(box => { box.checked = ids.includes(Number(box.value)); });
    local.setItem(TOGETHER_KEY, JSON.stringify(ids));
    renderTonightPage();
  }
  const members = () => together?.together?.members || [];
  const ownersFor = service => ownersOf(service, together.together.service_owners, members());
  // For the drawer and "Pick for me" while Together is on (and loaded): the partners' films, everybody's services.
  function togetherMode() {
    if (!togetherIds().length || !together?.available) return null;
    return {films: [...together.results, ...together.unavailable], own: new Set(together.subscriptions), whose: service => whose(ownersFor(service), members()[0]?.id)};
  }
  function showTogetherControls(on) {
    if (!document.getElementById('together-pop')) return;
    const names = picks().filter(box => box.checked).map(box => box.dataset.name);
    document.getElementById('together-label').textContent = on ? t('Together with {names}', {names: names.join(', ')}) : t('Watch together');
    document.getElementById('together-pop').toggleAttribute('data-active', on);
    document.getElementById('together-off').hidden = !on;
    const missing = members().filter(member => (together?.missing || []).includes(member.id));
    const country = document.getElementById('country-select').value;
    const note = document.getElementById('together-note');
    note.textContent = on ? missing.map(member => t('{name} has no recent scan for {country} — their list may be out of date.', {name: member.name, country})).join(' ') : '';
    note.hidden = !note.textContent;
  }
  // Favorites come first in every row (sortFilms 'priority'); say so when the row has one.
  const favoritesFirst = row => (row.films.some(film => state.favorites.has(filmKey(film))) ? `<span class="row-hint">${escapeHtml(t('Favorites first'))}</span>` : '');
  const rowHtml = (row, card) => `<section class="film-row" aria-labelledby="row-${escapeHtml(row.id)}"><div class="film-row-head"><h2 id="row-${escapeHtml(row.id)}">${escapeHtml(row.title)} <span class="row-count">${row.total ?? row.films.length}</span></h2>${favoritesFirst(row)}${row.href ? `<a class="film-link" href="${escapeHtml(row.href)}">${escapeHtml(t('See all'))}</a>` : ''}</div><div class="row-scroller"><button class="row-arrow row-prev" type="button" aria-label="${escapeHtml(t('Scroll {title} back', {title: row.title}))}" tabindex="-1"><i class="ti ti-chevron-left" aria-hidden="true"></i></button><div class="row-track films">${row.films.slice(0, 24).map(card).join('')}</div><button class="row-arrow row-next" type="button" aria-label="${escapeHtml(t('Scroll {title} on', {title: row.title}))}" tabindex="-1"><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div></section>`;
  // The service logos under the context line link to the grid filtered to that service (service-links.js).
  const logoOptions = () => ({logos: window.WATCHLIST_CONFIG.providerLogos || {}, logoBaseUrl: window.WATCHLIST_CONFIG.logoBaseUrl || ''});
  // Logos, Together and "Fits tonight" share one strip that scrolls sideways on a phone; the cut edges fade.
  const strip = document.getElementById('tonight-strip');
  const fadeStrip = () => {
    if (!strip) return;
    strip.classList.toggle('fade-start', strip.scrollLeft > 4);
    strip.classList.toggle('fade-end', strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 4);
  };
  strip?.addEventListener('scroll', fadeStrip, {passive: true});
  addEventListener('resize', fadeStrip);
  function showServiceLinks(html) {
    const slot = document.getElementById('tonight-services');
    if (slot) slot.innerHTML = html;
    fadeStrip();
  }
  // Together replaces the rows with "On both lists" and "One of you, unseen"; abroad and "Recently gone" are yours alone.
  function renderTogether(context) {
    const box = document.getElementById('tonight-rows');
    document.getElementById('tonight-gone').hidden = true;
    tonightAvailable = [];
    if (!together) { box.innerHTML = `<p class="empty" role="status">${escapeHtml(t('Loading your lists…'))}</p>`; return; }
    if (!together.available) { box.innerHTML = `<p class="empty">${escapeHtml(t('Your list has no scan yet. Once it has synced, Together shows your films.'))}</p>`; return; }
    const services = new Set(together.subscriptions);
    const everyone = members().length > 2;
    const {rows: [both, one], available} = togetherRows(together.results, {services, members: members().length, favorites: state.favorites, skip: new Set([...watchedKeys(), ...hiddenKeys()]), chips: tonightChips, now: Date.now() / 1000, tonightEnd});
    tonightAvailable = available;
    both.href = one.href = `/watchlist?together=${togetherIds().join(',')}`;  // the grid in Together
    const ownersOfService = service => { const owners = ownersFor(service); return {owners, text: ownerText(owners, members()[0]?.id)}; };
    document.getElementById('context-text').innerHTML = t('{films} available on the {services} you have between you', {films: filmCount(available.length), services: `<a href="/subscriptions">${serviceCount(services.size)}</a>`});
    showServiceLinks(serviceLinksHtml(services, available, {...logoOptions(), togetherIds: togetherIds(), ownersOf: ownersOfService}));
    const cardContext = {...context, selected: services, whose: togetherMode()?.whose, ownersOf: ownersOfService};
    const card = film => filmCard(film, 'Paid', cardContext);
    const onList = together.together.groups.both.length > 0;
    const empty = escapeHtml(everyone
      ? (onList ? t("No film on everyone's list fits: none runs on your services, or the quick filters keep them out.") : t("No film is on everyone's list."))
      : (onList ? t('No film on both lists fits: none runs on your services, or the quick filters keep them out.') : t('No film is on both lists.')));
    box.innerHTML = (both.films.length ? rowHtml(both, card) : `<p class="empty together-empty">${empty}</p>`) + (one.films.length ? rowHtml(one, card) : '');
    applyTonightRoving();
  }
  // A sentinel after the last drawn row; when it comes within 600px of the screen the next rows are appended
  // before it (no focus move; the roving tabindex then includes their cards).
  function watchRows(rest, draw) {
    rowObserver?.disconnect();
    rowObserver = null;
    const sentinel = document.getElementById('rows-sentinel');
    if (!sentinel) return;
    rowObserver = new IntersectionObserver((entries, observer) => {
      if (!entries.some(entry => entry.isIntersecting) || !sentinel.isConnected) return;
      const total = shownRows + rest.length;
      const next = moreRowsShown(shownRows, total);
      sentinel.insertAdjacentHTML('beforebegin', draw(rest.splice(0, next - shownRows)));
      shownRows = next;
      applyTonightRoving();
      observer.unobserve(sentinel);
      if (!rest.length) { sentinel.remove(); observer.disconnect(); return; }
      observer.observe(sentinel);  // still in reach (short rows): the fresh observation loads the next batch
    }, {rootMargin: '600px 0px'});
    rowObserver.observe(sentinel);
  }
  function renderTonightPage() {
    rowObserver?.disconnect();
    rowObserver = null;
    drawViews();
    showDeadlines(document.getElementById('deadline-banner'), window.WATCHLIST_CONFIG.deadlines, {link: true});
    loadTogether();
    const togetherOn = togetherIds().length > 0;
    showTogetherControls(togetherOn);
    document.querySelectorAll('.quick-chip').forEach(chip => chip.setAttribute('aria-pressed', String(tonightChips.has(chip.dataset.chip))));
    const context = {imageBaseUrl, providerLogos: window.WATCHLIST_CONFIG.providerLogos, logoBaseUrl: window.WATCHLIST_CONFIG.logoBaseUrl, selected: state.selected, favorites: state.favorites, compareKeys: state.compareKeys, greyKeys: new Set(), favoritesOnly: false, pageHref: location.href, country: document.getElementById('country-select').value, countryName: code => regionLabel.of(code) || code, abroadFor, abroadList, endsFrom: new Date().getHours() >= 17 ? Date.now() / 1000 : 0};  // from 17:00 the cards say when the film would end
    if (togetherOn) { renderTogether({...context, abroadList: () => []}); tonightGlow(); startPendingVote(); return; }
    const {rows, available} = tonightRows(state.films, {services: state.selected, favorites: state.favorites, skip: new Set([...watchedKeys(), ...hiddenKeys()]), chips: tonightChips, now: Date.now() / 1000, tonightEnd});
    tonightAvailable = available;
    // With the abroad switch on (remembered in this browser) a last row lists what your services have abroad.
    ensureAbroad();
    if (abroadOnFor()) {
      const shown = new Set([...available.map(filmKey), ...watchedKeys(), ...hiddenKeys()]);
      const checks = TONIGHT_CHIPS.filter(([id, , check]) => tonightChips.has(id) && check).map(([, , check]) => check);
      const list = sortFilms(abroadCandidates(shown).filter(film => checks.every(check => check(film, {services: state.selected, now: Date.now() / 1000, tonightEnd}))), 'priority', {favorites: state.favorites});
      if (list.length) rows.push({id: 'abroad', title: t('On your services abroad'), films: list, href: '/watchlist?where=abroad'});
    }
    document.getElementById('context-text').innerHTML = t('{films} available on {services}', {films: filmCount(available.length), services: `<a href="/subscriptions">${serviceCount(state.selected.size)}</a>`}) + (state.lastScan ? `<span class="context-synced"> · ${escapeHtml(t('synced {time}', {time: ago(state.lastScan)}))}</span>` : '');
    showServiceLinks(serviceLinksHtml(state.selected, available, logoOptions()));
    // Films that left a ticked service lately, with the service names ("Just left", the Top picks' reason line).
    const gone = recentlyGone(state.changes, [...state.films, ...state.unavailable], state.selected, Date.now() / 1000);
    const goneFrom = new Map(gone.map(entry => [entry.key, entry.providers]));
    // Why each Top pick is there; the card already shows the rating, so the line leaves it out.
    const topNote = film => {
      const where = includedOn(film, state.selected);
      return pickReason(film, where ? t('on {service}', {service: where}) : '', undefined, {favorites: state.favorites, gone: goneFrom, rating: false});
    };
    const section = (row, film) => (row.id === 'free' || (row.id === 'new' && !Object.values(film.providers || {}).flat().includes('flatrate')) ? 'Free' : 'Paid');
    // A service row only shows the news of its own service: "On Netflix" says nothing about Sky Go.
    const draw = list => list.map(row => {
      const rowContext = row.service ? {...context, badgeServices: new Set([row.service])} : row.id === 'top' ? {...context, cardNote: topNote} : context;
      return rowHtml(row, film => filmCard(film, section(row, film), rowContext));
    }).join('');
    // Top picks and two more rows (or as many as were loaded before this redraw); the rest loads on scrolling.
    const [first, more] = splitRows(rows, 'IntersectionObserver' in window ? shownRows : rows.length);
    document.getElementById('tonight-rows').innerHTML = draw(first)
      + (more.length ? '<div class="rows-sentinel" id="rows-sentinel" aria-hidden="true"></div>' : '')
      || (state.films.length ? `<p class="empty">${escapeHtml(t('No film fits. Tick more services or turn a quick filter off.'))}</p>`
        : `<p class="empty">${escapeHtml(t('No films yet. They appear here once your watchlist has synced.'))}</p>`);
    applyTonightRoving();
    tonightGlow();
    watchRows(more, draw);
    document.getElementById('tonight-gone').hidden = gone.length === 0;
    document.getElementById('tonight-gone-count').textContent = gone.length;
    document.getElementById('tonight-gone-list').innerHTML = gone.map(entry => {
      const title = escapeHtml(entry.title) + (entry.year ? ` (${numberText(entry.year)})` : '');
      const name = entry.film ? `<a class="film-link film-open" href="${escapeHtml(filmHref(location.href, entry.key))}" data-key="${escapeHtml(entry.key)}">${title}</a>` : title;
      return `<li>${name} · ${t('Gone from {services} {date}', {services: escapeHtml(entry.providers.join(', ')), date: new Date(entry.created * 1000).toLocaleDateString(locale(), {dateStyle: 'medium'})})} · ${escapeHtml(nowOnText(entry))}</li>`;
    }).join('');
    startPendingVote();
  }
  document.querySelector('.tonight-filters')?.addEventListener('click', event => {
    const chip = event.target.closest('.quick-chip');
    if (!chip) return;
    if (tonightChips.has(chip.dataset.chip)) tonightChips.delete(chip.dataset.chip); else tonightChips.add(chip.dataset.chip);
    local.setItem('tonightChips', JSON.stringify([...tonightChips]));
    renderTonightPage();
  });
  document.getElementById('together-pop')?.addEventListener('change', event => {
    setTogether(togetherIds());
    // With one other profile there is nothing more to choose: close the menu so it does not cover the chips.
    if (picks().length === 1) { event.currentTarget.open = false; event.currentTarget.querySelector('summary').focus(); }
  });
  document.getElementById('together-off')?.addEventListener('click', () => {
    setTogether([]);
    document.querySelector('#together-pop > summary').focus();  // the button itself hides
  });
  // Rows scroll sideways; the arrows move one screen of cards.
  document.getElementById('tonight-rows')?.addEventListener('click', event => {
    const arrow = event.target.closest('.row-arrow');
    if (!arrow) return;
    const track = arrow.parentElement.querySelector('.row-track');
    track.scrollBy({left: (arrow.classList.contains('row-next') ? 1 : -1) * track.clientWidth * 0.9, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  });
  // Films the user skipped ("Pick another") are less likely for 7 days; kept per device and profile.
  const SKIPPED_KEY = 'pickSkipped';
  const skippedFilms = () => {
    try { return pruneSkipped(JSON.parse(local.getItem(SKIPPED_KEY) || '{}'), Date.now() / 1000); } catch { return {}; }  // broken storage: start over
  };
  let current = null;  // key of the film the open "Picked for you" drawer shows
  function pickForMe(opener, skipCurrent = false) {
    navigator.vibrate?.(10);
    const skipped = skippedFilms();
    if (skipCurrent && current) skipped[current] = Math.floor(Date.now() / 1000);
    try { local.setItem(SKIPPED_KEY, JSON.stringify(skipped)); } catch { /* storage full or blocked */ }
    // Films that left a ticked service lately, with the service names (the same data as "Just left").
    const gone = new Map(recentlyGone(state.changes, [...state.films, ...state.unavailable], state.selected, Date.now() / 1000).map(entry => [entry.key, entry.providers]));
    const film = pickFilm(tonightAvailable, picked, Math.random, {favorites: state.favorites, gone, skipped});
    if (!film) { showToast(t('No film fits the quick filters.'), true); return; }
    current = filmKey(film);
    picked.add(filmKey(film));
    sessionStorage.setItem('pickedFilms', JSON.stringify([...picked]));
    showFilmDetails(filmKey(film), opener);
    // A pick is not a place in the rows: no previous / next film (showFilmDetails shows them again for the next film).
    document.querySelector('#film-details-modal .drawer-nav').hidden = true;
    // The drawer covers the button, so the reason and "Pick another" sit inside it.
    const where = includedOn(film, togetherMode()?.own || state.selected);
    const reason = pickReason(film, where ? t('on {service}', {service: where}) : '', members().length > 2 ? t("On everyone's list") : undefined, {favorites: state.favorites, gone});
    document.getElementById('film-details-content').insertAdjacentHTML('afterbegin', `<p class="pick-reason"><span>${reason ? t('Picked for you: {reason}', {reason: escapeHtml(reason)}) : t('Picked for you')}</span><button class="film-link pick-again" type="button"><i class="ti ti-dice-5" aria-hidden="true"></i> ${escapeHtml(t('Pick another'))}</button></p>`);
  }
  document.getElementById('film-details-content').addEventListener('click', event => {
    if (!event.target.closest('.pick-again')) return;
    pickForMe(detailsOpener(), true);
    // The redraw removed the focused button: focus its successor, or focus leaves the dialog and Escape stops working.
    document.querySelector('#film-details-content .pick-again')?.focus();
  });
  // "r" picks a film; only outside text fields and dialogs.
  document.addEventListener('keydown', event => {
    if (VIEW !== 'tonight' || event.key !== 'r' || event.ctrlKey || event.metaKey || event.altKey) return;
    // Not while typing or while a menu (country, profile, Together, filters) is open.
    if (event.target.closest('input, select, textarea, [contenteditable], .modal') || document.querySelector('details.filter-pop[open]:not(.is-moved)')) return;
    // Skip the last pick only while its drawer is still open: closed, its old content stays in the DOM.
    pickForMe(document.getElementById('decide-open'), Boolean(document.querySelector('#film-details-modal.show .pick-reason')));
  });
  // ---- "Help me decide": three answers, then up to three films with the reason each was picked ----
  const decideDialog = document.getElementById('decide-dialog');
  const decideSeen = new Set();
  let decideOpener = null;
  function decideAnswers() {
    const form = new FormData(document.getElementById('decide-form'));
    return {time: form.get('time'), mood: form.get('mood'), where: form.get('where'), extras: form.getAll('extra')};
  }
  function showDecided() {
    const mode = togetherMode();
    const services = mode?.own || state.selected;
    const candidates = decideCandidates(mode?.films || state.films, decideAnswers(), {services, skip: new Set([...watchedKeys(), ...hiddenKeys()]), now: Date.now() / 1000, tonightEnd});
    const films = decidePicks(candidates, decideSeen);
    document.getElementById('decide-form').hidden = true;
    document.getElementById('decide-result').hidden = false;
    document.getElementById('decide-again').hidden = candidates.length <= films.length;
    document.getElementById('decide-count').textContent = films.length
      ? (films.length === 1 ? t('The one film that fits your answers:') : t('{n} of {total} films that fit your answers:', {n: films.length, total: candidates.length}))
      : t('No film fits these answers. Change an answer, for example the time or the mood.');
    document.getElementById('decide-films').innerHTML = films.map(film => {
      // The same on every row: runtime and rating, the service as logos, then what sets the film apart.
      const included = includedOn(film, services);
      const names = (included ? included.split(', ') : rentOn(film, services)).slice(0, 3);
      const logos = window.WATCHLIST_CONFIG.providerLogos || {};
      const logo = name => (logos[name]
        ? `<img class="logo-sm" src="${escapeHtml(window.WATCHLIST_CONFIG.logoBaseUrl + logos[name])}" alt="" loading="lazy">`
        : `<span class="logo-sm logo-fallback" aria-hidden="true">${escapeHtml(initials(name))}</span>`);
      const tip = included ? t('On {services}', {services: names.join(', ')}) : t('To rent on {services}', {services: names.join(', ')});
      const where = names.length ? `<span class="decide-where" role="img" aria-label="${escapeHtml(tip)}" data-tip="${escapeHtml(tip)}">${names.map(logo).join('')}${included ? '' : `<span>${escapeHtml(t('Rent'))}</span>`}</span>` : '';
      const facts = [runtimeText(film.runtime), ratingText(ratingsOf(film)[0])].filter(Boolean).map(escapeHtml).join(' · ');
      const notes = pickNotes(film, members().length > 2 ? t("On everyone's list") : undefined, {favorites: state.favorites}).join(' · ');
      const title = escapeHtml(film.title) + (film.year ? ` (${numberText(film.year)})` : '');
      // The same small poster as in the search list.
      const thumb = film.poster_path ? `<img class="search-thumb" src="${escapeHtml(imageBaseUrl.replace('/w500', '/w92') + film.poster_path)}" alt="" loading="lazy">` : '<span class="search-thumb is-empty" aria-hidden="true"><i class="ti ti-movie"></i></span>';
      return `<li><button class="decide-film" type="button" data-key="${escapeHtml(filmKey(film))}">${thumb}<span class="decide-text"><span class="decide-title">${title}</span><span class="decide-meta">${facts}${where}</span>${notes ? `<span class="decide-reason">${escapeHtml(notes)}</span>` : ''}</span></button></li>`;
    }).join('');
    setGlow('decide-glow', document.querySelector('#decide-films li:first-child .search-thumb[src]'));
    (document.querySelector('#decide-films .decide-film') || document.getElementById('decide-back')).focus();
  }
  function showDecideForm() {
    document.getElementById('decide-result').hidden = true;
    document.getElementById('decide-form').hidden = false;
    document.querySelector('#decide-form input:checked')?.focus();
  }
  document.getElementById('decide-open')?.addEventListener('click', event => {
    decideOpener = event.currentTarget;
    document.getElementById('vote-made').hidden = true;
    showDecideForm();
    decideDialog.showModal();
  });
  document.getElementById('decide-form')?.addEventListener('submit', event => { event.preventDefault(); showDecided(); });
  document.getElementById('decide-again')?.addEventListener('click', showDecided);
  document.getElementById('decide-back')?.addEventListener('click', showDecideForm);
  document.getElementById('decide-close')?.addEventListener('click', () => decideDialog.close());
  // "Just pick one": skip the questions, one film by chance (the same as the key r).
  document.getElementById('pick-for-me')?.addEventListener('click', () => {
    toDrawer = true;
    decideDialog.close();
    pickForMe(decideOpener);
  });
  let toDrawer = false;  // 'close' fires later; opening a film must not hand the focus back to the button
  decideDialog?.addEventListener('close', () => { if (!toDrawer) decideOpener?.focus(); toDrawer = false; });
  document.getElementById('decide-films')?.addEventListener('click', event => {
    const button = event.target.closest('.decide-film');
    if (!button) return;
    toDrawer = true;
    decideDialog.close();
    showFilmDetails(button.dataset.key, decideOpener);
  });
  // ---- "Vote with someone": ten of tonight's films (Together: of everyone's) behind a link for two people.
  // The same weighted pick as "Pick for me"; the server checks each film and keeps a snapshot (web/api_vote.py).
  const VOTE_TEXT = {
    tooFew: t('Not enough films for a vote. Turn a quick filter off or tick more services.'),
    failed: t('The vote could not be made.'),
    ready: count => t('Your vote with {n} films is ready. Send the link to the other person and vote yourself; it works for 24 hours.', {n: count}),
    copied: t('Link copied.'),
    copyBlocked: t('Copying is blocked here. Copy the selected link yourself.'),
    shareTitle: t('Vote on a film with me'),
  };
  const VOTE_SIZE = 10;
  async function startVote() {
    const gone = new Map(recentlyGone(state.changes, [...state.films, ...state.unavailable], state.selected, Date.now() / 1000).map(entry => [entry.key, entry.providers]));
    const films = pickSeveral(tonightAvailable.filter(film => Number.isInteger(film.tmdb_id)), VOTE_SIZE, Math.random, {favorites: state.favorites, gone, skipped: skippedFilms()});
    if (films.length < 2) { showToast(VOTE_TEXT.tooFew, true); return; }
    const button = document.getElementById('vote-start');
    button.disabled = true;
    try {
      const response = await fetch('/api/vote', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({tmdb_ids: films.map(film => film.tmdb_id), with: togetherMode() ? togetherIds() : []})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { showToast(data.error || VOTE_TEXT.failed, true); return; }
      document.getElementById('decide-form').hidden = true;
      document.getElementById('vote-made').hidden = false;
      document.getElementById('vote-made-text').textContent = VOTE_TEXT.ready(films.length);
      document.getElementById('vote-link').value = data.url;
      document.getElementById('vote-open').href = `/vote/${encodeURIComponent(data.token)}`;
      document.getElementById('vote-share').hidden = !navigator.share;
      (navigator.share ? document.getElementById('vote-share') : document.getElementById('vote-copy')).focus();
    } catch {
      showToast(VOTE_TEXT.failed, true);
    } finally {
      button.disabled = false;
    }
  }
  document.getElementById('vote-start')?.addEventListener('click', startVote);
  document.getElementById('vote-share')?.addEventListener('click', () => {
    navigator.share({title: VOTE_TEXT.shareTitle, url: document.getElementById('vote-link').value}).catch(() => {});  // cancelled
  });
  document.getElementById('vote-copy')?.addEventListener('click', () => {
    const field = document.getElementById('vote-link');
    navigator.clipboard?.writeText(field.value).then(() => showToast(VOTE_TEXT.copied), () => { field.select(); showToast(VOTE_TEXT.copyBlocked, true); });
  });
  document.getElementById('vote-made-back')?.addEventListener('click', () => {
    document.getElementById('vote-made').hidden = true;
    showDecideForm();
  });
  // "Start a new vote" on a finished vote comes back as /?vote=new: make one as soon as the films are there.
  let pendingVote = new URL(location.href).searchParams.has('vote');
  function startPendingVote() {
    if (!pendingVote || tonightAvailable.length < 2 || (togetherIds().length && !together)) return;
    pendingVote = false;
    const url = new URL(location.href);
    url.searchParams.delete('vote');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    decideOpener = document.getElementById('decide-open');
    showDecideForm();
    decideDialog.showModal();
    startVote();
  }
  return {renderTonightPage, togetherMode};
}
