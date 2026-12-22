// The planner of the subscriptions page: the best services for a budget, what to book month by month, a what-if.
import {formatAmount, formatPercents, plural, t} from './i18n.js';
import {local} from './profile-storage.js';
import {bestCombinations, coverage, rotation} from './planner.js';

const data = window.PLAN_DATA;
const section = document.getElementById('planner');
if (data && section && Object.keys(data.services).length) {
  section.hidden = false;
  const escape = text => String(text).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
  const KEY = 'candidatePrices';
  const amount = (value, digits) => formatAmount(value, document.body.dataset.currency || '', digits);  // no sign outside the eurozone
  const stored = () => { try { return JSON.parse(local.getItem(KEY) || '{}'); } catch { return {}; } };
  // One place per price: your own services take the table's price (it follows the table as you type), never a
  // browser-only one; the list below is for the services you do not have.
  const prices = () => ({...Object.fromEntries(Object.entries(stored()).filter(([name]) => !data.owned.includes(name))), ...data.prices});
  const budget = document.getElementById('budget');
  const result = document.getElementById('budget-result');
  const now = coverage(data.owned, data);

  // Prices of every service that has none yet.
  const unpriced = Object.keys(data.services).filter(name => !data.owned.includes(name));
  document.getElementById('candidate-prices').innerHTML = unpriced.map(name => `<label class="menu-field"><span>${escape(t('{name} per month', {name}))}</span><input class="form-control form-control-sm" data-price="${escape(name)}" inputmode="decimal" placeholder="${escape(document.body.dataset.currency ? t('{currency} / month', {currency: document.body.dataset.currency}) : t('Price / month'))}" value="${stored()[name] ?? ''}"></label>`).join('');
  document.getElementById('candidate-prices').addEventListener('change', event => {
    const name = event.target.dataset.price;
    if (!name) return;
    const value = Number(event.target.value.replace(',', '.'));
    const next = stored();
    if (event.target.value.trim() === '' || Number.isNaN(value) || value < 0) delete next[name]; else next[name] = value;
    local.setItem(KEY, JSON.stringify(next));
    draw();
  });
  budget.value = String(Math.min(50, Math.max(5, Math.round(Object.values(data.prices).reduce((sum, price) => sum + price, 0) || 15))));
  budget.addEventListener('input', draw);

  function draw() {
    document.getElementById('budget-value').textContent = amount(Number(budget.value), 0);
    const found = bestCombinations(data, prices(), Number(budget.value));
    result.innerHTML = found.length
      ? '<ol class="plan-options">' + found.map((item, index) => `<li><strong>${item.names.map(escape).join(' + ')}</strong> ${escape(formatPercents(t('= {cost} → {percent} % of your watchlist', {cost: amount(item.cost), percent: item.percent})))}${index === 0 ? ` ${escape(formatPercents(t('({change} % against now)', {change: `${item.percent - now.percent >= 0 ? '+' : ''}${item.percent - now.percent}`})))}` : ''}</li>`).join('') + '</ol>'
      : `<p class="hint">${escape(t('Nothing fits this budget: raise it, or add prices of services you do not have below.'))}</p>`;
    const steps = rotation(data, 3, [], data.owned);
    document.getElementById('rotation').innerHTML = steps.length
      ? steps.map(step => `<li><strong>${escape(t('Month {month}: {name}', {month: step.month, name: step.name}))}</strong> ${escape(formatPercents(plural(step.films, {one: 'adds {n} film (to {percent} %)', other: 'adds {n} films (to {percent} %)'}, {percent: step.percent})))}${prices()[step.name] ? `, ${amount(prices()[step.name])}` : ''}</li>`).join('')
      : `<li class="hint">${escape(t('Nothing more to add: your services cover everything the others have.'))}</li>`;
  }

  // What if: a checkbox per service, the coverage next to what you have now.
  const whatif = document.getElementById('whatif');
  const selected = new Set(data.owned);
  // Yours first, then the services with the most films; the rest waits behind "Show all".
  const names = Object.keys(data.services).sort((a, b) => (data.owned.includes(b) - data.owned.includes(a)) || data.services[b].length - data.services[a].length);
  whatif.innerHTML = names.map(name => `<label class="check-field"><input type="checkbox" value="${escape(name)}"${selected.has(name) ? ' checked' : ''}> ${escape(name)}${data.owned.includes(name) ? ` <span class="pill pill-ok">${escape(t('yours'))}</span>` : ''}</label>`).join('');
  const FIRST = 5;
  const more = document.getElementById('whatif-more');
  const fields = [...whatif.children];
  fields.forEach((field, index) => { field.hidden = index >= FIRST && !field.querySelector('input').checked; });
  more.hidden = fields.every(field => !field.hidden);
  more.textContent = t('Show all {n}', {n: fields.length});
  more.addEventListener('click', () => { fields.forEach(field => { field.hidden = false; }); more.hidden = true; });
  function drawWhatIf() {
    const chosen = [...selected];
    const next = coverage(chosen, data);
    const cost = chosen.reduce((sum, name) => sum + (prices()[name] || 0), 0);
    const missing = chosen.filter(name => prices()[name] === undefined).length;  // not counted as 0: named instead
    const changed = chosen.length !== data.owned.length || chosen.some(name => !data.owned.includes(name));
    document.getElementById('whatif-result').textContent = formatPercents(changed
      ? (missing
        ? t('What-if, nothing saved: {percent} % of your watchlist (now {now} %), {cost} a month with the prices you entered ({missing} without price).', {percent: next.percent, now: now.percent, cost: amount(cost), missing})
        : t('What-if, nothing saved: {percent} % of your watchlist (now {now} %), {cost} a month with the prices you entered.', {percent: next.percent, now: now.percent, cost: amount(cost)}))
      : t('As it is: {percent} % of your watchlist.', {percent: now.percent}));
    section.classList.toggle('is-whatif', changed);
  }
  whatif.addEventListener('change', event => {
    if (event.target.checked) selected.add(event.target.value); else selected.delete(event.target.value);
    drawWhatIf();
  });
  document.querySelectorAll('.try-it').forEach(button => button.addEventListener('click', () => {
    const box = [...whatif.querySelectorAll('input')].find(input => input.value === button.dataset.service);
    document.getElementById('planner-box').open = true;  // closed at first; the box must be visible to take the focus
    if (box) { box.checked = true; box.closest('.check-field').hidden = false; selected.add(box.value); drawWhatIf(); }
    section.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    box?.focus();
  }));
  // Overlap: how many watchlist films two of your paid services share (a cell opens exactly those films).
  const mine = data.owned.filter(name => data.services[name]);
  if (mine.length > 1) {
    const shared = (a, b) => { const other = new Set(data.services[b]); return data.services[a].filter(key => other.has(key)).length; };
    const pairs = [];
    mine.forEach((a, i) => mine.slice(i + 1).forEach(b => pairs.push({a, b, count: shared(a, b)})));
    pairs.sort((x, y) => y.count - x.count);
    document.getElementById('overlap-text').textContent = pairs[0].count ? plural(pairs[0].count, {one: '{a} and {b} share {n} film.', other: '{a} and {b} share {n} films.'}, {a: pairs[0].a, b: pairs[0].b}) : t('Your services share no film.');
    const link = (a, b) => `/watchlist?providers=${encodeURIComponent(a)}%2C${encodeURIComponent(b)}&match=all`;
    document.getElementById('overlap-table').innerHTML = `<thead><tr><th scope="col"></th>${mine.map(name => `<th scope="col">${escape(name)}</th>`).join('')}</tr></thead><tbody>${mine.map(a => `<tr><th scope="row">${escape(a)}</th>${mine.map(b => (a === b ? `<td class="num">${data.services[a].length}</td>` : `<td class="num"><a class="film-link" href="${link(a, b)}">${shared(a, b)}</a></td>`)).join('')}</tr>`).join('')}</tbody>`;
  } else {
    document.getElementById('overlap').hidden = true;
  }
  // A price typed in the table above (subscriptions.js says so after each change): budget and what-if follow.
  document.addEventListener('own-prices', event => {
    data.prices = event.detail;
    draw();
    drawWhatIf();
  });
  draw();
  drawWhatIf();
}
