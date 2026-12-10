// The stats page's service table: filter bar, sortable columns, an open row with the best films, state in the URL.
import {escapeHtml} from './ui.js';
import {locale, plural, t} from './i18n.js';
import {TYPES, activeFilters, DEFAULTS, filterServices, parseState, sortServices, stateToSearch} from './service-table.js';

const STATUS = {own: [t('Your subscription'), 'pill-ok'], other: [t('Not subscribed'), 'pill-neutral'], free: [t('Free'), 'pill-ok'], store: [t('Rent or buy'), 'pill-neutral']};
const ROWS = 15;
const dash = count => (count ? String(count) : '–');
const currency = document.body.dataset.currency;  // empty outside the eurozone: then only the number
const decimals = (value, digits = 2) => value.toLocaleString(locale(), {minimumFractionDigits: digits, maximumFractionDigits: digits});
const money = value => (value === null ? '–' : `~${decimals(value)}${currency ? ` ${currency}` : ''}`);
const COST = t('{currency} per film you would lose', {currency: currency || t('Cost')});
const TIP_HOURS = t('Estimate: the running times of its films added up. A film without a running time counts as 0.');
const poster = (base, path) => (path ? `<img src="${escapeHtml(base.replace('/w500', '/w92'))}${escapeHtml(path)}" alt="" width="40" height="60" loading="lazy">` : '<span class="svc-no-poster" aria-hidden="true"></span>');

