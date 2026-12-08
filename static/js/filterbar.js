// The filter bar of the watchlist page: services menu, cost, genres, runtime, rating, chips and counts.
// Pure counting lives in filtering.js; this module only reads and writes the bar's DOM.
import {local} from './profile-storage.js';
import {escapeHtml} from './ui.js';
import {logoStackHtml} from './logo-stack.js';
import {COST, FILTER_CONTROLS, WITHOUT, activeFilters, clearFilter, durationText, keywordSuggestions, ratingFromParams, ratingSummary, resetFilters} from './filters.js';
import {SECTION_KINDS, countVisible, facetCounts} from './filtering.js';
import {clearLink, emptyLink, linkChips, needsUnavailable, parseLink, writeLink} from './link-filters.js';
import {createBarFit} from './bar-fit.js';
export {initPopovers, keepInView} from './popovers.js';

const ALL_KINDS = ['free', 'ads', 'flatrate', 'rent'];
const RUNTIME_STEPS = [90, 120, 150];
const runtimeText = minutes => (Number(minutes) ? `Up to ${durationText(minutes)}` : 'Any length');

// Offer types a cost choice allows, for the per-service counts.
function costKinds(filters) {
  if (filters.kind !== 'all') return [filters.kind];
  return SECTION_KINDS[filters.availability] || ALL_KINDS;
}

