import {test} from 'node:test';
import assert from 'node:assert/strict';

import {createPreloader} from '../../static/js/preload.js';

function fakeFetch() {
  const calls = [];
  const pending = new Map();
  const fetchJson = url => new Promise((resolve, reject) => { calls.push(url); pending.set(url, {resolve, reject}); });
  return {calls, pending, fetchJson};
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('at most two requests run at once, the rest wait their turn', async () => {
  const net = fakeFetch();
  const preload = createPreloader({fetchJson: net.fetchJson});
  preload.want(['a', 'b', 'c']);
  await tick();
  assert.deepEqual(net.calls, ['a', 'b']);
  net.pending.get('a').resolve({x: 1});
  await tick();
  assert.deepEqual(net.calls, ['a', 'b', 'c']);
  assert.deepEqual(await preload.take('a'), {x: 1});
});

test('an answer is used once; a repeat hover does not fetch again', async () => {
  const net = fakeFetch();
  const preload = createPreloader({fetchJson: net.fetchJson});
  preload.want(['a']);
  preload.want(['a']);
  await tick();
  assert.deepEqual(net.calls, ['a']);
  net.pending.get('a').resolve([]);
  assert.deepEqual(await preload.take('a'), []);
  assert.equal(preload.take('a'), undefined);  // the next open fetches as before
});

test('a failed preload gives null, so the open fetches anew', async () => {
  const net = fakeFetch();
  const preload = createPreloader({fetchJson: net.fetchJson});
  preload.want(['a']);
  await tick();
  net.pending.get('a').reject(new Error('offline'));
  assert.equal(await preload.take('a'), null);
});

test('nothing with saveData, nothing past the total, nothing stale', async () => {
  const net = fakeFetch();
  createPreloader({fetchJson: net.fetchJson, saveData: true}).want(['a']);
  let clock = 0;
  const preload = createPreloader({fetchJson: net.fetchJson, total: 1, now: () => clock});
  preload.want(['b', 'c']);
  await tick();
  assert.deepEqual(net.calls, ['b']);
  clock = 61000;
  assert.equal(preload.take('b'), undefined);
});

test('taking a queued url drops it from the queue', async () => {
  const net = fakeFetch();
  const preload = createPreloader({fetchJson: net.fetchJson, limit: 1});
  preload.want(['a', 'b']);
  assert.equal(preload.take('b'), undefined);
  await tick();
  net.pending.get('a').resolve(1);
  await tick();
  assert.deepEqual(net.calls, ['a']);
});
