// The details drawer: its content, "Other services" and abroad, paging, the ?film= address and the trailer.
import {lang, t} from './i18n.js';
import {escapeHtml} from './ui.js';
import {similarOnServices} from './similar.js';
import {favoriteFields, filmHref} from './rendering.js';
import {filmKey} from './filtering.js';
import {abroadHtml, abroadRows, countryCount, filterFlags, freeAbroadRows} from './abroad.js';
import {abroadSummary, drawerHtml, heroImages, historyHtml, seriesOrder} from './drawer.js';
import {createPreloader} from './preload.js';
import {addToWatchlist, removeFromWatchlist} from './own-list.js';
import {addSeen, removeSeen, today} from './seen.js';

export function createFilmDetails({state, results, imageBaseUrl, openModal, modalOpeners, setDrawerKey, watchedKeys, hiddenKeys, includedOn, upcomingText, toggleFavorite, updateFavoriteField, setCompared, showToast, renderFilms, reloadLatest = async () => {}, together = () => null}) {
  const pageTitle = document.title;
  // JSON, or null when the answer is not ok; an answer preloaded on hover is used when there is one (preload.js).
  const fetchJson = url => fetch(url).then(response => (response.ok ? response.json() : null));
  const saveData = Boolean(navigator.connection?.saveData);
  const preload = createPreloader({fetchJson, saveData});
  const loadJson = async url => (await preload.take(url)) || fetchJson(url);
  const historyUrl = key => `/api/changes/${encodeURIComponent(key)}`;
  const countriesUrl = tmdbId => `/api/films/${encodeURIComponent(tmdbId)}/countries`;
  // "Availability history (n)": the film's stored changes, folded, from one event on; the drawer may show another film by then.
  async function showHistory(key) {
    let events;
    try {
      events = await loadJson(historyUrl(key));
    } catch {
      return;
    }
    if (!events) return;
    const target = document.getElementById('film-history');
    if (!target || target.dataset.key !== key) return;
    target.innerHTML = historyHtml(events, Date.now() / 1000);
    target.hidden = !target.innerHTML;
  }
  // "Abroad on your services" and "Free abroad on other services": from stored scan data (no TMDB request).
  async function showElsewhere(tmdbId, key, own) {
    let byCountry;
    try {
      byCountry = await loadJson(countriesUrl(tmdbId));
    } catch {
      return;
    }
    if (!byCountry) return;
    const target = document.getElementById('film-abroad');
    // The dialog may show another film by now.
    if (!target || document.getElementById('modal-favorite-fields')?.dataset.key !== key) return;
    const regions = new Intl.DisplayNames([lang()], {type: 'region'});
    const nameOf = code => regions.of(code) || code;
    const {providerLogos, logoBaseUrl} = window.WATCHLIST_CONFIG;
    const logoOf = (name, className = 'provider-logo') => (providerLogos[name] ? `<img class="${className}" src="${escapeHtml(logoBaseUrl + providerLogos[name])}" alt="" loading="lazy">` : '');
    const region = document.getElementById('country-select').value;
    const rows = abroadRows(byCountry, own, region, nameOf);
    const free = freeAbroadRows(byCountry, own, region, nameOf);
    if (!rows.length && !free.length) return;
    target.innerHTML = abroadHtml(rows, {nameOf, logoOf, free});
    target.hidden = false;
    // The block lives inside "Other services": show that, and say in its line how many countries there are.
    const more = document.getElementById('film-more');
    more.hidden = false;
    more.querySelector('.os-abroad').textContent = abroadSummary(countryCount([...rows, ...free]));
    revealMore();
  }
  document.getElementById('film-details-content').addEventListener('click', event => {
    const more = event.target.closest('.flag-more');
    if (!more) return;
    const grid = more.closest('.abroad-row').querySelector('.flag-grid');
    grid.hidden = !grid.hidden;
    more.setAttribute('aria-expanded', String(!grid.hidden));
  });
  document.getElementById('film-details-content').addEventListener('input', event => {
    if (event.target.matches('.flag-search')) filterFlags(event.target.closest('.flag-grid'), event.target.value);
  });
  // Every ISO country name in lower case (from the browser), to keep places out of the keyword chips.
  let countryNameSet = null;
  function allCountryNames() {
    if (countryNameSet) return countryNameSet;
    const names = new Intl.DisplayNames([lang()], {type: 'region'});
    countryNameSet = new Set();
    for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      try { const name = names.of(a + b); if (name && name !== a + b) countryNameSet.add(name.toLowerCase()); } catch { /* not a region code */ }
    }
    return countryNameSet;
  }
  // The title of the hero shows in the header once it scrolls out of sight.
  let heroTitleWatcher = null;
  function watchHeroTitle() {
    heroTitleWatcher?.disconnect();
    const header = document.querySelector('#film-details-modal .modal-header');
    header.classList.remove('show-title');
    const title = document.getElementById('film-hero-title');
    if (!title || !('IntersectionObserver' in window)) { header.classList.add('show-title'); return; }
    heroTitleWatcher = new IntersectionObserver(([entry]) => header.classList.toggle('show-title', !entry.isIntersecting), {root: document.getElementById('film-details-content')});
    heroTitleWatcher.observe(title);
  }
  // Films left through Similar or the series, newest last: "‹ Back to …" returns to them. The arrows start afresh.
  const backStack = [];
  let shownKey = null;
  const outside = new Map();  // key -> film, filled by showOutsideFilm
  const findFilm = (key, mode = together()) => [...state.films, ...state.unavailable].find(item => filmKey(item) === key) || mode?.films.find(item => filmKey(item) === key);
  // Hover, focus or a touch on a card: fetch what the open drawer waits for, and warm its first pictures (not with saveData).
  const warmedPictures = new Set();
  let lastWarmed = null;
  function warm(event) {
    const key = event.target.closest?.('#results article.film[data-key], #results tr[data-key], #tonight-rows article.film[data-key]')?.dataset.key;
    if (!key || key === lastWarmed || saveData) return;
    lastWarmed = key;
    const film = findFilm(key);
    if (!film) return;
    preload.want([...(film.tmdb_id ? [countriesUrl(film.tmdb_id)] : []), historyUrl(key)]);
    if (warmedPictures.has(key) || warmedPictures.size >= 30) return;
    warmedPictures.add(key);
    for (const src of Object.values(heroImages(film, imageBaseUrl))) if (src) new Image().src = src;
  }
  ['pointerover', 'focusin', 'pointerdown'].forEach(type => document.addEventListener(type, warm, {passive: true}));
  // how: 'jump' (a film picked inside the drawer), 'back' (the back button), 'stay' (the same film redrawn) or ''.
  function showFilmDetails(key, opener = document.activeElement, how = '') {
    // Together on Tonight (tonight-page.js): the partners' films too, the members' services, whose each one is.
    const mode = together();
    const all = [...state.films, ...state.unavailable];
    const listed = findFilm(key, mode);
    // A film from the search dialog that is not on the watchlist: no address, no actions, no paging.
    const film = listed || outside.get(key);
    if (!film) return;
    const external = !listed;
    if (listed) document.dispatchEvent(new CustomEvent('film-viewed', {detail: {key, title: film.title, year: film.year, poster_path: film.poster_path}}));  // search.js lists it under "Recently viewed"
    document.querySelector('#film-details-modal .drawer-nav').hidden = external;
    const detailsOpen = document.getElementById('film-details-modal').classList.contains('show');
    if (how === 'jump' && detailsOpen && shownKey && shownKey !== key) backStack.push(shownKey);
    else if (how !== 'back' && how !== 'stay') backStack.length = 0;
    shownKey = key;
    lastWarmed = null;  // its preloaded answers are used up: the next hover loads them again
    const backFilm = backStack.length ? [...all, ...(mode?.films || [])].find(item => filmKey(item) === backStack.at(-1)) : null;
    document.getElementById('film-details-title').textContent = film.title;
    document.title = `${film.title} · ${pageTitle}`;  // the tab names the open film
    setDrawerKey(key);
    const country = document.getElementById('country-select').value;
    const regions = new Intl.DisplayNames([lang()], {type: 'region'});
    const own = mode ? mode.own : state.selected;
    const saved = state.favorites.get(key);
    const watched = watchedKeys();
    const ctx = {
      own, country, key, watched,
      regionName: regions.of(country) || country,
      regionNames: code => regions.of(code) || code,
      logos: window.WATCHLIST_CONFIG.providerLogos, logoBaseUrl: window.WATCHLIST_CONFIG.logoBaseUrl, imageBaseUrl,
      countryNames: allCountryNames(),
      isFavorite: state.favorites.has(key),
      isSeen: state.flags.get(key)?.flag === 'watched' || saved?.status === 'watched',
      isHidden: state.flags.get(key)?.flag === 'not_now' && state.flags.get(key).until > Date.now() / 1000,
      seen: state.seen.get(String(film.tmdb_id)) || [],
      today: today(),
      inCompare: state.compareKeys.has(key),
      series: film.collection ? seriesOrder(all.filter(item => item.collection === film.collection)) : [],
      similar: similarOnServices(film, state.films, own, watched),
      watchlist: all.filter(item => !watched.has(filmKey(item))),  // "Same director" / "Same cast"
      serviceOf: item => includedOn(item, own).split(', ')[0],
      keyOf: filmKey,
      releaseText: upcomingText(film),
      scanAt: state.lastScan,
      favoriteFields: saved ? favoriteFields(key, film.title, saved) : '',
      whose: mode?.whose,
      external,
      keywordLimit: matchMedia('(max-width: 800px)').matches ? 3 : 8,
      onOwnList: !external && !mode && state.ownList.has(film.tmdb_id),
    };
    const content = document.getElementById('film-details-content');
    const back = backFilm ? `<button class="drawer-back film-link" type="button" data-back><i class="ti ti-chevron-left" aria-hidden="true"></i> ${escapeHtml(t('Back to {title}', {title: backFilm.title}))}</button>` : '';
    content.innerHTML = back + drawerHtml(film, ctx);
    // Another film in an open drawer starts at the top and fades in (no motion with reduced motion).
    if (detailsOpen && how !== 'stay') {
      content.scrollTop = 0;
      content.classList.remove('is-switching');
      void content.offsetWidth;
      content.classList.add('is-switching');
      if (how) (content.querySelector('[data-back]') || document.getElementById('film-details-modal')).focus({preventScroll: true});
    }
    watchHeroTitle();
    if (film.tmdb_id) showElsewhere(film.tmdb_id, key, own);
    if (!external) showHistory(key);
    openModal('film-details-modal', opener);
    if (!external) setFilmAddress(key, !detailsOpen);
  }
  function showOutsideFilm(film, opener) {
    outside.set(filmKey(film), film);
    showFilmDetails(filmKey(film), opener);
  }
  // After "+N": scroll so "Other services" ends just above the bottom edge (or starts at the top when it is taller).
  // Called again when the abroad block has loaded into it, which makes the section taller.
  let pendingMore = false;
  const detailsModal = document.getElementById('film-details-modal');
  ['hidden.bs.modal', 'pointerdown'].forEach(type => detailsModal.addEventListener(type, () => { pendingMore = false; }));
  function revealMore() {
    const box = document.getElementById('film-more');
    const body = document.querySelector('#film-details-modal .modal-body');
    if (!pendingMore || !box || !body) return;
    const section = box.getBoundingClientRect();
    const view = body.getBoundingClientRect();
    const toBottom = section.bottom - (view.bottom - 16);
    const toTop = section.top - (view.top + 8);
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    body.scrollTo({top: body.scrollTop + Math.min(toBottom, toTop), behavior: smooth ? 'smooth' : 'auto'});
  }
  // "+N" and "Abroad" on a card open the details at "Other services".
  document.addEventListener('click', event => {
    const more = event.target.closest('[data-open-more]');
    if (!more || event.target.closest('.lstack-item')) return;  // a logo only shows its name (icons.js)
    event.preventDefault();
    // On a phone "+N" goes straight to the full-screen sheet: the list of services needs the room.
    document.getElementById('film-details-modal').classList.toggle('is-full', matchMedia('(max-width: 800px)').matches);
    showFilmDetails(more.dataset.key, more);
    const box = document.getElementById('film-more');
    if (box) box.open = true;
    pendingMore = true;
    const modal = document.getElementById('film-details-modal');
    if (modal.classList.contains('show')) revealMore();
    else modal.addEventListener('shown.bs.modal', revealMore, {once: true});
  });
  // Previous / next film of the list behind the drawer (the grid or the Tonight rows, as drawn); ← and → do the same.
  function neighbourFilm(step) {
    if (document.querySelector('#film-details-modal .drawer-nav').hidden) return;  // a search result or a pick: no list to page through
    const keys = [...new Set([...document.querySelectorAll('#results article.film[data-key], #results tr[data-key], #tonight-rows article.film[data-key]')].map(card => card.dataset.key))];
    const current = new URL(location.href).searchParams.get('film');
    const next = keys[keys.indexOf(current) + step];
    if (next !== undefined && keys.indexOf(current) >= 0) showFilmDetails(next, modalOpeners.get('film-details-modal'));
  }
  document.getElementById('film-prev').addEventListener('click', () => neighbourFilm(-1));
  document.getElementById('film-next').addEventListener('click', () => neighbourFilm(1));
  document.addEventListener('keydown', event => {
    if (!document.getElementById('film-details-modal').classList.contains('show') || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest('input, select, textarea, [contenteditable]')) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); neighbourFilm(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); neighbourFilm(1); }
  });
  // The details window has an address (?film=<key>): links open in a new tab, Back closes it, shared links open it.
  let filmPushed = false;  // opening added a history entry, so closing goes back instead of adding another
  function setFilmAddress(key, push = false) {
    const url = new URL(location.href);
    if ((url.searchParams.get('film') || null) === key) return;
    if (key) url.searchParams.set('film', key); else url.searchParams.delete('film');
    if (push) { history.pushState(history.state, '', url); filmPushed = true; } else history.replaceState(history.state, '', url);
  }
  document.getElementById('film-details-modal').addEventListener('hidden.bs.modal', () => {
    document.title = pageTitle;
    if (!new URL(location.href).searchParams.has('film')) return;
    if (filmPushed) { filmPushed = false; history.back(); } else setFilmAddress(null);
  });
  window.addEventListener('popstate', () => {
    filmPushed = false;
    const key = new URL(location.href).searchParams.get('film');
    if (key) showFilmDetails(key, results);
    else bootstrap.Modal.getInstance(document.getElementById('film-details-modal'))?.hide();
  });
  document.addEventListener('click', event => {
    const link = event.target.closest('a.film-open');
    // Middle, Ctrl, Cmd and Shift clicks keep the browser's own behaviour: a new tab or window.
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const inDrawer = link.closest('#film-details-modal');
    showFilmDetails(link.dataset.key, inDrawer ? modalOpeners.get('film-details-modal') : link, inDrawer ? 'jump' : '');
  });
  // Filters may have changed since the link was drawn; refresh it before the browser (or a screen reader) uses it.
  const refreshFilmLink = event => {
    const link = event.target.closest?.('a.film-open');
    if (link) link.href = filmHref(location.href, link.dataset.key);
  };
  document.addEventListener('pointerdown', refreshFilmLink);
  document.addEventListener('focusin', refreshFilmLink);
  // A shared ?film= link opens once the film is loaded; after the last data arrives a missing film gets a note.
  let pendingFilm = new URL(location.href).searchParams.get('film');
  function openPendingFilm(final = false) {
    if (!pendingFilm) return;
    const key = pendingFilm;
    if ([...state.films, ...state.unavailable, ...(together()?.films || [])].some(film => filmKey(film) === key)) {
      pendingFilm = null;
      // A link opened in a new tab (or the installed app) goes straight to the full-screen sheet on a phone.
      document.getElementById('film-details-modal').classList.toggle('is-full', matchMedia('(max-width: 800px)').matches);
      showFilmDetails(key, results);
    } else if (final) {
      pendingFilm = null;
      setFilmAddress(null);
      showToast(t('That film is not on this watchlist (or not in this country).'), true);
    }
  }
  results.addEventListener('click', event => {
    if (event.target.closest('button, a, input, select, textarea, label, summary, .poster-actions')) return;
    const card = event.target.closest('.film');
    if (card) showFilmDetails(card.dataset.key);
  });
  // Add a film from the search to the own watchlist, or take one off it; the grid shows it without a rescan.
  async function changeOwnList(button, adding) {
    const tmdbId = Number(button.dataset.watchlistAdd || button.dataset.tmdb);
    button.disabled = true;
    try {
      const answer = adding ? await addToWatchlist(tmdbId) : await removeFromWatchlist(tmdbId);
      if (adding) state.ownList.add(tmdbId); else state.ownList.delete(tmdbId);
      await reloadLatest();
      if (adding && !answer.shown) {
        showToast(t('Added to your watchlist. It shows after the next scan.'));
        button.textContent = t('Added');
        return;
      }
      showToast(adding ? t('Added to your watchlist.') : t('Removed from your watchlist.'));
      if (adding) showFilmDetails(String(tmdbId), button);  // now a film of the list, with its actions
      else bootstrap.Modal.getInstance(document.getElementById('film-details-modal'))?.hide();
    } catch (error) {
      showToast(error.message, true);
      button.disabled = false;
    }
  }
  document.getElementById('film-details-content').addEventListener('click', event => {
    const menuItem = event.target.closest('.drawer-more-items button');
    if (menuItem) menuItem.closest('details').open = false;  // the action is done: close "More"
    const own = event.target.closest('[data-watchlist-add], .modal-watchlist-remove');
    if (own) changeOwnList(own, own.hasAttribute('data-watchlist-add'));
    const button = event.target.closest('.modal-favorite');
    if (button) {
      event.preventDefault();
      toggleFavorite(button);
    }
    const compareButton = event.target.closest('.modal-compare');
    if (compareButton) {
      const key = compareButton.dataset.key;
      setCompared(key, !state.compareKeys.has(key));
      const label = state.compareKeys.has(key) ? t('Remove from comparison') : t('Add to comparison');
      compareButton.innerHTML = `<i class="ti ti-layout-columns" aria-hidden="true"></i><span class="tool-label">${t('Compare')}</span>`;  // a row of the "More" menu
      compareButton.title = label;
      compareButton.setAttribute('aria-label', label);
      compareButton.setAttribute('aria-pressed', String(state.compareKeys.has(key)));
    }
    if (event.target.closest('.modal-share')) {
      navigator.clipboard?.writeText(location.href).then(() => showToast(t('Link copied.')), () => showToast(t('Could not copy the link.'), true));
    }
    const more = event.target.closest('.overview-more');
    // On a phone a tap on the cut-off text opens it as well (it only expands; "less" is the button).
    const tapped = matchMedia('(max-width: 800px)').matches && event.target.closest('.overview-box.clamped .film-modal-overview');
    if (more || tapped) {
      const box = (more || tapped).closest('.overview-box');
      const button = box.querySelector('.overview-more');
      const clamped = more ? box.classList.toggle('clamped') : (box.classList.remove('clamped'), false);
      button.textContent = clamped ? t('more') : t('less');
      button.setAttribute('aria-expanded', String(!clamped));
    }
    const extra = event.target.closest('.chip-more');
    if (extra) {
      extra.parentElement.querySelectorAll('.is-extra').forEach(chip => { chip.hidden = false; });
      extra.remove();
    }
  });
  function openTrailer(trailer, opener = trailer) {
    document.getElementById('trailer-frame').src = `https://www.youtube.com/embed/${encodeURIComponent(trailer.dataset.trailer)}?autoplay=1`;
    openModal('trailer-modal', opener);
  }
  results.addEventListener('click', event => { const trailer = event.target.closest('.trailer-link'); if (trailer) openTrailer(trailer); });
  document.getElementById('film-details-content').addEventListener('click', event => {
    const trailer = event.target.closest('.trailer-link');
    if (!trailer) return;
    // Bootstrap shows one modal at a time; left open, the details would cover the player.
    // After the trailer the focus goes back to what opened the details.
    const opener = modalOpeners.get('film-details-modal');
    modalOpeners.delete('film-details-modal');
    bootstrap.Modal.getInstance(document.getElementById('film-details-modal'))?.hide();
    openTrailer(trailer, opener);
  });
  document.getElementById('trailer-modal').addEventListener('hidden.bs.modal', () => { document.getElementById('trailer-frame').src = ''; });
  // Another film of the series replaces the content; the focus later still goes back to the first opener.
  document.getElementById('film-details-content').addEventListener('click', event => {
    const pick = event.target.closest('.series-pick');
    if (pick) showFilmDetails(pick.dataset.key, modalOpeners.get('film-details-modal'), 'jump');
    if (event.target.closest('[data-back]') && backStack.length) showFilmDetails(backStack.pop(), modalOpeners.get('film-details-modal'), 'back');
  });
  document.getElementById('film-details-content').addEventListener('change', event => { if (event.target.matches('.favorite-status, .favorite-note')) updateFavoriteField(event.target).then(renderFilms); });
  // "Watched": a viewing is saved with its day, stars and note; a seen film leaves the own watchlist (the server does it).
  function filmOf(key) {
    return [...state.films, ...state.unavailable].find(item => filmKey(item) === key) || outside.get(key);
  }
  function redraw(key) {
    renderFilms();
    if (shownKey !== key || !document.getElementById('film-details-modal').classList.contains('show')) return;
    const top = content.scrollTop;
    showFilmDetails(key, undefined, 'stay');
    content.scrollTop = top;
    content.querySelector('.modal-seen')?.focus({preventScroll: true});
  }
  // A film without viewings leaves the map: its keys are the films kept off the grid.
  function dropViewing(key, id) {
    const left = (state.seen.get(key) || []).filter(item => String(item.id) !== String(id));
    if (left.length) state.seen.set(key, left); else state.seen.delete(key);
  }
  async function markSeen(key, values = {}) {
    const film = filmOf(key);
    if (!film) return;
    if (!film.tmdb_id) { showToast(t('{title}: not found on TMDB, so it cannot be marked as watched.', {title: film.title}), true); return; }
    const seenKey = String(film.tmdb_id);  // viewings are kept by TMDB id; listed films have it as their key
    // A quick mark (the w key) twice on one day is one viewing, not two.
    if (!values.seen_on && (state.seen.get(seenKey) || []).some(item => item.seen_on === today())) {
      showToast(t('{title}: already marked as watched today.', {title: film.title}), false);
      return;
    }
    try {
      const entry = await addSeen(film, values);
      state.seen.set(seenKey, [entry, ...(state.seen.get(seenKey) || [])]);
      if (entry.left_watchlist) state.ownList.delete(Number(film.tmdb_id));
      redraw(key);
      showToast(t('{title}: marked as watched.', {title: film.title}), false, async () => {
        try {
          await removeSeen(entry.id);
          if (entry.left_watchlist) { await addToWatchlist(Number(film.tmdb_id)); state.ownList.add(Number(film.tmdb_id)); }
          dropViewing(seenKey, entry.id);
          redraw(key);
        } catch (error) { showToast(error.message, true); }
      });
    } catch (error) {
      showToast(error.message, true);
    }
  }
  const content = document.getElementById('film-details-content');
  content.addEventListener('click', async event => {
    const open = event.target.closest('.modal-seen');
    const form = content.querySelector('#seen-form');
    if (open && form) {
      form.hidden = !form.hidden;
      open.setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) form.querySelector('input').focus();
    }
    if (event.target.closest('[data-seen-cancel]') && form) {
      form.hidden = true;
      content.querySelector('.modal-seen')?.setAttribute('aria-expanded', 'false');
      content.querySelector('.modal-seen')?.focus();
    }
    const remove = event.target.closest('[data-seen-remove]');
    if (remove) {
      const key = shownKey;
      try {
        await removeSeen(remove.dataset.seenRemove);
        dropViewing(String(filmOf(key)?.tmdb_id), remove.dataset.seenRemove);
        redraw(key);
        showToast(t('Viewing removed.'));
      } catch (error) { showToast(error.message, true); }
    }
  });
  content.addEventListener('submit', event => {
    if (!event.target.matches('#seen-form')) return;
    event.preventDefault();
    const data = new FormData(event.target);
    markSeen(event.target.dataset.key, {seen_on: data.get('seen_on'), rating: data.get('rating'), note: data.get('note').trim()});
  });
  return {showFilmDetails, showOutsideFilm, openPendingFilm, markSeen};
}
