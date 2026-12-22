// Subscriptions page: prices and dates save when you leave the field; totals follow at once.
import {formatAmount, formatPercents, locale, t} from './i18n.js';
import {showDeadlines} from './deadlines.js';
import {bookingSheetHtml, onYoursLine, posterLinks} from './booking-sheet.js';
const page = document.getElementById('subscriptions-page');
const country = page.dataset.country;
const table = document.getElementById('subscriptions-table');
const state = document.getElementById('save-state');
const money = value => value.toLocaleString(locale(), {minimumFractionDigits: 2, maximumFractionDigits: 2});
const dayText = iso => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), {dateStyle: 'medium'}) : t('Set date'));
const number = text => Number(String(text).replace(',', '.'));
const est = key => `<span class="est" role="img" data-tip="${window.EST[key]}" aria-label="${t('Estimate. {tip}', {tip: window.EST[key]})}">~</span>`;
const paceText = weeks => (weeks >= 4.345 ? t('{n} mo', {n: Math.round(weeks / 4.345)}) : t('{n} wk', {n: Math.max(1, Math.round(weeks))}));
let timer;

// The banner for dates within a week.
const banner = document.getElementById('deadline-banner');
showDeadlines(banner, banner ? JSON.parse(banner.dataset.deadlines || '[]') : []);
// "Plan to cancel X…" in the answer card opens the same dialog as the table row.
document.querySelectorAll('.answer-cancel').forEach(button => button.addEventListener('click', () => {
  const row = [...document.querySelectorAll('tr[data-service]')].find(item => item.dataset.service === button.dataset.service);
  row?.querySelector('.cancel-sub:not([data-undo])')?.click();
}));

function rows() { return table ? [...table.querySelectorAll('tbody tr[data-service]')] : []; }
const priceOf = row => {
  const text = row.querySelector('[name=price]').value.trim();
  return text === '' || Number.isNaN(number(text)) ? null : number(text);
};

// Numbers and dates follow the browser's language (21.11.2026 in Germany).
document.querySelectorAll('[data-money]').forEach(element => { element.textContent = money(number(element.textContent)); });
// Amounts with their currency and the percents of the coverage bar, also in the page language ('15,00 €', '39 %').
const amount = value => formatAmount(value, document.body.dataset.currency || '');
document.querySelectorAll('[data-amount]').forEach(element => { element.textContent = amount(Number(element.dataset.amount)); });
const coverageBox = document.querySelector('.coverage');
if (coverageBox) {
  const walker = document.createTreeWalker(coverageBox, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) walker.currentNode.nodeValue = formatPercents(walker.currentNode.nodeValue);
  coverageBox.querySelectorAll('[title], [aria-label]').forEach(element => ['title', 'aria-label'].forEach(name => {
    if (element.hasAttribute(name)) element.setAttribute(name, formatPercents(element.getAttribute(name)));
  }));
}
rows().forEach(row => {
  const button = row.querySelector('.date-button');
  button.textContent = dayText(row.querySelector('[name=remind_on]').value);
});
function markSoon() {
  rows().forEach(row => {
    const iso = row.querySelector('[name=remind_on]').value;
    const days = iso ? (new Date(`${iso}T12:00:00`) - Date.now()) / 86400000 : Infinity;
    row.querySelector('.date-button').classList.toggle('is-soon', days <= 7);
  });
}

const details = new Map(rows().map(row => [row.dataset.service, JSON.parse(row.dataset.detail || '{}')]));

// Totals and the price per film follow the prices without a reload.
function recalc() {
  let total = 0, priced = 0;
  const own = {};  // what each service costs you, for the planner
  rows().forEach(row => {
    // A shared account (set in the drawer) splits the price.
    const full = priceOf(row);
    const price = full === null ? null : full / (details.get(row.dataset.service)?.shared || 1);
    total += price || 0;
    if (price !== null) priced += 1;
    if (price) own[row.dataset.service] = price;
    const cell = row.querySelector('.per-film');
    const only = Number(row.dataset.only);
    if (price && only) cell.innerHTML = `${est('perfilm')}<span data-money>${money(price / only)}</span>`;
    else if (only) cell.textContent = '–';  // the empty price field asks for the price; no second prompt here
  });
  if (table) {
    document.getElementById('total-month').textContent = amount(total);
    document.getElementById('total-year').textContent = amount(total * 12);
    // A service with no price is left out of the sum, never counted as 0: say how many.
    const missing = rows().length - priced;
    document.getElementById('totals').hidden = priced === 0;  // no total yet: the answer at the top asks for prices
    const note = document.getElementById('total-unpriced');
    note.hidden = missing === 0;
    note.textContent = `(${t('{n} without price', {n: missing})})`;
  }
  document.dispatchEvent(new CustomEvent('own-prices', {detail: own}));
}

