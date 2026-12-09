import assert from 'node:assert/strict';
import test from 'node:test';
import {VOTE_TEXT, answered, matchedFilms, nextIndex, swipeAnswer, voteStage} from '../../static/js/vote.js';
import {pickSeveral} from '../../static/js/pick.js';

const films = [1, 2, 3, 4].map(id => ({tmdb_id: id, key: String(id), title: `Film ${id}`}));

test('the next card is the first without an answer; -1 when all are answered', () => {
  assert.equal(nextIndex(films, {}), 0);
  assert.equal(nextIndex(films, {1: true, 2: false}), 2);
  assert.equal(nextIndex(films, {1: true, 3: false}), 1);  // a gap is filled first
  assert.equal(nextIndex(films, {1: true, 2: true, 3: false, 4: false}), -1);
  assert.equal(answered(films, {1: true, 4: false, 99: true}), 2);  // answers to other films do not count
  assert.equal(nextIndex(films, {constructor: true}), 0);  // only own keys
});

test('the result lists the films both liked in the order of the vote', () => {
  assert.deepEqual(matchedFilms(films, [3, 1]).map(film => film.tmdb_id), [1, 3]);
  assert.deepEqual(matchedFilms(films, null), []);
  assert.equal(VOTE_TEXT.bothLiked(3), 'You both liked 3 films');
  assert.equal(VOTE_TEXT.bothLiked(1), 'You both liked 1 film');
  assert.equal(VOTE_TEXT.progress(3, 10), '3 / 10');
});

test('the stage: vote, wait for the other, result; a third browser only watches', () => {
  assert.equal(voteStage({role: 'a', done: false, finished: false}), 'vote');
  assert.equal(voteStage({role: 'guest', done: false, finished: false}), 'vote');
  assert.equal(voteStage({role: 'b', done: true, finished: false}), 'wait');
  assert.equal(voteStage({role: 'viewer', done: false, finished: false}), 'viewer');
  assert.equal(voteStage({role: 'viewer', done: false, finished: true}), 'result');
  assert.equal(voteStage({role: 'a', done: true, finished: true}), 'result');
});

test('a swipe answers only when it goes far enough sideways', () => {
  assert.equal(swipeAnswer(120, 10), true);
  assert.equal(swipeAnswer(-120, 10), false);
  assert.equal(swipeAnswer(40, 0), null);  // too short: a tap or a wobble
  assert.equal(swipeAnswer(100, 90), null);  // mostly down: scrolling
});

test('pickSeveral picks different films by weight, at most as many as there are', () => {
  const many = Array.from({length: 15}, (_, index) => ({key: String(index)}));
  let seed = 0.37;
  const random = () => { seed = (seed * 9301 + 0.49297) % 1; return seed; };
  const ten = pickSeveral(many, 10, random);
  assert.equal(ten.length, 10);
  assert.equal(new Set(ten.map(film => film.key)).size, 10);
  assert.equal(pickSeveral(many.slice(0, 3), 10, random).length, 3);
  assert.deepEqual(pickSeveral([], 10, random), []);
  // A favorite (x3) is picked first far more often than a plain film.
  const favorites = new Map([['0', {}]]);
  const firsts = Array.from({length: 400}, () => pickSeveral(many.slice(0, 4), 1, Math.random, {favorites})[0].key);
  assert.ok(firsts.filter(key => key === '0').length > 400 / 4 * 1.5);
});
