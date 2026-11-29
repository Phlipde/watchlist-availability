import {test} from 'node:test';
import assert from 'node:assert/strict';

import {fold, matchScore, searchFilms, searchPeople, withinOneEdit} from '../../static/js/search-match.js';

test('fold drops case, accents and umlauts', () => {
  assert.equal(fold('Amélie'), 'amelie');
  assert.equal(fold('Die fabelhafte Welt der Amélie'), 'die fabelhafte welt der amelie');
  assert.equal(fold('Über  Straße'), 'uber strasse');
});

test('withinOneEdit: one letter added, dropped or changed', () => {
  assert.equal(withinOneEdit('nolan', 'nolan'), true);
  assert.equal(withinOneEdit('nolen', 'nolan'), true);
  assert.equal(withinOneEdit('nolann', 'nolan'), true);
  assert.equal(withinOneEdit('nlan', 'nolan'), true);
  assert.equal(withinOneEdit('nlen', 'nolan'), false);
});

test('matchScore: start before word start before inside, typos only from 5 letters', () => {
  assert.equal(matchScore('Amélie', 'amelie'), 3);
  assert.equal(matchScore('Die fabelhafte Welt der Amélie', 'amel'), 2);
  assert.equal(matchScore('Interstellar', 'stell'), 1);
  assert.equal(matchScore('Interstellar', 'intersteller'), 0.5);
  assert.equal(matchScore('Interstellar', 'intrst'), 0.5);  // a typo while still typing the word
  assert.equal(matchScore('Heat', 'heet'), 0);  // too short for a typo
  assert.equal(matchScore('Interstellar', 'intrsteler'), 0);  // two typos
  assert.equal(matchScore('The Dark Knight', 'dork knight'), 0.5);
  assert.equal(matchScore('', 'x'), 0);
});

test('searchFilms matches title and original title, best first, each film once', () => {
  const films = [
    {key: '1', title: 'Amélie', original_title: 'Le Fabuleux Destin d\'Amélie Poulain'},
    {key: '2', title: 'Heat', original_title: 'Heat'},
    {key: '3', title: 'Das Boot', original_title: 'Das Boot'},
    {key: '1', title: 'Amélie'},
  ];
  assert.deepEqual(searchFilms(films, 'amelie').map(hit => hit.key), ['1']);
  assert.deepEqual(searchFilms(films, 'poulain').map(hit => hit.key), ['1']);
  assert.deepEqual(searchFilms(films, 'boot').map(hit => hit.key), ['3']);
  assert.deepEqual(searchFilms(films, 'zzz'), []);
});

test('searchPeople counts the films of each director and actor', () => {
  const films = [
    {title: 'Inception', director: 'Christopher Nolan', cast: ['Leonardo DiCaprio']},
    {title: 'Tenet', director: 'Christopher Nolan', cast: ['John David Washington']},
    {title: 'Following', director: 'Christopher Nolan', cast: ['Christopher Nolan']},
    {title: 'Titanic', director: 'James Cameron', cast: ['Leonardo DiCaprio']},
  ];
  assert.deepEqual(searchPeople(films, 'nolan'), [{name: 'Christopher Nolan', count: 3}]);
  assert.deepEqual(searchPeople(films, 'christopher nolen'), [{name: 'Christopher Nolan', count: 3}]);
  assert.deepEqual(searchPeople(films, 'leo'), [{name: 'Leonardo DiCaprio', count: 2}]);
  assert.deepEqual(searchPeople(films, 'james'), [{name: 'James Cameron', count: 1}]);
});
