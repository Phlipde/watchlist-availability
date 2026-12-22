// Translations in the browser: English text is the key (docs/PLAN-sprachen.md, "Umsetzung").
// The page embeds the active language's catalog as <script type="application/json" id="i18n">
// and names the language in <html lang>; watchlist_app/i18n.py does the same on the server.
// Read lazily, so the pure modules that import this still run under node --test.

export const PLURAL_PREFIX = 'plural:';
// Dates and numbers per language; English keeps 'en-GB' (day month year) as before.
const LOCALES = {en: 'en-GB', de: 'de-DE', pl: 'pl-PL'};

let active = null;  // {lang, entries}

function current() {
  if (active) return active;
  const doc = globalThis.document;
  let entries = {};
  try { entries = JSON.parse(doc?.getElementById('i18n')?.textContent || '{}') || {}; } catch { entries = {}; }
  active = {lang: doc?.documentElement?.lang || 'en', entries};
  return active;
}

// For tests: use this language and catalog instead of the page's.
export function setCatalog(lang, entries = {}) {
  active = {lang, entries};
}

// The page language as a code: 'en', 'de' or 'pl' (for Intl.DisplayNames, localeCompare, ...).
export function lang() {
  return current().lang;
}

// The locale for dates and numbers: 'en-GB', 'de-DE' or 'pl-PL'.
export function locale() {
  return LOCALES[lang()] || lang();
}

// Amounts in the page language: '15,00 €' in German, '€15.00' in English. `symbol` is the page's currency sign.
export function formatAmount(value, symbol = '', digits = 2) {
  const options = {minimumFractionDigits: digits, maximumFractionDigits: digits};
  // shortcut: the euro is the only currency the app knows (costs.currency); another sign would go in front as is.
  if (symbol === '€') return value.toLocaleString(locale(), {...options, style: 'currency', currency: 'EUR'});
  return `${symbol ? `${symbol} ` : ''}${value.toLocaleString(locale(), options)}`;
}

// Every "39 %" or "+5 %" in a text written the way the page language writes percents ('39%' in English).
export function formatPercents(text) {
  return String(text).replace(/([+-]?\d+) ?%/g, (_, n) => new Intl.NumberFormat(locale(), {style: 'percent', signDisplay: /^[+-]/.test(n) ? 'exceptZero' : 'auto'}).format(Number(n) / 100));
}

// Put values into {name} placeholders; unknown names stay as they are.
export function fill(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole));
}

// t('Clear filters') or t('Hello {name}', {name}); the English text when the catalog has no entry.
export function t(text, vars) {
  const found = current().entries[text];
  return fill(typeof found === 'string' && found ? found : text, vars);
}

// plural(n, {one: '{n} film', other: '{n} films'}): the form for n in the page language, {n} filled.
// The catalog key is 'plural:' + the English other form; its value holds the language's forms
// ({one, few, many, other} in Polish). Extra values go in the third argument.
export function plural(n, forms, vars) {
  const {lang: code, entries} = current();
  const found = entries[PLURAL_PREFIX + forms.other];
  const chosen = found && typeof found === 'object' ? found : forms;
  let category = 'other';
  try { category = new Intl.PluralRules(code).select(n); } catch { /* 'other' */ }
  return fill(chosen[category] || chosen.other || forms.other, {n, ...vars});
}

// A TMDB genre name for display; filters keep the English name as value (translations/<lang>/genres.json).
export function genreLabel(name) {
  return t(name);
}
