import {locale, t} from './i18n.js';

// A number for HTML: only a finite number is written, anything else becomes the fallback.
// Year, runtime and rating come from TMDB as numbers, but a restored backup could hold any text.
export function numberText(value, fallback = '') {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : fallback;
}

// A point in time without seconds, e.g. "15 Nov 2026, 23:10".
export function dateTime(seconds) {
  return new Date(seconds * 1000).toLocaleString(locale(), {dateStyle: 'medium', timeStyle: 'short'});
}

// A day without the year, e.g. "29 Nov" (short_date in web/common.py says the same).
export function shortDate(seconds) {
  return new Date(seconds * 1000).toLocaleDateString(locale(), {day: 'numeric', month: 'short'});
}

// How long ago a point in time was, e.g. "12 min ago", "3 h ago" or "4 days ago" (same words as agoText in
// web/routes.py, so the header reads alike on every page).
export function ago(seconds) {
  const minutes = Math.floor((Date.now() / 1000 - seconds) / 60);
  const hours = Math.floor(minutes / 60);
  if (minutes < 1) return t('just now');
  if (minutes < 60) return t('{n} min ago', {n: minutes});
  return hours < 48 ? t('{n} h ago', {n: hours}) : t('{n} days ago', {n: Math.floor(hours / 24)});
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  }[char]));
}

// Up to two letters for a service without a logo: "Arte" -> "A", "YouTube Free" -> "YF".
export const initials = name => String(name || '').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean)
  .slice(0, 2).map(word => word[0]).join('').toUpperCase() || '?';
