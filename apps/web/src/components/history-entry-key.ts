// React Router saves scroll positions under the key it keeps in each history
// entry's state. An entry the browser created (an address typed, a bookmark, an
// external link) has none, and React Router calls them all "default", so a
// page opened by its address got the position of another one. This gives such
// an entry its own key, which going back to it or reloading keeps. Call it
// before the router is created.
export function ensureHistoryEntryKey(): void {
  const state = (window.history.state ?? {}) as Record<string, unknown>;
  if (state.key) {
    return;
  }
  const key = Math.random().toString(36).slice(2, 10);
  window.history.replaceState({ ...state, key }, '');
}