export function mountServiceTable(root, services, {total, imageBaseUrl}) {
  const state = parseState(location.search);
  const hasPrices = services.some(item => item.costPerLostFilm !== null);
  const columns = [
    ['name', t('Service')], ['status', t('Status')], ['films', t('Films')], ['exclusive', t('Nowhere else'), t('Films no other service streams: not free, not with ads, not by subscription')],
    ['hours', t('Hours'), TIP_HOURS], ['free', t('Free')], ['ads', t('Ads')], ['subscription', t('Subscr.')], ['rent', t('Rent')], ['rating', t('Ø rating'), t('Average Letterboxd rating of its films')],
    ...(hasPrices ? [['cost', COST, t('Estimate: your monthly price divided by the films only here: none of your other services has them and none is free elsewhere (as on Subscriptions)')]] : []),
  ];
  const max = Math.max(...services.map(item => item.films), 1);
  const open = new Set();

  root.innerHTML = `<h2 class="h4 mt-4" id="svc-title">${t('Services')}</h2>
    <p class="hint">${t('Every service with a film from the watchlist. Click a row for its best films.')}</p>
    <details class="svc-filters" id="svc-filters"><summary id="svc-filters-summary">${t('Filters')}</summary>
      <div class="svc-bar" role="search" aria-label="${t('Filter services')}">
        <input class="form-control" id="svc-q" type="search" placeholder="${t('Search services…')}" aria-label="${t('Search services')}">
        <label class="svc-field">${t('Type')} <select class="form-select form-select-sm" id="svc-type">${TYPES.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
        <label class="svc-switch"><input type="checkbox" role="switch" id="svc-mine"> ${t('Only my subscriptions')}</label>
        <label class="svc-switch"><input type="checkbox" role="switch" id="svc-excl"> ${t('Only with films nowhere else')}</label>
        <label class="svc-field">${t('At least {field} films', {field: '<input class="form-control" id="svc-min" type="number" min="1" step="1" inputmode="numeric">'})}</label>
        <button class="btn btn-sm btn-ghost" id="svc-reset" type="button" hidden>${t('Reset filters')}</button>
      </div>
    </details>
    <p class="hint" id="svc-count" aria-live="polite"></p>
    <div class="svc-wrap"><table class="status-table stats-table svc-table" id="svc-table"></table></div>
    <button class="btn btn-sm btn-outline-secondary" id="svc-all" type="button" hidden></button>`;
  const $ = id => root.querySelector(`#${id}`);

  const header = () => `<thead><tr>${columns.map(([key, label, hint]) => {
    const active = state.sort === key;
    const arrow = active ? `<i class="ti ti-arrow-${state.dir === 'asc' ? 'up' : 'down'}" aria-hidden="true"></i>` : '';
    return `<th scope="col" aria-sort="${active ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"${hint ? ` title="${escapeHtml(hint)}"` : ''}><button class="svc-sort" type="button" data-sort="${key}">${escapeHtml(label)}${arrow}</button></th>`;
  }).join('')}</tr></thead>`;

  const detail = item => {
    const films = item.topFilms.map(film => `<li><a href="/watchlist?film=${encodeURIComponent(film.key)}">${poster(imageBaseUrl, film.poster_path)}<span>${escapeHtml(film.title)}${film.year ? ` <span class="muted">(${escapeHtml(String(film.year))})</span>` : ''}</span></a></li>`).join('');
    const plans = item.plans.length > 1 ? `<p class="hint">${t('Plans: {plans}', {plans: escapeHtml(item.plans.join(', '))})}</p>` : '';
    return `${plans}${films ? `<ol class="svc-top">${films}</ol>` : ''}<a href="/watchlist?providers=${encodeURIComponent(item.plans.join(','))}">${plural(item.films, {one: 'All {n} film on the watchlist', other: 'All {n} films on the watchlist'})}</a>`;
  };

  const row = item => {
    const [label, tone] = STATUS[item.status];
    const id = `svc-${item.group.replace(/\W+/g, '-')}`;
    const cell = (name, content, cls = 'num') => `<td class="${cls}" data-label="${name}">${content}</td>`;
    return `<tr class="svc-row${item.own ? ' own-service' : ''}${open.has(item.group) ? ' open' : ''}" data-group="${escapeHtml(item.group)}">
      <th scope="row"><button class="svc-name" type="button" aria-expanded="${open.has(item.group)}" aria-controls="${id}">${escapeHtml(item.group)}</button></th>
      ${cell(t('Status'), `<span class="pill ${tone}">${label}</span>`, 'svc-status')}
      ${cell(t('Films'), `<span class="bar-track inline" aria-hidden="true"><span class="bar" style="width:${item.films / max * 100}%"></span></span>${item.films} <span class="muted">(${Math.round(item.films / total * 100)}%)</span>`)}
      ${cell(t('Nowhere else'), dash(item.exclusive))}${cell(t('Hours'), item.hours ? `~${item.hours}` : '–')}${cell(t('Free'), dash(item.free))}${cell(t('Ads'), dash(item.ads))}
      ${cell(t('Subscr.'), dash(item.subscription))}${cell(t('Rent'), dash(item.rent))}${cell(t('Ø rating'), item.averageRating === null ? '–' : decimals(item.averageRating))}
      ${hasPrices ? cell(COST, money(item.costPerLostFilm)) : ''}
    </tr>
    <tr class="svc-detail" id="${id}"${open.has(item.group) ? '' : ' hidden'}><td colspan="${columns.length}">${detail(item)}</td></tr>`;
  };

  function renderTable() {
    const found = sortServices(filterServices(services, state), state.sort, state.dir);
    const shown = state.all ? found : found.slice(0, ROWS);
    $('svc-count').textContent = t('{n} of {total} services', {n: found.length, total: services.length});
    $('svc-table').innerHTML = found.length
      ? `${header()}<tbody>${shown.map(row).join('')}</tbody>`
      : `<tbody><tr><td class="svc-empty">${t('No service matches these filters.')} <button class="btn btn-sm btn-outline-secondary" type="button" data-reset>${t('Reset filters')}</button></td></tr></tbody>`;
    const more = $('svc-all');
    more.hidden = found.length <= ROWS;
    more.textContent = state.all ? t('Show the first {n}', {n: ROWS}) : t('Show all {n} services', {n: found.length});
    const count = activeFilters(state);
    $('svc-filters-summary').textContent = count ? t('Filters ({n} active)', {n: count}) : t('Filters');
    $('svc-reset').hidden = !count;
    history.replaceState(history.state, '', `${location.pathname}${stateToSearch(state, location.search)}${location.hash}`);
  }

  const fillControls = () => {
    $('svc-q').value = state.q;
    $('svc-type').value = state.type;
    $('svc-mine').checked = state.mine;
    $('svc-excl').checked = state.exclusive;
    $('svc-min').value = state.min;
  };
  const change = patch => { Object.assign(state, patch); renderTable(); };
  const reset = () => { Object.assign(state, {...DEFAULTS, sort: state.sort, dir: state.dir, all: state.all}); fillControls(); renderTable(); };

  let timer;
  $('svc-q').addEventListener('input', event => { clearTimeout(timer); timer = setTimeout(() => change({q: event.target.value}), 150); });
  $('svc-type').addEventListener('change', event => change({type: event.target.value}));
  $('svc-mine').addEventListener('change', event => change({mine: event.target.checked}));
  $('svc-excl').addEventListener('change', event => change({exclusive: event.target.checked}));
  $('svc-min').addEventListener('input', event => change({min: Math.max(1, Number.parseInt(event.target.value, 10) || 1)}));
  $('svc-reset').addEventListener('click', reset);
  $('svc-all').addEventListener('click', () => change({all: !state.all}));
  $('svc-table').addEventListener('click', event => {
    if (event.target.closest('[data-reset]')) { reset(); return; }
    const sort = event.target.closest('[data-sort]');
    if (sort) {
      const key = sort.dataset.sort;
      change({sort: key, dir: state.sort === key ? (state.dir === 'desc' ? 'asc' : 'desc') : (key === 'name' ? 'asc' : 'desc')});
      $('svc-table').querySelector(`[data-sort="${key}"]`)?.focus();
      return;
    }
    const rowElement = event.target.closest('.svc-row');
    if (!rowElement || event.target.closest('a')) return;
    const group = rowElement.dataset.group;
    const isOpen = !open.has(group);
    if (isOpen) open.add(group); else open.delete(group);
    rowElement.classList.toggle('open', isOpen);
    rowElement.querySelector('.svc-name').setAttribute('aria-expanded', String(isOpen));
    rowElement.nextElementSibling.hidden = !isOpen;
  });

  fillControls();
  // A phone starts with the filters folded away unless some are active.
  $('svc-filters').open = !matchMedia('(max-width: 800px)').matches || activeFilters(state) > 0;
  renderTable();
}
