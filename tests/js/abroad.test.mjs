import {test} from 'node:test';
import assert from 'node:assert/strict';

import {abroadFilm, abroadForFilm, abroadHtml, abroadRows, countryCount, countryScore, freeAbroadRows, groupByRegion, rankCountries} from '../../static/js/abroad.js';

const names = {AT: 'Austria', CH: 'Switzerland', FR: 'France', NL: 'Netherlands', BE: 'Belgium', US: 'United States', GB: 'United Kingdom', AD: 'Andorra', IT: 'Italy', ES: 'Spain', JP: 'Japan', VA: 'Vatican City', SM: 'San Marino'};
const nameOf = code => names[code] || code;

test('for DE the neighbours and German-speaking countries come first, tiny states last', () => {
  assert.equal(countryScore('AT', 'DE'), 6);
  assert.equal(countryScore('CH', 'DE'), 6);
  assert.equal(countryScore('FR', 'DE'), 5);
  assert.equal(countryScore('NL', 'DE'), 5);
  assert.equal(countryScore('BE', 'DE'), 3);
  assert.equal(countryScore('US', 'DE'), 2);
  assert.equal(countryScore('AD', 'DE'), -5);
  assert.deepEqual(rankCountries(['US', 'AD', 'NL', 'CH', 'AT', 'FR', 'BE', 'JP'], 'DE', nameOf), ['AT', 'CH', 'FR', 'NL', 'BE', 'JP', 'US', 'AD']);
});

test('a tie is alphabetical by name; a region without an entry falls back to the well-known VPN countries', () => {
  assert.deepEqual(rankCountries(['NL', 'FR'], 'DE', nameOf), ['FR', 'NL']);
  assert.deepEqual(rankCountries(['SM', 'IT', 'ES', 'VA', 'US'], 'XX', nameOf), ['IT', 'ES', 'US', 'SM', 'VA']);
});

test('one row per own service that has it abroad but not at home, the most countries first', () => {
  const byCountry = {
    DE: {Netflix: ['flatrate']},
    AT: {Netflix: ['flatrate'], 'Prime Video': ['flatrate'], filmfriend: ['free']},
    NL: {'Prime Video': ['flatrate']},
    US: {'Prime Video': ['flatrate'], 'Disney+': ['flatrate'], Hulu: ['rent']},
    IT: {'Prime Video Amazon Channel': ['flatrate']},
  };
  const rows = abroadRows(byCountry, new Set(['Netflix', 'Prime Video', 'filmfriend', 'Hulu']), 'DE', nameOf);
  assert.deepEqual(rows.map(row => [row.service, row.countries, row.hint]), [
    ['Prime Video', ['AT', 'NL', 'IT', 'US'], ''],
    ['filmfriend', ['AT'], 'Free'],
  ]);  // Netflix runs at home; Disney+ is not yours; Hulu is rent only
});

test('the collapsed line counts the countries; three flags a row and the rest behind +N', () => {
  const rows = [{service: 'Prime Video', countries: ['AT', 'NL', 'US', 'IT', 'JP'], kinds: {AT: 'flatrate', NL: 'flatrate', US: 'flatrate', IT: 'flatrate', JP: 'flatrate'}, hint: ''}];
  const html = abroadHtml(rows, {nameOf, logoOf: () => ''});
  assert.match(html, /5 countries/);
  assert.equal((html.match(/class="flag"/g) || []).length, 3 + 2);  // 3 shown plus 2 in the hidden grid
  assert.match(html, /\+2 /);
  assert.match(html, /aria-label="Austria · Prime Video \(subscription\)"/);
  assert.equal(abroadHtml([], {nameOf, logoOf: () => ''}), '');
  // Regions are folded; a search comes only from 10 countries.
  assert.match(html, /<details class="flag-region"><summary>Europe <span class="flag-region-count">1<\/span>/);
  assert.doesNotMatch(html, /flag-search/);
  const many = [{...rows[0], countries: ['AT', 'NL', 'US', 'IT', 'JP', 'BR', 'MX', 'AR', 'CL', 'KR']}];
  assert.match(abroadHtml(many, {nameOf, logoOf: () => ''}), /class="form-control form-control-sm flag-search"/);
  assert.deepEqual(groupByRegion(['US', 'AT', 'JP', 'ZZ']), [['Europe', ['AT']], ['Americas', ['US']], ['Asia / Pacific', ['JP']], ['Rest of the world', ['ZZ']]]);
});

