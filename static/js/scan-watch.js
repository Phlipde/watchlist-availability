// Pages without the film list: the header's quiet progress text follows a running scan until it ends
// (the film pages draw it from scan-flow.js). One poll per job, however many callers wait for it.
import {t} from './i18n.js';

const watching = new Map();

// Resolves with the finished job ({status: 'gone'} when the server no longer knows it).
export function followScan(jobId) {
  if (!watching.has(jobId)) watching.set(jobId, new Promise(resolve => {
    const box = document.getElementById('sync-toggle');
    const label = document.getElementById('sync-label');
    box.dataset.state = 'running';
    const show = text => { if (label.textContent !== text) label.textContent = text; };  // a live region: only changes
    show(t('Scanning…'));
    const poll = async () => {
      let job;
      try {
        // A high `from`: the films found so far are not needed here.
        const response = await fetch(`/api/scan/${encodeURIComponent(jobId)}?from=1000000`);
        job = response.ok ? await response.json() : {status: 'gone'};
      } catch {
        setTimeout(poll, 3000);  // the app is away for a moment: keep asking
        return;
      }
      if (job.status === 'running') {
        show(job.total ? t('Scanning {done}/{total}', {done: job.completed, total: job.total}) : t('Scanning…'));
        setTimeout(poll, 1500);
        return;
      }
      box.dataset.state = 'idle';
      show('');
      resolve(job);
    };
    poll();
  }));
  return watching.get(jobId);
}
