import {t} from './i18n.js';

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
// Phones: floating buttons with a label (Filters, Help me decide) fold to their icon once the page is scrolled
// (CSS acts under 800px only). 120px is always below the back-to-top line, so back-to-top only ever sits
// beside a folded, 44px button.
const showTop = () => {
  topButton.hidden = scrollY < innerHeight * 1.5;
  document.body.classList.toggle('fab-compact', scrollY > 120);
};
addEventListener('scroll', showTop, {passive: true});
showTop();
document.querySelectorAll('.page-nav a[aria-current="page"]').forEach(link => link.addEventListener('click', event => {
  if (scrollY > 0 && matchMedia('(max-width: 800px)').matches && !event.ctrlKey && !event.metaKey) { event.preventDefault(); toTop(); }
}));
