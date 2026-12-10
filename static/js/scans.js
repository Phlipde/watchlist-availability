import {escapeHtml} from './ui.js';
import {t} from './i18n.js';
import {serviceGroup} from './catalog.js';

export function updateScanFeedback(job) {
  const phase = document.getElementById('scan-phase');
  const scanStats = document.getElementById('scan-live-stats');
  if (phase) phase.textContent = job.phase || t('Scanning');
  if (scanStats) {
    scanStats.textContent = t('{checked} checked · {available} available · {unavailable} unavailable · {failed} failed', {checked: job.completed || 0, available: job.stats?.total ?? (job.results || []).length, unavailable: (job.unavailable || []).length, failed: (job.failed || []).length});
  }
  const failurePanel = document.getElementById('scan-failures');
  const failureList = document.getElementById('failed-list');
  if (failurePanel && failureList) {
    const failures = job.failed || [];
    failurePanel.hidden = failures.length === 0;
    document.getElementById('failed-count').textContent = failures.length;
    failureList.innerHTML = failures.map(failure => `<li>${escapeHtml(failure.title)} (${escapeHtml(failure.year || t('unknown year'))}): ${escapeHtml(failure.message || t('Lookup failed'))}</li>`).join('');
  }
}

// The toast after a scan: how many films this scan found new on your services (plans and channels count as the service).
export function scanResultText(job, subscriptions) {
  const own = new Set([...subscriptions].map(serviceGroup));
  const since = job.started_at ?? Infinity;
  const films = new Set((job.changes || [])
    .filter(change => change.change === 'added' && change.created >= since && own.has(serviceGroup(change.provider)))
    .map(change => change.film_key));
  return films.size ? t('Scan complete: {n} new on your services.', {n: films.size}) : t('Watchlist scan complete.');
}
