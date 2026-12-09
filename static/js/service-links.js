// Tonight: the ticked services under "N films available on M services", each logo a link to the grid
// filtered to that service (?providers=), at most MAX_LOGOS and then "+N" to the whole watchlist. Pure, no browser needed.
import {escapeHtml, initials} from './ui.js';
import {watchableOn} from './events.js';

export const MAX_LOGOS = 6;

// The grid for one service; in Together the merged grid (?together=) with that service ticked.
export function serviceHref(service, togetherIds = []) {
  const params = new URLSearchParams();
  if (togetherIds.length) params.set('together', togetherIds.join(','));
  params.set('providers', service);
  return `/watchlist?${params.toString().replaceAll('%2C', ',')}`;
}

// The services, the ones with the most available films first (then by name), with their film counts.
export function rankServices(services, available) {
  const counts = new Map([...services].map(service => [service, 0]));
  available.forEach(film => watchableOn(film, services).forEach(service => counts.set(service, counts.get(service) + 1)));
  return [...counts].map(([name, films]) => ({name, films}))
    .sort((a, b) => b.films - a.films || a.name.localeCompare(b.name));
}

// options: logos ({name: path}), logoBaseUrl, togetherIds, ownersOf(service) -> {owners, text} (Together), max.
export function serviceLinksHtml(services, available, {logos = {}, logoBaseUrl = '', togetherIds = [], ownersOf, max = MAX_LOGOS} = {}) {
  const ranked = rankServices(services, available);
  if (!ranked.length) return '';
  // "+N" only when it saves room: seven services show seven logos, not six and "+1".
  const shown = ranked.length > max + 1 ? ranked.slice(0, max) : ranked;
  const rest = ranked.length - shown.length;
  const links = shown.map(({name, films}) => {
    const owner = ownersOf ? ownersOf(name) : {owners: [], text: ''};
    const tip = [name, `${films} film${films === 1 ? '' : 's'}`, owner.text].filter(Boolean).join(' · ');
    const logo = logos[name]
      ? `<img class="service-link-logo" src="${escapeHtml(logoBaseUrl + logos[name])}" alt="" loading="lazy">`
      : `<span class="service-link-logo logo-fallback" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
    const badge = owner.owners.length === 1 ? `<span class="way-badge way-badge-owner" aria-hidden="true">${escapeHtml(owner.owners[0].initial)}</span>` : '';
    return `<a class="service-link" href="${escapeHtml(serviceHref(name, togetherIds))}" aria-label="${escapeHtml(tip)}" data-tip="${escapeHtml(tip)}">${logo}${badge}</a>`;
  }).join('');
  const allHref = togetherIds.length ? `/watchlist?together=${togetherIds.join(',')}` : '/watchlist';
  const more = rest ? `<a class="service-link service-link-more" href="${escapeHtml(allHref)}" aria-label="All films (${rest} more services)" data-tip="All films (${rest} more services)">+${rest}</a>` : '';
  return `<span class="service-links">${links}${more}</span>`;
}
