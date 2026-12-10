// "Abroad on your services": where your own services have the film although they do not at home.
// Pure functions (node tests them); app.js fetches the data and wires the clicks.
import {plural, t} from './i18n.js';
import {TYPE_ICON} from './bestway.js';
import {escapeHtml, initials} from './ui.js';
import {catalogName} from './catalog.js';

// Which countries to show first, with no setting: neighbours and the same language count, then the well-known
// VPN countries; tiny states go last. Only the regions the app offers have entries.
export const COUNTRY_CONFIG = {
  neighbors: {
    DE: ['AT', 'CH', 'NL', 'BE', 'FR', 'DK', 'PL', 'CZ', 'LU'],
    FR: ['BE', 'LU', 'DE', 'CH', 'IT', 'ES', 'MC', 'AD'],
    GB: ['IE', 'FR', 'BE', 'NL'],
    US: ['CA', 'MX'],
  },
  sameLanguage: {
    DE: ['AT', 'CH', 'LI'],
    FR: ['BE', 'CH', 'LU', 'MC', 'CA'],
    GB: ['US', 'IE', 'AU', 'NZ', 'CA'],
    US: ['GB', 'CA', 'AU', 'IE', 'NZ'],
  },
  popularVpn: ['US', 'GB', 'CA', 'NL', 'FR', 'JP', 'AU', 'ES', 'IT', 'SE'],
  tiny: ['AD', 'SM', 'VA', 'LI', 'MC', 'MT', 'GI', 'IM', 'JE', 'GG', 'FO', 'AX'],
};

export function countryScore(code, region, config = COUNTRY_CONFIG) {
  return (config.neighbors[region]?.includes(code) ? 3 : 0)
    + (config.sameLanguage[region]?.includes(code) ? 3 : 0)
    + (config.popularVpn.includes(code) ? 2 : 0)
    - (config.tiny.includes(code) ? 5 : 0);
}

// Best first; a tie is alphabetical by the shown name.
export function rankCountries(codes, region, nameOf = code => code, config = COUNTRY_CONFIG) {
  // Each name once, not per comparison: Intl.DisplayNames lookups made a redraw with abroad on ~80 ms slower.
  const names = new Map([...codes].map(code => [code, nameOf(code)]));
  return [...names.keys()].sort((a, b) => countryScore(b, region, config) - countryScore(a, region, config) || names.get(a).localeCompare(names.get(b)));
}

const WATCH = ['free', 'ads', 'flatrate'];
const HINT = {free: t('Free'), ads: t('With ads')};

// byCountry: {country: {service: kinds}} → one row per own service that has the film abroad but not at home:
// [{service, countries: [codes, best first], hint}], the most countries first.
export function abroadRows(byCountry, own, region, nameOf = code => code, config = COUNTRY_CONFIG) {
  const mine = name => own.has(name) || own.has(catalogName(name));
  const watchKind = kinds => WATCH.find(kind => (kinds || []).includes(kind));
  const atHome = new Set(Object.entries(byCountry?.[region] || {}).filter(([, kinds]) => watchKind(kinds)).map(([name]) => catalogName(name)));
  const rows = new Map();
  for (const [country, offers] of Object.entries(byCountry || {})) {
    if (country === region) continue;
    for (const [name, kinds] of Object.entries(offers)) {
      const service = catalogName(name);
      const kind = watchKind(kinds);
      if (!kind || !mine(name) || atHome.has(service)) continue;
      const row = rows.get(service) || {service, kinds: new Map()};
      row.kinds.set(country, kind);
      rows.set(service, row);
    }
  }
  return [...rows.values()].map(row => {
    const kinds = [...new Set(row.kinds.values())];
    return {
      service: row.service,
      countries: rankCountries(row.kinds.keys(), region, nameOf, config),
      kinds: Object.fromEntries(row.kinds),
      hint: kinds.length === 1 ? HINT[kinds[0]] || '' : '',
    };
  }).sort((a, b) => b.countries.length - a.countries.length || a.service.localeCompare(b.service));
}

