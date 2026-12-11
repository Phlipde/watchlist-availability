import {test} from 'node:test';
import assert from 'node:assert/strict';

import {moreRowsShown, newOnServices, nowOnText, pickFilm, pickReason, recentlyGone, splitRows, tonightRows, watchableOn} from '../../static/js/events.js';

const NOW = 2_000_000_000;
const DAY = 24 * 3600;
const titles = list => list.map(film => film.title);

test('watchable means free, with ads or in a subscription on a ticked service', () => {
  const film = {providers: {Netflix: ['flatrate'], 'Apple TV': ['rent'], Arte: ['free']}};
  assert.deepEqual(watchableOn(film, new Set(['Netflix', 'Apple TV'])), ['Netflix']);
});

test('new on your services: recent, on a ticked service, and not a switch between two of them', () => {
  const films = [
    {key: '1', title: 'Fresh', providers: {Netflix: ['flatrate']}, provider_changes: {added: ['Netflix'], removed: [], since: NOW - 2 * DAY}},
    {key: '2', title: 'Old news', providers: {Netflix: ['flatrate']}, provider_changes: {added: ['Netflix'], removed: [], since: NOW - 20 * DAY}},
    {key: '3', title: 'Switch', providers: {MUBI: ['flatrate']}, provider_changes: {added: ['MUBI'], removed: ['Netflix'], since: NOW - DAY}},
    {key: '4', title: 'Elsewhere', providers: {Disney: ['flatrate']}, provider_changes: {added: ['Disney'], removed: [], since: NOW - DAY}},
    {key: '5', title: 'Rent', providers: {Netflix: ['rent']}, provider_changes: {added: ['Netflix'], removed: [], since: NOW - DAY}},
  ];
  assert.deepEqual(titles(newOnServices(films, new Set(['Netflix', 'MUBI']), NOW)), ['Fresh']);
});

test('recently gone: one entry per film, newest first, with where it runs now; switches left out', () => {
  const changes = [
    {film_key: '1', title: 'Heat', provider: 'Netflix', change: 'removed', created: NOW - 3 * DAY},
    {film_key: '2', title: 'Alien', provider: 'Netflix', change: 'removed', created: NOW - DAY},
    {film_key: '3', title: 'Moved', provider: 'Netflix', change: 'removed', created: NOW - DAY},
    {film_key: '4', title: 'Long ago', provider: 'Netflix', change: 'removed', created: NOW - 40 * DAY},
    {film_key: '1', title: 'Heat', provider: 'Arte', change: 'added', created: NOW - DAY},
  ];
  const films = [
    {key: '1', title: 'Heat', providers: {'Prime Video': ['flatrate'], 'Apple TV': ['rent']}},
    {key: '2', title: 'Alien', providers: {'Apple TV': ['rent']}},
    {key: '3', title: 'Moved', providers: {MUBI: ['flatrate']}},
  ];
  const gone = recentlyGone(changes, films, new Set(['Netflix', 'MUBI']), NOW);
  assert.deepEqual(gone.map(entry => entry.title), ['Alien', 'Heat']);
  assert.equal(nowOnText(gone[0]), 'rent only on Apple TV');
  assert.equal(nowOnText(gone[1]), 'now on Prime Video (subscription)');
  assert.equal(nowOnText({nowOn: []}), 'not streaming anywhere');
});

test('tonight rows: new, free, one per subscription by size, each film once; chips narrow every row', () => {
  const films = [
    {key: '1', title: 'Heat', runtime: 170, rating: 8, letterboxd_rating: 4.1, providers: {Netflix: ['flatrate']}},
    {key: '2', title: 'Alien', runtime: 117, rating: 8.1, letterboxd_rating: 4.0, providers: {Netflix: ['flatrate'], Arte: ['free']}},
    {key: '3', title: 'Thief', runtime: 120, rating: 7, letterboxd_rating: 3.5, providers: {MUBI: ['flatrate']}},
    {key: '4', title: 'Seen', runtime: 90, providers: {Netflix: ['flatrate']}},
    {key: '5', title: 'Rental', runtime: 90, providers: {'Apple TV': ['rent']}},
  ];
  const services = new Set(['Netflix', 'Arte', 'MUBI', 'Apple TV']);
  const {rows, available} = tonightRows(films, {services, skip: new Set(['4']), now: NOW});
  assert.deepEqual(rows.map(row => [row.title, titles(row.films)]), [
    ['Free', ['Alien']], ['On MUBI', ['Thief']], ['On Netflix', ['Heat']],
  ]);
  assert.equal(available.length, 3);
  assert.equal(rows[2].href, '/watchlist?providers=Netflix&cost=subscription');
  // The count is what "See all" opens: Alien sits in Free, but "On Netflix" still counts it.
  assert.deepEqual(rows.map(row => row.total), [1, 1, 2]);
  const short = tonightRows(films, {services, chips: new Set(['tonight', 'rated']), now: NOW}).rows;
  assert.deepEqual(short.map(row => [row.title, titles(row.films)]), [['Free', ['Alien']]]);
  assert.deepEqual(tonightRows(films, {services, chips: new Set(['free']), now: NOW}).rows.map(row => row.title), ['Free']);
});