// What the drawer edits per service (shared with n people, notice days, trial date, note, cancellation link).
const extraOf = name => {
  const detail = details.get(name) || {};
  return {shared: detail.shared > 1 ? detail.shared : '', notice_days: detail.notice_days ?? '', trial_on: detail.trial_on || '', ends_on: detail.ends_on || '', note: detail.note || '', cancel_url: detail.cancel_url || ''};
};

async function save() {
  const costs = {};
  rows().forEach(row => {
    costs[row.dataset.service] = {price: priceOf(row) ?? '', remind_on: row.querySelector('[name=remind_on]').value, ...extraOf(row.dataset.service)};
  });
  state.textContent = t('Saving…');
  try {
    const response = await fetch('/api/settings', {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({subscriptions_country: country, costs}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || t('Could not save.'));
    state.textContent = t('Saved');
    state.classList.remove('text-danger');
    clearTimeout(timer);
    timer = setTimeout(() => { state.textContent = ''; }, 3000);
  } catch (error) {
    state.textContent = error instanceof TypeError ? t('Could not reach the app.') : error.message;
    state.classList.add('text-danger');
  }
}

if (table) {
  table.addEventListener('change', event => {
    if (event.target.name === 'remind_on') {
      event.target.closest('tr').querySelector('.date-button').textContent = dayText(event.target.value);
      markSoon();
    }
    if (event.target.name === 'price') {
      const price = priceOf(event.target.closest('tr'));
      if (event.target.value.trim() !== '' && price === null) { state.textContent = t('The price must be a number.'); state.classList.add('text-danger'); return; }
      if (price !== null) event.target.value = String(price);
    }
    recalc();
    save();
  });
  table.addEventListener('click', event => {
    const more = event.target.closest('.row-more');
    if (more) {  // phone: the secondary figures of one service
      const open = more.closest('tr').classList.toggle('is-open');
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? t('Less') : t('More');
    }
    const date = event.target.closest('.date-button');
    if (date) {
      const input = date.parentElement.querySelector('.date-input');
      if (input.showPicker) input.showPicker(); else input.focus();
    }
    const head = event.target.closest('.sort-head');
    if (head) sortBy(head);
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.add-price')) return;
    page.classList.add('prices-open');  // the empty price fields wait for this tap
    const empty = rows().map(row => row.querySelector('[name=price]')).find(input => input.value.trim() === '');
    (empty || rows()[0]?.querySelector('[name=price]'))?.focus();
  });
  // Sorting by a column header; the table starts sorted by "Only here".
  function sortBy(head) {
    const key = head.dataset.sort;
    const descending = head.getAttribute('aria-sort') !== 'descending' && key !== 'name' && key !== 'remind' ? true : head.getAttribute('aria-sort') === 'ascending';
    const value = row => {
      if (key === 'name') return row.dataset.service.toLowerCase();
      if (key === 'price') return priceOf(row) ?? -1;
      if (key === 'remind') return row.querySelector('[name=remind_on]').value || '9999';
      if (key === 'perfilm') return priceOf(row) && Number(row.dataset.only) ? priceOf(row) / Number(row.dataset.only) : -1;
      return Number(row.dataset[key]);
    };
    const sorted = rows().sort((a, b) => (value(a) > value(b) ? 1 : value(a) < value(b) ? -1 : 0) * (descending ? -1 : 1));
    sorted.forEach(row => table.tBodies[0].append(row));
    table.querySelectorAll('.sort-head').forEach(button => button.removeAttribute('aria-sort'));
    head.setAttribute('aria-sort', descending ? 'descending' : 'ascending');
  }
  recalc();
  markSoon();
}

// ---- the drawer of one service: the numbers, the films only here, what you keep elsewhere, and your own notes ----
const drawer = document.getElementById('service-drawer');
const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
// A small line of how many films were only here on each day a scan was saved.
function sparkline(points) {
  const width = 400, height = 60;
  const max = Math.max(...points.map(point => point.only_here), 1);
  const step = width / (points.length - 1);
  const path = points.map((point, index) => `${index ? 'L' : 'M'}${(index * step).toFixed(1)} ${(height - 6 - (point.only_here / max) * (height - 12)).toFixed(1)}`).join(' ');
  const first = points[0], last = points[points.length - 1];
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" role="img" aria-label="${t('Films only here: {first} on {firstDay}, {last} on {lastDay}', {first: first.only_here, firstDay: escape(first.day), last: last.only_here, lastDay: escape(last.day)})}"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><p class="hint">${t('{n} on {day}', {n: first.only_here, day: escape(first.day)})} → ${t('{n} on {day}', {n: last.only_here, day: escape(last.day)})}</p>`;
}
const filmLinks = films => films.map(film => `<li><a href="/watchlist?film=${encodeURIComponent(film.key || '')}">${film.poster_path ? `<img src="${window.IMAGE_BASE_URL || ''}${escape(film.poster_path)}" alt="" loading="lazy">` : `<span class="no-poster" aria-hidden="true">${t('No poster')}</span>`}<span>${escape(film.title)}${film.year ? ` (${escape(film.year)})` : ''}</span></a></li>`).join('');
function openDrawer(name, opener) {
  const detail = details.get(name);
  if (!detail || !drawer) return;
  document.getElementById('service-drawer-title').textContent = name;
  const only = detail.only_here || [];
  const history = JSON.parse(document.querySelector(`tr[data-service="${CSS.escape(name)}"]`)?.dataset.history || '[]');
  const elsewhere = detail.elsewhere || [];
  const weeks = detail.hours && window.WEEKLY_HOURS ? detail.hours / window.WEEKLY_HOURS : 0;
  const pace = !weeks ? '–' : `${est('pace')}${paceText(weeks)}`;
  const field = (id, label, type, value, extra = '') => `<label class="menu-field"><span>${label}</span><input class="form-control form-control-sm" id="drawer-${id}" name="${id}" type="${type}" value="${escape(value)}" ${extra}></label>`;
  document.getElementById('service-drawer-body').innerHTML = `
    <dl class="figures"><div><dt>${t('Watchlist')}</dt><dd>${detail.films}</dd></div><div><dt>${t('Only here')}</dt><dd>${only.length}${detail.favorites ? ` <span class="fav-count"><i class="ti ti-heart-filled" aria-hidden="true"></i> ${detail.favorites}</span>` : ''}</dd></div><div><dt>${t('Value')}</dt><dd>${est('value')}${detail.value}</dd></div><div><dt>${t('Hours')}</dt><dd>${est('hours')}${detail.hours} h</dd></div><div><dt>${t('Your pace')}</dt><dd>${pace}</dd></div><div><dt>${t('{currency} / film', {currency: document.body.dataset.currency || t('Cost')})}</dt><dd>${detail.per_film != null ? `${est('perfilm')}${money(detail.per_film)}` : '–'}</dd></div></dl>
    <h3>${t('Only here')}</h3>
    ${only.length ? `<ul class="poster-grid">${filmLinks(only.slice(0, 36))}</ul>${only.length > 36 ? `<p class="hint">${t('and {n} more: {link}', {n: only.length - 36, link: `<a href="/watchlist?providers=${encodeURIComponent(name)}&only=1&cost=subscription">${t('see them all')}</a>`})}</p>` : ''}` : `<p class="hint">${t('Nothing: cancelling loses no film you cannot watch elsewhere.')}</p>`}
    ${history.length > 1 ? `<h3>${t('Only here over time')}</h3>${sparkline(history)}` : ''}
    <h3>${t('Also elsewhere')} <span class="row-count">${elsewhere.length}</span></h3>
    <p class="hint">${elsewhere.length ? t('These stay available on another service of yours or for free when you cancel.') : t('Every film here is only on this service.')}</p>
    ${elsewhere.length ? `<ul class="poster-grid" id="elsewhere-list">${filmLinks(elsewhere.slice(0, 6))}</ul>${elsewhere.length > 6 ? `<button class="btn btn-sm btn-outline-secondary" id="elsewhere-all" type="button">${t('Show all {n}', {n: elsewhere.length})}</button>` : ''}` : ''}
    <h3>${t('Your notes')}</h3>
    <div class="drawer-fields">
      ${field('shared', t('Shared with (people, splits the price)'), 'number', detail.shared > 1 ? detail.shared : '', 'min="1" max="20" step="1" placeholder="1"')}
      ${field('notice_days', t('Notice period (days)'), 'number', detail.notice_days ?? '', 'min="0" max="365" step="1"')}
      ${field('trial_on', t('Trial used on'), 'date', detail.trial_on || '')}
      ${field('cancel_url', t('Cancellation page'), 'url', detail.cancel_url || '', 'placeholder="https://…"')}
      <label class="menu-field"><span>${t('Note')}</span><textarea class="form-control form-control-sm" id="drawer-note" name="note" rows="2" maxlength="300">${escape(detail.note || '')}</textarea></label>
    </div>
    ${detail.cancel_url ? `<p><a class="film-link" href="${escape(detail.cancel_url)}" target="_blank" rel="noreferrer noopener">${t('Open the cancellation page')}</a></p>` : ''}`;
  drawer.dataset.service = name;
  delete drawer.dataset.book;
  drawer.opener = opener;
  drawer.showModal();
}
// A service you do not have ("Worth a month?"): the same sheet, answering what booking it would add.
const books = new Map([...document.querySelectorAll('tr[data-book]')].map(row => [row.dataset.worth, JSON.parse(row.dataset.book || '{}')]));
function openBookingSheet(name, opener) {
  const item = books.get(name);
  if (!item || !drawer) return;
  document.getElementById('service-drawer-title').textContent = name;
  document.getElementById('service-drawer-body').innerHTML = bookingSheetHtml(item, {
    imageBase: window.IMAGE_BASE_URL || '', weeklyHours: window.WEEKLY_HOURS, currency: document.body.dataset.currency || '', est, money,
  });
  drawer.dataset.service = name;
  drawer.dataset.book = '1';
  drawer.opener = opener;
  drawer.showModal();
}
document.querySelector('.worth-table')?.addEventListener('click', event => {
  const button = event.target.closest('.worth-open');
  if (button) openBookingSheet(button.dataset.service, button);
});
const openFrom = event => {
  const button = event.target.closest('.service-open');
  if (button) openDrawer(button.dataset.service, button);
};
table?.addEventListener('click', openFrom);
document.getElementById('service-drawer-close')?.addEventListener('click', () => drawer.close());
drawer?.addEventListener('click', event => { if (event.target === drawer) drawer.close(); });  // a click on the dimmed page closes it
drawer?.addEventListener('close', () => drawer.opener?.focus());
drawer?.addEventListener('click', event => {
  const all = event.target.closest('#on-yours-all');
  if (!all) return;
  document.getElementById('on-yours-list').innerHTML = posterLinks(books.get(drawer.dataset.service).on_yours, window.IMAGE_BASE_URL || '', onYoursLine);
  all.remove();
});
drawer?.addEventListener('click', event => {
  const all = event.target.closest('#elsewhere-all');
  if (!all) return;
  document.getElementById('elsewhere-list').innerHTML = filmLinks(details.get(drawer.dataset.service).elsewhere);
  all.remove();
});
drawer?.addEventListener('change', event => {
  const name = drawer.dataset.service;
  const detail = details.get(name);
  if (!detail || drawer.dataset.book || !event.target.name) return;
  const value = event.target.value.trim();
  if (event.target.name === 'shared') detail.shared = value ? Number(value) : 1;
  else if (event.target.name === 'notice_days') detail.notice_days = value === '' ? null : Number(value);
  else detail[event.target.name] = value;
  recalc();
  save();
});

// ---- Cancelling to the end date, adding and removing services (the same list as Settings -> My services) ----
const ownNow = JSON.parse(page.dataset.own || '[]');
async function putOwn(names) {
  const response = await fetch('/api/settings', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({subscriptions_country: country, subscriptions: names})});
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || t('Could not save.'));
}
const fail = error => { state.textContent = error instanceof TypeError ? t('Could not reach the app.') : error.message; state.classList.add('text-danger'); };
function showCancelState(row) {
  const ends = details.get(row.dataset.service)?.ends_on || '';
  row.querySelector('.cancel-state').innerHTML = ends
    ? `<span class="pill pill-warn">${t('Ends {date}', {date: dayText(ends)})}</span> <button class="film-link cancel-sub" type="button" data-undo>${t('Undo')}</button>`
    : `<button class="film-link cancel-sub" type="button">${t('Plan to cancel…')}</button>`;
}
document.querySelectorAll('.cancel-state [data-ends]').forEach(pill => { pill.textContent = t('Ends {date}', {date: dayText(pill.dataset.ends)}); });

