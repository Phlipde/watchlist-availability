import test from 'node:test';
import assert from 'node:assert/strict';

import {coverage, rotation} from '../../static/js/planner.js';

// Four films with an offer and one without (total 5); Netflix is yours.
const data = {
  weights: {a: 1, b: 1, c: 1, d: 1},
  base: [],
  total: 5,
  owned: ['Netflix'],
  services: {Netflix: ['a', 'b'], Disney: ['b', 'c'], MUBI: ['d']},
};

test('coverage counts against the whole watchlist, films without an offer included', () => {
  assert.equal(coverage(['Netflix'], data).percent, 40);  // 2 of 5, not 2 of 4
  assert.equal(coverage(['Netflix'], {...data, total: undefined}).percent, 50);  // older data: the weights
});

test('the months plan starts from your own services and never goes below today', () => {
  const now = coverage(data.owned, data).percent;
  const plan = rotation(data, 3, [], data.owned);
  assert.ok(plan.every(step => step.name !== 'Netflix'));
  assert.equal(plan[0].films, 1);  // Disney adds only c: b is on Netflix already
  assert.ok(plan.every(step => step.percent >= now));
});
