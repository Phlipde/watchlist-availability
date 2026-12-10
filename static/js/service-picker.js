// The services menu of the filter bar (split out of filterbar.js). Ticks change a draft; "Apply" makes it the
// selection, "Cancel" and every other way of closing drop it. The counts beside each service come from filterbar.js.
import {escapeHtml} from './ui.js';
import {logoStackHtml} from './logo-stack.js';
import {plural, t} from './i18n.js';

export function createServicePicker({state, config, mySubscriptions, freeServices, rentalShops, onChange}) {
  const $ = id => document.getElementById(id);
  const pop = $('services-pop');
  const logos = config.providerLogos || {};
  const logo = name => (logos[name] ? `<img class="provider-logo-sm" src="${escapeHtml((config.logoBaseUrl || '') + logos[name])}" alt="" loading="lazy">` : '');
  // null while the menu is closed; {selected, matchMode} while it is open.
  let draft = null;
  const chosen = () => draft?.selected ?? state.selected;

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
  // The group names are keys (data-group); this is what the menu shows.
  function groupLabel(title) {
    return {'My subscriptions': t('My subscriptions'), Free: t('Free'), 'Rental shops': t('Rental shops'), Other: t('Other'), 'All others': t('All others')}[title] || title;
  }
  // "Only my services" (on by default) hides the long list of all others; a search looks through everything.
  function applyView() {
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
  function updateTicked() {
    const count = chosen().size;
    $('services-ticked').textContent = plural(count, {one: '{n} service ticked', other: '{n} services ticked'});
  }
  function build() {
    if (!pop.open) draft = null;
    const selected = chosen();
    $('services-list').innerHTML = groups().map(([title, names]) => `<section class="services-group" data-group="${escapeHtml(title)}"><div class="services-group-head"><h3>${escapeHtml(groupLabel(title))}</h3><button class="film-link" type="button" data-group-toggle aria-label="${escapeHtml(t('Tick or untick all in {group}', {group: groupLabel(title)}))}">${escapeHtml(t('All'))}</button></div>${names.map(name => `<label class="service-option" data-provider-label="${escapeHtml(name)}"><input type="checkbox" value="${escapeHtml(name)}"${selected.has(name) ? ' checked' : ''}>${logo(name)}<span class="provider-name">${escapeHtml(name)}${freeServices.has(name) ? `<span class="free-tag pill pill-ok" title="${escapeHtml(t('Label by this app; most titles are free on this service.'))}">${escapeHtml(t('Mostly free'))}</span>` : ''}</span><span class="option-count" data-service-count="${escapeHtml(name)}"></span></label>`).join('')}</section>`).join('')
      + `<div class="services-foot"><select class="form-select form-select-sm" id="match-mode" aria-label="${escapeHtml(t('How the ticked services are combined'))}"><option value="any">${escapeHtml(t('Films on any ticked service'))}</option><option value="all">${escapeHtml(t('Films on all ticked services'))}</option></select><a class="film-link" href="/subscriptions">${escapeHtml(t('Edit my subscriptions'))}</a></div>`
      + `<p class="hint">${escapeHtml(t('Changing services filters the list; it does not start a scan. The numbers count films under your other filters.'))}</p>`;
    $('match-mode').value = (draft ? draft.matchMode : state.matchMode) || 'any';
    applyView();
    updateButton();
    updateTicked();
  }
  function updateButton() {
    const names = [...state.selected].sort((a, b) => Number(Boolean(logos[b])) - Number(Boolean(logos[a])) || a.localeCompare(b));
    const withLogo = names.filter(name => logos[name]);
    $('services-logos').innerHTML = logoStackHtml(withLogo.map(name => ({name, kind: '', logo: (config.logoBaseUrl || '') + logos[name]})));
    $('services-label').textContent = names.length ? (withLogo.length ? String(names.length) : plural(names.length, {one: '{n} service', other: '{n} services'})) : t('No services');
    $('services-button').setAttribute('aria-label', t('Services: {n} ticked', {n: names.length}));
  }
  function tick(boxes, on) {
    boxes.forEach(box => { box.checked = on; if (on) draft.selected.add(box.value); else draft.selected.delete(box.value); });
    updateTicked();
  }
  // Opening copies the selection; closing without Apply puts the list back as it was.
  // The toggle event comes late: a tick right after opening makes the draft itself.
  const ensureDraft = () => {
    if (!draft && pop.open) draft = {selected: new Set(state.selected), matchMode: state.matchMode || 'any'};
    return draft;
  };
  pop.addEventListener('toggle', () => {
    ensureDraft();
    if (!pop.open && draft) { draft = null; build(); }
  });
  $('services-search').addEventListener('input', applyView);
  $('services-only-mine').addEventListener('change', applyView);
  $('services-menu').addEventListener('change', event => {
    if (!ensureDraft() || !event.target.closest('#services-list')) return;  // the search and the switch are no services
    if (event.target.id === 'match-mode') { draft.matchMode = event.target.value; return; }
    if (event.target.type === 'checkbox') tick([event.target], event.target.checked);
  });
  const visibleBoxes = root => [...root.querySelectorAll('.service-option:not([hidden]) input')].filter(box => !box.closest('[hidden]'));
  $('services-menu').addEventListener('click', event => {
    if (!ensureDraft()) return;
    if (event.target.closest('#tick-providers')) { tick(visibleBoxes($('services-list')), true); return; }
    if (event.target.closest('#clear-providers')) { tick([...$('services-list').querySelectorAll('input[type=checkbox]')], false); return; }
    if (event.target.closest('#services-cancel')) { close(); return; }
    if (event.target.closest('#services-apply')) {
      state.selected = draft.selected;
      state.matchMode = draft.matchMode;
      draft = null;
      close();
      onChange();
      return;
    }
    const toggle = event.target.closest('[data-group-toggle]');
    if (!toggle) return;
    // "All" ticks the whole group; when it is all ticked already, the same button unticks it.
    const boxes = visibleBoxes(toggle.closest('.services-group'));
    tick(boxes, !boxes.every(box => box.checked));
  });
  function close() {
    pop.open = false;
    build();
    $('services-button').focus();
  }
  // From outside the menu (a chip, the empty list, Together): straight to the selection.
  function setServices(names) {
    state.selected = new Set(names);
    draft = null;
    build();
    onChange();
  }
  return {build, updateButton, setServices};
}