const cancelDialog = document.getElementById('cancel-dialog');
let cancelling = null;
if (table) {
  table.addEventListener('click', event => {
    const button = event.target.closest('.cancel-sub');
    if (!button) return;
    const row = button.closest('tr');
    const name = row.dataset.service;
    if (button.hasAttribute('data-undo')) {
      details.get(name).ends_on = '';
      showCancelState(row);
      save();
      return;
    }
    cancelling = row;
    const today = new Date().toLocaleDateString('en-CA');
    const renews = row.querySelector('[name=remind_on]').value;
    const input = document.getElementById('cancel-date');
    input.min = today;
    input.value = renews >= today ? renews : '';
    document.getElementById('cancel-title').textContent = t('Cancel {name}', {name});
    cancelDialog.showModal();
  });
  cancelDialog.addEventListener('close', () => {
    if (cancelDialog.returnValue !== 'yes' || !cancelling) return;
    const row = cancelling;
    details.get(row.dataset.service).ends_on = document.getElementById('cancel-date').value;
    showCancelState(row);
    // The answer card's button has done its job: say so instead of leaving a button that does nothing now.
    document.querySelectorAll('.answer-cancel').forEach(button => {
      if (button.dataset.service === row.dataset.service) button.outerHTML = `<span class="meta">${t('Cancellation planned')}</span>`;
    });
    save();
  });
}

