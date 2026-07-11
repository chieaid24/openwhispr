// Auth was stripped from this private build. This stub keeps the dictation
// pipeline (audioManager.js) compiling; its cloud branches are unreachable
// because transcription/cleanup modes are forced to "local" in settingsStore.
export const AUTH_URL = "";

export async function withSessionRefresh<T>(fn: () => Promise<T>): Promise<T> {
  return fn();
}
