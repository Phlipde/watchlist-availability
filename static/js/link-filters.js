// Filters that only links set (the stats page uses them): best way to watch, a person, a film series.
// The old ?runtimeMin= is read into the runtime filter's ?min= (filterbar.js).
// They live in the address, show as chips with a small x and are cleared by "Clear filters". Pure functions.
import {t} from './i18n.js';
import {AVAILABILITY, AVAILABILITY_LABEL} from './statistics.js';

export const emptyLink = () => ({availability: [], person: '', collection: ''});

export const isLinkSet = link => Boolean(link.availability.length || link.person || link.collection);

// ?availability=free,ads&person=Ridley Scott&collection=Alien Collection
export function parseLink(params) {
  return {
    // The old link value availability=exclusive is not one of these and is ignored here.
    availability: (params.get('availability') || '').split(',').filter(kind => AVAILABILITY.includes(kind)),
    person: params.get('person') || '',
    collection: params.get('collection') || '',
  };
}

export function writeLink(link, searchParams) {
  const set = (name, value) => (value ? searchParams.set(name, value) : searchParams.delete(name));
  set('availability', link.availability.join(','));
  set('person', link.person);
  set('collection', link.collection);
}

// [{key, text}] for the chips.
export function linkChips(link) {
  return [
    ...(link.availability.length ? [{key: 'availability', text: t('Best way: {way}', {way: link.availability.length === AVAILABILITY.length ? t('any') : link.availability.map(kind => AVAILABILITY_LABEL[kind]).reduce((a, b) => t('{a} or {b}', {a, b}))})}] : []),
    ...(link.person ? [{key: 'person', text: t('Person: {name}', {name: link.person})}] : []),
    ...(link.collection ? [{key: 'collection', text: t('Series: {name}', {name: link.collection})}] : []),
  ];
}

export function clearLink(link, key) {
  return {...link, [key]: emptyLink()[key]};
}

// `availabilityOf(film)` gives a film's best way to watch (statistics.js bestAvailability).
export function linkMatches(film, link, availabilityOf) {
  if (!link || !isLinkSet(link)) return true;
  if (link.availability.length && !link.availability.includes(availabilityOf(film))) return false;
  if (link.person && ![film.director, ...(film.cast || [])].includes(link.person)) return false;
  return !link.collection || film.collection === link.collection;
}

// Films that are not available anywhere only show when "Also not available" is on.
export const needsUnavailable = link => link.availability.some(kind => kind === 'unavailable' || kind === 'coming_soon');
