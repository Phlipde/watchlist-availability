// The sections of the stats page, one function each. They only draw what computeStats returned; nothing is calculated here.
import {locale, plural, t} from './i18n.js';
import {escapeHtml as esc} from './ui.js';
import {baseExtra} from './filtering.js';
import {runtimeText} from './endtime.js';
import {ratingText, ratingsOf} from './rating.js';
import {AVAILABILITY, AVAILABILITY_LABEL} from './statistics.js';

const number = value => Number(value).toLocaleString(locale());
const percent = (part, whole) => (whole ? Math.round(part / whole * 100) : 0);
const changeText = (kind, service) => ({
  added: t('new on {service}', {service}), removed: t('gone from {service}', {service}),
  now_free: t('now free on {service}', {service}), now_paid: t('no longer free on {service}', {service}),
})[kind] || t('changed on {service}', {service});
export const watchlistHref = params => `/watchlist?${new URLSearchParams(params)}`;
// A link without a best way shows only the films on your own services; these links count every film, so they allow every best way.
const anyService = params => watchlistHref({...params, availability: AVAILABILITY.join(',')});
const posterOf = (base, path) => (path ? `<img src="${esc(base.replace('/w500', '/w92'))}${esc(path)}" alt="" width="40" height="60" loading="lazy">` : '<span class="film-row-poster" aria-hidden="true"></span>');
const section = (title, hint, body, id = '') => `<section class="stats-section"${id ? ` id="${id}"` : ''}><h2>${esc(title)}</h2>${hint ? `<p class="hint">${hint}</p>` : ''}${body}</section>`;

// ---- 3.1 what can I watch now -------------------------------------------------------------------

function tile(value, label, {sub = '', href = ''} = {}) {
  const inner = `<strong>${esc(String(value))}</strong><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}`;
  return href ? `<a class="stat-tile" href="${esc(href)}">${inner}</a>` : `<div class="stat-tile">${inner}</div>`;
}

export function head(stats) {
  const o = stats.overview;
  const free = o.availability.free + o.availability.ads;
  const tip = stats.rotationSuggestion;
  // One base set on every page (base.py, baseCounts): released films; coming soon is counted apart.
  const rows = stats.availabilityBreakdown.filter(item => item.films && item.kind !== 'coming_soon');
  const watchlist = o.total - o.comingSoon;
  const tiles = [
    tile(number(o.availability.own_subscription), t('films on your services (incl. your free ones)'), {sub: `~${number(stats.availabilityBreakdown[0].hours)} h`, href: watchlistHref({availability: 'own_subscription'})}),
    tile(number(free), t('free elsewhere (not your services)'), {sub: `~${number(stats.availabilityBreakdown[1].hours + stats.availabilityBreakdown[2].hours)} h`, href: watchlistHref({availability: 'free,ads'})}),
    tip ? tile(number(tip.films), t('more films with {service}', {service: tip.group}), {sub: t('a subscription you do not have'), href: `?svcq=${encodeURIComponent(tip.group)}&svctype=all#services-section`})
      : tile('–', t('more films with another subscription'), {sub: t('nothing to add')}),
    tile(number(watchlist), t('films on the watchlist'), {sub: `${t('~{hours} h in total', {hours: number(rows.reduce((sum, item) => sum + item.hours, 0))})}${baseExtra(o.comingSoon, stats.toCheck, false)}`, href: '/watchlist'}),
  ].join('');
  const segments = rows.map(item => `<a class="avail-seg avail-${item.kind}" style="flex:${item.films}" href="${esc(watchlistHref({availability: item.kind}))}" title="${esc(plural(item.films, {one: '{label}: {n} film ({percent}%)', other: '{label}: {n} films ({percent}%)'}, {label: AVAILABILITY_LABEL[item.kind], percent: percent(item.films, watchlist)}))}" aria-label="${esc(plural(item.films, {one: '{label}: {n} film', other: '{label}: {n} films'}, {label: AVAILABILITY_LABEL[item.kind]}))}"></a>`).join('');
  const legend = rows.map(item => `<li><a href="${esc(watchlistHref({availability: item.kind}))}"><i class="swatch avail-${item.kind}" aria-hidden="true"></i>${esc(AVAILABILITY_LABEL[item.kind])} <strong>${number(item.films)}</strong> <span class="muted">${percent(item.films, watchlist)}%</span></a></li>`).join('');
  const foot = `<p class="hint">${t('Hours (~) are an estimate: the running times added up.')}${stats.withoutRuntime ? ` ${plural(stats.withoutRuntime, {one: '{n} film without a runtime is counted, but not in the hours.', other: '{n} films without a runtime are counted, but not in the hours.'}, {n: number(stats.withoutRuntime)})}` : ''}</p>`;
  return `<div class="stat-tiles">${tiles}</div>
    <div class="avail" role="group" aria-label="${esc(t('Where the films of your watchlist can be watched'))}">
      <div class="avail-bar">${segments}</div><ul class="avail-legend">${legend}</ul></div>${foot}`;
}

