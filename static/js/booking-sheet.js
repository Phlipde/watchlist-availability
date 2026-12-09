// The sheet of a service you do not have ("Worth a month?" on /subscriptions): what booking it would add.
// Pure: strings in, HTML out; subscriptions.js puts it into #service-drawer.

export const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));

// How long the films would take at your weekly film time: "3 wk", "2 mo", or '' when not known.
export function paceText(hours, weeklyHours) {
  const weeks = hours && weeklyHours ? hours / weeklyHours : 0;
  if (!weeks) return '';
  return weeks >= 4.345 ? `${Math.round(weeks / 4.345)} mo` : `${Math.max(1, Math.round(weeks))} wk`;
}

// One poster link per film, like the sheet of an own service; `line` adds a second line under the title.
export function posterLinks(films, imageBase = '', line = () => '') {
  return films.map(film => {
    const poster = film.poster_path
      ? `<img src="${escape(imageBase)}${escape(film.poster_path)}" alt="" loading="lazy">`
      : '<span class="no-poster" aria-hidden="true">No poster</span>';
    const extra = line(film);
    return `<li><a href="/watchlist?film=${encodeURIComponent(film.key || '')}">${poster}<span>${escape(film.title)}${film.year ? ` (${escape(film.year)})` : ''}</span>${extra ? `<span class="on-yours">${escape(extra)}</span>` : ''}</a></li>`;
  }).join('');
}

export const onYoursLine = film => (film.on?.length ? `on ${film.on.join(', ')}` : '');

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
    `<div><dt>Would add</dt><dd>${item.films}${item.favorites ? ` <span class="fav-count" title="${item.favorites} of them are favorites"><i class="ti ti-heart-filled" aria-hidden="true"></i> ${item.favorites}</span>` : ''}</dd></div>`,
    `<div><dt>Hours</dt><dd>${item.hours ? `${est('hours')}${item.hours} h` : '–'}</dd></div>`,
    `<div><dt>Your pace</dt><dd>${pace ? `${est('pace')}${pace}` : '–'}</dd></div>`,
  ];
  // TMDB has no prices: a price per film only when you stored a price for this service.
  if (item.per_film != null) figures.push(`<div><dt>${escape(currency || 'Cost')} / film</dt><dd>${est('perfilm')}${money(item.per_film)}</dd></div>`);
  return `
    <p class="hint booking-lead">You do not have ${name}. Booking it would add these watchlist films none of your services has.</p>
    <dl class="figures">${figures.join('')}</dl>
    <h3>Would add <span class="row-count">${add.length}</span></h3>
    <ul class="poster-grid">${posterLinks(add.slice(0, SHOWN), imageBase)}</ul>
    ${add.length > SHOWN ? `<p class="hint">and ${add.length - SHOWN} more: <a href="/watchlist?providers=${films}&cost=subscription">show the films on ${name}</a></p>` : ''}
    <h3>Already on yours <span class="row-count">${yours.length}</span></h3>
    <p class="hint">${yours.length ? `Films on ${name} you can already watch on a service of yours.` : `No watchlist film on ${name} is on your services.`}</p>
    ${yours.length ? `<ul class="poster-grid" id="on-yours-list">${posterLinks(yours.slice(0, SHOWN_YOURS), imageBase, onYoursLine)}</ul>${yours.length > SHOWN_YOURS ? `<button class="btn btn-sm btn-outline-secondary" id="on-yours-all" type="button">Show all ${yours.length}</button>` : ''}` : ''}
    <p><a class="btn btn-sm btn-outline-secondary" href="/watchlist?providers=${films}&cost=subscription">Show the films on ${name}</a></p>`;
}
