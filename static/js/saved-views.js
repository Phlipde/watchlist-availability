// Saved views ("Movie night with Lea"): a name and the filters of the watchlist address, kept in this browser.
import {t} from './i18n.js';
import {local, storageFor} from './profile-storage.js';
import {pushRecent} from './recent.js';
const KEY = 'savedViews';
const RECENT_KEY = 'recentFilters';
export const RECENT_CAP = 5;
export const RECENT_DELAY = 2500;  // ms without a change before a combination counts (not every slider step)
const escape = text => String(text).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));

// Ready-made views: plain filter addresses, never stored or deleted. "Highly rated" is TMDB 7.5+ (the chip's
// threshold); "hidden gem" means at most 2,000 TMDB votes; "short" is the 90 minute runtime option. Without
// providers= a link means your own services, and seen films stay out unless asked for.
export const BUILTIN_VIEWS = [
  {name: t('Free to watch'), search: '?cost=free'},
  {name: t('Movie night'), search: '?tmdb=7.5'},
  {name: t('Short film'), search: '?max=100'},
  {name: t('Hidden gems'), search: '?tmdb=7.5&maxvotes=2000'},
  {name: t('Short but highly rated'), search: '?max=90&tmdb=7.5'},
  {name: t('Only on one of my services'), search: '?minproviders=only1'},
  {name: t('Forgotten favorites'), search: '?favorites=1&sort=oldest'},
];

export function builtinViewsHtml() {
  const rows = BUILTIN_VIEWS.map(view => `<div class="menu-row"><a class="menu-item" href="/watchlist${view.search}" data-builtin-view>${escape(view.name)}</a></div>`).join('');
  return `<div class="menu-group">${escape(t('Ready-made'))}</div>${rows}`;
}

export function loadViews(storage = local) {
  try {
    const views = JSON.parse(storage.getItem(KEY) || '[]');
    return Array.isArray(views) ? views.filter(view => typeof view?.name === 'string' && typeof view?.search === 'string') : [];
  } catch {
    return [];
  }
}

// The filters of an address without the film that is open and the scan job.
export function viewSearch(search) {
  const params = new URLSearchParams(search);
  params.delete('film');
  params.delete('scan');
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function saveView(name, search, views = loadViews(), storage = local) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return views;
  const next = [...views.filter(view => view.name !== clean), {name: clean, search: viewSearch(search)}].slice(-12);
  storage.setItem(KEY, JSON.stringify(next));
  return next;
}

// The same filters in any order: "?b=2&a=1" and "?a=1&b=2" are one combination.
export function sameSearch(a, b) {
  const norm = search => { const params = new URLSearchParams(viewSearch(search)); params.sort(); return params.toString(); };
  return norm(a) === norm(b);
}

