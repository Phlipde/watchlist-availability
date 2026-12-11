import {t} from './i18n.js';
// What a failed scan says in plain words: who is not answering and what the user can do (`short` is the
// phone's one line). Pure, tested with node.
export function scanProblem(message) {
  const text = String(message || '').toLowerCase();
  if (/tmdb[^.]*(401|key|api)/.test(text) || /key[^.]*tmdb/.test(text) || text.includes('tmdb_api_key')) {
    return {short: t('TMDB rejects the API key'), text: t('TMDB does not accept the API key.'), action: t('Check the key in Settings.'), link: '/settings#tmdb'};
  }
  if (text.includes('watchlist*.csv') || text.includes('add your letterboxd username')) {
    return {short: t('No watchlist to read'), text: t('No Letterboxd name is set and no watchlist export was found.'), action: t('Add your Letterboxd name in Settings.'), link: '/settings#letterboxd-username'};
  }
  if (text.includes('letterboxd') || text.includes('watchlist') || text.includes('private')) {
    return {short: t("Couldn't reach Letterboxd"), text: t('Letterboxd is not responding, or the watchlist is not public.'), action: t('Try again in a few minutes.'), link: null};
  }
  if (text.includes('tmdb') || /request failed|timed out|timeout|connection/.test(text)) {
    return {short: t("Couldn't reach TMDB"), text: t('TMDB is not responding.'), action: t('Try again in a few minutes.'), link: null};
  }
  return {short: t('The scan failed'), text: t('The scan failed.'), action: t('The reason is on the data page.'), link: '/settings/data'};
}
