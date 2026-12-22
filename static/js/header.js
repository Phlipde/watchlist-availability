import './register-sw.js';
import './icons.js';
import './to-top.js';
import './profile-switch.js';
import {initPopovers} from './popovers.js';
import {initCountryPicker, switchCountryAway} from './country-picker.js';
import {initCountryHint} from './country-hint.js';
import {followScan} from './scan-watch.js';
// A scan runs (the server said so): the header shows its progress until it ends.
const runningJob = document.getElementById('sync-toggle')?.dataset.job;
if (runningJob) followScan(runningJob);
// Pages without the film list (header and the settings page): a new country is saved, its scan starts
// and the watchlist opens to follow it.
initPopovers(document);
// Loaded on its own, so the page's own script does not wait for the search's modules.
const loadSearch = () => import('./search.js').then(({initSearch}) => initSearch());
// Offline without a saved copy the module cannot load: try again once the network is back.
loadSearch().catch(() => addEventListener('online', () => loadSearch().catch(() => {}), {once: true}));
initCountryHint(code => switchCountryAway(code).catch(() => { location.href = '/settings'; }));  // Settings has the picker
document.querySelectorAll('[data-country-picker]').forEach(root => initCountryPicker(root, {
  onPick: async code => {
    try {
      await switchCountryAway(code);
      return true;
    } catch (error) {
      const message = document.getElementById('settings-message');
      if (message) { message.textContent = error.message; message.classList.add('text-danger'); }
      return false;
    }
  },
}));
