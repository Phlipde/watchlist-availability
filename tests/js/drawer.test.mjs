import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
  alternatives, catalogName, catalogRows, certificationText, dedupeKeywords, isReleased, letterboxdUrl, metaLine, primaryAction,
  drawerHtml, seriesOrder, statusBadges,
} from '../../static/js/drawer.js';
import {runtimeText} from '../../static/js/endtime.js';
import {ratingText, ratingsOf} from '../../static/js/rating.js';

const own = names => new Set(names);

test('runtime and age rating read the way people say them', () => {
  assert.equal(runtimeText(148), '2h 28m');
  assert.equal(runtimeText(121), '2h 1m');
  assert.equal(runtimeText(58), '58m');
  assert.equal(runtimeText(120), '2h');
  assert.equal(runtimeText(0), '');
  assert.equal(certificationText('12', 'DE'), 'Age 12+ (FSK)');
  assert.equal(certificationText('0', 'DE'), 'Age 0+ (FSK)');
  assert.equal(certificationText('0', 'US'), 'all ages');
  assert.equal(certificationText('PG-13', 'US'), 'rated PG-13');
  assert.equal(certificationText('', 'DE'), '');
  assert.equal(metaLine({year: 2021, runtime: 148, certification: '16', genres: ['Sci-Fi', 'Action']}, 'DE'), '2021 · 2h 28m · Age 16+ (FSK) · Sci-Fi, Action');
});

test('a rating is written one way: ★ value source, Letterboxd first', () => {
  assert.deepEqual(ratingsOf({letterboxd_rating: 4.25, rating: 7.14}).map(ratingText), ['★ 4.3 LB', '★ 7.1 TMDB']);
  assert.deepEqual(ratingsOf({rating: 0}), []);  // TMDB gives unreleased films 0.0
  assert.equal(ratingText(undefined), '');
});

test('keywords: one of each, no countries or places', () => {
  const countries = new Set(['united states', 'japan']);
  assert.deepEqual(dedupeKeywords(['Heist', 'heist ', 'United States', 'tokyo, japan', 'tokyo', 'Great Britain', 'dream'], countries), ['Heist', 'dream']);
  assert.deepEqual(dedupeKeywords(undefined), []);
});

test('an Amazon Channel is the same catalogue as its service', () => {
  assert.equal(catalogName('HBO Max Amazon Channel'), 'HBO Max');
  assert.equal(catalogName('Netflix'), 'Netflix');
  const groups = catalogRows({'HBO Max': ['flatrate'], 'HBO Max Amazon Channel': ['flatrate'], Netflix: ['flatrate', 'rent'], 'Apple TV': ['buy']}, own(['Netflix']));
  assert.deepEqual(groups.map(group => group.kind), ['flatrate', 'rent', 'buy']);
  const subscription = groups[0].rows;
  assert.deepEqual(subscription.map(row => [row.name, row.own, row.via]), [['Netflix', true, []], ['HBO Max', false, ['Amazon Channel']]]);
});

test('the main button always says what to do, never "Where to watch"', () => {
  const href = 'https://www.themoviedb.org/movie/1/watch?locale=DE';
  const film = providers => ({tmdb_url: 'https://www.themoviedb.org/movie/1', providers});
  const free = primaryAction(film({Arte: ['free'], Netflix: ['flatrate']}), own(['Netflix', 'Arte']), 'DE');
  assert.deepEqual([free.primary, free.text, free.href], [true, 'Watch on Arte · Free', href]);
  assert.equal(primaryAction(film({Netflix: ['flatrate']}), own(['Netflix']), 'DE').text, 'Watch on Netflix · Subscription');
  const rent = primaryAction(film({'Apple TV': ['rent']}), own(['Apple TV']), 'DE');
  assert.deepEqual([rent.primary, rent.text], [false, 'Rent on Apple TV']);
  assert.equal(primaryAction(film({'HBO Max': ['flatrate']}), own(['Netflix']), 'DE').text, 'On HBO Max (not your service)');
  assert.equal(primaryAction(film({Amazon: ['buy', 'rent']}), own([]), 'DE').text, 'Rent on Amazon');
  assert.equal(primaryAction({title: 'Heat', providers: {Arte: ['free']}}, own(['Arte']), 'DE').href, 'https://www.justwatch.com/de/search?q=Heat');  // no TMDB address: never an empty link
  const none = primaryAction(film({}), own(['Netflix']), 'DE', 'Germany');
  assert.deepEqual([none.disabled, none.text], [true, 'Not streaming in Germany']);
});

