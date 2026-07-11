// Cloud sync was stripped from this private build. No-op stub so remaining
// call sites (audioManager.js) compile; nothing is ever pushed anywhere.
export const syncService = {
  canSync: () => false,
  startAutoSync: () => {},
  stopAutoSync: () => {},
  requestSyncAll: () => {},
  debouncedPush: () => {},
  syncDictionaryNow: async () => {},
  syncSnippetsNow: async () => {},
};
