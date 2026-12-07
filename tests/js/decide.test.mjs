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