test('more own services come as alternatives; status badges carry the date', () => {
  const film = {providers: {Arte: ['free'], filmfriend: ['free'], Netflix: ['flatrate'], Other: ['flatrate']}, provider_changes: {added: ['Netflix'], removed: ['Prime Video'], since: new Date(2026, 10, 12).getTime() / 1000}};
  assert.deepEqual(alternatives(film, own(['Arte', 'filmfriend', 'Netflix']), 'Arte'), [{name: 'filmfriend', kind: 'free'}, {name: 'Netflix', kind: 'flatrate'}]);
  assert.deepEqual(statusBadges(film, own(['Netflix', 'Prime Video'])), [
    {tone: 'gone', text: 'Gone from Prime Video · noticed 12 Nov'},
    {tone: 'new', text: 'New on Netflix · noticed 12 Nov'},
  ]);
});

test('links: Letterboxd goes to the film by TMDB id', () => {
  assert.equal(letterboxdUrl({tmdb_id: 603, title: 'The Matrix'}), 'https://letterboxd.com/tmdb/603/');
  assert.equal(letterboxdUrl({title: 'The Matrix', year: 1999}), 'https://letterboxd.com/search/The%20Matrix%201999/');
});

test('keywords: cities, states and "<nationality> american" are places or origins, not topics', () => {
  const words = ['los angeles, california', 'beverly hills', 'philadelphia, pennsylvania', 'boston, massachusetts', 'italian american', 'friendship', 'african american', 'time travel'];
  assert.deepEqual(dedupeKeywords(words), ['friendship', 'african american', 'time travel']);
});

test('a series: oldest first, parts with no date or year last, and only released parts can be "start with"', () => {
  const parts = [{title: 'Grown Ups 3'}, {title: 'Grown Ups 2', year: 2013}, {title: 'Grown Ups', year: 2010}, {title: 'Grown Ups 4', release_date: '2031-07-01', year: 2031}];
  assert.deepEqual(seriesOrder(parts).map(part => part.title), ['Grown Ups', 'Grown Ups 2', 'Grown Ups 4', 'Grown Ups 3']);
  assert.equal(isReleased({year: 2013}, '2026-11-22'), true);
  assert.equal(isReleased({}, '2026-11-22'), false);
  assert.equal(isReleased({year: 2026, release_date: '2026-12-25'}, '2026-11-22'), false);
  assert.equal(isReleased({year: 2026, release_date: '2026-03-01'}, '2026-11-22'), true);
});

test('an unreleased film: no TMDB 0.0, and the main button says when it is in cinemas', async () => {
  const {primaryAction, drawerHtml, sourceText, catalogRows} = await import('../../static/js/drawer.js');
  const own = new Set(['Netflix']);
  const soon = {title: 'Avatar 4', providers: {}, cinema_date: '2027-06-30', rating: 0};
  const action = primaryAction(soon, own, 'DE', 'Germany', '2026-11-24');
  assert.equal(action.text, 'In cinemas 30.06.2027');
  assert.ok(action.disabled);
  assert.equal(primaryAction({title: 'X', providers: {}}, own, 'DE', 'Germany', '2026-11-24').text, 'Not streaming in Germany');
  assert.match(sourceText('DE', Date.UTC(2026, 10, 22, 12, 0) / 1000), /^Source: TMDB \(JustWatch data\), DE, as of 22\.11\.2026 \d\d:\d\d$/);
  assert.equal(sourceText('DE', 0), 'Source: TMDB (JustWatch data), DE');
  // The same catalogue under two names is one row.
  const rows = catalogRows({'Prime Video': ['flatrate'], 'Amazon Prime Video with Ads': ['flatrate'], 'MUBI Amazon Channel': ['flatrate'], MUBI: ['flatrate']}, own)[0].rows;
  assert.deepEqual(rows.map(row => row.name), ['MUBI', 'Prime Video']);
});

