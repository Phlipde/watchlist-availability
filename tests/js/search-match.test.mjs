import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
  collectionHref, countLine, emptyState, fold, keywordHref, matchScore, otherFilmLine, personLine, searchCollections,
  searchFilms, searchKeywords, searchPeople, watchlistLine, withinOneEdit, withoutSearch,
} from '../../static/js/search-match.js';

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
  const nolan = {name: 'Christopher Nolan', count: 3, roles: ['Director', 'Cast']};
  assert.deepEqual(searchPeople(films, 'nolan'), [nolan]);
  assert.deepEqual(searchPeople(films, 'christopher nolen'), [nolan]);
  assert.deepEqual(searchPeople(films, 'leo'), [{name: 'Leonardo DiCaprio', count: 2, roles: ['Cast']}]);
  assert.deepEqual(searchPeople(films, 'james'), [{name: 'James Cameron', count: 1, roles: ['Director']}]);
});

test('personLine names the roles and the number of films', () => {
  assert.equal(personLine({name: 'A', count: 2, roles: ['Director']}), 'Director · 2 films in your watchlist');
  assert.equal(personLine({name: 'B', count: 1, roles: ['Cast']}), 'Cast · 1 film in your watchlist');
  assert.equal(personLine({name: 'C', count: 3, roles: ['Director', 'Cast']}), 'Director, Cast · 3 films in your watchlist');
});

test('searchCollections and searchKeywords count each watchlist film once, at most 3 by default', () => {
  const films = [
    {tmdb_id: 1, title: 'Alien', collection: 'Alien Collection', keywords: ['space', 'alien', 'alien']},
    {tmdb_id: 2, title: 'Aliens', collection: 'Alien Collection', keywords: ['alien', 'space marine']},
    {tmdb_id: 2, title: 'Aliens', collection: 'Alien Collection', keywords: ['alien']},  // the same film twice
    {tmdb_id: 3, title: 'Heat', collection: null, keywords: ['heist']},
    {tmdb_id: 4, title: 'Paul', keywords: ['alien life-form', 'alien invasion', 'aliens']},
  ];
  assert.deepEqual(searchCollections(films, 'alien'), [{name: 'Alien Collection', count: 2}]);
  assert.deepEqual(searchCollections(films, 'heat'), []);
  assert.deepEqual(searchKeywords(films, 'alien'), [{name: 'alien', count: 2}, {name: 'alien invasion', count: 1}, {name: 'alien life-form', count: 1}]);
  assert.deepEqual(searchKeywords(films, 'heist'), [{name: 'heist', count: 1}]);
  assert.deepEqual(searchKeywords(films, 'marine'), [{name: 'space marine', count: 1}]);
});

test('collection and keyword links open the watchlist filtered, with every best way allowed', () => {
  const collection = new URL(collectionHref('Alien Collection'), 'http://x');
  assert.equal(collection.pathname, '/watchlist');
  assert.equal(collection.searchParams.get('collection'), 'Alien Collection');
  assert.match(collection.searchParams.get('availability'), /unavailable/);
  const keyword = new URL(keywordHref('time travel & loops'), 'http://x');
  assert.equal(keyword.searchParams.get('keyword'), 'time travel & loops');
  assert.equal(countLine(1), '1 film in your watchlist');
});

test('second lines show only the values a film has', () => {
  assert.equal(watchlistLine({year: 1979, rating: 8.1, letterboxd_rating: 4.2}), '1979 · ★ 4.2 LB');
  assert.equal(watchlistLine({year: 1979, rating: 8.1}), '1979 · ★ 8.1 TMDB');
  assert.equal(watchlistLine({year: null, rating: 0}), '');
  assert.equal(otherFilmLine({year: 2026, genres: ['Science Fiction', 'Drama'], rating: 7.24}), '2026 · Science Fiction · ★ 7.2 TMDB');
  assert.equal(otherFilmLine({year: 2026, genres: [], rating: 0}), '2026');  // unreleased: TMDB says 0.0
  assert.equal(otherFilmLine({}), '');
});

test('empty state and removing one recent search', () => {
  assert.equal(emptyState('xyz').title, 'No results for "xyz"');
  assert.match(emptyState('xyz').hint, /spelling.*fewer words.*director or actor/);
  assert.deepEqual(withoutSearch(['alien', 'heat', 'nolan'], 'heat'), ['alien', 'nolan']);
});
