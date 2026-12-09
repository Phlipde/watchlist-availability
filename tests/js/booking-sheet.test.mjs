import {test} from 'node:test';
import assert from 'node:assert/strict';

import {bookingSheetHtml, onYoursLine, paceText, posterLinks} from '../../static/js/booking-sheet.js';

const film = (title, extra = {}) => ({key: title, title, year: 2000, poster_path: null, letterboxd_rating: null, ...extra});
const item = extra => ({name: 'MUBI', films: 2, hours: 4, favorites: 0, would_add: [film('Alien'), film('Brazil')], on_yours: [], price: null, per_film: null, ...extra});

test('pace in weeks, months from four and a third weeks on, nothing without hours or a weekly time', () => {
  assert.equal(paceText(4, 4), '1 wk');
  assert.equal(paceText(1, 4), '1 wk');
  assert.equal(paceText(12, 4), '3 wk');
  assert.equal(paceText(40, 4), '2 mo');
  assert.equal(paceText(0, 4), '');
  assert.equal(paceText(4, null), '');
});

test('poster links open the film in the watchlist and escape the title', () => {
  const html = posterLinks([film('A & <B>', {key: 'a b', poster_path: '/p.jpg'})], 'https://img/');
  assert.match(html, /href="\/watchlist\?film=a%20b"/);
  assert.match(html, /<img src="https:\/\/img\/\/p.jpg"/);
  assert.match(html, /A &amp; &lt;B&gt; \(2000\)/);
  assert.match(posterLinks([film('C')]), /No poster/);
});

test('already on yours names the own services', () => {
  assert.equal(onYoursLine(film('Heat', {on: ['Netflix', 'Arte']})), 'on Netflix, Arte');
  assert.match(posterLinks([film('Heat', {on: ['Netflix']})], '', onYoursLine), /<span class="on-yours">on Netflix<\/span>/);
});

test('the sheet lists what booking adds and shows no price line without a stored price', () => {
  const html = bookingSheetHtml(item(), {weeklyHours: 4});
  assert.match(html, /<dt>Would add<\/dt><dd>2<\/dd>/);
  assert.match(html, /<dt>Your pace<\/dt><dd>1 wk<\/dd>/);
  assert.match(html, /Alien \(2000\)/);
  assert.doesNotMatch(html, /\/ film/);
  assert.match(html, /No watchlist film on MUBI is on your services/);
  assert.doesNotMatch(html, /<form|<input|<textarea/);  // no notes: those are for paid services
});

test('a stored price gives the price per film, favorites get the heart', () => {
  const html = bookingSheetHtml(item({per_film: 5, favorites: 1}), {currency: '€', money: value => value.toFixed(2)});
  assert.match(html, /<dt>€ \/ film<\/dt><dd>5.00<\/dd>/);
  assert.match(html, /ti-heart-filled/);
});

test('no running times: hours and pace are not known, not zero', () => {
  const html = bookingSheetHtml(item({hours: 0}), {weeklyHours: 4});
  assert.match(html, /<dt>Hours<\/dt><dd>–<\/dd>/);
  assert.match(html, /<dt>Your pace<\/dt><dd>–<\/dd>/);
});

test('long lists show a part and a way to the rest', () => {
  const many = Array.from({length: 40}, (_, index) => film(`F${index}`));
  const yours = Array.from({length: 8}, (_, index) => film(`Y${index}`, {on: ['Netflix']}));
  const html = bookingSheetHtml(item({films: 40, would_add: many, on_yours: yours}));
  assert.equal((html.match(/<li>/g) || []).length, 36 + 6);
  assert.match(html, /and 4 more/);
  assert.match(html, /Show all 8/);
});
