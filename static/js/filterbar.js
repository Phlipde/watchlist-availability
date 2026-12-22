// The filter bar of the watchlist page: cost, sort, age rating, "More filters", chips, counts and the address.
// Pure counting lives in filtering.js; the services menu in service-picker.js, genre/runtime/year/rating in filter-panels.js.
import {locale, genreLabel, t} from './i18n.js';
import {local} from './profile-storage.js';
import {escapeHtml} from './ui.js';
import {COST, WITHOUT, activeFilters, clearFilter, ratingFromParams, resetFilters} from './filters.js';
import {SECTION_KINDS, countVisible, facetCounts} from './filtering.js';
import {clearLink, emptyLink, linkChips, needsUnavailable, parseLink, writeLink} from './link-filters.js';
import {createBarFit} from './bar-fit.js';
import {createKeywordSearch} from './keyword.js';
import {createServicePicker} from './service-picker.js';
import {createFilterPanels} from './filter-panels.js';
export {initPopovers, keepInView} from './popovers.js';

const ALL_KINDS = ['free', 'ads', 'flatrate', 'rent'];

// Offer types a cost choice allows, for the per-service counts.
function costKinds(filters) {
  if (filters.kind !== 'all') return [filters.kind];
  return SECTION_KINDS[filters.availability] || ALL_KINDS;
}

