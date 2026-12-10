import {test} from 'node:test';
import assert from 'node:assert/strict';

import {
  activeCount, archiveFilms, dayText, emptyFilters, figures, filterChips, filterFilms, filterOptions, groupFilms,
  groupText, hoursText, matchesQuery, monthFromHash, monthLabel, readPrefs, runtimeText, sortFilms, subline,
  toggleFilter, watchedText,
} from '../../static/js/seen-archive.js';

const viewing = (id, tmdbId, title, seenOn, extra = {}) => ({
  id, tmdb_id: tmdbId, title, year: null, poster_path: null, runtime: null, seen_on: seenOn, rating: null, note: '',
  added_at: id, ...extra,
});

const PAYLOAD = {
  viewings: [
    viewing(1, 949, 'Heat', '2026-11-02', {rating: 4, year: 1995, runtime: 170}),
    viewing(2, 949, 'Heat', '2025-03-01', {rating: 3, year: 1995}),
    viewing(3, 949, 'Heat', null),
    viewing(4, 348, 'Alien', '2026-10-01', {year: 1979}),
    viewing(5, 11, 'Amélie', null, {rating: 5}),
    viewing(6, 12, 'Zodiac', '2024-06-30', {year: 2007, poster_path: '/z.jpg'}),
  ],
  films: {
    949: {genres: ['Crime', 'Thriller'], director: 'Michael Mann', cast: ['Al Pacino', 'Robert De Niro'], runtime: 171, on_watchlist: true},
    348: {genres: ['Horror', 'Sci-Fi'], director: 'Ridley Scott', cast: ['Sigourney Weaver'], runtime: 117},
    11: {genres: ['Comedy'], release_year: 2001},
    12: {genres: ['Crime'], director: 'David Fincher', runtime: 157},
  },
};
const FILMS = archiveFilms(PAYLOAD);
const film = key => FILMS.find(item => item.key === key);
const keys = list => list.map(item => item.key);

test('one entry per film: viewings newest first, count, last and first day, newest stars, details fill gaps', () => {
  assert.equal(FILMS.length, 4);
  const heat = film('949');
  assert.deepEqual(heat.viewings.map(item => item.id), [1, 2, 3]);
  assert.equal(heat.count, 3);
  assert.equal(heat.last, '2026-11-02');
  assert.equal(heat.first, '2025-03-01');
  assert.equal(heat.rating, 4);
  assert.equal(heat.runtime, 170);  // the viewing's own runtime wins
  assert.equal(heat.onWatchlist, true);
  assert.equal(film('348').runtime, 117);  // from the stored details
  assert.equal(film('11').year, 2001);  // release year from the details
  assert.equal(film('11').last, null);
  assert.equal(film('12').poster_path, '/z.jpg');
  assert.deepEqual(archiveFilms({}), []);
});

test('figures: films, films this year, hours of every viewing, average stars only with ratings', () => {
  const numbers = figures(FILMS, '2026-12-09');
  assert.equal(numbers.films, 4);
  assert.equal(numbers.viewings, 6);
  assert.equal(numbers.thisYear, 2);  // Heat and Alien
  assert.equal(numbers.hours, Math.round((170 * 3 + 117 + 157) / 60));
  assert.equal(numbers.stars, 4);  // (4 + 3 + 5) / 3
  assert.equal(figures(archiveFilms({viewings: [viewing(1, 1, 'X', null)]}), '2026-01-01').stars, null);
});

test('sorts: latest/oldest watched, title both ways, release year, stars, runtime; missing values last', () => {
  assert.deepEqual(keys(sortFilms(FILMS, 'latest')), ['949', '348', '12', '11']);
  assert.deepEqual(keys(sortFilms(FILMS, 'oldest')), ['12', '949', '348', '11']);
  assert.deepEqual(keys(sortFilms(FILMS, 'title')), ['348', '11', '949', '12']);  // Amélie after Alien
  assert.deepEqual(keys(sortFilms(FILMS, 'title-desc')), ['12', '949', '11', '348']);
  assert.deepEqual(keys(sortFilms(FILMS, 'release-new')), ['12', '11', '949', '348']);
  assert.deepEqual(keys(sortFilms(FILMS, 'release-old')), ['348', '949', '11', '12']);
  assert.deepEqual(keys(sortFilms(FILMS, 'stars')), ['11', '949', '348', '12']);
  assert.deepEqual(keys(sortFilms(FILMS, 'runtime')), ['949', '12', '348', '11']);
  assert.deepEqual(keys(sortFilms(FILMS, 'nonsense')), keys(sortFilms(FILMS, 'latest')));
});

test('the search finds title, director and cast, without case or accents', () => {
  assert.ok(matchesQuery(film('11'), 'amelie'));
  assert.ok(matchesQuery(film('949'), 'mann'));
  assert.ok(matchesQuery(film('949'), 'de niro'));
  assert.ok(!matchesQuery(film('348'), 'pacino'));
  assert.deepEqual(keys(filterFilms(FILMS, {...emptyFilters(), q: 'WEAVER'})), ['348']);
});