const addDialog = document.getElementById('add-dialog');
document.getElementById('add-service').addEventListener('click', () => { addDialog.showModal(); document.getElementById('add-search').focus(); });
document.getElementById('add-close').addEventListener('click', () => addDialog.close());
document.getElementById('add-search').addEventListener('input', event => {
  const query = event.target.value.trim().toLowerCase();
  document.querySelectorAll('#add-list li').forEach(item => { item.hidden = Boolean(query) && !item.textContent.toLowerCase().includes(query); });
});
document.getElementById('add-list').addEventListener('click', async event => {
  const item = event.target.closest('.add-item');
  if (!item) return;
  try {
    await putOwn([...ownNow, item.dataset.name]);
    sessionStorage.setItem('focusPrice', item.dataset.name);  // after the reload the price field of the new row gets the focus
    location.reload();
  } catch (error) { addDialog.close(); fail(error); }
});
const toastBar = document.getElementById('toast');
const UNDO_MS = 6000;
let toastTimer;
function say(text, undo) {
  document.getElementById('toast-text').textContent = text;
  const undoButton = document.getElementById('toast-undo');
  undoButton.hidden = !undo;
  undoButton.onclick = undo ? () => { toastBar.hidden = true; undo(); } : null;
  toastBar.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBar.hidden = true; }, UNDO_MS);
}
document.querySelector('.free-block')?.addEventListener('click', async event => {
  const button = event.target.closest('.chip-x');
  if (!button) return;
  const name = button.dataset.remove;
  const chip = button.closest('li');
  try { await putOwn(ownNow.filter(item => item !== name)); } catch (error) { fail(error); return; }
  if (ownNow.includes(name)) ownNow.splice(ownNow.indexOf(name), 1);  // the next × or Add starts from the list as it is now
  chip.hidden = true;
  removed.add(name);
  reloadSoon();
  say(t('Removed {name}', {name}), async () => {
    try {
      await putOwn([...ownNow, name]);
      ownNow.push(name);
      removed.delete(name);
      chip.hidden = false;
      button.focus();
      reloadSoon();
    } catch (error) { fail(error); }
  });
});
// The counts on the page still include a removed service: reload once the undo window has closed, but never
// while a dialog is open, a field has the focus (a typed price saves only on change) or a save is on its way.
const removed = new Set();
let reloadTimer;
const busy = () => Boolean(document.querySelector('dialog[open]')) || document.activeElement?.matches('input, textarea, select') || state?.textContent === t('Saving…');
function reloadSoon(wait = UNDO_MS) {
  clearTimeout(reloadTimer);
  if (removed.size) reloadTimer = setTimeout(() => (busy() ? reloadSoon(1000) : location.reload()), wait);
}
const added = sessionStorage.getItem('focusPrice');
if (added) {
  sessionStorage.removeItem('focusPrice');
  page.classList.add('prices-open');
  rows().find(row => row.dataset.service === added)?.querySelector('[name=price]').focus();
}