// Free abroad on services that are not yours: free or with ads (no subscription, nothing to pay), in a country
// other than the home one, and not free here already (then it is in "Other services" at home). Own services are
// left out (abroadRows has them). Same shape as abroadRows; hint "Free", "With ads" or "Free or with ads".
const FREE = ['free', 'ads'];
export function freeAbroadRows(byCountry, own, region, nameOf = code => code, config = COUNTRY_CONFIG) {
  const mine = name => own.has(name) || own.has(catalogName(name));
  const freeKind = kinds => FREE.find(kind => (kinds || []).includes(kind));
  const freeHome = new Set(Object.entries(byCountry?.[region] || {}).filter(([, kinds]) => freeKind(kinds)).map(([name]) => catalogName(name)));
  const rows = new Map();
  for (const [country, offers] of Object.entries(byCountry || {})) {
    if (country === region) continue;
    for (const [name, kinds] of Object.entries(offers)) {
      const service = catalogName(name);
      const kind = freeKind(kinds);
      if (!kind || mine(name) || freeHome.has(service)) continue;
      const row = rows.get(service) || {service, kinds: new Map()};
      if (row.kinds.get(country) !== 'free') row.kinds.set(country, kind);  // free beats "with ads"
      rows.set(service, row);
    }
  }
  return [...rows.values()].map(row => {
    const kinds = new Set(row.kinds.values());
    return {
      service: row.service,
      countries: rankCountries(row.kinds.keys(), region, nameOf, config),
      kinds: Object.fromEntries(row.kinds),
      hint: kinds.size === 2 ? t('Free or with ads') : HINT[[...kinds][0]],
      free: true,
    };
  }).sort((a, b) => b.countries.length - a.countries.length || a.service.localeCompare(b.service));
}

// How many countries the rows name together (for "Other services (10) · 3 abroad").
export const countryCount = rows => new Set(rows.flatMap(row => row.countries)).size;

// For the grid of the remaining countries.
const EUROPE = 'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK'.split(' ');
const AMERICAS = 'AG AR AW BB BO BR BS BZ CA CL CO CR CU DO EC GT GY HN HT JM MX NI PA PE PR PY SR SV TT US UY VE'.split(' ');
const ASIA_PACIFIC = 'AE AF AM AU AZ BD BH BN BT CN FJ GE HK ID IL IN IQ IR JO JP KG KH KR KW KZ LA LB LK MM MN MO MV MY NP NZ OM PG PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE'.split(' ');
const GROUP_LABEL = {Europe: t('Europe'), Americas: t('Americas'), 'Asia / Pacific': t('Asia / Pacific'), 'Rest of the world': t('Rest of the world')};
const KIND_TEXT = {flatrate: t('subscription'), ads: t('with ads'), free: t('free')};
export function regionGroup(code) {
  return EUROPE.includes(code) ? 'Europe' : AMERICAS.includes(code) ? 'Americas' : ASIA_PACIFIC.includes(code) ? 'Asia / Pacific' : 'Rest of the world';
}

// [[group, codes]] in a fixed order, groups without a country left out.
export function groupByRegion(codes) {
  return ['Europe', 'Americas', 'Asia / Pacific', 'Rest of the world']
    .map(group => [group, codes.filter(code => regionGroup(code) === group)]).filter(([, list]) => list.length);
}

const flag = (code, name, serviceName, kind) => {
  const tip = `${name} · ${serviceName}${kind ? ` (${KIND_TEXT[kind] || kind})` : ''}`;
  return `<span class="flag" role="img" tabindex="0" aria-label="${escapeHtml(tip)}" data-tip="${escapeHtml(tip)}"><img src="/static/flags/${escapeHtml(code.toLowerCase())}.svg" alt="" width="20" height="15" loading="lazy"></span>`;
};