// ---- 3.2 subscriptions: answered on /subscriptions, so the stats page only points there ---------------

// Keep, cancel or try lives on /subscriptions (one place for the money numbers); stats links to it.
export function subscriptions() {
  return `<p class="stats-subs-link">${t('Which subscriptions to keep, cancel or try: {link}.', {link: `<a href="/subscriptions">${t('Subscriptions')}</a>`})}</p>`;
}

// ---- 3.3 what is worth watching next ----------------------------------------------------------------

function filmRows(films, noteOf, base) {
  if (!films.length) return `<p class="empty">${t('Nothing yet.')}</p>`;
  return `<ol class="film-rows">${films.slice(0, 8).map(film => `<li><a href="/watchlist?film=${encodeURIComponent(film.key)}">${posterOf(base, film.poster_path)}<span class="film-row-text"><span class="film-row-title">${esc(film.title)}${film.year ? ` <span class="muted">(${esc(String(film.year))})</span>` : ''}</span><span class="muted">${esc(noteOf(film))}</span></span></a></li>`).join('')}</ol>`;
}
const ratingNote = film => [ratingText(ratingsOf(film).find(part => part.short === 'LB')), runtimeText(film.runtime)].filter(Boolean).join(' · ');

export function nextUp(stats, {imageBaseUrl}) {
  const series = stats.collectionsPlanner.slice(0, 8).map(item => `<li><a href="${esc(anyService({collection: item.name}))}"><span class="film-row-text"><span class="film-row-title">${esc(item.name)}</span><span class="muted">${item.inOwn === item.films ? t('{films} · ~{hours} h · all on your subscriptions', {films: plural(item.films, {one: '{n} film', other: '{n} films'}), hours: number(item.hours)}) : t('{films} · ~{hours} h · {own} of {total} on your subscriptions', {films: plural(item.films, {one: '{n} film', other: '{n} films'}), hours: number(item.hours), own: item.inOwn, total: item.films})}</span></span></a></li>`).join('');
  // Rent offers show in the grid only with the shop ticked: the link ticks the shops that rent these films.
  const shops = [...new Set(stats.worthRenting.flatMap(film => Object.entries(film.providers || {}).filter(([, kinds]) => kinds.includes('rent')).map(([name]) => name)))];
  const list = (title, body, href) => `<div class="stats-list"><h3 class="stats-sub">${esc(title)}</h3>${body}${href ? `<a class="stats-all" href="${esc(href)}">${t('Show all')}</a>` : ''}</div>`;
  return section(t('What is worth watching next?'), '',
    `<div class="stats-lists">
      ${list(t('Best rated on your subscriptions'), filmRows(stats.bestOnOwnSubs, ratingNote, imageBaseUrl), watchlistHref({availability: 'own_subscription', sort: 'letterboxd'}))}
      ${list(t('Waiting the longest'), filmRows(stats.waitingLongest, film => t('#{position} on your Letterboxd watchlist', {position: film.watchlist_position}), imageBaseUrl), watchlistHref({availability: 'own_subscription', sort: 'oldest'}))}
      ${list(t('Worth renting'), filmRows(stats.worthRenting, ratingNote, imageBaseUrl), watchlistHref({...(shops.length ? {providers: shops.join(',')} : {}), availability: 'rent_buy', rating: 'lb:4', sort: 'letterboxd'}))}
      ${list(t('Film series'), series ? `<ol class="film-rows">${series}</ol>` : `<p class="empty">${t('No series with two films.')}</p>`, '')}
    </div>`);
}

