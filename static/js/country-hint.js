// The location hint under the header: Cloudflare says the visitor is in another country than the chosen one.
// "Switch" makes that country the app's country; "Keep" hides the hint for that country on this device.
import {lang} from './i18n.js';
import {local} from './profile-storage.js';

export function initCountryHint(onSwitch) {
  const hint = document.getElementById('country-hint');
  if (!hint) return;
  const code = hint.dataset.code;
  const key = `countryHintKept:${code}`;
  if (local.getItem(key)) return;
  try { hint.querySelector('[data-country-name]').textContent = new Intl.DisplayNames([lang()], {type: 'region'}).of(code) || code; } catch { /* the code stays */ }
  hint.hidden = false;
  hint.querySelector('[data-country-keep]').addEventListener('click', () => { local.setItem(key, '1'); hint.hidden = true; });
  hint.querySelector('[data-country-switch]').addEventListener('click', event => {
    event.currentTarget.disabled = true;
    hint.hidden = true;
    onSwitch(code);
  });
}
