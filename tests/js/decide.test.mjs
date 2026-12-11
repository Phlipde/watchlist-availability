import {test} from 'node:test';
import assert from 'node:assert/strict';

import {decideCandidates, decidePicks, rentOn} from '../../static/js/decide.js';

const evening = new Date(2033, 4, 18, 20, 0).getTime() / 1000;  // 20:00 local time
const services = new Set(['Netflix', 'Apple TV']);
const films = [
  {key: '1', title: 'Comedy', runtime: 95, genres: ['Comedy'], rating: 7, providers: {Netflix: ['flatrate']}},
  {key: '2', title: 'Epic', runtime: 200, genres: ['Drama'], rating: 8, providers: {Netflix: ['flatrate']}},
  {key: '3', title: 'Rental', runtime: 100, genres: ['Comedy'], rating: 7, providers: {'Apple TV': ['rent']}},
  {key: '4', title: 'Hidden', runtime: 90, genres: ['Comedy'], rating: 9, providers: {Netflix: ['flatrate']}},
  {key: '5', title: 'Elsewhere', runtime: 90, genres: ['Comedy'], rating: 9, providers: {Disney: ['flatrate']}},
];
const titles = list => list.map(film => film.title).sort();
const options = {services, skip: new Set(['4']), now: evening, tonightEnd: '23:30'};

test('the answers narrow the films: time, mood and where', () => {
  assert.deepEqual(titles(decideCandidates(films, {time: 'any', mood: 'any', where: 'mine'}, options)), ['Comedy', 'Epic']);
  assert.deepEqual(titles(decideCandidates(films, {time: 'short', mood: 'any', where: 'rent'}, options)), ['Comedy', 'Rental']);
  assert.deepEqual(titles(decideCandidates(films, {time: 'tonight', mood: 'light', where: 'mine'}, options)), ['Comedy']);
  assert.deepEqual(rentOn(films[2], services), ['Apple TV']);
});

test('"Free only" and the extras "Highly rated" and "New this week" narrow the films too', () => {
  const now = 2_000_000_000;
  const list = [
    {key: 'a', title: 'Free', runtime: 90, rating: 6, providers: {Netflix: ['ads']}},
    {key: 'b', title: 'Rated', runtime: 90, rating: 8, providers: {Netflix: ['flatrate']}},
    {key: 'c', title: 'New', runtime: 90, rating: 6, providers: {Netflix: ['flatrate']}, provider_changes: {since: now - 2 * 86400, added: ['Netflix'], removed: []}},
  ];
  const opts = {services, now, tonightEnd: '23:30'};
  assert.deepEqual(titles(decideCandidates(list, {time: 'any', mood: 'any', where: 'free'}, opts)), ['Free']);
  assert.deepEqual(titles(decideCandidates(list, {time: 'any', mood: 'any', where: 'mine', extras: ['rated']}, opts)), ['Rated']);
  assert.deepEqual(titles(decideCandidates(list, {time: 'any', mood: 'any', where: 'mine', extras: ['week']}, opts)), ['New']);
  assert.deepEqual(decideCandidates(list, {time: 'any', mood: 'any', where: 'mine', extras: ['rated', 'week']}, opts), []);
});

test('up to three different films, and rolling again shows new ones first', () => {
  const many = Array.from({length: 5}, (_, index) => ({key: String(index), rating: 7}));
  const seen = new Set();
  const first = decidePicks(many, seen, 3, () => 0);
  assert.equal(new Set(first.map(film => film.key)).size, 3);
  const second = decidePicks(many, seen, 3, () => 0);
  assert.deepEqual(second.slice(0, 2).map(film => film.key).filter(key => first.some(film => film.key === key)), []);
  assert.equal(new Set(second.map(film => film.key)).size, 3);
  assert.deepEqual(decidePicks([], new Set()), []);
});

test('with the default answers a well rated film is picked far more often than a poorly rated one', () => {
  const pair = [{key: 'low', letterboxd_rating: 2.2}, {key: 'good', letterboxd_rating: 4.0}];
  const rolls = Array.from({length: 100}, (_, index) => decidePicks(pair, new Set(), 1, () => index / 100)[0].key);
  assert.ok(rolls.filter(key => key === 'good').length >= 85);
});