test('filters: genres (any), decades, stars at least, year watched; they combine', () => {
  const only = changes => keys(filterFilms(FILMS, {...emptyFilters(), ...changes})).sort();
  assert.deepEqual(only({genres: ['Crime']}), ['12', '949']);
  assert.deepEqual(only({genres: ['Comedy', 'Horror']}), ['11', '348']);
  assert.deepEqual(only({decades: [1990, 1970]}), ['348', '949']);
  assert.deepEqual(only({stars: 4}), ['11', '949']);
  assert.deepEqual(only({watched: ['2025']}), ['949']);  // an older viewing counts too
  assert.deepEqual(only({watched: ['unknown']}), ['11', '949']);
  assert.deepEqual(only({genres: ['Crime'], decades: [2000]}), ['12']);
  assert.deepEqual(only({genres: ['Crime'], q: 'heat', stars: 5}), []);
});

test('filter options carry counts; chips toggle, stars hold one value, chips and the count say what is on', () => {
  const options = filterOptions(FILMS);
  assert.deepEqual(options.genres[0], ['Crime', 2]);
  assert.deepEqual(options.decades.map(([decade]) => decade), [2000, 1990, 1970]);
  assert.deepEqual(options.stars, [[5, 1], [4, 2], [3, 2], [2, 2], [1, 2]]);
  assert.deepEqual(options.watched.map(([year]) => year), ['2026', '2025', '2024', 'unknown']);
  let filters = toggleFilter(emptyFilters(), 'genres', 'Crime');
  filters = toggleFilter(filters, 'decades', 1990);
  filters = toggleFilter(filters, 'stars', 4);
  filters = toggleFilter(filters, 'watched', 'unknown');
  assert.equal(activeCount(filters), 4);
  assert.deepEqual(filterChips(filters).map(chip => chip.text), ['Crime', '1990s', '★ 4+', 'Watched: day unknown']);
  assert.equal(toggleFilter(filters, 'stars', 4).stars, 0);
  assert.equal(toggleFilter(filters, 'stars', 3).stars, 3);
  assert.deepEqual(toggleFilter(filters, 'genres', 'Crime').genres, []);
});

test('groups by month or year of the newest day, newest first, "Day unknown" last, with films and hours', () => {
  const months = groupFilms(sortFilms(FILMS, 'latest'), 'month', 'latest');
  assert.deepEqual(months.map(group => group.key), ['2026-11', '2026-10', '2024-06', 'unknown']);
  assert.equal(months[0].label, 'November 2026');
  assert.equal(months.at(-1).label, 'Day unknown');
  assert.equal(groupText(months[0]), '1 film · 3 h');
  const years = groupFilms(sortFilms(FILMS, 'latest'), 'year', 'latest');
  assert.deepEqual(years.map(group => [group.label, group.films.length]), [['2026', 2], ['2024', 1], ['Day unknown', 1]]);
  assert.equal(groupText(years[0]), '2 films · 5 h');
  const oldest = groupFilms(sortFilms(FILMS, 'oldest'), 'year', 'oldest');
  assert.deepEqual(oldest.map(group => group.key), ['2024', '2025', '2026', 'unknown']);  // Heat by its first day
  // A Stats month link: Heat's older viewing of March 2025 puts it into that month, once.
  const jumped = groupFilms(sortFilms(FILMS, 'latest'), 'month', 'latest', '2025-03');
  assert.deepEqual(jumped.map(group => [group.key, keys(group.films)]), [['2026-10', ['348']], ['2025-03', ['949']], ['2024-06', ['12']], ['unknown', ['11']]]);
  assert.deepEqual(keys(groupFilms(sortFilms(FILMS, 'oldest'), 'month', 'oldest', '2025-03')[1].films), ['949']);
  const none = groupFilms(FILMS, 'none', 'latest');
  assert.equal(none.length, 1);
  assert.equal(none[0].films.length, 4);
});

test('texts of a row: runtime, the second line, days and the viewing count', () => {
  assert.equal(runtimeText(121), '2h 1m');
  assert.equal(runtimeText(120), '2h');
  assert.equal(runtimeText(45), '45m');
  assert.equal(runtimeText(null), '');
  assert.equal(hoursText(45), '45 min');
  assert.equal(hoursText(0), '');
  assert.equal(subline(film('949')), '1995 · Crime · 2h 50m');
  assert.equal(subline(film('11')), '2001 · Comedy');
  assert.equal(dayText('2026-11-02'), '2 Nov 2026');
  assert.equal(dayText(null), 'Day unknown');
  assert.equal(monthLabel('2026-01'), 'January 2026');
  assert.equal(watchedText(film('949')), 'Watched 3× · last 2 Nov 2026');
  assert.equal(watchedText(film('348')), '1 Oct 2026');
  assert.equal(watchedText(film('11')), 'Day unknown');
});

test('saved view and the month links of the Stats page', () => {
  assert.deepEqual(readPrefs('{"sort":"title","group":"year"}'), {sort: 'title', group: 'year'});
  assert.deepEqual(readPrefs('{"sort":"x","group":"y"}'), {sort: 'latest', group: 'month'});
  assert.deepEqual(readPrefs('not json'), {sort: 'latest', group: 'month'});
  assert.deepEqual(readPrefs(null), {sort: 'latest', group: 'month'});
  assert.equal(monthFromHash('#seen-2026-11'), '2026-11');
  assert.equal(monthFromHash('#other'), null);
});
