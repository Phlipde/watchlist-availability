// When a film that starts now would end. Pure functions (times in epoch seconds, local clock), tested with node.
import {t} from './i18n.js';

export const DEFAULT_TONIGHT_END = '23:30';
const DAY_MINUTES = 24 * 60;

// Minutes since midnight of "now", rounded up to the next 5 minutes (22:41:10 -> 22:45).
const startMinutes = now => {
  const date = new Date(now * 1000);
  return Math.ceil((date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60) / 5) * 5;
};
const clock = minutes => {
  const day = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`;
};

// 148 minutes at 20:02 -> "22:30"; '' without a runtime.
export function endTime(runtime, now) {
  const minutes = Math.round(Number(runtime));
  return minutes > 0 ? clock(startMinutes(now) + minutes) : '';
}

// Does a film that starts now end at or before `cutoff` ("HH:MM")? A cutoff that has passed and lies before noon
// means the next night ("00:30" at 22:00 allows 2.5 h); any other passed cutoff lets nothing through.
export function endsBefore(runtime, now, cutoff = DEFAULT_TONIGHT_END) {
  const minutes = Math.round(Number(runtime));
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(cutoff);
  if (!(minutes > 0) || !match) return false;
  const start = startMinutes(now);
  let limit = Number(match[1]) * 60 + Number(match[2]);
  if (limit < start) {
    if (limit >= 12 * 60 || start < 12 * 60) return false;
    limit += DAY_MINUTES;
  }
  return start + minutes <= limit;
}

// The one runtime format everywhere: 154 -> "2h 34m", 58 -> "58m", 120 -> "2h"; '' without a runtime.
export function runtimeText(minutes) {
  const total = Math.round(Number(minutes));
  if (!Number.isFinite(total) || total <= 0) return '';
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return t('{m}m', {m: rest});
  return rest ? t('{h}h {m}m', {h: hours, m: rest}) : t('{h}h', {h: hours});
}
