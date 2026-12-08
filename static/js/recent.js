// Newest-first lists of recent things (films opened, searches clicked): no duplicates, capped.
export function pushRecent(list, item, cap, same = (a, b) => a === b) {
  return [item, ...list.filter(other => !same(other, item))].slice(0, cap);
}
