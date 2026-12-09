// The settings tabs are one row that scrolls sideways on a phone: show the current tab and fade the cut edges.
const nav = document.querySelector('.settings-nav');
if (nav) {
  const update = () => {
    nav.classList.toggle('fade-start', nav.scrollLeft > 4);
    nav.classList.toggle('fade-end', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4);
  };
  const current = nav.querySelector('[aria-current]');
  if (current) nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
  nav.addEventListener('scroll', update, {passive: true});
  addEventListener('resize', update);
  update();
}
