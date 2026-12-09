import {test} from 'node:test';
import assert from 'node:assert/strict';

import {storageFor} from '../../static/js/profile-storage.js';
import {BUILTIN_VIEWS, RECENT_CAP, builtinViewsHtml, copyView, loadRecent, loadViews, pushRecentFilters, recentToShow, sameSearch, saveViewHtml, viewSearch, viewsMenuHtml} from '../../static/js/saved-views.js';
import {pickFilm, tonightRows} from '../../static/js/events.js';

test('a view keeps the filters but not the open film or the scan job', () => {
  assert.equal(viewSearch('?genre=Drama&film=12&scan=abc'), '?genre=Drama');
  assert.equal(viewSearch('?film=12'), '');
});

test('"Save view" is offered only while filters are set', () => {
  assert.equal(saveViewHtml('?film=12'), '');
  assert.match(saveViewHtml('?cost=free'), /Save view/);
});

test('the Views dropdown lists the views as links with a delete button and escapes the names', () => {
  const html = viewsMenuHtml([{name: 'Movie <b>night</b>', search: '?cost=free'}]);
  assert.match(html, /href="\/watchlist\?cost=free"/);
  assert.match(html, /Movie &lt;b&gt;night&lt;\/b&gt;/);
  assert.match(html, /data-remove-view="Movie &lt;b&gt;night&lt;\/b&gt;"/);
  assert.equal(viewsMenuHtml([]), '');
});

test('each view offers its link, and "Copy to" only when other profiles exist', () => {
  const view = [{name: 'Night', search: '?cost=free'}];
  assert.match(viewsMenuHtml(view), /data-share-view="Night"/);
  assert.doesNotMatch(viewsMenuHtml(view), /data-copy-view/);
  const html = viewsMenuHtml(view, [{id: '2', name: 'Anna & Ben'}]);
  assert.match(html, /data-copy-view="Night"/);
  assert.match(html, /<option value="2">Anna &amp; Ben<\/option>/);
});

test('copying a view adds it to the other profile only and replaces one with the same name', () => {
  const data = new Map([['p2:savedViews', '[{"name":"Night","search":"?old=1"},{"name":"Kids","search":"?g=1"}]']]);
  const storage = {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key)};
  copyView({name: 'Night', search: '?cost=free'}, storageFor(storage, 2));
  assert.deepEqual(loadViews(storageFor(storage, 2)), [{name: 'Kids', search: '?g=1'}, {name: 'Night', search: '?cost=free'}]);
  assert.deepEqual(loadViews(storageFor(storage, 3)), []);
});

test('the ready-made views are plain links above the own views and are never deletable', () => {
  const html = builtinViewsHtml();
  assert.equal(BUILTIN_VIEWS.length, 7);
  assert.match(html, /href="\/watchlist\?tmdb=7\.5&maxvotes=2000"[^>]*>Hidden gems/);
  assert.doesNotMatch(html, /data-remove-view/);
});

test('ready-made combinations: free to watch, movie night, short film', () => {
  const search = name => BUILTIN_VIEWS.find(view => view.name === name).search;
  assert.equal(search('Free to watch'), '?cost=free');
  assert.equal(search('Movie night'), '?tmdb=7.5');
  assert.equal(search('Short film'), '?max=100');
  assert.match(builtinViewsHtml(), /href="\/watchlist\?max=100"[^>]*>Short film/);
});

const memory = () => {
  const data = new Map();
  return {data, storage: {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key)}};
};

test('filter history: newest first, no duplicates in any order, at most five, per profile', () => {
  const {data, storage} = memory();
  const one = storageFor(storage, 1);
  pushRecentFilters('?cost=free&max=90', 'Cost: Free · Runtime: Up to 1h 30m', one);
  pushRecentFilters('?film=12', 'nothing', one);  // no filters: not stored
  pushRecentFilters('?sort=title', '', one);  // no chip (only a sort): not stored
  pushRecentFilters('?genre=Drama', 'Drama', one);
  pushRecentFilters('?max=90&cost=free&film=3', 'Cost: Free · Runtime: Up to 1h 30m', one);  // the first again
  assert.deepEqual(loadRecent(one).map(item => item.search), ['?max=90&cost=free', '?genre=Drama']);
  for (let index = 0; index < 8; index += 1) pushRecentFilters(`?from=${2000 + index}`, `From: ${2000 + index}`, one);
  assert.equal(loadRecent(one).length, RECENT_CAP);
  assert.equal(loadRecent(one)[0].label, 'From: 2007');
  assert.deepEqual(loadRecent(storageFor(storage, 2)), []);
  assert.ok([...data.keys()].every(key => key.startsWith('p1:')));
  data.set('p1:recentFilters', '{broken');
  assert.deepEqual(loadRecent(one), []);
});

test('filter history leaves out what is a saved or ready-made view already', () => {
  assert.ok(sameSearch('?a=1&b=2', '?b=2&a=1&film=4'));
  assert.ok(!sameSearch('?a=1', '?a=2'));
  const recent = [{search: '?cost=free', label: 'Cost: Free'}, {search: '?max=95&genre=Drama', label: 'Drama'}, {search: '?q=alien', label: 'Search: alien'}];
  assert.deepEqual(recentToShow(recent, [{name: 'Dramas', search: '?genre=Drama&max=95'}]).map(item => item.label), ['Search: alien']);
});

test('"Pick for me" draws only from the films the Tonight filters let through', () => {
  const films = [
    {key: '1', title: 'Free and rated', rating: 8, runtime: 100, providers: {Arte: ['free']}},
    {key: '2', title: 'Paid and rated', rating: 8, runtime: 100, providers: {Netflix: ['flatrate']}},
    {key: '3', title: 'Free, low', rating: 5, runtime: 100, providers: {Arte: ['free']}},
    {key: '4', title: 'Free, rated, seen', rating: 9, runtime: 100, providers: {Arte: ['free']}},
    {key: '5', title: 'Free, rated, not ticked', rating: 9, runtime: 100, providers: {Pluto: ['free']}},
  ];
  const {available} = tonightRows(films, {services: new Set(['Arte', 'Netflix']), skip: new Set(['4']), chips: new Set(['free', 'rated']), now: 0});
  assert.deepEqual(available.map(film => film.key), ['1']);
  for (let roll = 0; roll < 20; roll += 1) assert.equal(pickFilm(available, new Set(), Math.random).key, '1');
});
