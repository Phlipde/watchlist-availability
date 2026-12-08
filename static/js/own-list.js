// The watchlist kept in the app, next to Letterboxd: put a TMDB film on it or take one off.
export async function send(url, options, failure) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error(`${failure} (offline?)`);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || failure);
  return data;
}

// {film, shown}: shown is false when there is no scan yet to put the film into.
export const addToWatchlist = tmdbId => send('/api/watchlist', {
  method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({tmdb_id: Number(tmdbId)}),
}, 'The film could not be added.');

export const removeFromWatchlist = tmdbId => send(`/api/watchlist/${Number(tmdbId)}`, {method: 'DELETE'}, 'The film could not be removed.');

export async function loadOwnList() {
  const items = await send('/api/watchlist', {}, 'The watchlist could not be loaded.').catch(() => []);
  return new Set(items.map(item => item.tmdb_id));
}