// The block inside "Other services": a heading with the country count, the VPN note and one compact line per
// service (logo, three flags, "+N" for the rest). logoOf(name) → <img> or ''. nameOf(code) → country name.
// `free` (rows of freeAbroadRows) comes below the own services under its own heading, each row marked free.
export function abroadHtml(rows, {nameOf, logoOf, free = []}) {
  if (!rows.length && !free.length) return '';
  const counted = total => `<span class="abroad-count">· ${escapeHtml(plural(total, {one: '{n} country', other: '{n} countries'}))}</span>`;
  const table = list => list.map(row => {
    const shown = row.countries.slice(0, 3);
    const more = row.countries.slice(3);
    // Flags only, one folded region each ("Europe 24 ▸"); from 10 countries a search that also finds the names.
    const search = row.countries.length >= 10 ? `<input class="form-control form-control-sm flag-search" type="search" placeholder="${escapeHtml(t('Find a country…'))}" aria-label="${escapeHtml(t('Find a country for {service}', {service: row.service}))}">` : '';
    const grid = more.length
      ? `<div class="flag-grid" hidden>${search}${groupByRegion(more).map(([group, codes]) => `<details class="flag-region"><summary>${escapeHtml(GROUP_LABEL[group] || group)} <span class="flag-region-count">${codes.length}</span></summary><ul>${codes.map(code => `<li data-name="${escapeHtml(`${nameOf(code)} ${code}`.toLowerCase())}">${flag(code, nameOf(code), row.service, row.kinds[code])}</li>`).join('')}</ul></details>`).join('')}<p class="hint flag-none" hidden>${escapeHtml(t('No country found.'))}</p></div>`
      : '';
    const logo = logoOf(row.service, 'provider-logo-sm');
    const kind = ['free', 'flatrate', 'ads'].find(k => Object.values(row.kinds).includes(k));
    const badge = kind ? `<span class="way-badge way-badge-${kind}" aria-hidden="true"><i class="ti ${TYPE_ICON[kind]}"></i></span>` : '';
    return `<li class="abroad-row${row.free ? ' is-free' : ''}"><div class="abroad-line"><span class="abroad-service" role="img" aria-label="${escapeHtml(row.service)}" data-tip="${escapeHtml(row.service)}">${logo || `<span class="provider-logo-sm logo-fallback" aria-hidden="true">${escapeHtml(initials(row.service))}</span>`}${badge}</span><span class="abroad-flags">${shown.map(code => flag(code, nameOf(code), row.service, row.kinds[code])).join('')}${more.length ? `<button class="flag-more" type="button" aria-expanded="false">+${more.length} <i class="ti ti-chevron-right" aria-hidden="true"></i></button>` : ''}</span>${row.hint ? `<span class="abroad-hint">${row.hint}</span>` : ''}</div>${grid}</li>`;
  }).join('');
  const note = `<p class="abroad-note">${escapeHtml(t('Needs a VPN or being in that country.'))}</p>`;
  const mine = rows.length ? `<h3 class="offer-heading">${escapeHtml(t('Abroad on your services'))} ${counted(countryCount(rows))}</h3>${note}<ul class="abroad-table">${table(rows)}</ul>` : '';
  const others = free.length ? `<div class="abroad-free"><h3 class="offer-heading">${escapeHtml(t('Free abroad on other services'))} ${counted(countryCount(free))}</h3>${rows.length ? '' : note}<ul class="abroad-table">${table(free)}</ul></div>` : '';
  return `<div class="abroad">${mine}${others}</div>`;
}

// Your services that have a film abroad, from the server's {service: {country: kind}}: the service with the most
// countries first, each with its countries best first (the same order as in the drawer). [] when there is nothing.
export function abroadServices(entry, region, nameOf = code => code, config = COUNTRY_CONFIG) {
  const rows = Object.entries(entry || {}).map(([service, byCountry]) => ({
    service,
    countries: rankCountries(Object.keys(byCountry), region, nameOf, config),
    kinds: byCountry,
  }));
  return rows.sort((a, b) => b.countries.length - a.countries.length || a.service.localeCompare(b.service));
}

// The best one of them (null when there is none).
export const abroadForFilm = (entry, region, nameOf, config) => abroadServices(entry, region, nameOf, config)[0] || null;

// A copy of the film for the list when it is shown because of the abroad switch: only your services abroad count
// as its offers (so the cost filters sort it as free or subscription), and `abroadOnly` tells the card.
export function abroadFilm(film, entry) {
  const providers = {};
  for (const [service, byCountry] of Object.entries(entry || {})) providers[service] = [...new Set(Object.values(byCountry))];
  return {...film, providers, abroadOnly: true};
}

// The drawer's country search: matching flags stay, their regions open; an empty search folds everything again.
export function filterFlags(grid, query) {
  const text = query.trim().toLowerCase();
  let found = 0;
  grid.querySelectorAll('.flag-region').forEach(region => {
    let hits = 0;
    region.querySelectorAll('li').forEach(item => {
      const hit = !text || item.dataset.name.includes(text);
      item.hidden = !hit;
      if (hit) hits += 1;
    });
    region.hidden = Boolean(text) && !hits;
    region.open = Boolean(text) && hits > 0;
    found += hits;
  });
  grid.querySelector('.flag-none').hidden = !text || found > 0;
}
