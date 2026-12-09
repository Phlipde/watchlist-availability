import {test} from 'node:test';
import assert from 'node:assert/strict';

import {MAX_LOGOS, rankServices, serviceHref, serviceLinksHtml} from '../../static/js/service-links.js';

const films = [
  {key: '1', providers: {Netflix: ['flatrate'], MUBI: ['flatrate']}},
  {key: '2', providers: {Netflix: ['flatrate'], 'Amazon Video': ['rent']}},
  {key: '3', providers: {Arte: ['free']}},
];

test('service links go to the grid with that service ticked; in Together to the merged grid', () => {
  assert.equal(serviceHref('Netflix'), '/watchlist?providers=Netflix');
  assert.equal(serviceHref('Disney Plus & Co'), '/watchlist?providers=Disney+Plus+%26+Co');
  assert.equal(serviceHref('MUBI', [2, 3]), '/watchlist?together=2,3&providers=MUBI');
});

test('services with the most available films come first, then by name; rent does not count', () => {
  const ranked = rankServices(new Set(['MUBI', 'Netflix', 'Amazon Video', 'Arte', 'Zattoo']), films);
  assert.deepEqual(ranked, [
    {name: 'Netflix', films: 2}, {name: 'Arte', films: 1}, {name: 'MUBI', films: 1},
    {name: 'Amazon Video', films: 0}, {name: 'Zattoo', films: 0},
  ]);
});

test('no ticked services, no row', () => {
  assert.equal(serviceLinksHtml(new Set(), films), '');
});

test('each logo is a named link; a missing logo shows initials', () => {
  const html = serviceLinksHtml(new Set(['Netflix', 'MUBI']), films, {logos: {Netflix: '/n.png'}, logoBaseUrl: 'https://img'});
  assert.match(html, /<a class="service-link" href="\/watchlist\?providers=Netflix" aria-label="Netflix · 2 films" data-tip="Netflix · 2 films"><img class="service-link-logo" src="https:\/\/img\/n.png"/);
  assert.match(html, /aria-label="MUBI · 1 film" data-tip="MUBI · 1 film"><span class="service-link-logo logo-fallback" aria-hidden="true">M/);
  assert.ok(!html.includes('service-link-more'));
});

test(`at most ${MAX_LOGOS} logos, then "+N" to the whole watchlist (one extra logo needs no "+1")`, () => {
  const names = n => new Set(Array.from({length: n}, (_, index) => `Service ${index}`));
  const seven = serviceLinksHtml(names(MAX_LOGOS + 1), []);
  assert.equal(seven.match(/class="service-link"/g).length, MAX_LOGOS + 1);
  const ten = serviceLinksHtml(names(10), []);
  assert.equal(ten.match(/class="service-link"/g).length, MAX_LOGOS);
  assert.match(ten, /<a class="service-link service-link-more" href="\/watchlist" aria-label="All films \(4 more services\)"[^>]*>\+4<\/a>/);
  assert.match(serviceLinksHtml(names(10), [], {togetherIds: [2]}), /service-link-more" href="\/watchlist\?together=2"/);
});

test('Together: whose service it is, in the name and as the initial badge (a shared one has none)', () => {
  const owners = {
    Netflix: {owners: [{id: 2, name: 'Anna', initial: 'A'}], text: "Anna's service"},
    MUBI: {owners: [{id: 1}, {id: 2}], text: 'shared: you, Anna'},
  };
  const html = serviceLinksHtml(new Set(['Netflix', 'MUBI']), films, {togetherIds: [2], ownersOf: name => owners[name]});
  assert.match(html, /href="\/watchlist\?together=2&amp;providers=Netflix" aria-label="Netflix · 2 films · Anna(&#39;|&#x27;|')s service"/);
  assert.match(html, /<span class="way-badge way-badge-owner" aria-hidden="true">A<\/span>/);
  assert.equal(html.match(/way-badge-owner/g).length, 1);
});

test('names are escaped', () => {
  const html = serviceLinksHtml(new Set(['<b>"x"</b>']), []);
  assert.ok(!html.includes('<b>'));
});
