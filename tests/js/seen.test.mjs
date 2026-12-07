import {test} from 'node:test';
import assert from 'node:assert/strict';

import {hiddenFlagKeys} from '../../static/js/filtering.js';
import {historyHtml} from '../../static/js/drawer.js';

test('seen films drop out for good, not now only until its date, hide (watched) stays as it was', () => {
  const flags = new Map([
    ['a', {flag: 'seen', until: null}],
    ['b', {flag: 'not_now', until: 200}],
    ['c', {flag: 'not_now', until: 50}],
    ['d', {flag: 'watched', until: null}],
  ]);
  assert.deepEqual([...hiddenFlagKeys(flags, 100)].sort(), ['a', 'b']);
});

test('the history needs two past events and says them newest first', () => {
  const day = (iso) => Date.parse(iso) / 1000;
  const events = [
    {created: day('2026-12-03T12:00:00Z'), provider: 'Sky Go', change: 'removed'},
    {created: day('2026-11-12T12:00:00Z'), provider: 'Netflix', change: 'added'},
  ];
  const now = day('2026-12-10T00:00:00Z');
  const html = historyHtml(events, now);
  assert.match(html, /3 Dec 2026<\/time> · Gone from Sky Go/);
  assert.match(html, /12 Nov 2026<\/time> · New on Netflix/);
  assert.ok(html.indexOf('Sky Go') < html.indexOf('Netflix'));
  assert.equal(historyHtml(events.slice(1), now), '');
  assert.equal(historyHtml([...events.slice(1), {created: now + 86400, provider: 'MUBI', change: 'added'}], now), '');
  assert.equal(historyHtml([{created: 1, provider: '<b>', change: 'added'}, ...events.slice(1)], now).includes('<b>'), false);
});
