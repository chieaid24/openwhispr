const { contextBridge, ipcRenderer } = require("electron");

const registerListener = (channel, handlerFactory) => (callback) => {
  if (typeof callback !== "function") return () => {};
  const listener = handlerFactory
    ? handlerFactory(callback)
    : (event, ...args) => callback(event, ...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("electronAPI", {
  pasteText: (text, options) => ipcRenderer.invoke("paste-text", text, options),
  hideWindow: () => ipcRenderer.invoke("hide-window"),
  showDictationPanel: () => ipcRenderer.invoke("show-dictation-panel"),
  onToggleDictation: registerListener("toggle-dictation", (callback) => () => callback()),
  onStartDictation: registerListener("start-dictation", (callback) => () => callback()),
  onStopDictation: registerListener("stop-dictation", (callback) => () => callback()),
  onCancelDictation: registerListener("cancel-dictation", (callback) => () => callback()),

  saveTranscription: (text, rawText, options) =>
    ipcRenderer.invoke("db-save-transcription", text, rawText, options),
  getTranscriptions: (limit, options) =>
    ipcRenderer.invoke("db-get-transcriptions", limit, options),
  clearTranscriptions: () => ipcRenderer.invoke("db-clear-transcriptions"),
  deleteTranscription: (id) => ipcRenderer.invoke("db-delete-transcription", id),
  onTranscriptionAdded: registerListener(
    "transcription-added",
    (callback) => (_event, value) => callback(value)
  ),
  onTranscriptionDeleted: registerListener(
    "transcription-deleted",
    (callback) => (_event, value) => callback(value)
  ),
  onTranscriptionsCleared: registerListener(
    "transcriptions-cleared",
    (callback) => (_event, value) => callback(value)
  ),
  onTranscriptionUpdated: registerListener(
    "transcription-updated",
    (callback) => (_event, value) => callback(value)
  ),

  saveTranscriptionAudio: (id, audioBuffer, metadata) =>
    ipcRenderer.invoke("save-transcription-audio", id, audioBuffer, metadata),
  showAudioInFolder: (id) => ipcRenderer.invoke("show-audio-in-folder", id),
  getAudioStorageUsage: () => ipcRenderer.invoke("get-audio-storage-usage"),
  deleteAllAudio: () => ipcRenderer.invoke("delete-all-audio"),
  retryTranscription: (id, settings) => ipcRenderer.invoke("retry-transcription", id, settings),

  getDictionary: () => ipcRenderer.invoke("db-get-dictionary"),
  setDictionary: (words) => ipcRenderer.invoke("db-set-dictionary", words),
  exportDictionary: (words) => ipcRenderer.invoke("export-dictionary", words),
  onDictionaryUpdated: registerListener(
    "dictionary-updated",
    (callback) => (_event, words) => callback(words)
  ),
  getSnippets: () => ipcRenderer.invoke("db-get-snippets"),
  setSnippets: (snippets) => ipcRenderer.invoke("db-set-snippets", snippets),
  onSnippetsUpdated: registerListener(
    "snippets-updated",
    (callback) => (_event, snippets) => callback(snippets)
  ),
  setAutoLearnEnabled: (enabled) => ipcRenderer.send("auto-learn-changed", enabled),
  onCorrectionsLearned: registerListener(
    "corrections-learned",
    (callback) => (_event, words) => callback(words)
  ),
  undoLearnedCorrections: (words) => ipcRenderer.invoke("undo-learned-corrections", words),

  checkAccessibilityPermission: (silent) =>
    ipcRenderer.invoke("check-accessibility-permission", silent),
  readClipboard: () => ipcRenderer.invoke("read-clipboard"),
  checkPasteTools: () => ipcRenderer.invoke("check-paste-tools"),

  transcribeLocalWhisper: (audioBlob, options) =>
    ipcRenderer.invoke("transcribe-local-whisper", audioBlob, options),
  checkWhisperInstallation: () => ipcRenderer.invoke("check-whisper-installation"),
  downloadWhisperModel: (modelName) => ipcRenderer.invoke("download-whisper-model", modelName),
  onWhisperDownloadProgress: registerListener("whisper-download-progress"),
  listWhisperModels: () => ipcRenderer.invoke("list-whisper-models"),
  deleteWhisperModel: (modelName) => ipcRenderer.invoke("delete-whisper-model", modelName),
  deleteAllWhisperModels: () => ipcRenderer.invoke("delete-all-whisper-models"),
  cancelWhisperDownload: () => ipcRenderer.invoke("cancel-whisper-download"),

  listGpus: () => ipcRenderer.invoke("list-gpus"),
  setGpuDeviceIndex: (purpose, uuid) =>
    ipcRenderer.invoke("set-gpu-device-index", purpose, uuid),
  getGpuDeviceIndex: (purpose) => ipcRenderer.invoke("get-gpu-device-index", purpose),
  getCudaWhisperStatus: () => ipcRenderer.invoke("get-cuda-whisper-status"),
  downloadCudaWhisperBinary: () => ipcRenderer.invoke("download-cuda-whisper-binary"),
  cancelCudaWhisperDownload: () => ipcRenderer.invoke("cancel-cuda-whisper-download"),
  deleteCudaWhisperBinary: () => ipcRenderer.invoke("delete-cuda-whisper-binary"),
  onCudaDownloadProgress: registerListener(
    "cuda-download-progress",
    (callback) => (_event, data) => callback(data)
  ),

  windowMinimize: () => ipcRenderer.invoke("window-minimize"),
  windowMaximize: () => ipcRenderer.invoke("window-maximize"),
  windowClose: () => ipcRenderer.invoke("window-close"),
  windowIsMaximized: () => ipcRenderer.invoke("window-is-maximized"),
  getPlatform: () => process.platform,
  cleanupApp: () => ipcRenderer.invoke("cleanup-app"),
  updateHotkey: (hotkey) => ipcRenderer.invoke("update-hotkey", hotkey),
  setHotkeyListeningMode: (enabled) =>
    ipcRenderer.invoke("set-hotkey-listening-mode", enabled),
  getHotkeyModeInfo: () => ipcRenderer.invoke("get-hotkey-mode-info"),
  startWindowDrag: () => ipcRenderer.invoke("start-window-drag"),
  stopWindowDrag: () => ipcRenderer.invoke("stop-window-drag"),
  setMainWindowInteractivity: (interactive) =>
    ipcRenderer.invoke("set-main-window-interactivity", interactive),
  resizeMainWindow: (sizeKey) => ipcRenderer.invoke("resize-main-window", sizeKey),

  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  onNoAudioDetected: registerListener("no-audio-detected"),
  onCancelHotkeyPressed: registerListener("cancel-hotkey-pressed", (callback) => () => callback()),
  registerCancelHotkey: (key) => ipcRenderer.invoke("register-cancel-hotkey", key),
  unregisterCancelHotkey: () => ipcRenderer.invoke("unregister-cancel-hotkey"),
  setTranscriptClipboard: (text) => ipcRenderer.invoke("set-transcript-clipboard", text),
  updateTranscriptClipboardHotkey: (hotkeys) =>
    ipcRenderer.invoke("update-transcript-clipboard-hotkey", hotkeys),

  getUiLanguage: () => ipcRenderer.invoke("get-ui-language"),
  setUiLanguage: (language) => ipcRenderer.invoke("set-ui-language", language),
  getDictationKey: () => ipcRenderer.invoke("get-dictation-key"),
  getActiveDictationKey: () => ipcRenderer.invoke("get-active-dictation-key"),
  getEffectiveDefaultHotkey: () => ipcRenderer.invoke("get-effective-default-hotkey"),
  saveDictationKey: (key) => ipcRenderer.invoke("save-dictation-key", key),
  getActivationMode: () => ipcRenderer.invoke("get-activation-mode"),
  syncStartupPreferences: (prefs) => ipcRenderer.invoke("sync-startup-preferences", prefs),

  getLogLevel: () => ipcRenderer.invoke("get-log-level"),
  log: (entry) => ipcRenderer.invoke("app-log", entry),
  getDebugState: () => ipcRenderer.invoke("get-debug-state"),
  setDebugLogging: (enabled) => ipcRenderer.invoke("set-debug-logging", enabled),
  openLogsFolder: () => ipcRenderer.invoke("open-logs-folder"),

  requestMicrophoneAccess: () => ipcRenderer.invoke("request-microphone-access"),
  checkMicrophoneAccess: () => ipcRenderer.invoke("check-microphone-access"),
  openMicrophoneSettings: () => ipcRenderer.invoke("open-microphone-settings"),
  openSoundInputSettings: () => ipcRenderer.invoke("open-sound-input-settings"),
  openAccessibilitySettings: () => ipcRenderer.invoke("open-accessibility-settings"),
  openWhisperModelsFolder: () => ipcRenderer.invoke("open-whisper-models-folder"),

  onGlobeKeyPressed: registerListener("globe-key-pressed", (callback) => () => callback()),
  onGlobeKeyReleased: registerListener("globe-key-released", (callback) => () => callback()),
  onHotkeyFallbackUsed: registerListener(
    "hotkey-fallback-used",
    (callback) => (_event, data) => callback(data)
  ),
  onHotkeyRegistrationFailed: registerListener(
    "hotkey-registration-failed",
    (callback) => (_event, data) => callback(data)
  ),
  onSettingUpdated: registerListener(
    "setting-updated",
    (callback) => (_event, data) => callback(data)
  ),
  onDictationKeyActive: registerListener(
    "dictation-key-active",
    (callback) => (_event, key) => callback(key)
  ),
  onShowSettings: registerListener("show-settings", (callback) => () => callback()),
  notifyActivationModeChanged: (mode) => ipcRenderer.send("activation-mode-changed", mode),
  notifyHotkeyChanged: (hotkey) => ipcRenderer.send("hotkey-changed", hotkey),
  notifyFloatingIconAutoHideChanged: (enabled) =>
    ipcRenderer.send("floating-icon-auto-hide-changed", enabled),
  onFloatingIconAutoHideChanged: registerListener(
    "floating-icon-auto-hide-changed",
    (callback) => (_event, enabled) => callback(enabled)
  ),
  notifyPanelStartPositionChanged: (position) =>
    ipcRenderer.send("panel-start-position-changed", position),
  notifyStartMinimizedChanged: (enabled) => ipcRenderer.send("start-minimized-changed", enabled),
  getAutoStartEnabled: () => ipcRenderer.invoke("get-auto-start-enabled"),
  setAutoStartEnabled: (enabled) => ipcRenderer.invoke("set-auto-start-enabled", enabled),
  setWhisperVadConfig: (config) => ipcRenderer.invoke("whisper-vad-set-config", config),
});