export function createFilterBar({state, config, mySubscriptions, freeServices, rentalShops, onChange, setFavoritesOnly}) {
  const $ = id => document.getElementById(id);
  const logos = config.providerLogos || {};
  const logo = name => (logos[name] ? `<img class="provider-logo-sm" src="${escapeHtml((config.logoBaseUrl || '') + logos[name])}" alt="" loading="lazy">` : '');

  // ---- services -------------------------------------------------------------------------------
  function groups() {
    const mine = [...mySubscriptions()].sort();
    const used = new Set(mine);
    const take = names => [...names].filter(name => !used.has(name) && used.add(name)).sort();
    const free = take(freeServices);
    const rental = take(rentalShops);
    // A service ticked through a link but in none of the groups stays visible, so it can be unticked.
    const other = take(state.selected);
    const rest = take(Object.keys(logos));  // every other service TMDB knows, found by search or the switch
    return [['My subscriptions', mine], ['Free', free], ['Rental shops', rental], ['Other', other], ['All others', rest]].filter(([, names]) => names.length);
  }
  // "Only my services" (on by default) hides the long list of all others; a search looks through everything.
  function applyServicesView() {
    const query = $('services-search').value.trim().toLowerCase();
    const onlyMine = $('services-only-mine').checked;
    document.querySelectorAll('#services-menu .services-group').forEach(group => {
      let shown = 0;
      group.querySelectorAll('.service-option').forEach(option => {
        const match = !query || option.dataset.providerLabel.toLowerCase().includes(query);
        option.hidden = !match;
        if (match) shown += 1;
      });
      group.hidden = !shown || (group.dataset.group === 'All others' && onlyMine && !query);
    });
  }
  function buildServicesMenu() {
    $('services-list').innerHTML = groups().map(([title, names]) => `<section class="services-group" data-group="${escapeHtml(title)}"><div class="services-group-head"><h3>${escapeHtml(title)}</h3><button class="film-link" type="button" data-group-toggle>All</button></div>${names.map(name => `<label class="service-option" data-provider-label="${escapeHtml(name)}"><input type="checkbox" value="${escapeHtml(name)}"${state.selected.has(name) ? ' checked' : ''}>${logo(name)}<span class="provider-name">${escapeHtml(name)}${freeServices.has(name) ? '<span class="free-tag pill pill-ok" title="Label by this app; most titles are free on this service.">Mostly free</span>' : ''}</span><span class="option-count" data-service-count="${escapeHtml(name)}"></span></label>`).join('')}</section>`).join('')
      + `<div class="services-foot"><select class="form-select form-select-sm" id="match-mode" aria-label="How the ticked services are combined"><option value="any">Films on any ticked service</option><option value="all">Films on all ticked services</option></select><button class="btn btn-sm btn-outline-secondary" type="button" id="clear-providers">Untick all</button><a class="film-link" href="/subscriptions">Edit my subscriptions</a></div>`
      + '<p class="hint">Changing services filters the list; it does not start a scan.</p>';
    $('match-mode').value = state.matchMode || 'any';
    applyServicesView();
    updateServicesButton();
  }
  $('services-search').addEventListener('input', applyServicesView);
  $('services-only-mine').addEventListener('change', applyServicesView);
  function updateServicesButton() {
    const chosen = [...state.selected].sort((a, b) => Number(Boolean(logos[b])) - Number(Boolean(logos[a])) || a.localeCompare(b));
    const withLogo = chosen.filter(name => logos[name]);
    $('services-logos').innerHTML = logoStackHtml(withLogo.map(name => ({name, kind: '', logo: (config.logoBaseUrl || '') + logos[name]})));
    $('services-label').textContent = chosen.length ? (withLogo.length ? String(chosen.length) : `${chosen.length} services`) : 'No services';
    $('services-button').setAttribute('aria-label', `Services: ${chosen.length} ticked`);
  }
  $('services-menu').addEventListener('change', event => {
    if (!event.target.closest('#services-list')) return;  // the search and the switch are no services
    if (event.target.id === 'match-mode') { state.matchMode = event.target.value; onChange(); return; }
    if (event.target.type !== 'checkbox') return;
    if (event.target.checked) state.selected.add(event.target.value); else state.selected.delete(event.target.value);
    updateServicesButton();
    onChange();
  });
  $('services-menu').addEventListener('click', event => {
    if (event.target.id === 'clear-providers') { setServices([]); return; }
    const toggle = event.target.closest('[data-group-toggle]');
    if (!toggle) return;
    // "All" ticks the whole group; when it is all ticked already, the same button unticks it.
    const boxes = [...toggle.closest('.services-group').querySelectorAll('input[type=checkbox]')];
    const on = !boxes.every(box => box.checked);
    boxes.forEach(box => { box.checked = on; if (on) state.selected.add(box.value); else state.selected.delete(box.value); });
    updateServicesButton();
    onChange();
  });
  function setServices(names) {
    state.selected = new Set(names);
    buildServicesMenu();
    onChange();
  }

  // ---- cost, runtime --------------------------------------------------------------------------
  function setCost(value, notify = true) {
    const input = $('cost-filter');
    input.value = COST[value] ? value : 'all';
    // Only the label ("Free"), not the count beside it: the chip read "Cost: Free32".
    input.dataset.text = document.querySelector(`#cost-options input[value="${input.value}"] + .seg-text > span`).textContent;
    document.querySelector(`#cost-options input[value="${input.value}"]`).checked = true;
    if (notify) onChange();
  }
  $('cost-options').addEventListener('change', event => setCost(event.target.value));
  function setRuntime(minutes, notify = true) {
    const value = Math.max(0, Number(minutes) || 0);
    const input = $('runtime-filter');
    input.value = String(value);
    input.dataset.text = runtimeText(value);
    $('runtime-summary').textContent = value ? `≤ ${durationText(value)}` : '';
    const radio = document.querySelector(`#runtime-pop input[name=runtime][value="${value}"]`);
    document.querySelectorAll('#runtime-pop input[name=runtime]').forEach(item => { item.checked = item === radio; });
    if (notify) onChange();
  }
  $('runtime-pop').addEventListener('change', event => {
    if (event.target.name === 'runtime') setRuntime(event.target.value);
  });

  // ---- year (a range slider), rating and votes (chips); hidden inputs hold the values ------------------------
  const YEAR_MIN = 1920;
  const YEAR_MAX = new Date().getFullYear() + 1;
  let chipsOpen = false;
  $('year-min').max = $('year-max').max = String(YEAR_MAX);
  $('year-max').value = String(YEAR_MAX);
  function setYears(from, to, notify = true) {
    $('year-from').value = from ? String(from) : '';
    $('year-to').value = to ? String(to) : '';
    if (notify) onChange();
  }
  // Two independent minimums, Letterboxd and TMDB; a film must pass every one that is set.
  const RATING_SOURCES = ['lb', 'tmdb'];
  function setRating(source, value, notify = true) {
    const input = $(`${source}-filter`);
    input.value = value;
    input.dataset.text = value ? `${value}+` : '';
    if (notify) onChange();
  }
  function setVotes(value, notify = true) {
    const input = $('min-votes');
    input.value = value;
    const chip = document.querySelector(`#votes-chips [data-votes="${value}"]`);
    input.dataset.text = value === '0' ? '' : chip ? chip.textContent.trim() : `${value}+`;
    if (notify) onChange();
  }
  // The panels show what the hidden inputs say; this runs after every change, link and reset.
  function syncRanges() {
    const from = Number($('year-from').value) || 0;
    const to = Number($('year-to').value) || 0;
    $('year-min').value = String(from || YEAR_MIN);
    $('year-max').value = String(to || YEAR_MAX);
    $('year-text').textContent = from || to ? `${from || 'Any'} – ${to || 'now'}` : 'Any year';
    $('year-summary').textContent = from || to ? `${from || ''}–${to || ''}` : '';
    $('year-reset').hidden = !(from || to);
    RATING_SOURCES.forEach(source => {
      const value = $(`${source}-filter`).value;
      document.querySelectorAll(`#rating-chips-${source} [data-rating]`).forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.rating === `${source}:${value}`)));
      $(`${source}-reset`).hidden = !value;
    });
    $('tmdb-note').hidden = !Number($('tmdb-filter').value);
    const votes = $('min-votes').value;
    const votesChip = document.querySelector(`#votes-chips [data-votes="${votes}"]`);
    $('min-votes').dataset.text = votes === '0' ? '' : votesChip ? votesChip.textContent.trim() : `${votes}+`;
    document.querySelectorAll('#votes-chips .chip').forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.votes === votes)));
    $('rating-summary').textContent = ratingSummary($('lb-filter').value, $('tmdb-filter').value, votes === '0' ? '' : $('min-votes').dataset.text);
  }
  ['year-min', 'year-max'].forEach(id => $(id).addEventListener('input', () => {
    // The handles cannot cross: the one being moved pushes the other.
    let low = Number($('year-min').value);
    let high = Number($('year-max').value);
    if (low > high) { if (id === 'year-min') high = low; else low = high; }
    setYears(low > YEAR_MIN ? low : '', high < YEAR_MAX ? high : '');
  }));
  $('year-reset').addEventListener('click', () => setYears('', ''));
  $('rating-pop').addEventListener('click', event => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    if (chip.dataset.votes !== undefined) { setVotes(chip.dataset.votes); return; }
    const [source, value] = chip.dataset.rating.split(':');
    setRating(source, chip.getAttribute('aria-pressed') === 'true' ? '' : value);
  });
  RATING_SOURCES.forEach(source => {
    $(`${source}-reset`).addEventListener('click', () => setRating(source, ''));
  });
  // Letterboxd ratings arrive with the first scan after an update; until then only TMDB can be used.
  function setRatingAvailability(rated) {
    document.querySelectorAll('#rating-chips-lb .chip').forEach(item => { item.disabled = !rated; });
    if (!rated && $('lb-filter').value) setRating('lb', '', false);
  }

  // ---- sort: a menu of radios with one line of explanation each; the hidden #sort-order holds the value ---------
  function syncSort() {
    const value = $('sort-order').value;
    const radio = document.querySelector(`#sort-menu input[value="${value}"]`) || document.querySelector('#sort-menu input');
    document.querySelectorAll('#sort-menu input').forEach(item => { item.checked = item === radio; });
    $('sort-summary').textContent = radio.nextElementSibling.querySelector('.sort-name').textContent;
  }
  $('sort-menu').addEventListener('change', event => {
    $('sort-order').value = event.target.value;
    syncSort();
    $('sort-order').dispatchEvent(new Event('change', {bubbles: true}));
    $('sort-pop').open = false;
    $('sort-button').focus();
  });

  // ---- age rating: chips, several can be chosen; the hidden #age-filter holds "all" or "6,12" -----------------
  const ageValues = () => ($('age-filter').value === 'all' ? [] : $('age-filter').value.split(','));
  function setAges(values, notify = true) {
    const input = $('age-filter');
    input.value = values.length ? values.join(',') : 'all';
    input.dataset.text = values.join(', ');
    document.querySelectorAll('#age-chips .chip').forEach(chip => chip.setAttribute('aria-pressed', String(values.includes(chip.dataset.age))));
    if (notify) onChange();
  }
  // `values` come from the films, sorted young to old.
  function buildAgeChips(values) {
    $('age-label').textContent = $('country-select')?.value === 'DE' ? 'FSK' : 'Age rating';
    $('age-chips').innerHTML = values.map(value => `<button class="chip" type="button" data-age="${escapeHtml(value)}" aria-pressed="false">${escapeHtml(value)} <span class="option-count" data-age-count="${escapeHtml(value)}"></span></button>`).join('') || '<span class="hint">Appears after the scan.</span>';
    setAges(ageValues().filter(value => values.includes(value)), false);
  }
  $('age-chips').addEventListener('click', event => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    const current = ageValues();
    setAges(current.includes(chip.dataset.age) ? current.filter(value => value !== chip.dataset.age) : [...document.querySelectorAll('#age-chips .chip')].map(item => item.dataset.age).filter(value => value === chip.dataset.age || current.includes(value)));
  });

  // ---- genres -----------------------------------------------------------------------------------
  function buildGenreMenu(genres) {
    $('genre-list').innerHTML = genres.map(genre => {
      const name = escapeHtml(genre);
      const excluded = state.genres.exclude.has(genre);
      return `<div class="genre-option${excluded ? ' is-excluded' : ''}"><label><input type="checkbox" value="${name}"${state.genres.include.has(genre) ? ' checked' : ''}> <span>${name}</span> <span class="option-count" data-genre-count="${name}"></span></label><button class="genre-exclude" type="button" data-genre="${name}" aria-pressed="${excluded}" aria-label="Exclude ${name}">No</button></div>`;
    }).join('') || '<p class="hint">Genres appear after the scan.</p>';
    updateGenreSummary();
  }
  function updateGenreSummary() {
    const included = [...state.genres.include];
    const excluded = [...state.genres.exclude];
    $('genre-summary').textContent = [included.length ? included.length === 1 ? included[0] : `${included.length}` : '', excluded.length ? `no ${excluded.length === 1 ? excluded[0] : excluded.length}` : ''].filter(Boolean).join(', ');
  }
  function setGenre(genre, mode) {
    state.genres.include.delete(genre);
    state.genres.exclude.delete(genre);
    if (mode) state.genres[mode].add(genre);
    const row = [...document.querySelectorAll('#genre-list .genre-option')].find(item => item.querySelector('input').value === genre);
    if (row) {
      row.querySelector('input').checked = mode === 'include';
      row.classList.toggle('is-excluded', mode === 'exclude');
      row.querySelector('.genre-exclude').setAttribute('aria-pressed', String(mode === 'exclude'));
    }
    updateGenreSummary();
    onChange();
  }
  $('genre-list').addEventListener('click', event => {
    const exclude = event.target.closest('.genre-exclude');
    if (exclude) { setGenre(exclude.dataset.genre, state.genres.exclude.has(exclude.dataset.genre) ? null : 'exclude'); return; }
    // Alt-click on a genre excludes it, as a shortcut for the "No" button.
    const label = event.target.closest('label');
    if (label && event.altKey) {
      event.preventDefault();
      const genre = label.querySelector('input').value;
      setGenre(genre, state.genres.exclude.has(genre) ? null : 'exclude');
    }
  });
  $('genre-list').addEventListener('change', event => {
    if (event.target.type === 'checkbox') setGenre(event.target.value, event.target.checked ? 'include' : null);
  });

  // ---- counts per option ------------------------------------------------------------------------
  // "What would I get if I picked this?": each control's counts leave that control itself out.
  function updateCounts(films, filters, context) {
    syncSort();
    const services = facetCounts(films, filters, context,
      (f, c) => [{...f, mode: 'any'}, {...c, selected: new Set(films.flatMap(film => Object.keys(film.providers || {})))}],
      film => Object.entries(film.providers || {}).filter(([, kinds]) => kinds.some(kind => costKinds(filters).includes(kind))).map(([name]) => name));
    document.querySelectorAll('[data-service-count]').forEach(element => {
      const count = services.get(element.dataset.serviceCount) || 0;
      element.textContent = count;
      element.closest('label').classList.toggle('is-empty', count === 0);
    });
    Object.entries(COST).forEach(([value, [availability, kind]]) => {
      const count = countVisible(films, {...filters, availability, kind}, context);
      const element = document.querySelector(`[data-cost-count="${value}"]`);
      element.textContent = count;
      const label = element.closest('label');
      const input = label.querySelector('input');
      // An option without films is switched off, except the one that is chosen (it must stay changeable).
      input.disabled = count === 0 && !input.checked;
      label.title = value === 'rent' && rentalShops.size === 0 ? 'No rental shops selected. Add them in Settings > Services.'
        : input.disabled ? 'No films with the current filters' : value === 'all' ? 'Films can be in several groups' : '';
      label.classList.toggle('is-empty', count === 0);
      label.setAttribute('aria-disabled', String(input.disabled));
    });
    const genres = facetCounts(films, filters, context, (f, c) => [{...f, genres: {include: [], exclude: []}}, c], film => film.genres || []);
    document.querySelectorAll('[data-genre-count]').forEach(element => {
      const count = genres.get(element.dataset.genreCount) || 0;
      element.textContent = count;
      element.closest('.genre-option').classList.toggle('is-empty', count === 0);
    });
    const ages = facetCounts(films, filters, context, (f, c) => [{...f, age: 'all'}, c], film => (film.certification ? [film.certification] : []));
    document.querySelectorAll('[data-age-count]').forEach(element => { element.textContent = ages.get(element.dataset.ageCount) || 0; });
    const runtimes = facetCounts(films, filters, context, (f, c) => [{...f, maxRuntime: 0}, c],
      film => ['0', ...RUNTIME_STEPS.filter(step => film.runtime > 0 && film.runtime <= step).map(String)]);
    document.querySelectorAll('[data-runtime-count]').forEach(element => {
      const count = runtimes.get(element.dataset.runtimeCount) || 0;
      element.textContent = count;
      element.closest('label').classList.toggle('is-empty', count === 0);
    });
    // Each source's chips count with the other source's minimum applied, and without its own.
    RATING_SOURCES.forEach(source => {
      const keys = [...document.querySelectorAll(`#rating-chips-${source} [data-rating]`)].map(chip => chip.dataset.rating);
      const own = source === 'lb' ? {minLetterboxd: 0} : {minRating: 0};
      const counts = facetCounts(films, filters, context, (f, c) => [{...f, ...own}, c], film => keys
        .filter(key => Number(source === 'lb' ? film.letterboxd_rating : film.rating) >= Number(key.split(':')[1])));
      document.querySelectorAll(`[data-rating-count^="${source}:"]`).forEach(element => { element.textContent = counts.get(element.dataset.ratingCount) || 0; });
    });
    syncRanges();
  }

  // ---- chips ------------------------------------------------------------------------------------
  // Which panel holds a filter; every other one sits behind "Filters".
  const PANELS = {'runtime-filter': 'runtime-pop', 'lb-filter': 'rating-pop', 'tmdb-filter': 'rating-pop', 'min-votes': 'rating-pop', 'year-from': 'year-pop', 'year-to': 'year-pop', 'film-search': 'film-search', 'cost-filter': 'cost-options', 'where-filter': 'abroad-toggle', 'favorite-status-filter': 'favorite-status-filter'};
  const insidePanel = id => Boolean($(id).closest('#more-filters') || $(PANELS[id])?.classList.contains('is-moved'));
  function openPanel(id) {
    let element = $(id);
    if (element.classList?.contains('is-moved')) element = $('more-filters');
    if (element.tagName === 'DETAILS') { element.open = true; element.querySelector('summary').focus(); return; }
    (element.querySelector?.('input:checked') || element).focus();
  }
  // Every set filter once: chip text, the panel it lives in, how to remove it, and the filters without it
  // (for "Without X: n" in an empty list; null for filters that only add films). Chips, the empty list and Clear all use it.
  function activeChips() {
    const subscriptions = mySubscriptions();
    const ownSelection = state.selected.size === subscriptions.size && [...subscriptions].every(name => state.selected.has(name));
    const services = `Services: ${[...state.selected].sort().slice(0, 3).join(', ') || 'none'}${state.selected.size > 3 ? ` +${state.selected.size - 3}` : ''}`;
    const genre = (list, name, text) => ({attrs: `data-genre-${list}="${escapeHtml(name)}"`, text, panel: 'genre-pop', remove: () => setGenre(name, null),
      without: (f, c) => [{...f, genres: {...f.genres, [list]: f.genres[list].filter(item => item !== name)}}, c]});
    return [
      ...(ownSelection ? [] : [{attrs: 'data-services', text: services, panel: 'services-pop', remove: () => setServices(mySubscriptions()), without: (f, c) => [f, {...c, selected: new Set(mySubscriptions())}]}]),
      ...(state.favoritesOnly ? [{attrs: 'data-favorites', text: 'Only favorites', panel: 'favorites-view', remove: () => setFavoritesOnly(false), without: (f, c) => [{...f, favoritesOnly: false}, c]}] : []),
      ...[...state.genres.include].map(name => genre('include', name, name)),
      ...[...state.genres.exclude].map(name => genre('exclude', name, `No ${name}`)),
      ...activeFilters(document).map(({id, label, text}) => ({
        attrs: `data-filter-id="${id}"`, text: text ? `${label}: ${text}` : label, panel: PANELS[id] || 'more-filters', remove: () => removeControl(id),
        // "Here and abroad" only adds films, so leaving it out brings none back.
        without: WITHOUT[id] && !(id === 'where-filter' && $(id).value === 'both') ? (f, c) => [{...f, ...WITHOUT[id]}, c] : null,
      })),
      ...linkChips(state.link).map(({key, text}) => ({attrs: `data-link="${key}"`, text, panel: 'more-filters', remove: () => { state.link = clearLink(state.link, key); onChange(); }, without: (f, c) => [{...f, link: clearLink(f.link, key)}, c]})),
    ];
  }
  function removeControl(id) {
    clearFilter($(id));
    if (id === 'cost-filter') setCost('all', false);
    if (id === 'runtime-filter') setRuntime(0, false);
    if (id === 'age-filter') setAges([], false);
    if (id === 'where-filter') local.setItem('abroadOn', '');
    onChange();
  }
  let shownChips = [];
  function updateChips() {
    shownChips = activeChips();
    // The text opens the panel the filter lives in; the x removes just this filter.
    const chips = shownChips.map(({attrs, text, panel}, index) => `<span class="filter-chip" ${attrs} data-chip="${index}"><button class="chip-open" type="button" data-panel="${panel}" aria-label="Change filter ${escapeHtml(text)}">${escapeHtml(text)}</button><button class="chip-remove" type="button" aria-label="Remove filter ${escapeHtml(text)}"><i class="ti ti-x" aria-hidden="true"></i></button></span>`);
    $('tools-count').textContent = chips.length ? ` · ${chips.length}` : '';
    // From five chips on, only three show; the rest sit behind "+n more".
    const total = chips.length;
    if (total >= 5 && !chipsOpen) chips.splice(3, total - 3, `<button class="filter-chip chips-more" type="button" data-chips-more aria-expanded="false">+${total - 3} more</button>`);
    else if (total >= 5) chips.push('<button class="filter-chip chips-more" type="button" data-chips-more aria-expanded="true">Fewer</button>');
    if (total) chips.push('<button class="filter-chip filter-reset" type="button" data-reset-filters>Clear filters</button>');
    $('filter-chips').innerHTML = chips.join('');
    $('filter-chips').hidden = !chips.length;
    // Set filters inside "Filters" must not be forgotten: count them on its button.
    const inside = activeFilters(document).filter(({id}) => insidePanel(id)).length;
    $('more-filters-count').textContent = inside ? `· ${inside}` : '';
    $('more-reset').hidden = !inside;
    document.querySelectorAll('.filter-group').forEach(group => {
      const set = activeFilters(document).filter(({id}) => group.contains($(id))).length;
      group.querySelector('.group-count').textContent = set ? `· ${set}` : '';
      group.dataset.set = String(set);
    });
    syncKeyword();
    const setIds = new Set(activeFilters(document).map(({id}) => id));
    document.querySelectorAll('.field-clear').forEach(button => { button.hidden = !setIds.has(button.dataset.clears); });
  }
  // A small × beside each dropdown in the panel clears just that field.
  document.querySelectorAll('.more-filters-grid select, #keyword-filter').forEach(select => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'field-clear';
    button.hidden = true;
    button.dataset.clears = select.id;
    button.setAttribute('aria-label', `Clear ${select.getAttribute('aria-label') || 'field'}`);
    button.innerHTML = '<i class="ti ti-x" aria-hidden="true"></i>';
    button.addEventListener('click', () => { clearFilter(select); onChange(); });
    select.closest('label, .menu-field').append(button);
  });
  // ---- keyword: type-ahead over the keywords on at least 3 films; hidden #keyword-filter holds the value ----------
  const kwInput = $('keyword-search');
  const kwList = $('keyword-list');
  let kwActive = -1;
  const kwValue = () => {
    const hidden = $('keyword-filter');
    return hidden.dataset.pending || (hidden.value === 'all' ? '' : hidden.value);
  };
  function syncKeyword() {
    if (document.activeElement !== kwInput) kwInput.value = kwValue();
  }
  function kwClose() {
    kwList.hidden = true;
    kwInput.setAttribute('aria-expanded', 'false');
    kwInput.removeAttribute('aria-activedescendant');
    kwActive = -1;
  }
  function kwOpen(typed) {
    const found = keywordSuggestions(state.films, typed);
    kwList.innerHTML = found.map(({word, count}, index) => `<li role="option" id="keyword-option-${index}" data-word="${escapeHtml(word)}"><span>${escapeHtml(word)}</span><span class="option-count">${count}</span></li>`).join('');
    kwActive = -1;
    kwInput.removeAttribute('aria-activedescendant');
    kwList.hidden = !found.length;
    kwInput.setAttribute('aria-expanded', String(found.length > 0));
  }
  function kwSet(word) {
    const hidden = $('keyword-filter');
    delete hidden.dataset.pending;
    hidden.value = word || 'all';
    kwInput.value = word;
    kwClose();
    hidden.dispatchEvent(new Event('input', {bubbles: true}));
  }
  function kwMark(index) {
    const options = [...kwList.children];
    if (!options.length) return;
    kwActive = (index + options.length) % options.length;
    options.forEach((option, at) => option.setAttribute('aria-selected', String(at === kwActive)));
    kwInput.setAttribute('aria-activedescendant', options[kwActive].id);
    options[kwActive].scrollIntoView({block: 'nearest'});
  }
  kwInput.addEventListener('focus', () => kwOpen(kwValue() === kwInput.value ? '' : kwInput.value));
  kwInput.addEventListener('input', () => {
    if (!kwInput.value.trim() && kwValue()) kwSet('');
    kwOpen(kwInput.value);
  });
  kwInput.addEventListener('blur', () => { kwClose(); kwInput.value = kwValue(); });
  kwInput.addEventListener('keydown', event => {
    const open = !kwList.hidden;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!open) kwOpen(kwInput.value === kwValue() ? '' : kwInput.value);
      if (!kwList.hidden) { kwMark(kwActive + (event.key === 'ArrowDown' ? 1 : -1)); event.preventDefault(); event.stopPropagation(); }
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      const option = kwList.children[Math.max(kwActive, 0)];
      if (option) kwSet(option.dataset.word);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();  // closes the suggestions, not the whole panel
      kwClose();
    }
  });
  // mousedown, not click: the field must not lose focus (and close the list) before the choice lands.
  kwList.addEventListener('mousedown', event => {
    event.preventDefault();
    const option = event.target.closest('li');
    if (option) kwSet(option.dataset.word);
  });

  function resetAll() {
    resetFilters(document);
    if (state.favoritesOnly) setFavoritesOnly(false);
    local.setItem('abroadOn', '');
    state.genres = {include: new Set(), exclude: new Set()};
    state.link = emptyLink();
    state.selected = new Set(mySubscriptions());
    setCost('all', false);
    setRuntime(0, false);
    setRating('lb', '', false);
    setRating('tmdb', '', false);
    setVotes('0', false);
    setAges([], false);
    buildServicesMenu();
    buildGenreMenu([...document.querySelectorAll('#genre-list input')].map(input => input.value));
    onChange();
  }
  // "Reset" in the panel clears only what is set inside it.
  // The group with a set filter opens with the panel; the others stay folded.
  $('more-filters').addEventListener('toggle', () => {
    if ($('more-filters').open) document.querySelectorAll('.filter-group').forEach(group => { group.open = Number(group.dataset.set) > 0; });
  });
  $('more-reset').addEventListener('click', () => {
    activeFilters(document).filter(({id}) => insidePanel(id)).forEach(({id}) => clearFilter($(id)));
    setAges([], false);
    onChange();
  });
  $('filter-chips').addEventListener('click', event => {
    const open = event.target.closest('.chip-open');
    if (open) { event.stopPropagation(); openPanel(open.dataset.panel); return; }  // else the outside-click rule closes it again
    if (event.target.closest('[data-chips-more]')) { chipsOpen = !chipsOpen; updateChips(); return; }
    if (event.target.closest('[data-reset-filters]')) { resetAll(); return; }
    const button = event.target.closest('.chip-remove')?.closest('.filter-chip');
    if (button) shownChips[button.dataset.chip]?.remove();
  });

  // ---- links --------------------------------------------------------------------------------------
  function readUrl(params) {
    setCost(params.get('cost') || 'all', false);
    if (params.get('unavailable') === '1') $('show-unavailable').checked = true;
    setRuntime(params.get('max') || 0, false);
    const maxVotes = /^\d+$/.test(params.get('maxvotes') || '') ? params.get('maxvotes') : '0';
    $('max-votes').value = maxVotes;
    $('max-votes').dataset.text = maxVotes === '0' ? '' : Number(maxVotes).toLocaleString('en');
    const {lb, tmdb} = ratingFromParams(params);
    setRating('lb', lb, false);
    setRating('tmdb', tmdb, false);
    const list = name => (params.get(name) || '').split(',').filter(value => value && value !== 'all');
    state.genres = {include: new Set(list('genre')), exclude: new Set(list('nogenre'))};
    state.matchMode = params.get('match') === 'all' ? 'all' : 'any';
    state.link = parseLink(params);
    // Films that are nowhere to watch show only on request.
    if (needsUnavailable(state.link)) $('show-unavailable').checked = true;
  }
  function writeUrl(url) {
    const set = (name, value) => (value ? url.searchParams.set(name, value) : url.searchParams.delete(name));
    set('cost', $('cost-filter').value === 'all' ? '' : $('cost-filter').value);
    set('max', $('runtime-filter').value === '0' ? '' : $('runtime-filter').value);
    set('lb', $('lb-filter').value);
    set('tmdb', $('tmdb-filter').value);
    set('maxvotes', $('max-votes').value === '0' ? '' : $('max-votes').value);
    url.searchParams.delete('rating');
    set('genre', [...state.genres.include].join(','));
    set('nogenre', [...state.genres.exclude].join(','));
    set('unavailable', $('show-unavailable').checked ? '1' : '');
    set('match', state.matchMode === 'all' ? 'all' : '');
    writeLink(state.link, url.searchParams);
  }

  const fitBar = createBarFit({onFit: () => updateChips()});
  return {fitBar, activeChips, buildServicesMenu, buildGenreMenu, buildAgeChips, setAges, setRatingAvailability, updateServicesButton, updateCounts, updateChips, resetAll, setServices, readUrl, writeUrl};
}

