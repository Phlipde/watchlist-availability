import './register-sw.js';
import './icons.js';
import './profile-switch.js';
import {initPopovers} from './popovers.js';
import {initCountryPicker, switchCountryAway} from './country-picker.js';
import {initCountryHint} from './country-hint.js';
import {t} from './i18n.js';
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

// Back to top: a corner button once the page is a screen and a half down; on phones a tap on the current tab too.
const toTop = () => scrollTo({top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
const topButton = Object.assign(document.createElement('button'), {type: 'button', className: 'to-top', hidden: true});
topButton.innerHTML = '<i class="ti ti-arrow-up" aria-hidden="true"></i>';
topButton.setAttribute('aria-label', t('Back to top'));
topButton.dataset.tip = t('Back to top');
topButton.addEventListener('click', () => {
  toTop();
  // The button hides on the way up: the focus goes to the page's start, not to the body.
  const main = document.querySelector('main');
  if (main) { main.tabIndex = -1; main.focus({preventScroll: true}); }
});
document.body.append(topButton);
const showTop = () => { topButton.hidden = scrollY < innerHeight * 1.5; };
addEventListener('scroll', showTop, {passive: true});
showTop();
document.querySelectorAll('.page-nav a[aria-current="page"]').forEach(link => link.addEventListener('click', event => {
  if (scrollY > 0 && matchMedia('(max-width: 800px)').matches && !event.ctrlKey && !event.metaKey) { event.preventDefault(); toTop(); }
}));
