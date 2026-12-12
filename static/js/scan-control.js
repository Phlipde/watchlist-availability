// Settings -> Data: start a scan (by Letterboxd name or from a CSV), cancel it, and the greying choice.
// The header's progress text follows the scan; when it ends the page reloads, so the failure line, the
// last scan and the table come fresh from the server.
import {local} from './profile-storage.js';
import {followScan} from './scan-watch.js';
import {t} from './i18n.js';

const now = document.getElementById('scan-now');
const cancel = document.getElementById('scan-cancel');
const csv = document.getElementById('scan-csv');
const message = document.getElementById('scan-message');
let job = document.getElementById('sync-toggle').dataset.job || null;

function follow(id) {
  job = id;
  now.hidden = true;
  cancel.hidden = false;
  cancel.disabled = false;
  // Ended: reload for the server's view; a job the server no longer knows would only reload again.
  followScan(id).then(end => {
    if (end.status !== 'gone') { location.reload(); return; }
    now.hidden = false;
    cancel.hidden = true;
  });
}

async function start(file) {
  now.disabled = true;
  const body = new FormData();
  body.append('country', document.getElementById('country-select').value);
  if (file) body.append('watchlist', file);
  let data = {};
  try {
    const response = await fetch('/api/scan', {method: 'POST', body});
    data = await response.json();
  } catch { /* said below */ }
  now.disabled = false;
  csv.value = '';
  if (data.job_id) { message.textContent = ''; follow(data.job_id); return; }
  message.textContent = data.error || t('Could not reach the app. Check that it is running, then try again.');
}

now.addEventListener('click', () => start());
csv.addEventListener('change', () => { if (csv.files[0]) start(csv.files[0]); });
cancel.addEventListener('click', async () => {
  if (!job) return;
  cancel.disabled = true;
  try {
    const response = await fetch(`/api/scan/${encodeURIComponent(job)}/cancel`, {method: 'POST'});
    if (!response.ok) throw new Error();
  } catch {
    cancel.disabled = false;
    message.textContent = t('The scan could not be cancelled. It may have just finished; reload the page.');
  }
});
if (job) follow(job);

const grey = document.getElementById('grey-unavailable');
grey.checked = local.getItem('greyUnavailableDuringRescan') === 'true';
grey.addEventListener('change', () => local.setItem('greyUnavailableDuringRescan', String(grey.checked)));
