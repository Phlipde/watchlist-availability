// The Seen page: search by title and remove a viewing (the list itself is drawn by the server).
import {removeSeen} from './seen.js';

const search = document.getElementById('seen-search');
const none = document.getElementById('seen-none');

function filter() {
  const words = search.value.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll('.seen-month').forEach(month => {
    let inMonth = 0;
    month.querySelectorAll('.seen-film').forEach(film => {
      film.hidden = Boolean(words) && !film.dataset.title.includes(words);
      if (!film.hidden) inMonth += 1;
    });
    month.hidden = inMonth === 0;
    shown += inMonth;
  });
  none.hidden = shown > 0;
}
search?.addEventListener('input', filter);

document.querySelector('.seen-page').addEventListener('click', async event => {
  const button = event.target.closest('[data-seen-remove]');
  if (!button) return;
  button.disabled = true;
  try {
    await removeSeen(button.dataset.seenRemove);
    button.closest('.seen-film').remove();
    filter();
  } catch (error) {
    button.disabled = false;
    button.textContent = error.message;
  }
});