// ---- 3.4 what does my list look like ------------------------------------------------------------------

// One series, one colour; the value is written next to the bar. With hrefOf a row opens the watchlist for it.
function bars(rows, total, {limit = 8, nameOf = name => name, hrefOf = null} = {}) {
  if (!rows.length) return `<p class="empty">${t('No data yet.')}</p>`;
  const max = Math.max(...rows.map(([, count]) => count), 1);
  const row = ([name, count]) => {
    const label = esc(nameOf(name));
    const inner = `<span class="bar-label">${label}</span><span class="bar-track" aria-hidden="true"><span class="bar" style="width:${Math.max(count / max * 100, count ? 2 : 0)}%"></span></span><span class="bar-value">${number(count)}</span>`;
    return `<li title="${plural(total, {one: '{label}: {count} of {n} film ({percent}%)', other: '{label}: {count} of {n} films ({percent}%)'}, {label, count, percent: percent(count, total)})}">${hrefOf ? `<a href="${esc(hrefOf(name))}">${inner}</a>` : inner}</li>`;
  };
  const rest = rows.slice(limit);
  return `<ol class="bars">${rows.slice(0, limit).map(row).join('')}</ol>${rest.length ? `<details class="bars-more"><summary>${t('Show {count} more', {count: rest.length})}</summary><ol class="bars">${rest.map(row).join('')}</ol></details>` : ''}`;
}

const binText = bin => plural(bin.count, {one: '{label}: {n} film', other: '{label}: {n} films'}, {label: bin.label});

function histogram({bins, average}, {unit, hrefOf}) {
  const peak = Math.max(...bins.map(bin => bin.count), 1);
  const middle = bins.find(bin => average !== null && average >= bin.from && average < bin.to);
  const columns = bins.map(bin => `<li${bin === middle ? ' class="is-average"' : ''}><a href="${esc(hrefOf(bin))}" title="${esc(binText(bin))}"><span class="histo-bar" style="height:${bin.count / peak * 100}%"></span><span class="histo-label" aria-hidden="true">${esc(bin.short)}</span><span class="visually-hidden">${esc(binText(bin))}</span></a></li>`).join('');
  return `<p class="hint">${average === null ? t('No data.') : t('Average {value}', {value: unit(average)})}</p><ol class="histo${bins.length > 8 ? ' is-dense' : ''}">${columns}</ol>`;
}

const sentence = (rows, total, nameOf, hrefOf) => {
  const link = name => `<a href="${esc(hrefOf(name))}">${esc(nameOf(name))}</a>`;
  if (!rows.length) return `<p class="empty">${t('No data yet.')}</p>`;
  const [[first, count], ...rest] = rows;
  const named = rest.slice(0, 4).map(([name, n]) => `${link(name)} (${n})`).join(', ');
  const all = rest.length > 4 ? `<details class="bars-more"><summary>${t('All {count}', {count: rows.length})}</summary><p>${rows.map(([name, n]) => `${link(name)} (${n})`).join(', ')}</p></details>` : '';
  return `<p class="stats-sentence"><strong>${percent(count, total)}%</strong> ${named ? t('{first}, also {others}', {first: link(first), others: named}) : link(first)}.</p>${all}`;
};

