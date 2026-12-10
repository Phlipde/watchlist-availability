// The sheet of a service you do not have ("Worth a month?" on /subscriptions): what booking it would add.
// Pure: strings in, HTML out; subscriptions.js puts it into #service-drawer.
import {plural, t} from './i18n.js';

export const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));

// How long the films would take at your weekly film time: "3 wk", "2 mo", or '' when not known.
export function paceText(hours, weeklyHours) {
  const weeks = hours && weeklyHours ? hours / weeklyHours : 0;
  if (!weeks) return '';
  return weeks >= 4.345 ? t('{n} mo', {n: Math.round(weeks / 4.345)}) : t('{n} wk', {n: Math.max(1, Math.round(weeks))});
}

// One poster link per film, like the sheet of an own service; `line` adds a second line under the title.
export function posterLinks(films, imageBase = '', line = () => '') {
  return films.map(film => {
    const poster = film.poster_path
      ? `<img src="${escape(imageBase)}${escape(film.poster_path)}" alt="" loading="lazy">`
      : `<span class="no-poster" aria-hidden="true">${t('No poster')}</span>`;
    const extra = line(film);
    return `<li><a href="/watchlist?film=${encodeURIComponent(film.key || '')}">${poster}<span>${escape(film.title)}${film.year ? ` (${escape(film.year)})` : ''}</span>${extra ? `<span class="on-yours">${escape(extra)}</span>` : ''}</a></li>`;
  }).join('');
}

export const onYoursLine = film => (film.on?.length ? t('on {services}', {services: film.on.join(', ')}) : '');

export const SHOWN = 36;  // posters drawn at once in "Would add"
export const SHOWN_YOURS = 6;  // and in "Already on yours"

// The body of the sheet. `options`: imageBase, weeklyHours, currency ('' when not known), est(key) for the
// "~" estimate marks, money(number) for the local number format.
export function bookingSheetHtml(item, options = {}) {
  const {imageBase = '', weeklyHours = null, currency = '', est = () => '', money = value => value.toFixed(2)} = options;
  const add = item.would_add || [];
  const yours = item.on_yours || [];
  const pace = paceText(item.hours, weeklyHours);
  const name = escape(item.name);
  const films = encodeURIComponent(item.name);
  const figures = [
    `<div><dt>${t('Would add')}</dt><dd>${item.films}${item.favorites ? ` <span class="fav-count" title="${plural(item.favorites, {one: '{n} of them are favorites', other: '{n} of them are favorites'})}"><i class="ti ti-heart-filled" aria-hidden="true"></i> ${item.favorites}</span>` : ''}</dd></div>`,
    `<div><dt>${t('Hours')}</dt><dd>${item.hours ? `${est('hours')}${item.hours} h` : '–'}</dd></div>`,
    `<div><dt>${t('Your pace')}</dt><dd>${pace ? `${est('pace')}${pace}` : '–'}</dd></div>`,
  ];
  // TMDB has no prices: a price per film only when you stored a price for this service.
  if (item.per_film != null) figures.push(`<div><dt>${t('{currency} / film', {currency: escape(currency || t('Cost'))})}</dt><dd>${est('perfilm')}${money(item.per_film)}</dd></div>`);
  return `
    <p class="hint booking-lead">${t('You do not have {name}. Booking it would add these watchlist films none of your services has.', {name})}</p>
    <dl class="figures">${figures.join('')}</dl>
    <h3>${t('Would add')} <span class="row-count">${add.length}</span></h3>
    <ul class="poster-grid">${posterLinks(add.slice(0, SHOWN), imageBase)}</ul>
    ${add.length > SHOWN ? `<p class="hint">${t('and {n} more:', {n: add.length - SHOWN})} <a href="/watchlist?providers=${films}&cost=subscription">${t('show the films on {name}', {name})}</a></p>` : ''}
    <h3>${t('Already on yours')} <span class="row-count">${yours.length}</span></h3>
    <p class="hint">${yours.length ? t('Films on {name} you can already watch on a service of yours.', {name}) : t('No watchlist film on {name} is on your services.', {name})}</p>
    ${yours.length ? `<ul class="poster-grid" id="on-yours-list">${posterLinks(yours.slice(0, SHOWN_YOURS), imageBase, onYoursLine)}</ul>${yours.length > SHOWN_YOURS ? `<button class="btn btn-sm btn-outline-secondary" id="on-yours-all" type="button">${t('Show all {n}', {n: yours.length})}</button>` : ''}` : ''}
    <p><a class="btn btn-sm btn-outline-secondary" href="/watchlist?providers=${films}&cost=subscription">${t('Show the films on {name}', {name})}</a></p>`;
}
