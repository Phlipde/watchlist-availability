import {test} from 'node:test';
import assert from 'node:assert/strict';

import {endTime, endsBefore} from '../../static/js/endtime.js';
import {TONIGHT_CHIPS} from '../../static/js/events.js';
import {metaLine} from '../../static/js/film-meta.js';

// Epoch seconds of a local clock time.
const at = (hours, minutes, seconds = 0) => new Date(2026, 10, 29, hours, minutes, seconds).getTime() / 1000;

test('the end time starts at the next five minutes and counts past midnight', () => {
  assert.equal(endTime(148, at(20, 2)), '22:33');  // 20:05 + 2 h 28
  assert.equal(endTime(100, at(20, 0)), '21:40');  // on the mark, no rounding
  assert.equal(endTime(100, at(20, 0, 1)), '21:45');
  assert.equal(endTime(90, at(23, 58)), '01:30');  // starts at 00:00
  assert.equal(endTime(0, at(20, 0)), '');
  assert.equal(endTime(undefined, at(20, 0)), '');
});

test('a film fits when it ends by the cutoff; an earlier cutoff before noon means the next night', () => {
  assert.equal(endsBefore(150, at(21, 0), '23:30'), true);  // exactly 23:30
  assert.equal(endsBefore(151, at(21, 0), '23:30'), false);
  assert.equal(endsBefore(150, at(22, 0), '00:30'), true);  // 2.5 h fit
  assert.equal(endsBefore(151, at(22, 0), '00:30'), false);
  assert.equal(endsBefore(10, at(23, 45), '23:30'), false);  // nothing fits any more
  assert.equal(endsBefore(10, at(0, 40), '00:30'), false);  // after midnight the cutoff has passed too
  assert.equal(endsBefore(60, at(0, 10), '01:30'), true);
  assert.equal(endsBefore(0, at(20, 0), '23:30'), false);  // no runtime
  assert.equal(endsBefore(60, at(20, 0), 'soon'), false);
  assert.equal(endsBefore(60, at(20, 0)), true);  // default cutoff 23:30
});

test('the "Fits tonight" chip comes before "Under 2 h" and uses the cutoff from the context', () => {
  assert.deepEqual(TONIGHT_CHIPS.slice(0, 2).map(chip => chip[0]), ['fits', 'tonight']);
  const check = TONIGHT_CHIPS[0][2];
  const context = {services: new Set(), now: at(21, 0), tonightEnd: '23:00'};
  assert.equal(check({runtime: 120}, context), true);
  assert.equal(check({runtime: 121}, context), false);
  assert.equal(check({}, context), false);
});

test('the drawer meta line adds the end time to the runtime only when it gets a time', () => {
  const film = {year: 2021, runtime: 148, genres: ['Drama']};
  assert.equal(metaLine(film, 'DE', at(20, 2)), '2021 · 2h 28m · ends 22:33 · Drama');
  assert.equal(metaLine({year: 2021, genres: ['Drama']}, 'DE', at(20, 2)), '2021 · Drama');
});