// Filter history: the last RECENT_CAP combinations [{search, label}], newest first, kept per profile.
export function loadRecent(storage = local) {
  try {
    const list = JSON.parse(storage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter(item => typeof item?.search === 'string' && typeof item?.label === 'string') : [];
  } catch {
    return [];
  }
}

// label: the active chips in words ("Cost: Free · TMDB: 7.5+"); an address without filters is not stored.
export function pushRecentFilters(search, label, storage = local) {
  const clean = viewSearch(search);
  const list = loadRecent(storage);
  if (!clean || !label) return list;
  const next = pushRecent(list, {search: clean, label: label.slice(0, 80)}, RECENT_CAP, (a, b) => sameSearch(a.search, b.search));
  storage.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}

// The recent combinations that are not a saved or ready-made view already.
export const recentToShow = (recent, views) => recent.filter(item => ![...BUILTIN_VIEWS, ...views].some(view => sameSearch(view.search, item.search)));

let recentTimer;
// Called on every filter change; stores the combination once it has stayed put for RECENT_DELAY.
export function noteFilters(search, labelOf) {
  clearTimeout(recentTimer);
  recentTimer = setTimeout(() => pushRecentFilters(search, labelOf()), RECENT_DELAY);
}

const recentHtml = (recent, views) => {
  const rows = recentToShow(recent, views).map(item => `<div class="menu-row"><a class="menu-item" href="/watchlist${escape(item.search)}" data-recent-view>${escape(item.label)}</a></div>`).join('');
  return rows ? `<div class="menu-group">${escape(t('Recent'))}</div>${rows}` : '';
};

// "Copy to profile …": the view joins the other profile's views on this device (same name: replaced).
export function copyView(view, storage) {
  return saveView(view.name, view.search, loadViews(storage), storage);
}

// The other profiles, as the header's profile menu lists them.
const otherProfiles = () => [...document.querySelectorAll('#profile-pop [data-profile-id]')]
  .map(button => ({id: button.dataset.profileId, name: button.textContent.trim()}));

export function removeView(name, views = loadViews()) {
  const next = views.filter(view => view.name !== name);
  local.setItem(KEY, JSON.stringify(next));
  return next;
}

// The "Save view" ghost button with its small popover (name and Save), shown only while filters are set.
export function saveViewHtml(search) {
  if (!viewSearch(search)) return '';
  return '<details class="filter-pop save-pop"><summary class="btn btn-sm btn-ghost">' + escape(t('Save view')) + '</summary><div class="filter-menu menu"><form class="view-form"><label class="form-label small" for="view-name">' + escape(t('Name of the view')) + '</label><input class="form-control form-control-sm" id="view-name" maxlength="40" placeholder="' + escape(t('Name this view')) + '" autocomplete="off"><button class="btn btn-sm btn-accent" type="submit">' + escape(t('Save this view')) + '</button></form></div></details>';
}

// The saved views as a list for the "Views" dropdown: each an address, with "Copy link", "Copy to profile"
// (only when there are other profiles) and delete.
export function viewsMenuHtml(views, others = []) {
  const options = others.map(profile => `<option value="${escape(profile.id)}">${escape(profile.name)}</option>`).join('');
  return views.map(view => {
    const name = escape(view.name);
    const copy = options ? `<select class="form-select form-select-sm view-copy" data-copy-view="${name}" aria-label="${escape(t('Copy the view {name} to a profile', {name: view.name}))}"><option value="">${escape(t('Copy to…'))}</option>${options}</select>` : '';
    return `<div class="menu-row"><a class="menu-item" href="/watchlist${escape(view.search)}">${name}</a><button class="btn btn-sm btn-ghost btn-icon" type="button" data-share-view="${name}" aria-label="${escape(t('Copy the link of the view {name}', {name: view.name}))}"><i class="ti ti-link" aria-hidden="true"></i></button>${copy}<button class="btn btn-sm btn-ghost btn-icon" type="button" data-remove-view="${name}" aria-label="${escape(t('Delete the view {name}', {name: view.name}))}"><i class="ti ti-x" aria-hidden="true"></i></button></div>`;
  }).join('');
}

// Tonight: the saved views as chips; the watchlist: "Save view" (row of the active filters) and the "Views" dropdown.
export function renderViews(container, {canSave = false, search = ''} = {}) {
  if (!container) return;
  const views = loadViews();
  if (canSave) {
    const save = saveViewHtml(search);
    container.innerHTML = save;
    container.hidden = !save;
    const pop = document.getElementById('views-pop');
    if (pop) {
      const own = viewsMenuHtml(views, otherProfiles());
      document.getElementById('views-menu').innerHTML = builtinViewsHtml() + (own ? `<div class="menu-group">${escape(t('Your views'))}</div>${own}` : '') + recentHtml(loadRecent(), views);
      pop.hidden = false;
    }
    return;
  }
  const chips = views.map(view => `<span class="filter-chip saved-view"><a class="chip-open" href="/watchlist${escape(view.search)}">${escape(view.name)}</a><button class="chip-remove" type="button" data-remove-view="${escape(view.name)}" aria-label="${escape(t('Delete the view {name}', {name: view.name}))}"><i class="ti ti-x" aria-hidden="true"></i></button></span>`).join('');
  container.innerHTML = chips ? `<span class="views-label">${escape(t('Views'))}</span>${chips}` : '';
  container.hidden = !chips;
}

export function wireViews(container, getSearch, onChange, showToast = () => {}) {
  const find = name => loadViews().find(view => view.name === name);
  container?.addEventListener('submit', event => {
    event.preventDefault();
    saveView(container.querySelector('input').value, getSearch());
    onChange();
  });
  container?.addEventListener('click', async event => {
    const share = event.target.closest('[data-share-view]');
    if (share) {
      const link = `${location.origin}/watchlist${find(share.dataset.shareView)?.search || ''}`;
      try {
        await navigator.clipboard.writeText(link);
        showToast(t('Link copied.'));
      } catch {
        window.prompt(t('Copy this link:'), link);  // no clipboard over plain http in the home network
      }
      return;
    }
    const button = event.target.closest('[data-remove-view]');
    if (!button) return;
    removeView(button.dataset.removeView);
    onChange();
  });
  container?.addEventListener('change', event => {
    const select = event.target.closest('[data-copy-view]');
    const view = select && find(select.dataset.copyView);
    if (!view || !select.value) return;
    copyView(view, storageFor(localStorage, select.value));
    showToast(t('Copied to {name}.', {name: select.selectedOptions[0].textContent}));
    select.value = '';
  });
}