test('"New this week" keeps films that came to one of your services in the last seven days', () => {
  const DAY = 86400;
  const films = [
    {key: '1', title: 'Fresh', runtime: 100, providers: {Netflix: ['flatrate']}, provider_changes: {since: NOW - 2 * DAY, added: ['Netflix'], removed: []}},
    {key: '2', title: 'Older', runtime: 100, providers: {Netflix: ['flatrate']}, provider_changes: {since: NOW - 10 * DAY, added: ['Netflix'], removed: []}},
    {key: '3', title: 'Elsewhere', runtime: 100, providers: {Netflix: ['flatrate'], MUBI: ['flatrate']}, provider_changes: {since: NOW - DAY, added: ['MUBI'], removed: []}},
  ];
  const {available} = tonightRows(films, {services: new Set(['Netflix']), chips: new Set(['week']), now: NOW});
  assert.deepEqual(titles(available), ['Fresh']);
});

test('pick for me avoids films picked before, until none is left', () => {
  const films = [{key: '1'}, {key: '2'}];
  assert.equal(pickFilm(films, new Set(['1']), () => 0.9).key, '2');
  assert.ok(['1', '2'].includes(pickFilm(films, new Set(['1', '2']), () => 0).key));
  assert.equal(pickFilm([], new Set()), null);
});

test('pick for me favours well rated films and says why', () => {
  const films = [{key: '1', rating: 1}, {key: '2', rating: 8.2, runtime: 107}];
  assert.equal(pickFilm(films, new Set(), () => 0.5).key, '2');  // weights 1:1.5, so 0.5 lands on the rated one
  assert.equal(pickFilm(films, new Set(), () => 0).key, '1');
  assert.equal(pickReason(films[1], 'on Netflix'), '★ 8.2 TMDB · 1h 47m · on Netflix');
  assert.equal(pickReason({key: '3'}, ''), '');
});

test('pick for me in Together counts a film on both lists three times and says so', () => {
  const films = [{key: '1', rating: 7, group: 'one'}, {key: '2', rating: 7, group: 'both'}];
  assert.equal(pickFilm(films, new Set(), () => 0.3).key, '2');  // weights 1:3, so 0.3 already lands on "both"
  assert.equal(pickFilm(films, new Set(), () => 0.2).key, '1');
  assert.equal(pickReason(films[1], 'on Netflix'), 'On both lists · on Netflix');
  assert.equal(pickReason(films[0], ''), '');
  assert.equal(pickReason(films[1], '', "On everyone's list"), "On everyone's list");
});

test('a film under "New" is not repeated in the service rows', () => {
  const films = [
    {key: '1', title: 'Fresh', providers: {Netflix: ['flatrate']}, provider_changes: {added: ['Netflix'], since: NOW - 3600}},
    {key: '2', title: 'Old', providers: {Netflix: ['flatrate']}},
  ];
  const {rows} = tonightRows(films, {services: new Set(['Netflix']), now: NOW});
  assert.deepEqual(rows.map(row => [row.title, titles(row.films)]), [['New on your services', ['Fresh']], ['On Netflix', ['Old']]]);
});

