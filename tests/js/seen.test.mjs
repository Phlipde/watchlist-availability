import {test} from 'node:test';
import assert from 'node:assert/strict';

import {hiddenFlagKeys} from '../../static/js/filtering.js';
import {historyHtml, seenHtml} from '../../static/js/drawer.js';
import {bySeenKey, stars, viewingText} from '../../static/js/seen.js';

test('seen films drop out for good, not now only until its date, hide (watched) stays as it was', () => {
  const flags = new Map([
    ['b', {flag: 'not_now', until: 200}],
    ['c', {flag: 'not_now', until: 50}],
    ['d', {flag: 'watched', until: null}],
  ]);
  assert.deepEqual([...hiddenFlagKeys(flags, 100, ['a'])].sort(), ['a', 'b']);
});

test('viewings: stars, the day or "some day", grouped by film, escaped in the drawer', () => {
  assert.equal(stars(3.5), '★★★½');
  assert.equal(stars(null), '');
  assert.equal(viewingText({seen_on: '2027-01-14', rating: 4}), 'Watched 14 Jan 2027 · ★★★★');
  assert.equal(viewingText({seen_on: null, rating: null}), 'Watched some day');
  const map = bySeenKey([{id: 2, tmdb_id: 9}, {id: 1, tmdb_id: 9}, {id: 3, tmdb_id: 5}]);
  assert.deepEqual(map.get('9').map(entry => entry.id), [2, 1]);
  const html = seenHtml('9', {seen: [{id: 1, seen_on: null, rating: null, note: '<b>x</b>'}], today: '2027-01-14'});
  assert.match(html, /data-seen-remove="1"/);
  assert.match(html, /max="2027-01-14"/);
  assert.equal(html.includes('<b>x'), false);
});

test('the history is folded, shows from one past event, newest first, dated by the scan that noticed it', () => {
  const day = (iso) => Date.parse(iso) / 1000;
  const events = [
    {created: day('2026-12-03T12:00:00Z'), provider: 'Sky Go', change: 'removed'},
    {created: day('2026-11-12T12:00:00Z'), provider: 'Netflix', change: 'added'},
  ];
  const now = day('2026-12-10T00:00:00Z');
  const html = historyHtml(events, now);
  assert.match(html, /^<details class="film-history-box"><summary class="film-history-title">Availability history \(2\)<\/summary>/);
  assert.match(html, /Gone from Sky Go <span class="film-history-when">· noticed <time datetime="2026-12-03">3 Dec 2026<\/time>/);
  assert.match(html, /New on Netflix <span class="film-history-when">· noticed <time datetime="2026-11-12">12 Nov 2026<\/time>/);
  assert.ok(html.indexOf('Sky Go') < html.indexOf('Netflix'));
  assert.doesNotMatch(html, /since/);
  assert.match(historyHtml(events.slice(1), now), /Availability history \(1\)/);
  assert.match(historyHtml([...events.slice(1), {created: now + 86400, provider: 'MUBI', change: 'added'}], now), /Availability history \(1\)/);
  assert.equal(historyHtml([{created: now + 86400, provider: 'MUBI', change: 'added'}], now), '');
  assert.equal(historyHtml([], now), '');
  assert.equal(historyHtml([{created: 1, provider: '<b>', change: 'added'}, ...events.slice(1)], now).includes('<b>'), false);
});
