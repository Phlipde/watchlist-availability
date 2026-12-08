import test from 'node:test';
import assert from 'node:assert/strict';
import {pushRecent} from '../../static/js/recent.js';

test('newest first, a repeat moves to the front, the list is capped', () => {
  let list = [];
  for (const item of ['a', 'b', 'c']) list = pushRecent(list, item, 3);
  assert.deepEqual(list, ['c', 'b', 'a']);
  assert.deepEqual(pushRecent(list, 'a', 3), ['a', 'c', 'b']);
  assert.deepEqual(pushRecent(list, 'd', 3), ['d', 'c', 'b']);
});

test('objects are compared by the given function', () => {
  const same = (a, b) => a.key === b.key;
  const list = pushRecent([{key: 'x', n: 1}, {key: 'y', n: 1}], {key: 'y', n: 2}, 5, same);
  assert.deepEqual(list, [{key: 'y', n: 2}, {key: 'x', n: 1}]);
});
