import {test} from 'node:test';
import assert from 'node:assert/strict';

import {MOODS, hasMood, moodOf} from '../../static/js/moods.js';
import {TONIGHT_CHIPS} from '../../static/js/events.js';

const film = (genres = [], keywords = []) => ({genres, keywords});

test('Light: comedy, family or animation or a light keyword, nothing grim', () => {
  assert.equal(hasMood(film(['Comedy']), 'light'), true);
  assert.equal(hasMood(film(['Drama'], ['whimsical']), 'light'), true);
  assert.equal(hasMood(film(['Drama']), 'light'), false);
  assert.equal(hasMood(film(['Comedy', 'Crime']), 'light'), false);  // excluded genre
  assert.equal(hasMood(film(['Comedy'], ['dark comedy']), 'light'), false);
  assert.equal(hasMood(film(['Animation'], ['tragic']), 'light'), false);  // SAD keyword
});

test('Dark: horror or a dark keyword, never comedy, family or animation', () => {
  assert.equal(hasMood(film(['Horror']), 'dark'), true);
  assert.equal(hasMood(film(['Drama'], ['neo-noir']), 'dark'), true);
  assert.equal(hasMood(film(['Drama']), 'dark'), false);
  assert.equal(hasMood(film(['Horror', 'Comedy']), 'dark'), false);
  assert.equal(hasMood(film(['Animation'], ['violence']), 'dark'), false);
});

test('a comedy with "dark comedy" is neither Light nor Dark', () => {
  assert.deepEqual(moodOf(film(['Comedy'], ['dark comedy'])), []);
  assert.deepEqual(moodOf(film(['Drama'], ['dark comedy'])), ['dark']);
});

test('Mind-bending: keywords only, never family or animation', () => {
  assert.equal(hasMood(film(['Sci-Fi'], ['time loop']), 'mind'), true);
  assert.equal(hasMood(film(['Sci-Fi']), 'mind'), false);
  assert.equal(hasMood(film(['Animation'], ['multiverse']), 'mind'), false);
  assert.equal(hasMood(film(['Thriller'], ['twist ending']), 'mind'), true);  // a thriller is fine here
});

test('Feel-good: keywords only, no heavy genres, no sad keywords', () => {
  assert.equal(hasMood(film(['Drama'], ['heartwarming']), 'feelgood'), true);
  assert.equal(hasMood(film(['Comedy']), 'feelgood'), false);
  assert.equal(hasMood(film(['War'], ['hopeful']), 'feelgood'), false);
  assert.equal(hasMood(film(['Drama'], ['uplifting', 'dying and death']), 'feelgood'), false);
});

test('a cheerful comedy is Light and Feel-good; a film without data has no mood', () => {
  assert.deepEqual(moodOf(film(['Comedy'], ['cheerful'])), ['light', 'feelgood']);
  assert.deepEqual(moodOf({}), []);
});

test('the mood chips follow the quick chips and use the rules', () => {
  const ids = TONIGHT_CHIPS.map(chip => chip[0]);
  assert.deepEqual(ids.slice(-4), Object.keys(MOODS).map(mood => `mood-${mood}`));
  assert.equal(ids.indexOf('free') < ids.indexOf('mood-light'), true);
  const check = TONIGHT_CHIPS.find(chip => chip[0] === 'mood-dark')[2];
  assert.equal(check(film(['Horror'])), true);
  assert.equal(check(film(['Comedy'])), false);
});