export function distribution(stats, {nameOfLanguage, nameOfCountry, ageNote}) {
  const o = stats.overview;
  const card = (title, body, note = '') => `<div class="stats-card"><h3>${esc(title)}</h3>${note ? `<p class="hint">${note}</p>` : ''}${body}</div>`;
  const decadeNote = o.unknownYears ? plural(o.unknownYears, {one: '{n} film without a confirmed release year is left out.', other: '{n} films without a confirmed release year are left out.'}, {n: number(o.unknownYears)}) : '';
  const keywords = stats.keywords.slice(0, 15);
  const gapList = (title, list) => list.length ? `<h4 class="stats-sub">${title}</h4><ul class="plain-list">${gaps(list)}</ul>` : '';
  const gaps = list => list.map(item => `<li><a href="/watchlist?film=${encodeURIComponent(item.film.key)}">${esc(item.film.title)}</a> <span class="muted">${ratingsOf(item.film).map(ratingText).join(' · ')}</span></li>`).join('');
  // The tiles count the watchlist (released films); these charts add the films coming soon.
  const onList = o.total - o.comingSoon;
  const lead = o.comingSoon
    ? plural(onList, {one: '{n} film on the watchlist and the +{soon} coming soon', other: '{n} films on the watchlist and the +{soon} coming soon'}, {n: number(onList), soon: number(o.comingSoon)})
    : plural(onList, {one: '{n} film on the watchlist', other: '{n} films on the watchlist'}, {n: number(onList)});
  const base = `${lead}. ${t('Select a bar to open those films.')}`;
  return section(t('What does my list look like?'), base,
    `<div class="stats-grid">
      ${card(t('Genres'), bars(stats.genres.map(genre => [genre.name, genre.total]), o.total, {hrefOf: name => anyService({genre: name})}), t('A film can have several genres.'))}
      ${card(t('Decades'), bars(stats.decades, o.total, {limit: 20, hrefOf: name => anyService({from: String(name).slice(0, 4), to: Number(String(name).slice(0, 4)) + 9})}), decadeNote)}
      ${card(t('Runtime'), histogram(stats.runtimeHistogram, {unit: value => t('{minutes} min', {minutes: Math.round(value)}), hrefOf: bin => anyService({...(bin.from ? {min: bin.from} : {}), ...(Number.isFinite(bin.to) ? {max: bin.to - 1} : {})})}))}
      ${card(t('Letterboxd rating'), histogram(stats.ratingHistogram, {unit: value => value.toFixed(2), hrefOf: bin => anyService({rating: `lb:${bin.from}`})}), stats.withoutRating ? plural(stats.withoutRating, {one: '{n} film without a rating is not counted.', other: '{n} films without a rating are not counted.'}, {n: number(stats.withoutRating)}) : '')}
      ${card(t('Age rating'), bars(stats.ageRatings, o.total, {hrefOf: name => anyService({ages: name})}), ageNote)}
      ${card(t('Language and country'), `${sentence(stats.languages, o.total, nameOfLanguage, code => anyService({lang: code}))}${sentence(stats.countries, o.total, nameOfCountry, code => anyService({origin: code}))}`)}
      ${card(t('Critics against crowd'), `<p class="hint">${t('Letterboxd compared with TMDB, both out of 10.')}</p>${(gapList(t('Letterboxd likes more'), stats.ratingGap.positive) + gapList(t('TMDB likes more'), stats.ratingGap.negative)) || `<p class="empty">${t('No data yet.')}</p>`}`)}
    </div>
    ${keywords.length ? `<details class="bars-more"><summary>${t('Keywords')}</summary><ul class="tag-cloud">${keywords.map(([word, count]) => `<li><a href="${esc(anyService({keyword: word}))}">${esc(word)} <span class="muted">${count}</span></a></li>`).join('')}</ul></details>` : ''}`);
}

// ---- 3.5 who and what ---------------------------------------------------------------------------------------

const PEOPLE = () => [['directors', t('Directors'), 'person'], ['actors', t('Actors'), 'person'], ['collections', t('Series'), 'collection']];

export function people(stats) {
  return section(t('Who and what?'), t('Only names with more than one film on the watchlist.'),
    `<div class="tabs-small" role="tablist" aria-label="${esc(t('People and series'))}">${PEOPLE().map(([key, label], index) => `<button type="button" role="tab" id="people-tab-${key}" aria-selected="${index === 0}" aria-controls="people-list" tabindex="${index === 0 ? 0 : -1}" data-people="${key}">${label}</button>`).join('')}</div>
    <input class="form-control" id="people-q" type="search" placeholder="${esc(t('Search in this list…'))}" aria-label="${esc(t('Search in this list'))}">
    <div id="people-list" role="tabpanel" aria-live="polite"></div><button class="btn btn-sm btn-outline-secondary" id="people-more" type="button" hidden>${t('Show 20 more')}</button>`, 'people');
}

