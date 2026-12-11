// The film details drawer: pure functions that turn a film and a few facts about the user into HTML.
// No DOM access here (so node can test it); app.js wires the events.
import {locale, plural, t} from './i18n.js';
import {escapeHtml, initials, numberText} from './ui.js';
import {stars, viewingText} from './seen.js';
import {ratingHtml, ratingsOf} from './rating.js';
import {
  alternatives, catalogRows, dedupeKeywords, isReleased, justWatchSearch, letterboxdUrl, metaLine, primaryAction,
  sameCredits, sourceText, statusBadges, watchUrl,
} from './film-meta.js';
export {
  alternatives, catalogName, catalogRows, certificationText, dedupeKeywords, isReleased, letterboxdUrl, metaLine,
  primaryAction, abroadSummary, sameCredits, seriesOrder, sourceText, statusBadges, watchUrl,
} from './film-meta.js';

export function linkChips(film, country) {
  const links = [
    ['Letterboxd', letterboxdUrl(film), t('Open on Letterboxd')],
    film.tmdb_url ? ['TMDB', film.tmdb_url] : null,
    /^tt\d+$/.test(film.imdb_id || '') ? ['IMDb', `https://www.imdb.com/title/${film.imdb_id}/`] : null,
    ['JustWatch', justWatchSearch(film, country)],
  ].filter(Boolean);
  return `<p class="film-modal-links">${links.map(([name, href, tip]) => `<a class="link-chip is-external" href="${escapeHtml(href)}" target="_blank" rel="noreferrer"${tip ? ` title="${escapeHtml(tip)}"` : ''}>${name}<i class="ti ti-arrow-up-right" aria-hidden="true"></i><span class="visually-hidden"> (${t('opens in a new tab')})</span></a>`).join('')}</p>`;
}

// ---- HTML pieces ----

const logoImg = (ctx, name, className = 'provider-logo') => {
  const path = ctx.logos[name] || ctx.logos[`${name} Amazon Channel`];
  return path ? `<img class="${className}" src="${escapeHtml(ctx.logoBaseUrl + path)}" alt="" loading="lazy">` : '';
};
// The logo, or a neutral tile with the initials (the name itself is only in the tooltip).
const logoTile = (ctx, name, className) => logoImg(ctx, name, className)
  || `<span class="${className} logo-fallback" aria-hidden="true">${escapeHtml(initials(name))}</span>`;

// The same "★ 4.2 LB" as on the cards; the TMDB one shows its vote count on tap (a native title does not appear on a phone).
function ratingsHtml(film) {
  const parts = ratingsOf(film);
  if (!parts.length) return '';
  const votes = film.vote_count ? plural(Number(film.vote_count), {one: '{n} vote', other: '{n} votes'}, {n: Number(film.vote_count).toLocaleString(locale())}) : '';
  const one = part => (part.short === 'TMDB'
    ? ratingHtml(part, {tag: 'button', tip: votes, label: `TMDB ${part.value}${votes ? `, ${votes}` : ''}`})
    : ratingHtml(part));
  return `<p class="film-modal-ratings">${parts.map(one).join('')}</p>`;
}


function mainButton(action, ctx) {
  const attrs = action.disabled ? 'aria-disabled="true"' : `href="${escapeHtml(action.href)}" target="_blank" rel="noreferrer"`;
  const tag = action.disabled ? 'span' : 'a';
  const tone = action.primary ? 'btn-accent' : 'btn-outline-secondary';
  // The service's logo leads the button; the play icon only when there is no logo.
  const logo = action.service ? logoImg(ctx, action.service, 'provider-logo-sm') : '';
  const icon = action.disabled ? '' : logo || '<i class="ti ti-player-play" aria-hidden="true"></i> ';
  return `<${tag} class="btn ${tone} film-modal-primary${action.disabled ? ' disabled' : ''}" ${attrs}>${icon}<span>${escapeHtml(action.text)}</span></${tag}>`;
}

