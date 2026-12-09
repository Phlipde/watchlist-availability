// The one way a rating is written: "★ 4.2 LB" (Letterboxd) or "★ 7.1 TMDB". Pure, tested with node.
import {escapeHtml} from './ui.js';

const SOURCES = [['letterboxd_rating', 'Letterboxd', 'LB'], ['rating', 'TMDB', 'TMDB']];

// The ratings a film has, Letterboxd first (TMDB gives unreleased films 0.0: not a rating).
export const ratingsOf = film => SOURCES
  .map(([field, name, short]) => ({name, short, value: Number(film[field]) > 0 ? Number(film[field]).toFixed(1) : ''}))
  .filter(part => part.value);

export const ratingText = part => (part ? `★ ${part.value} ${part.short}` : '');

// tag "button" with a `label` is the tappable form (the drawer's TMDB rating shows its vote count on tap).
export function ratingHtml(part, {tag = 'span', tip = `${part.name} rating`, label = ''} = {}) {
  const attrs = ` data-tip="${escapeHtml(tip)}"${tag === 'button' ? ' type="button"' : ''}${label ? ` aria-label="${escapeHtml(label)}"` : ''}`;
  const text = label ? ratingText(part) : `<span aria-hidden="true">${ratingText(part)}</span><span class="visually-hidden">${part.name} rating ${part.value}</span>`;
  return `<${tag} class="rating"${attrs}>${text}</${tag}>`;
}
