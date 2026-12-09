import test from 'node:test';
import assert from 'node:assert/strict';
import {keywordSuggestions} from '../../static/js/filters.js';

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