// One folded block: the services by offer type as a row of logos (names on hover or focus), the countries
// abroad below (filled in later by app.js), and one link for all of it instead of one per service.
function otherServicesHtml(film, ctx, action) {
  const groups = catalogRows(film.providers, ctx.own);
  const others = new Set(groups.flatMap(group => group.rows.filter(row => !row.own).map(row => row.name)));
  const url = action.href || watchUrl(film, ctx.country);
  const chip = row => {
    const owner = ctx.whose ? ctx.whose(row.name) || 'shared' : 'your';  // Together names whose it is
    const ownerService = owner === 'your' ? t('your service') : owner === 'shared' ? t('shared service') : t("{name}'s service", {name: owner.replace(/'s$/, '')});
    const tip = `${row.name}${row.own ? ` · ${ownerService}` : ''}${row.via.length ? ` · ${t('also via {services}', {services: [...new Set(row.via)].join(', ')})}` : ''}`;
    return `<li class="svc${row.own ? ' is-own' : ''}" tabindex="0" role="img" aria-label="${escapeHtml(tip)}" data-tip="${escapeHtml(tip)}">${logoTile(ctx, row.name, 'svc-logo')}${row.own ? '<i class="ti ti-check own-badge" aria-hidden="true"></i>' : ''}</li>`;
  };
  const groupHtml = group => (group.kind === 'buy'
    ? `<details class="offer-group offer-buy" data-offer="buy"><summary class="offer-heading">${t('Buy ({n})', {n: group.rows.length})}</summary><ul class="svc-list">${group.rows.map(chip).join('')}</ul></details>`
    : `<section class="offer-group" data-offer="${group.kind}"><h3 class="offer-heading">${group.label}</h3><ul class="svc-list">${group.rows.map(chip).join('')}</ul></section>`);
  const visible = groups.length && others.size;
  return `<details class="other-services" id="film-more"${visible ? '' : ' hidden'}><summary><span>${t('Other services')}</span> <span class="os-count">${others.size ? `(${others.size})` : ''}</span><span class="os-abroad"></span></summary>${groups.map(groupHtml).join('')}<div id="film-abroad" class="film-abroad" hidden></div><p class="report-line">${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${t('All offers')}</a>` : ''}<span class="info source-info" tabindex="0" role="note" data-tip="${escapeHtml(sourceText(ctx.country, ctx.scanAt))}" aria-label="${escapeHtml(sourceText(ctx.country, ctx.scanAt))}"><i class="ti ti-info-circle" aria-hidden="true"></i></span></p></details>`;
}

// A row of mini posters: the series (`current` marked) or the similar films, the service logo under each.
function posterRow(items, ctx, currentKey = '') {
  return `<ul class="mini-posters">${items.map(item => {
    const label = `${item.title}${item.year ? ` (${numberText(item.year)})` : ''}`;
    const service = ctx.serviceOf(item);
    const poster = item.poster_path ? `<img src="${ctx.imageBaseUrl}${escapeHtml(item.poster_path)}" alt="">` : `<span class="no-poster" aria-hidden="true">${escapeHtml(item.title)}</span>`;
    const badge = service ? `<span class="mini-service">${logoImg(ctx, service, 'mini-logo') || escapeHtml(service.slice(0, 2))}</span>` : '';
    const under = `${badge}<span class="mini-title">${escapeHtml(item.title)}</span><span class="mini-year">${item.year ? numberText(item.year) : ''}</span>`;
    const current = ctx.keyOf(item) === currentKey;
    const unreleased = !isReleased(item, ctx.today);
    return `<li class="${[current && 'is-current', unreleased && 'is-unreleased'].filter(Boolean).join(' ')}"><button class="series-pick" type="button" data-key="${escapeHtml(ctx.keyOf(item))}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}${service ? `, ${escapeHtml(service)}` : ''}"${current ? ' aria-current="true"' : ''}>${poster}${under}</button></li>`;
  }).join('')}</ul>`;
}

// `base` is "tool" (the icon bar) or "menu-item" (a row of the "More" menu).
function toolButton(className, attrs, icon, label, fullName, pressed = null, base = 'tool') {
  return `<button class="${base} ${className}" type="button" ${attrs} title="${escapeHtml(fullName)}" aria-label="${escapeHtml(fullName)}"${pressed === null ? '' : ` aria-pressed="${pressed}"`}><i class="ti ${icon}" aria-hidden="true"></i><span class="tool-label">${label}</span></button>`;
}

// "Watched": the film's viewings, and a form for one more (day, stars, note) that the Watched button opens.
export function seenHtml(key, ctx) {
  const options = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(value => `<option value="${value}">${stars(value)}</option>`).join('');
  const viewings = (ctx.seen || []).map(entry => `<li>${escapeHtml(viewingText(entry))}${entry.note ? ` · <span class="seen-note">${escapeHtml(entry.note)}</span>` : ''} <button class="btn btn-sm btn-link seen-remove" type="button" data-seen-remove="${Number(entry.id)}" aria-label="${escapeHtml(t('Remove this viewing ({when})', {when: viewingText(entry)}))}">${t('Remove')}</button></li>`).join('');
  return `<div class="seen-box">${viewings ? `<ul class="seen-viewings">${viewings}</ul>` : ''}<form class="seen-form" id="seen-form" data-key="${escapeHtml(key)}" hidden>`
    + `<label class="seen-field">${t('Day')}<input class="form-control form-control-sm" type="date" name="seen_on" value="${escapeHtml(ctx.today || '')}" max="${escapeHtml(ctx.today || '')}"></label>`
    + `<label class="seen-field">${t('Stars')}<select class="form-select form-select-sm" name="rating"><option value="">${t('None')}</option>${options}</select></label>`
    + `<label class="seen-field seen-field-note">${t('Note')}<input class="form-control form-control-sm" name="note" maxlength="1000" autocomplete="off"></label>`
    + `<p class="hint seen-hint">${t('Leave the day empty if you do not know it.')}</p>`
    + `<div class="seen-actions"><button class="btn btn-sm btn-outline-secondary" type="submit">${t('Save viewing')}</button><button class="btn btn-sm btn-outline-secondary" type="button" data-seen-cancel>${t('Cancel')}</button></div></form></div>`;
}

// The complete content of the drawer. ctx: own (Set), country, regionName, logos, logoBaseUrl, imageBaseUrl,
// countryNames (Set), key, isFavorite, isSeen, isHidden, inCompare, series (films of the collection, oldest
// first, with this one), similar (films), watched (Set of keys), serviceOf(film), keyOf(film), releaseText,
// favoriteFields (HTML), whose(service) (Together only: 'your', "Anna's" or '' for a shared service),
// watchlist (the own watchlist films, for "Same director" / "Same cast"; left out: no such rows).
// The drawer's first pictures (backdrop and poster), also warmed ahead by film-details.js.
export function heroImages(film, imageBaseUrl) {
  return {
    backdrop: film.backdrop_path ? `${imageBaseUrl.replace('/w500', '/w780')}${film.backdrop_path}` : '',
    poster: film.poster_path ? `${imageBaseUrl}${film.poster_path}` : '',
  };
}
export function drawerHtml(film, ctx) {
  const key = ctx.key;
  const name = escapeHtml(film.title);
  const long = film.title.length > 30;
  const action = primaryAction(film, ctx.own, ctx.country, ctx.regionName, ctx.today, ctx.whose);
  const badges = statusBadges(film, ctx.own, action.primary ? action.service : '').map(badge => `<p class="status-badge is-${badge.tone}">${escapeHtml(badge.text)}</p>`).join('');
  const alt = alternatives(film, ctx.own, action.service);
  const altKinds = alt.every(item => item.kind !== 'flatrate');
  const altLine = alt.length
    ? `<p class="alt-line">${altKinds ? t('Also free') : t('Also on')}: ${alt.map(item => `<a class="alt-chip" href="${escapeHtml(action.href || watchUrl(film, ctx.country))}" target="_blank" rel="noreferrer" aria-label="${escapeHtml(item.name)}" data-tip="${escapeHtml(item.name)}">${logoTile(ctx, item.name, 'provider-logo-sm')}</a>`).join('')}</p>`
    : '';
  const pictures = heroImages(film, ctx.imageBaseUrl);
  const backdrop = pictures.backdrop ? `<img class="film-hero-backdrop" src="${escapeHtml(pictures.backdrop)}" alt="">` : '';
  const trailerId = film.trailer_url ? new URL(film.trailer_url).searchParams.get('v') : null;
  const play = trailerId && backdrop ? `<button class="hero-play trailer-link" data-trailer="${escapeHtml(trailerId)}" type="button"><i class="ti ti-player-play-filled" aria-hidden="true"></i> ${t('Trailer')}</button>` : '';
  const trailerFallback = trailerId && !backdrop ? `<p class="film-modal-trailer"><button class="hero-play-inline trailer-link" data-trailer="${escapeHtml(trailerId)}" type="button"><i class="ti ti-player-play-filled" aria-hidden="true"></i> ${t('Trailer')}</button></p>` : '';
  const poster = pictures.poster ? `<img class="film-hero-poster" src="${escapeHtml(pictures.poster)}" alt="${escapeHtml(t('Poster for {title}', {title: film.title}))}">` : '<span class="film-hero-poster film-hero-nopic" aria-hidden="true"></span>';
  // The same poster again as a blurred surface behind the head (one image request); no poster, no layer.
  const glow = pictures.poster ? `<div class="poster-glow" aria-hidden="true"><img src="${escapeHtml(pictures.poster)}" alt=""></div>` : '';
  // The other names the film goes by: the watchlist's (shown in the app language), the original one and the one in the scanned country (German title for DE).
  const otherTitles = [...new Set([film.other_title, film.local_title, film.original_title])].filter(other => other && other !== film.title);
  const original = otherTitles.length ? `<p class="film-original-title">${otherTitles.map(escapeHtml).join(' · ')}</p>` : '';
  const hero = `<div class="film-hero${backdrop ? '' : ' no-backdrop'}">${backdrop}${play}</div><div class="film-hero-head">${poster}<div class="film-hero-text"><h2 class="film-hero-title${long ? ' is-long' : ''}" id="film-hero-title" title="${name}">${name}</h2>${original}<p class="film-modal-meta">${escapeHtml(metaLine(film, ctx.country, Date.now() / 1000))}</p></div></div>`;

  const seenCount = (ctx.seen || []).length;
  const seenName = ctx.isSeen ? t('Unhide this film') : t('Hide this film: stays hidden until you unhide it');
  const hideName = ctx.isHidden ? t('Bring back') : t('Not now: off Tonight and suggestions for 30 days');
  const compareName = ctx.inCompare ? t('Remove from comparison') : t('Add to comparison');
  const favName = ctx.isFavorite ? t('Remove favorite') : t('Add to favorites');
  // A film from the search that is not on the watchlist: no marks for it, only the way to add it (the app never writes to Letterboxd).
  // Three actions stay on the bar; the rest sit under "More" (a details menu, see popovers.js).
  const more = [
    toolButton('modal-compare', `data-key="${escapeHtml(key)}"`, 'ti-layout-columns', t('Compare'), compareName, String(ctx.inCompare), 'menu-item'),
    toolButton('modal-flag', `data-flag="not_now" data-key="${escapeHtml(key)}"`, 'ti-eye-off', t('Not now'), hideName, String(ctx.isHidden), 'menu-item'),
    toolButton('modal-share', '', 'ti-share', t('Share'), t('Copy the link to this film'), null, 'menu-item'),
    ctx.onOwnList ? toolButton('modal-watchlist-remove', `data-tmdb="${Number(film.tmdb_id)}"`, 'ti-playlist-x', t('Remove'), t('Remove from your watchlist (added here)'), null, 'menu-item') : '',
  ].join('');
  const tools = ctx.external ? outsideNote(film) : `<div class="film-modal-toolbar" role="group" aria-label="${t('Actions')}">${[
    toolButton('modal-favorite', `data-key="${escapeHtml(key)}"`, ctx.isFavorite ? 'ti-heart-filled' : 'ti-heart', t('Favorite'), favName, String(ctx.isFavorite)),
    toolButton('modal-seen', `data-key="${escapeHtml(key)}" aria-controls="seen-form" aria-expanded="false"`, 'ti-circle-check', t('Watched'), seenCount ? plural(seenCount, {one: 'Watched once: add a viewing', other: 'Watched {n} times: add a viewing'}) : t('Mark watched'), String(seenCount > 0)),
    toolButton('modal-flag', `data-flag="watched" data-key="${escapeHtml(key)}"`, 'ti-archive', t('Hide'), seenName, String(ctx.isSeen)),
    `<details class="card-menu drawer-more"><summary class="tool" title="${t('More actions')}" aria-label="${t('More actions')}"><i class="ti ti-dots" aria-hidden="true"></i><span class="tool-label">${t('More')}</span></summary><div class="menu filter-menu drawer-more-items">${more}</div></details>`,
  ].join('')}</div>`;

  // After "Mark watched": the app never writes to Letterboxd, so this link is the way to log it there.
  const logLine = ctx.external ? seenHtml(key, ctx) : `${seenHtml(key, ctx)}<p class="log-line" id="log-letterboxd"${seenCount ? '' : ' hidden'}><a href="${escapeHtml(letterboxdUrl(film))}" target="_blank" rel="noreferrer">${t('Log on Letterboxd')} <i class="ti ti-external-link" aria-hidden="true"></i></a></p>`;

  const overview = film.overview || t('No description available.');
  const clamp = overview.length > 220;
  const credits = film.director || (film.cast || []).length
    ? `<p class="film-modal-credits">${film.director ? t('Directed by {name}', {name: personLink(film.director)}) : ''}${film.director && film.cast?.length ? ' · ' : ''}${film.cast?.length ? t('Cast: {names}', {names: film.cast.slice(0, 5).map(personLink).join(', ')}) : ''}</p>` : '';
  const collection = ctx.series.length > 1
    ? `<div class="film-modal-series"><p>${t('Part of {name}', {name: escapeHtml(film.collection)})}${firstUnseen(ctx, key)}</p>${posterRow(ctx.series, ctx, key)}</div>` : '';
  const similarShown = ctx.similar.slice(0, 6);
  const similar = similarShown.length ? `<div class="film-modal-similar"><p>${t('Similar on your services')}</p>${posterRow(similarShown, ctx)}</div>` : '';
  const inRows = new Set([...(ctx.series.length > 1 ? ctx.series : []), ...similarShown].map(ctx.keyOf));
  const same = sameCredits(film, ctx.watchlist || [], ctx.keyOf, inRows);
  const creditRow = (items, title, name) => (items.length ? `<div class="film-modal-same" data-row="${name}"><p>${title}</p>${posterRow(items, ctx)}</div>` : '');
  const sameRows = creditRow(same.director, t('Same director'), 'director') + creditRow(same.cast, t('Same cast'), 'cast');
  const regionNames = ctx.regionNames || ((code) => code);
  const origin = (film.origin_countries || []).slice(0, 3);
  const words = dedupeKeywords(film.keywords, new Set([...(ctx.countryNames || []), ...origin.map(code => String(regionNames(code)).toLowerCase())]));
  const chip = word => `<a class="chip-link" href="/watchlist?keyword=${encodeURIComponent(word)}">${escapeHtml(word)}</a>`;
  const shown = ctx.keywordLimit || 8;  // film-details.js passes 3 on phones, where the chips are noise
  const keywords = words.length
    ? `<p class="film-modal-chips">${words.slice(0, shown).map(chip).join('')}${words.slice(shown).map(word => chip(word).replace('class="chip-link"', 'class="chip-link is-extra" hidden')).join('')}${words.length > shown ? `<button class="chip-link chip-more" type="button" aria-expanded="false" aria-label="${escapeHtml(t('Show all keywords'))}">+${words.length - shown}</button>` : ''}</p>` : '';
  const release = ctx.releaseText ? `<p class="film-modal-release">${t('Coming {when}', {when: escapeHtml(ctx.releaseText)})}</p>` : '';

  return `${glow}${hero}<div class="film-modal-body">${ratingsHtml(film)}${badges}${mainButton(action, ctx)}${altLine}${otherServicesHtml(film, ctx, action)}${tools}${logLine}<section class="film-history" id="film-history" data-key="${escapeHtml(key)}" hidden></section>${trailerFallback}<div class="film-modal-about"><div class="overview-box${clamp ? ' clamped' : ''}"><p class="film-modal-overview" id="film-overview">${escapeHtml(overview)}</p>${clamp ? `<button class="overview-more" type="button" aria-expanded="false" aria-controls="film-overview">${t('more')}</button>` : ''}</div>${release}${credits}${collection}${similar}${sameRows}${keywords}${linkChips(film, ctx.country)}</div><div id="modal-favorite-fields" data-key="${escapeHtml(key)}">${ctx.favoriteFields}</div></div>`;
}

const HISTORY_TEXT = {
  added: service => t('New on {service}', {service}),
  removed: service => t('Gone from {service}', {service}),
  now_free: service => t('Now free on {service}', {service}),
  now_paid: service => t('No longer free on {service}', {service}),
};

// "Availability history (n)": past events of one film, newest first, folded; shown from one event on. The date is
// that of the scan that noticed the change (the app does not know when it happened), so it says "noticed".
export function historyHtml(events, nowSeconds) {
  const past = (events || []).filter(item => item.created <= nowSeconds);
  if (!past.length) return '';
  const day = seconds => new Date(seconds * 1000).toLocaleDateString(locale(), {day: 'numeric', month: 'short', year: 'numeric'});
  const rows = past.map(item => `<li>${escapeHtml((HISTORY_TEXT[item.change] || (service => t('Changed on {service}', {service})))(item.provider))} <span class="film-history-when">· ${t('noticed {date}', {date: `<time datetime="${new Date(item.created * 1000).toISOString().slice(0, 10)}">${day(item.created)}</time>`})}</span></li>`).join('');
  return `<details class="film-history-box"><summary class="film-history-title">${t('Availability history ({n})', {n: past.length})}</summary><ul class="film-history-list">${rows}</ul></details>`;
}

export const outsideNote = film => `<p class="outside-note"><span class="pill pill-neutral">${t('Not on your watchlist')}</span>${film.tmdb_id ? `<button class="btn btn-accent btn-sm" type="button" data-watchlist-add="${Number(film.tmdb_id)}">${t('Add to watchlist')}</button><button class="btn btn-outline-secondary btn-sm modal-seen" type="button" data-tmdb="${Number(film.tmdb_id)}" aria-controls="seen-form" aria-expanded="false">${t('Mark watched')}</button>` : ''}<a class="btn btn-outline-secondary btn-sm" href="${escapeHtml(letterboxdUrl(film))}" target="_blank" rel="noreferrer">${t('Add on Letterboxd')} ↗</a></p>`;

const personLink = person => `<a class="person-link" href="/watchlist?q=${encodeURIComponent(person)}">${escapeHtml(person)}</a>`;

// "Start with The Matrix (1999)" when an earlier part of the series is on the watchlist and not watched yet.
function firstUnseen(ctx, key) {
  const index = ctx.series.findIndex(item => ctx.keyOf(item) === key);
  const earlier = ctx.series.slice(0, Math.max(index, 0)).find(item => isReleased(item, ctx.today) && !ctx.watched.has(ctx.keyOf(item)));
  return earlier ? ` · ${t('Start with {title}', {title: `${escapeHtml(earlier.title)}${earlier.year ? ` (${numberText(earlier.year)})` : ''}`})}` : '';
}