export function createFilterBar({state, config, mySubscriptions, freeServices, rentalShops, onChange, setFavoritesOnly}) {
  const $ = id => document.getElementById(id);
  const services = createServicePicker({state, config, mySubscriptions, freeServices, rentalShops, onChange});
  const panels = createFilterPanels({state, onChange});
  let chipsOpen = false;

  // ---- cost ------------------------------------------------------------------------------------
  function setCost(value, notify = true) {
    const input = $('cost-filter');
    input.value = COST[value] ? value : 'all';
    // Only the label ("Free"), not the count beside it: the chip read "Cost: Free32".
    input.dataset.text = document.querySelector(`#cost-options input[value="${input.value}"] + .seg-text > span`).textContent;
    document.querySelector(`#cost-options input[value="${input.value}"]`).checked = true;
    if (notify) onChange();
  }
  $('cost-options').addEventListener('change', event => setCost(event.target.value));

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
    $('age-label').textContent = $('country-select')?.value === 'DE' ? 'FSK' : t('Age rating');
    $('age-chips').innerHTML = values.map(value => `<button class="chip" type="button" data-age="${escapeHtml(value)}" aria-pressed="false">${escapeHtml(value)} <span class="option-count" data-age-count="${escapeHtml(value)}"></span></button>`).join('') || `<span class="hint">${escapeHtml(t('Appears after the scan.'))}</span>`;
    setAges(ageValues().filter(value => values.includes(value)), false);
  }
  $('age-chips').addEventListener('click', event => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    const current = ageValues();
    setAges(current.includes(chip.dataset.age) ? current.filter(value => value !== chip.dataset.age) : [...document.querySelectorAll('#age-chips .chip')].map(item => item.dataset.age).filter(value => value === chip.dataset.age || current.includes(value)));
  });

  // ---- counts per option ------------------------------------------------------------------------
  // "What would I get if I picked this?": each control's counts leave that control itself out.
  function updateCounts(films, filters, context) {
    syncSort();
    // Per service: every service counted under the other filters, whatever is ticked (the picker shows "what if").
    const counts = facetCounts(films, filters, context,
      (f, c) => [{...f, mode: 'any'}, {...c, selected: new Set(films.flatMap(film => Object.keys(film.providers || {})))}],
      film => Object.entries(film.providers || {}).filter(([, kinds]) => kinds.some(kind => costKinds(filters).includes(kind))).map(([name]) => name));
    document.querySelectorAll('[data-service-count]').forEach(element => {
      const count = counts.get(element.dataset.serviceCount) || 0;
      element.textContent = count;
      element.closest('label').classList.toggle('is-empty', count === 0);
    });
    // Rent counts only rent offers of ticked services (like every tile); with no rental shop ticked it is 0, which a
    // title alone does not explain on a phone, so a line under the tiles says it (#rent-hint).
    const noShops = ![...state.selected].some(name => rentalShops.has(name));
    Object.entries(COST).forEach(([value, [availability, kind]]) => {
      const count = countVisible(films, {...filters, availability, kind}, context);
      const element = document.querySelector(`[data-cost-count="${value}"]`);
      element.textContent = count;
      const label = element.closest('label');
      const input = label.querySelector('input');
      // An option without films is switched off, except the one that is chosen (it must stay changeable).
      input.disabled = count === 0 && !input.checked;
      if (value === 'rent') document.getElementById('rent-hint').hidden = !(noShops && count === 0);
      label.title = value === 'rent' && noShops ? t('No rental shops selected. Add them in Settings > Services.')
        : input.disabled ? t('No films with the current filters') : '';
      label.classList.toggle('is-empty', count === 0);
      label.setAttribute('aria-disabled', String(input.disabled));
    });
    const ages = facetCounts(films, filters, context, (f, c) => [{...f, age: 'all'}, c], film => (film.certification ? [film.certification] : []));
    document.querySelectorAll('[data-age-count]').forEach(element => { element.textContent = ages.get(element.dataset.ageCount) || 0; });
    panels.updateCounts(films, filters, context);
  }

  // ---- chips ------------------------------------------------------------------------------------
  // Which panel holds a filter; every other one sits behind "More filters".
  const PANELS = {'runtime-filter': 'runtime-pop', 'runtime-min': 'runtime-pop', 'lb-filter': 'rating-pop', 'tmdb-filter': 'rating-pop', 'min-votes': 'rating-pop', 'only-rated': 'rating-pop', 'year-from': 'year-pop', 'year-to': 'year-pop', 'film-search': 'film-search', 'cost-filter': 'cost-options', 'where-filter': 'abroad-pop', 'favorite-status-filter': 'favorite-status-filter'};
  const insidePanel = id => Boolean($(id).closest('#more-filters') || $(PANELS[id])?.classList.contains('is-moved'));
  function openPanel(id) {
    let element = $(id);
    if (element.classList?.contains('is-moved')) element = $('more-filters');
    if (element.tagName === 'DETAILS') { element.open = true; element.querySelector('summary').focus(); return; }
    (element.querySelector?.('input:checked') || element).focus();
  }
  // Every set filter once: chip text, the panel it lives in, how to remove it, and the filters without it
  // (for "Remove X to see n" in an empty list; null for filters that only add films). Chips, the empty list and Clear all use it.
  function activeChips() {
    const subscriptions = mySubscriptions();
    const ownSelection = state.selected.size === subscriptions.size && [...subscriptions].every(name => state.selected.has(name));
    const serviceText = t('Services: {names}', {names: `${[...state.selected].sort().slice(0, 3).join(', ') || t('none')}${state.selected.size > 3 ? ` +${state.selected.size - 3}` : ''}`});
    const genre = (list, name, text) => ({attrs: `data-genre-${list}="${escapeHtml(name)}"`, text, panel: 'genre-pop', remove: () => panels.setGenre(name, null),
      without: (f, c) => [{...f, genres: {...f.genres, [list]: f.genres[list].filter(item => item !== name)}}, c]});
    return [
      ...(ownSelection ? [] : [{attrs: 'data-services', text: serviceText, panel: 'services-pop', remove: () => services.setServices(mySubscriptions()), without: (f, c) => [f, {...c, selected: new Set(mySubscriptions())}]}]),
      ...(state.favoritesOnly ? [{attrs: 'data-favorites', text: t('Only favorites'), panel: 'favorites-view', remove: () => setFavoritesOnly(false), without: (f, c) => [{...f, favoritesOnly: false}, c]}] : []),
      ...[...state.genres.include].map(name => genre('include', name, genreLabel(name))),
      ...[...state.genres.exclude].map(name => genre('exclude', name, t('No {genre}', {genre: genreLabel(name)}))),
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
    if (id === 'age-filter') setAges([], false);
    if (id === 'where-filter') local.setItem('abroadOn', '');
    onChange();
  }
  let shownChips = [];
  function updateChips() {
    shownChips = activeChips();
    // The text opens the panel the filter lives in; the x removes just this filter.
    const chips = shownChips.map(({attrs, text, panel}, index) => `<span class="filter-chip" ${attrs} data-chip="${index}"><button class="chip-open" type="button" data-panel="${panel}" aria-label="${escapeHtml(t('Change filter {name}', {name: text}))}">${escapeHtml(text)}</button><button class="chip-remove" type="button" aria-label="${escapeHtml(t('Remove filter {name}', {name: text}))}"><i class="ti ti-x" aria-hidden="true"></i></button></span>`);
    $('tools-count').textContent = chips.length ? ` · ${chips.length}` : '';
    $('sheet-chip-count').textContent = chips.length;
    $('sheet-chips').hidden = !chips.length;
    $('filter-sheet-reset').disabled = !chips.length;
    // From five chips on, only three show; the rest sit behind "+n more" (the phone sheet shows them all).
    const total = chips.length;
    const inSheet = Boolean($('filter-chips').closest('#film-filters'));
    if (total >= 5 && !chipsOpen && !inSheet) chips.splice(3, total - 3, `<button class="filter-chip chips-more" type="button" data-chips-more aria-expanded="false">${escapeHtml(t('+{n} more', {n: total - 3}))}</button>`);
    else if (total >= 5 && !inSheet) chips.push('<button class="filter-chip chips-more" type="button" data-chips-more aria-expanded="true">' + escapeHtml(t('Fewer')) + '</button>');
    if (total) chips.push('<button class="filter-chip filter-reset" type="button" data-reset-filters>' + escapeHtml(t('Remove all')) + '</button>');
    $('filter-chips').innerHTML = chips.join('');
    $('filter-chips').hidden = !chips.length;
    // Set filters inside "More filters" must not be forgotten: count them on its button and on each group.
    const set = activeFilters(document);
    const inside = set.filter(({id}) => insidePanel(id)).length;
    $('more-filters-count').textContent = inside ? `· ${inside}` : '';
    $('more-reset').hidden = !inside;
    document.querySelectorAll('.filter-group').forEach(group => {
      const count = set.filter(({id}) => group.contains($(id))).length;
      group.querySelector('.group-count').textContent = count ? `· ${count}` : '';
      group.dataset.set = String(count);
    });
    // A row with a set filter is marked (the phone sheet's rows, the desktop buttons).
    const setPanels = new Set(shownChips.map(chip => chip.panel));
    document.querySelectorAll('#film-filters > details.filter-pop').forEach(pop => pop.toggleAttribute('data-active', setPanels.has(pop.id)));
    keyword.sync();
    const setIds = new Set(set.map(({id}) => id));
    document.querySelectorAll('.field-clear').forEach(button => { button.hidden = !setIds.has(button.dataset.clears); });
  }
  // A small × beside each dropdown in the panel clears just that field.
  document.querySelectorAll('.more-filters-grid select, #keyword-filter').forEach(select => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'field-clear';
    button.hidden = true;
    button.dataset.clears = select.id;
    button.setAttribute('aria-label', t('Clear {field}', {field: select.getAttribute('aria-label') || t('field')}));
    button.innerHTML = '<i class="ti ti-x" aria-hidden="true"></i>';
    button.addEventListener('click', () => { clearFilter(select); onChange(); });
    select.closest('label, .menu-field').append(button);
  });
  const keyword = createKeywordSearch({state});

  function resetAll() {
    resetFilters(document);
    if (state.favoritesOnly) setFavoritesOnly(false);
    local.setItem('abroadOn', '');
    state.genres = {include: new Set(), exclude: new Set()};
    state.link = emptyLink();
    state.selected = new Set(mySubscriptions());
    setCost('all', false);
    setAges([], false);
    panels.reset();
    services.build();
    panels.buildGenres([...document.querySelectorAll('#genre-list input')].map(input => input.value));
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
  // In the phone sheet an open panel is a view of its own: start it at the top.
  document.addEventListener('toggle', event => {
    if (event.target.matches?.('#film-filters > details.filter-pop') && event.target.open && document.body.classList.contains('tools-open')) $('film-filters').scrollTop = 0;
  }, true);
  // The empty list: "Edit filters" opens the sheet on a phone, "More filters" elsewhere.
  $('empty-edit')?.addEventListener('click', event => {
    event.stopPropagation();
    if (getComputedStyle($('tools-toggle')).display !== 'none') $('tools-toggle').click();
    else openPanel('more-filters');
  });

  // ---- links --------------------------------------------------------------------------------------
  const own = () => {
    const subscriptions = mySubscriptions();
    return state.selected.size === subscriptions.size && [...subscriptions].every(name => state.selected.has(name));
  };
  function readUrl(params) {
    setCost(params.get('cost') || 'all', false);
    if (params.get('unavailable') === '1') $('show-unavailable').checked = true;
    // ?runtimeMin= is the old name of ?min= (stats links before 2026-12).
    panels.setRuntime(params.get('min') || params.get('runtimeMin') || 0, params.get('max') || 0, false);
    const maxVotes = /^\d+$/.test(params.get('maxvotes') || '') ? params.get('maxvotes') : '0';
    $('max-votes').value = maxVotes;
    $('max-votes').dataset.text = maxVotes === '0' ? '' : Number(maxVotes).toLocaleString(locale());
    const {lb, tmdb} = ratingFromParams(params);
    panels.setRating('lb', lb, false);
    panels.setRating('tmdb', tmdb, false);
    $('only-rated').checked = params.get('rated') === '1';
    const list = name => (params.get(name) || '').split(',').filter(value => value && value !== 'all');
    state.genres = {include: new Set(list('genre')), exclude: new Set(list('nogenre'))};
    panels.setGenreMode(params.get('genremode'), false);
    state.matchMode = params.get('match') === 'all' ? 'all' : 'any';
    state.link = parseLink(params);
    // Films that are nowhere to watch show only on request.
    if (needsUnavailable(state.link)) $('show-unavailable').checked = true;
  }
  function writeUrl(url) {
    const set = (name, value) => (value ? url.searchParams.set(name, value) : url.searchParams.delete(name));
    set('cost', $('cost-filter').value === 'all' ? '' : $('cost-filter').value);
    set('min', $('runtime-min').value === '0' ? '' : $('runtime-min').value);
    set('max', $('runtime-filter').value === '0' ? '' : $('runtime-filter').value);
    set('lb', $('lb-filter').value);
    set('tmdb', $('tmdb-filter').value);
    set('rated', $('only-rated').checked ? '1' : '');
    set('maxvotes', $('max-votes').value === '0' ? '' : $('max-votes').value);
    url.searchParams.delete('rating');
    url.searchParams.delete('runtimeMin');
    set('genre', [...state.genres.include].join(','));
    set('nogenre', [...state.genres.exclude].join(','));
    set('genremode', $('genre-mode').value === 'all' && state.genres.include.size > 1 ? 'all' : '');
    set('unavailable', $('show-unavailable').checked ? '1' : '');
    set('match', state.matchMode === 'all' ? 'all' : '');
    // The own services stay out of the link (short links; a shared link then means "the reader's own services").
    // Unticking every service writes an empty providers=, which reads back as "none" (not as the own ones).
    if (own()) url.searchParams.delete('providers');
    else url.searchParams.set('providers', [...state.selected].sort().join(','));
    writeLink(state.link, url.searchParams);
  }

  const fitBar = createBarFit({onFit: () => updateChips()});
  return {
    fitBar, activeChips, buildServicesMenu: services.build, buildGenreMenu: panels.buildGenres, buildAgeChips, setAges,
    setRatingAvailability: panels.setRatingAvailability, updateServicesButton: services.updateButton, updateCounts, updateChips, resetAll,
    setServices: services.setServices, readUrl, writeUrl,
  };
}
