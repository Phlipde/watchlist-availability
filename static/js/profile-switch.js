// Switching the profile (header menu and /settings/profiles): the server sets the cookie, the service worker
// forgets the old profile's saved pages, then the page loads again. Imported by header.js, app.js and profiles.js.
import {clearPages} from './register-sw.js';

export async function switchProfile(id) {
  const response = await fetch('/api/profiles/active', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id}),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'The profile could not be switched.');
  await clearPages();
  // The next page says "Switched to ... · Back to ..." and starts no scan of its own (a mistaken tap stays cheap).
  const name = document.querySelector('.profile-button .profile-name')?.textContent || '';
  sessionStorage.setItem(SWITCH_NOTE, JSON.stringify({id: Number(document.body.dataset.profile), name}));
  // ?profile= beats the cookie: drop it, or the page would open the old profile again; ?scan= is the old
  // profile's job.
  const url = new URL(location.href);
  if (!url.searchParams.has('profile') && !url.searchParams.has('scan')) { location.reload(); return; }
  url.searchParams.delete('profile');
  url.searchParams.delete('scan');
  location.replace(url);
}

// The profile this page was switched away from, read once: whichever page loads next uses the note up.
const SWITCH_NOTE = 'profileSwitchedFrom';  // not per profile: it spans the switch
export const switchedFrom = (() => {
  const note = sessionStorage.getItem(SWITCH_NOTE);
  sessionStorage.removeItem(SWITCH_NOTE);
  try { return note ? JSON.parse(note) : null; } catch { return null; }
})();

document.addEventListener('click', async event => {
  const button = event.target.closest?.('[data-profile-id]');
  if (!button) return;
  button.disabled = true;
  try {
    await switchProfile(Number(button.dataset.profileId));
  } catch (error) {
    button.disabled = false;
    const menu = button.closest('.profile-menu');
    menu?.querySelector('.profile-error')?.remove();
    menu?.insertAdjacentHTML('beforeend', '<p class="hint error profile-error" role="alert"></p>');
    if (menu) menu.lastElementChild.textContent = error.message;
  }
});