test('a film new on another service than the main button says "Also new on"', async () => {
  const {statusBadges} = await import('../../static/js/film-meta.js');
  const film = {providers: {Netflix: ['flatrate'], 'Prime Video': ['flatrate']}, provider_changes: {added: ['Prime Video'], removed: []}};
  const own = new Set(['Netflix', 'Prime Video']);
  assert.equal(statusBadges(film, own, 'Netflix')[0].text, 'Also new on Prime Video');
  assert.equal(statusBadges(film, own, 'Prime Video')[0].text, 'New on Prime Video');
  assert.equal(statusBadges(film, own)[0].text, 'New on Prime Video');
});

test('the drawer keeps three actions on the bar, the rest under More; outside links get an arrow', () => {
  const film = {key: '1', title: 'Heat', year: 1995, rating: 8, letterboxd_rating: 4.1, tmdb_id: 949, tmdb_url: 'https://tmdb.example/949', providers: {}};
  const ctx = {key: '1', own: new Set(), country: 'DE', logos: {}, logoBaseUrl: '', imageBaseUrl: '', series: [], similar: [], watched: new Set(), favoriteFields: '', serviceOf: () => '', keyOf: item => item.key};
  const html = drawerHtml(film, ctx);
  const bar = html.slice(html.indexOf('film-modal-toolbar'), html.indexOf('<details class="card-menu'));
  assert.deepEqual([...bar.matchAll(/class="tool (modal-[a-z]+)/g)].map(match => match[1]), ['modal-favorite', 'modal-seen', 'modal-flag']);
  const menu = html.slice(html.indexOf('drawer-more-items'), html.indexOf('</details>', html.indexOf('drawer-more-items')));
  assert.deepEqual([...menu.matchAll(/class="menu-item (modal-[a-z]+)/g)].map(match => match[1]), ['modal-compare', 'modal-flag', 'modal-share']);
  assert.match(html, /<span aria-hidden="true">★ 4\.1 LB<\/span>/);
  assert.match(html, /aria-label="TMDB 8\.0"[^>]*>★ 8\.0 TMDB<\/button>/);
  assert.match(html, /class="link-chip is-external"[^>]*>Letterboxd<i class="ti ti-arrow-up-right"/);
  assert.ok(!html.includes('class="chip-link is-external"'));
});

test('D3: same director and same cast come from the own watchlist, without the film and the other rows', async () => {
  const {sameCredits, abroadSummary} = await import('../../static/js/film-meta.js');
  const keyOf = item => item.key;
  const film = {key: 'heat', title: 'Heat', director: 'Michael Mann', cast: ['Al Pacino', 'Robert De Niro', 'Val Kilmer']};
  const films = [
    film,
    {key: 'thief', title: 'Thief', year: 1981, director: 'Michael Mann', cast: ['James Caan']},
    {key: 'collateral', title: 'Collateral', year: 2004, director: 'Michael Mann', cast: ['Tom Cruise']},
    {key: 'insider', title: 'The Insider', year: 1999, director: 'Michael Mann', cast: ['Al Pacino']},
    {key: 'irishman', title: 'The Irishman', year: 2019, director: 'Martin Scorsese', cast: ['Robert De Niro', 'Al Pacino']},
    {key: 'godfather', title: 'The Godfather', year: 1972, director: 'Francis Ford Coppola', cast: ['Al Pacino']},
    {key: 'top-secret', title: 'Top Secret!', year: 1984, director: 'Jim Abrahams', cast: ['Val Kilmer']},
    {key: 'other', title: 'Other', year: 2000, director: 'Someone', cast: ['Nobody']},
  ];
  const rows = sameCredits(film, films, keyOf, new Set(['collateral']));
  assert.deepEqual(rows.director.map(keyOf), ['thief', 'insider']);  // oldest first; collateral is in another row
  assert.deepEqual(rows.cast.map(keyOf), ['irishman', 'godfather', 'top-secret']);  // two shared first; insider is in the director row
  assert.deepEqual(sameCredits({key: 'x', title: 'X'}, films, keyOf), {director: [], cast: []});
  assert.equal(sameCredits(film, films, keyOf, new Set(), 1).cast.length, 1);
  assert.equal(abroadSummary(3), ' · 3 abroad');
  assert.equal(abroadSummary(0), '');
});

test('D3: the drawer shows the two rows only when they have films', () => {
  const film = {key: 'heat', title: 'Heat', year: 1995, director: 'Michael Mann', cast: ['Al Pacino'], providers: {}};
  const insider = {key: 'insider', title: 'The Insider', year: 1999, director: 'Michael Mann', cast: []};
  const ctx = {key: 'heat', own: new Set(), country: 'DE', logos: {}, logoBaseUrl: '', imageBaseUrl: '', series: [], similar: [], watched: new Set(), favoriteFields: '', serviceOf: () => '', keyOf: item => item.key, today: '2026-12-09'};
  const html = drawerHtml(film, {...ctx, watchlist: [film, insider]});
  assert.match(html, /<div class="film-modal-same" data-row="director"><p>Same director<\/p><ul class="mini-posters">.*data-key="insider"/);
  assert.doesNotMatch(html, /Same cast/);
  assert.doesNotMatch(drawerHtml(film, {...ctx, watchlist: [film, insider], similar: [insider]}), /Same director/);  // already under Similar
  assert.doesNotMatch(drawerHtml(film, ctx), /film-modal-same/);
});

test('D4: "Other services (n)" counts the services that are not yours; groups without services are left out', () => {
  const film = {key: '1', title: 'Heat', providers: {Netflix: ['flatrate'], MUBI: ['flatrate'], Arte: ['free']}};
  const ctx = {key: '1', own: new Set(['Netflix']), country: 'DE', logos: {}, logoBaseUrl: '', imageBaseUrl: '', series: [], similar: [], watched: new Set(), favoriteFields: '', serviceOf: () => '', keyOf: item => item.key};
  const html = drawerHtml(film, ctx);
  assert.match(html, /<summary><span>Other services<\/span> <span class="os-count">\(2\)<\/span><span class="os-abroad"><\/span><\/summary>/);
  assert.deepEqual([...html.matchAll(/data-offer="([a-z]+)"/g)].map(match => match[1]), ['free', 'flatrate']);
});

test('main button leads with the service logo; keyword chips fold after the limit', () => {
  const film = {key: '1', title: 'Heat', providers: {Netflix: ['flatrate']}, keywords: ['heist', 'robbery', 'cop', 'obsession', 'shootout']};
  const ctx = {key: '1', own: new Set(['Netflix']), country: 'DE', logos: {Netflix: '/n.png'}, logoBaseUrl: 'https://img/', imageBaseUrl: '', series: [], similar: [], watched: new Set(), favoriteFields: '', serviceOf: () => '', keyOf: item => item.key};
  const html = drawerHtml(film, ctx);
  assert.match(html, /film-modal-primary[^>]*><img class="provider-logo-sm" src="https:\/\/img\/\/n.png"/);
  assert.doesNotMatch(html, /film-modal-primary[^>]*><i class="ti ti-player-play"/);
  assert.match(drawerHtml(film, {...ctx, logos: {}}), /film-modal-primary[^>]*><i class="ti ti-player-play"/);
  assert.doesNotMatch(html, /chip-more/);  // 5 words, limit 8
  const phone = drawerHtml(film, {...ctx, keywordLimit: 3});
  assert.equal([...phone.matchAll(/class="chip-link is-extra" hidden/g)].length, 2);
  assert.match(phone, /aria-label="Show all keywords">\+2<\/button>/);
});