test('top picks: highly rated films that end before the cutoff come first, and no film shows twice', () => {
  const evening = new Date(2033, 4, 18, 20, 0).getTime() / 1000;  // 20:00 local time
  const films = [
    {key: '1', title: 'Short great', runtime: 100, letterboxd_rating: 4.2, providers: {Netflix: ['flatrate']}},
    {key: '2', title: 'Long great', runtime: 260, letterboxd_rating: 4.4, providers: {Netflix: ['flatrate']}},
    {key: '3', title: 'Short so-so', runtime: 95, letterboxd_rating: 3.1, providers: {Netflix: ['flatrate'], MUBI: ['flatrate']}},
  ];
  const {rows} = tonightRows(films, {services: new Set(['Netflix', 'MUBI']), now: evening, tonightEnd: '23:30'});
  assert.deepEqual(rows.map(row => [row.id, titles(row.films)]), [
    ['top', ['Short great']], ['service:Netflix', ['Long great', 'Short so-so']],
  ]);
  const keys = rows.flatMap(row => row.films.map(film => film.key));
  assert.equal(new Set(keys).size, keys.length);
});

test('service rows are sized by the films left for them after the rows above', () => {
  const films = [
    {key: '1', title: 'A', providers: {Netflix: ['flatrate'], MUBI: ['flatrate']}},
    {key: '2', title: 'B', providers: {Netflix: ['flatrate'], MUBI: ['flatrate']}},
    {key: '3', title: 'C', providers: {MUBI: ['flatrate']}},
  ];
  const {rows} = tonightRows(films, {services: new Set(['Netflix', 'MUBI']), now: NOW});
  assert.deepEqual(rows.map(row => [row.title, titles(row.films)]), [['On MUBI', ['A', 'B', 'C']]]);
});

test('Tonight shows three rows at once, the rest loads in batches while scrolling', () => {
  const rows = ['top', 'new', 'free', 'a', 'b'].map(id => ({id}));
  assert.deepEqual(splitRows(rows).map(part => part.map(row => row.id)), [['top', 'new', 'free'], ['a', 'b']]);
  assert.deepEqual(splitRows(rows.slice(0, 2))[1], []);
  assert.deepEqual(splitRows(rows, 5)[1], []);  // rows loaded before a redraw stay drawn
  assert.equal(moreRowsShown(3, 10), 5);
  assert.equal(moreRowsShown(9, 10), 10);
  assert.equal(moreRowsShown(0, 10), 5);
  assert.equal(moreRowsShown(3, 4, 3), 4);
});

test('each linked Tonight row counts what its "See all" opens in the grid', async () => {
  const {readFilters} = await import('../../static/js/filters.js');
  const {countVisible} = await import('../../static/js/filtering.js');
  const {emptyLink} = await import('../../static/js/link-filters.js');
  const changed = (added, removed, days) => ({added, removed, since: NOW - days * DAY});
  const films = [
    {key: '1', title: 'Fresh', providers: {Netflix: ['flatrate']}, provider_changes: changed(['Netflix'], [], 2)},
    {key: '2', title: 'Old news', providers: {Netflix: ['flatrate']}, provider_changes: changed(['Netflix'], [], 40)},
    {key: '3', title: 'Switch', providers: {MUBI: ['flatrate']}, provider_changes: changed(['MUBI'], ['Netflix'], 1)},
    {key: '4', title: 'New to rent', providers: {'Apple TV': ['rent']}, provider_changes: changed(['Apple TV'], [], 1)},
    {key: '5', title: 'Free and new', providers: {Arte: ['free'], 'Apple TV': ['rent']}, provider_changes: changed(['Arte'], [], 3)},
    {key: '6', title: 'Plain', providers: {MUBI: ['flatrate'], Arte: ['ads']}},
  ];
  const services = new Set(['Netflix', 'MUBI', 'Arte', 'Apple TV']);
  const {rows} = tonightRows(films, {services, now: NOW});
  const linked = rows.filter(row => row.href);
  assert.deepEqual(linked.map(row => row.id).slice(0, 2), ['new', 'free']);
  linked.forEach(row => {
    const params = new URL(row.href, 'http://x').searchParams;
    const values = {'change-filter': params.get('changes') || 'all', 'cost-filter': params.get('cost') || 'all'};
    const filters = {...readFilters({getElementById: id => ({value: values[id] ?? ''})}, false), link: emptyLink()};
    const selected = params.get('providers') ? new Set(params.get('providers').split(',')) : services;
    assert.equal(row.total, countVisible(films, filters, {selected, favorites: new Map(), now: NOW}), row.id);
  });
});
