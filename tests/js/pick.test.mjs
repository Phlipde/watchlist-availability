import assert from 'node:assert/strict';
import test from 'node:test';
import {pickFilm, pickNotes, pickReason, pickWeight, pruneSkipped} from '../../static/js/pick.js';

const NOW = 1_000_000_000;
const DAY = 86400;

test('weights multiply: favorite x3, left recently x2, highly rated x1.5, skipped x0.2', () => {
  const favorites = new Map([['1', {}]]);
  const gone = new Map([['1', ['Netflix']]]);
  assert.equal(pickWeight({key: '1', letterboxd_rating: 4.1}, {favorites, gone}), 3 * 2 * 1.5);
  assert.equal(pickWeight({key: '2', rating: 7.5}), 1.5);
  assert.equal(pickWeight({key: '3', letterboxd_rating: 3.7, rating: 9}), (3.7 / 3.8) ** 3);  // Letterboxd wins over TMDB
  assert.equal(pickWeight({key: '1', rating: 8}, {favorites, skipped: {1: NOW}}), 3 * 1.5 * 0.2);
  assert.equal(pickWeight({key: 'constructor', rating: 8}, {skipped: {}}), 1.5);  // an object's own keys only
});

test('a low rated film is less likely than an unrated one, which is less likely than a good one', () => {
  const low = pickWeight({key: '1', letterboxd_rating: 2.2});
  const unrated = pickWeight({key: '2'});
  const good = pickWeight({key: '3', letterboxd_rating: 4.0});
  assert.ok(low < unrated && unrated < good, `${low} < ${unrated} < ${good}`);
  assert.equal(unrated, 0.5);
  assert.ok(low < 0.25);
  assert.equal(pickWeight({key: '4', rating: 6}), (6 / 7.5) ** 3);  // TMDB when Letterboxd has none
});

test('the choice follows the weights, with an injectable random', () => {
  const films = [{key: '1'}, {key: '2'}];
  const options = {favorites: new Map([['2', {}]])};  // weights 1 : 3
  assert.equal(pickFilm(films, new Set(), () => 0.2, options).key, '1');
  assert.equal(pickFilm(films, new Set(), () => 0.3, options).key, '2');
  assert.equal(pickFilm(films, new Set(), () => 0.99, options).key, '2');
  assert.equal(pickFilm(films, new Set(['2']), () => 0.99, options).key, '1');  // picked in this visit
  assert.equal(pickFilm([], new Set()), null);
});

test('a skipped film is much less likely', () => {
  const films = [{key: '1'}, {key: '2'}];
  const skipped = {1: NOW};  // weights 0.2 : 1
  assert.equal(pickFilm(films, new Set(), () => 0.15, {skipped}).key, '1');
  assert.equal(pickFilm(films, new Set(), () => 0.17, {skipped}).key, '2');
});

test('skip memory drops entries older than 7 days and survives bad data', () => {
  const kept = pruneSkipped({a: NOW - 6 * DAY, b: NOW - 8 * DAY, c: 'x'}, NOW);
  assert.deepEqual(kept, {a: NOW - 6 * DAY});
  assert.deepEqual(pruneSkipped(null, NOW), {});
  assert.deepEqual(pruneSkipped([], NOW), {});
});

test('reasons come from the data only', () => {
  const film = {key: '1', letterboxd_rating: 4.3, runtime: 107};
  const options = {favorites: new Map([['1', {}]]), gone: new Map([['1', ['Netflix', 'Max', 'Hulu']]])};
  assert.equal(pickReason(film, 'on Netflix', undefined, options), 'Favorite · Left Netflix, Max recently · ★ 4.3 LB · 1h 47m · on Netflix');
  assert.equal(pickReason({key: '2', letterboxd_rating: 3.5}, ''), '');
  assert.equal(pickReason({key: '3', rating: 8}, ''), '★ 8.0 TMDB');
  assert.deepEqual(pickNotes({key: '1', group: 'both'}, undefined, {favorites: new Map([['1', {}]])}), ['On both lists', 'Favorite']);
});

test('the Top picks line leaves out the rating the card already shows', () => {
  const film = {key: '1', letterboxd_rating: 4.3, runtime: 107};
  const options = {favorites: new Map([['1', {}]]), rating: false};
  assert.equal(pickReason(film, 'on Netflix', undefined, options), 'Favorite · 1h 47m · on Netflix');
  assert.equal(pickReason({key: '3', rating: 8}, '', undefined, {rating: false}), '');
});
