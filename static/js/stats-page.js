import {lang, locale, t} from './i18n.js';
import {computeStats} from './stats-compute.js';
import {toCheckCount} from './filtering.js';
import {mountServiceTable} from './service-table-view.js';
import {changes, distribution, head, nextUp, people, subscriptions, wirePeople} from './stats-sections.js';

const config = window.STATS_PAGE;
const root = document.getElementById('stats-root');
const languageName = new Intl.DisplayNames([lang()], {type: 'language'});
const countryName = new Intl.DisplayNames([lang()], {type: 'region'});
const named = (names, code) => { try { return names.of(code) || code; } catch { return code; } };
const WEEK = 7 * 24 * 3600;

function render(stats, scan) {
  const day = seconds => new Date(seconds * 1000).toLocaleDateString(locale(), {dateStyle: 'medium'});
  document.getElementById('stats-meta').textContent = t('Watchlist scan of {day} · {country}', {day: day(scan.created), country: config.country});
  const old = Date.now() / 1000 - scan.created > WEEK
    ? `<p class="state-note">${t('The data is from {day}. Open the {watchlist} to scan again.', {day: day(scan.created), watchlist: `<a href="/watchlist">${t('Watchlist')}</a>`})}</p>` : '';
  const ageNote = t('Ratings for {country}. A film can have only one.', {country: config.country});
  root.innerHTML = `${old}
    <section class="stats-section"><h2>${t('What can I watch now?')}</h2>${head(stats)}</section>
    ${subscriptions(stats, config)}
    ${nextUp(stats, config)}
    ${distribution(stats, {nameOfLanguage: code => named(languageName, code), nameOfCountry: code => named(countryName, code), ageNote})}
    ${people(stats)}
    ${changes(stats)}
    <section class="stats-section" id="services-section"></section>`;
  wirePeople(stats, root.querySelector('#people'));
  mountServiceTable(document.getElementById('services-section'), stats.serviceValue, {total: stats.overview.total - stats.overview.comingSoon, imageBaseUrl: config.imageBaseUrl});
  root.setAttribute('aria-busy', 'false');
  // A link like ?svcq=Disney%2B#services-section scrolls once the table exists; Back from the watchlist returns to where you were.
  const back = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  const saved = Number(sessionStorage.getItem('stats-scroll'));
  if (back && saved) scrollTo(0, saved);
  else if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  addEventListener('pagehide', () => sessionStorage.setItem('stats-scroll', String(scrollY)));
}

async function load() {
  try {
    const [scan, favorites, matches] = await Promise.all([
      fetch(`/api/latest?country=${encodeURIComponent(config.country)}`).then(response => response.json()),
      fetch('/api/favorites').then(response => (response.ok ? response.json() : [])),
      fetch('/api/matches').then(response => (response.ok ? response.json() : []), () => []),  // admin only, like the watchlist's
    ]);
    if (!scan.available) {
      root.innerHTML = `<p class="empty">${t('No scan yet. Open the {watchlist} to run the first one.', {watchlist: `<a href="/watchlist">${t('Watchlist')}</a>`})}</p>`;
      root.setAttribute('aria-busy', 'false');
      return;
    }
    const stats = computeStats(scan, {subscriptions: config.subscriptions, prices: config.prices, favorites});
    stats.toCheck = toCheckCount(matches, [...scan.results, ...scan.unavailable]);
    render(stats, scan);
  } catch {
    root.innerHTML = `<p class="error">${t('The statistics could not be loaded. Reload the page to try again.')}</p>`;
    root.setAttribute('aria-busy', 'false');
  }
}
load();
