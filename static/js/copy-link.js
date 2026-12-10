import {t} from './i18n.js';

// "Copy link" buttons: the address (with its secret token) sits in data-copy-url, never in the visible text.
for (const button of document.querySelectorAll('[data-copy-url]')) {
  button.addEventListener('click', async () => {
    const note = button.parentElement.querySelector('.copy-state');
    try {
      await navigator.clipboard.writeText(button.dataset.copyUrl);
      note.textContent = t('Copied');
      setTimeout(() => { note.textContent = ''; }, 2400);
    } catch {
      // Clipboard blocked: show the address in a field, selected, so it can be copied by hand.
      let field = button.parentElement.querySelector('.copy-field');
      if (!field) {
        field = Object.assign(document.createElement('input'), {className: 'form-control form-control-sm copy-field', readOnly: true, value: button.dataset.copyUrl});
        field.setAttribute('aria-label', t('Link to copy'));
        button.after(field);
      }
      field.select();
      note.textContent = t('Copying is blocked here. Copy the selected link yourself.');
    }
  });
}