test('the card takes the service with the most countries, its countries in the drawer order', () => {
  const entry = {Netflix: {JP: 'flatrate', US: 'flatrate'}, 'Prime Video': {NL: 'flatrate', AT: 'flatrate', FR: 'ads'}};
  const best = abroadForFilm(entry, 'DE', nameOf);
  assert.deepEqual([best.service, best.countries], ['Prime Video', ['AT', 'FR', 'NL']]);
  assert.equal(abroadForFilm({}, 'DE'), null);
  assert.equal(abroadForFilm(undefined, 'DE'), null);
});

test('a film listed because of the abroad switch only has your services abroad as offers', () => {
  const film = abroadFilm({key: '1', title: 'Heat', providers: {HBO: ['flatrate']}}, {Netflix: {AT: 'flatrate', JP: 'ads'}, MUBI: {US: 'flatrate'}});
  assert.deepEqual(film.providers, {Netflix: ['flatrate', 'ads'], MUBI: ['flatrate']});  // the home offers are not mixed in
  assert.equal(film.abroadOnly, true);
  assert.equal(film.title, 'Heat');
});

test('D2: free offers abroad on services that are not yours, not free at home, marked free', () => {
  const byCountry = {
    DE: {Netflix: ['flatrate'], Arte: ['free'], Tubi: ['flatrate']},
    AT: {'Pluto TV': ['ads'], Arte: ['free'], Netflix: ['flatrate']},
    US: {Tubi: ['ads'], 'Pluto TV': ['free', 'ads'], Hulu: ['flatrate'], filmfriend: ['free']},
    GB: {'BBC iPlayer': ['free'], 'Pluto TV': ['ads']},
    DE_ignored: {},
  };
  const rows = freeAbroadRows(byCountry, new Set(['Netflix', 'filmfriend']), 'DE', nameOf);
  assert.deepEqual(rows.map(row => [row.service, row.countries, row.hint, row.free]), [
    ['Pluto TV', ['AT', 'GB', 'US'], 'Free or with ads', true],
    ['BBC iPlayer', ['GB'], 'Free', true],
    ['Tubi', ['US'], 'With ads', true],
  ]);  // Arte is free at home already, Hulu costs money, filmfriend is yours
  assert.equal(rows[0].kinds.US, 'free');  // free beats "with ads" in one country
  assert.deepEqual(freeAbroadRows({}, new Set(), 'DE'), []);
  assert.equal(countryCount([{countries: ['AT', 'US']}, {countries: ['US', 'GB']}]), 3);
});

test('D2: the free rows come below your services under their own heading; the VPN note once', () => {
  const mine = [{service: 'Netflix', countries: ['AT'], kinds: {AT: 'flatrate'}, hint: ''}];
  const free = [{service: 'Pluto TV', countries: ['US'], kinds: {US: 'ads'}, hint: 'With ads', free: true}];
  const both = abroadHtml(mine, {nameOf, logoOf: () => '', free});
  assert.ok(both.indexOf('Abroad on your services') < both.indexOf('Free abroad on other services'));
  assert.equal((both.match(/abroad-note/g) || []).length, 1);
  assert.match(both, /<li class="abroad-row is-free">.*<span class="abroad-hint">With ads<\/span>/);
  const onlyFree = abroadHtml([], {nameOf, logoOf: () => '', free});
  assert.doesNotMatch(onlyFree, /Abroad on your services/);
  assert.match(onlyFree, /Free abroad on other services <span class="abroad-count">· 1 country<\/span><\/h3><p class="abroad-note">/);
});