// Tabs, search and "show more" of the people section. Returns nothing; it only wires the elements above.
export function wirePeople(stats, root) {
  const state = {key: 'directors', shown: 10, q: ''};
  const draw = () => {
    const [, , param] = PEOPLE().find(([key]) => key === state.key);
    const needle = state.q.trim().toLowerCase();
    const found = stats[state.key].filter(([name]) => !needle || String(name).toLowerCase().includes(needle));
    root.querySelector('#people-list').innerHTML = found.length
      ? `<ol class="bars">${found.slice(0, state.shown).map(([name, count]) => `<li><a href="${esc(anyService({[param]: name}))}"><span class="bar-label">${esc(name)}</span><span class="bar-track" aria-hidden="true"><span class="bar" style="width:${count / found[0][1] * 100}%"></span></span><span class="bar-value">${count}</span></a></li>`).join('')}</ol>`
      : `<p class="empty">${t('No name matches.')}</p>`;
    root.querySelector('#people-more').hidden = found.length <= state.shown;
    root.querySelectorAll('[data-people]').forEach(tab => {
      tab.setAttribute('aria-selected', String(tab.dataset.people === state.key));
      tab.tabIndex = tab.dataset.people === state.key ? 0 : -1;
    });
    root.querySelector('#people-list').setAttribute('aria-labelledby', `people-tab-${state.key}`);
  };
  root.querySelector('.tabs-small').addEventListener('click', event => {
    const tab = event.target.closest('[data-people]');
    if (tab) { Object.assign(state, {key: tab.dataset.people, shown: 10}); draw(); }
  });
  // Arrow keys move between the tabs, as in any tab list.
  root.querySelector('.tabs-small').addEventListener('keydown', event => {
    const step = {ArrowRight: 1, ArrowLeft: -1}[event.key];
    if (!step) return;
    const tabs = [...root.querySelectorAll('[data-people]')];
    const next = tabs[(tabs.findIndex(tab => tab.dataset.people === state.key) + step + tabs.length) % tabs.length];
    Object.assign(state, {key: next.dataset.people, shown: 10});
    draw();
    next.focus();
    event.preventDefault();
  });
  root.querySelector('#people-q').addEventListener('input', event => { Object.assign(state, {q: event.target.value, shown: 10}); draw(); });
  root.querySelector('#people-more').addEventListener('click', () => { state.shown += 20; draw(); });
  draw();
}

// ---- 3.6 what has changed ------------------------------------------------------------------------------------

export function changes(stats, now) {
  const c = stats.changes;
  const day = seconds => new Date(seconds * 1000).toLocaleDateString(locale(), {dateStyle: 'medium'});
  if (!c.added30 && !c.removed30 && !c.weeks.some(week => week.added || week.removed) && !stats.recentChanges.length) {
    return section(t('What has changed?'), '', `<p class="empty">${t('No changes recorded yet. After the next scans you will see here which films are new on your services or gone from them. A film counts as gone only after two scans in a row without it.')}</p>`);
  }
  const weekText = week => t('Week from {day}: {added} new, {removed} gone', {day: day(week.start), added: week.added, removed: week.removed});
  const peak = Math.max(...c.weeks.flatMap(week => [week.added, week.removed]), 1);
  const weeks = [...c.weeks].reverse().map(week => `<li title="${esc(weekText(week))}"><span class="wk-up" style="height:${week.added / peak * 100}%"></span><span class="wk-down" style="height:${week.removed / peak * 100}%"></span><span class="visually-hidden">${esc(weekText(week))}</span></li>`).join('');
  const events = stats.recentChanges.map(change => `<li><a href="/watchlist?film=${encodeURIComponent(change.film_key)}">${esc(change.title || change.film_key)}</a> <span class="muted">${changeText(change.change, esc(change.provider))} · ${day(change.created)}</span></li>`).join('');
  return section(t('What has changed?'), t('The last 30 days.'),
    `<div class="stat-tiles stat-tiles-two">${tile(number(c.added30), t('new on a service'), {href: watchlistHref({changes: 'added'})})}${tile(number(c.removed30), t('gone from a service'), {href: watchlistHref({changes: 'removed'})})}</div>
    <ol class="weeks" aria-label="${esc(t('New above, gone below, per week'))}">${weeks}</ol>
    ${events ? `<ul class="plain-list">${events}</ul>` : ''}`, 'changes');
}
