import test from 'node:test';
import assert from 'node:assert/strict';
import {fill, genreLabel, lang, locale, plural, setCatalog, t} from '../../static/js/i18n.js';

const FILMS = {one: '{n} film', other: '{n} films'};

test('without a page the language is English with en-GB dates', () => {
  assert.equal(lang(), 'en');
  assert.equal(locale(), 'en-GB');
  assert.equal(t('Clear filters'), 'Clear filters');
  assert.equal(plural(1, FILMS), '1 film');
  assert.equal(plural(2, FILMS), '2 films');
});

test('t falls back to the English text and fills placeholders', () => {
  setCatalog('de', {'Switch to {country}': 'Zu {country} wechseln', Empty: ''});
  assert.equal(t('Switch to {country}', {country: 'PL'}), 'Zu PL wechseln');
  assert.equal(t('Not translated {x}', {x: 3}), 'Not translated 3');
  assert.equal(t('Empty'), 'Empty');
  assert.equal(fill('{a} and {b}', {a: 1}), '1 and {b}');
  assert.equal(locale(), 'de-DE');
});

test('Polish plural uses one, few and many', () => {
  setCatalog('pl', {'plural:{n} films': {one: '{n} film', few: '{n} filmy', many: '{n} filmów', other: '{n} filmu'}});
  assert.deepEqual([1, 2, 5, 12, 22, 25].map(n => plural(n, FILMS)), ['1 film', '2 filmy', '5 filmów', '12 filmów', '22 filmy', '25 filmów']);
  assert.equal(plural(1.5, FILMS), '1.5 filmu');
  assert.equal(plural(3, {one: '{n} day', other: '{n} days'}), '3 days');  // no entry: English forms
  assert.equal(plural(2, FILMS, {n: '2 000'}), '2 000 filmy');  // a formatted number replaces {n}
});

test('genre labels go through the catalog', () => {
  setCatalog('de', {Comedy: 'Komödie'});
  assert.equal(genreLabel('Comedy'), 'Komödie');
  assert.equal(genreLabel('Kung Fu'), 'Kung Fu');
});
