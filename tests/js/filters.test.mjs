import test from 'node:test';
import assert from 'node:assert/strict';
import {durationText, keywordSuggestions} from '../../static/js/filters.js';

test('durationText says minutes under two hours and hours from there', () => {
  assert.equal(durationText(95), '95 min');
  assert.equal(durationText(90), '90 min');
  assert.equal(durationText(120), '2 h');
  assert.equal(durationText(125), '2 h 05');
  assert.equal(durationText(225), '3 h 45');
  assert.equal(durationText(0), '');
  assert.equal(durationText('x'), '');
});

test('keywordSuggestions: only keywords on at least 3 films, prefix matches first, at most 8', () => {
  const films = [
    {keywords: ['heist', 'dark comedy', 'rare']}, {keywords: ['heist', 'dark comedy']},
    {keywords: ['heist', 'comedy', 'dark comedy']}, {keywords: ['comedy', 'comedy']}, {keywords: ['comedy']},
  ];
  const words = query => keywordSuggestions(films, query).map(item => item.word);
  assert.deepEqual(words(''), ['comedy', 'dark comedy', 'heist']);
  assert.deepEqual(words('comedy'), ['comedy', 'dark comedy']);
  assert.deepEqual(words('DARK'), ['dark comedy']);
  assert.deepEqual(words('rare'), []);
  assert.equal(keywordSuggestions(films, '')[0].count, 3);
  assert.equal(keywordSuggestions(films, '', {min: 1, limit: 2}).length, 2);
});
