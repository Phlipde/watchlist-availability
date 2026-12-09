// Keyword type-ahead of the filter bar: suggests keywords on at least 3 films; hidden #keyword-filter holds the value.
import {escapeHtml} from './ui.js';
import {keywordSuggestions} from './filters.js';

export function createKeywordSearch({state}) {
  const $ = id => document.getElementById(id);
  const kwInput = $('keyword-search');
  const kwList = $('keyword-list');
  let kwActive = -1;
  const kwValue = () => {
    const hidden = $('keyword-filter');
    return hidden.dataset.pending || (hidden.value === 'all' ? '' : hidden.value);
  };
  function syncKeyword() {
    if (document.activeElement !== kwInput) kwInput.value = kwValue();
  }
  function kwClose() {
    kwList.hidden = true;
    kwInput.setAttribute('aria-expanded', 'false');
    kwInput.removeAttribute('aria-activedescendant');
    kwActive = -1;
  }
  function kwOpen(typed) {
    const found = keywordSuggestions(state.films, typed);
    kwList.innerHTML = found.map(({word, count}, index) => `<li role="option" id="keyword-option-${index}" data-word="${escapeHtml(word)}"><span>${escapeHtml(word)}</span><span class="option-count">${count}</span></li>`).join('');
    kwActive = -1;
    kwInput.removeAttribute('aria-activedescendant');
    kwList.hidden = !found.length;
    kwInput.setAttribute('aria-expanded', String(found.length > 0));
  }
  function kwSet(word) {
    const hidden = $('keyword-filter');
    delete hidden.dataset.pending;
    hidden.value = word || 'all';
    kwInput.value = word;
    kwClose();
    hidden.dispatchEvent(new Event('input', {bubbles: true}));
  }
  function kwMark(index) {
    const options = [...kwList.children];
    if (!options.length) return;
    kwActive = (index + options.length) % options.length;
    options.forEach((option, at) => option.setAttribute('aria-selected', String(at === kwActive)));
    kwInput.setAttribute('aria-activedescendant', options[kwActive].id);
    options[kwActive].scrollIntoView({block: 'nearest'});
  }
  kwInput.addEventListener('focus', () => kwOpen(kwValue() === kwInput.value ? '' : kwInput.value));
  kwInput.addEventListener('input', () => {
    if (!kwInput.value.trim() && kwValue()) kwSet('');
    kwOpen(kwInput.value);
  });
  kwInput.addEventListener('blur', () => { kwClose(); kwInput.value = kwValue(); });
  kwInput.addEventListener('keydown', event => {
    const open = !kwList.hidden;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!open) kwOpen(kwInput.value === kwValue() ? '' : kwInput.value);
      if (!kwList.hidden) { kwMark(kwActive + (event.key === 'ArrowDown' ? 1 : -1)); event.preventDefault(); event.stopPropagation(); }
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      const option = kwList.children[Math.max(kwActive, 0)];
      if (option) kwSet(option.dataset.word);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();  // closes the suggestions, not the whole panel
      kwClose();
    }
  });
  // mousedown, not click: the field must not lose focus (and close the list) before the choice lands.
  kwList.addEventListener('mousedown', event => {
    event.preventDefault();
    const option = event.target.closest('li');
    if (option) kwSet(option.dataset.word);
  });

  return {sync: syncKeyword};
}
