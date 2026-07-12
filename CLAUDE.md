# OpenWhispr (Private Copy) Technical Reference for AI Assistants

This document describes the architecture of this stripped-down private copy of OpenWhispr.

## Project Overview

A local-only desktop dictation app: press a hotkey, speak, and the transcript is pasted into the focused application. All speech-to-text and optional LLM cleanup run on-device. There is no cloud, no account, and no telemetry backend.

## Private Copy Configuration

This repository (chieaid24/openwhispr) is a standalone private copy of upstream OpenWhispr/openwhispr (MIT licensed; LICENSE and copyright notice retained). The local `upstream` git remote points at the original repo. Build/CI divergence from upstream:

- **Unsigned builds**: macOS `identity` is null and `notarize` is false in `electron-builder.json`; Windows `azureSignOptions` removed. To install a macOS build, right-click > Open once, or run `xattr -cr /Applications/OpenWhispr.app`. Windows SmartScreen shows an unknown-publisher warning once.
- **Auto-update removed entirely** (2026-07): `src/updater.js`, `electron-updater`, update UI/notifications all deleted. Install new versions manually from this repo's Releases page.
- **CI**: only `release.yml` triggers automatically, on `v*.*.*` tag push. `tests.yml`, `lockfile-lint.yml`, and helper-binary build workflows are `workflow_dispatch` only.
- **Releasing**: bump the package and lockfile version, tag `v<version>`, and push the tag. Preflight checks gate platform builds, one publish job uploads the artifact set and checksums to a draft release, and a maintainer publishes that draft.
- **Helper binaries come from upstream**: download scripts fetch prebuilt binaries (whisper.cpp, llama-server, sherpa-onnx, key listeners, fast-paste, text-monitor, nircmd) from upstream's public releases.
- **Dependabot disabled**.

## Feature Scope (post-strip)

The 2026-07 refactor (`strip-to-dictation`) removed everything not needed for local dictation. If you find dead code referencing a feature below, deleting it is correct.

**Kept**: dictation overlay + control panel, general/hotkeys/speech-to-text/LLM/privacy/system settings, local STT via whisper.cpp and NVIDIA Parakeet (sherpa-onnx), local llama.cpp transcript cleanup, custom dictionary + snippets, transcription history (SQLite), upload-audio transcription (local), transcription preview overlay, GPU acceleration (CUDA whisper, Vulkan llama), i18n (10 languages), tray, media pause on dictation. (Updater and support links removed in the offline-only pass.)

**Offline guarantee** (2026-07 `offline-only` pass): after models/binaries are downloaded, the app makes no network connections. Removed: auto-updater (electron-updater), support links/menu "Learn More", usage-analytics toggle (sender was already gone), meeting/calendar/update notification prefs. Remaining outbound code is strictly user-initiated downloads: whisper/Parakeet/GGUF/VAD models (HuggingFace, GitHub releases) and optional CUDA-whisper / Vulkan-llama binaries (GitHub API).

**Default hotkey**: RightAlt on Windows/Linux, RightCommand on macOS (key right of the spacebar); Wayland Linux falls back to F8 (compositor keybinding APIs cannot bind a bare modifier). Defined in `src/helpers/hotkeyManager.js` (DEFAULT_HOTKEY, getEffectiveDefaultHotkey) and `src/utils/hotkeys.ts` (getDefaultHotkey).

**Stripped**: all cloud STT and LLM providers (OpenAI/Anthropic/Gemini/Groq/xAI/Mistral/Corti/Tinfoil/Azure/Bedrock/Vertex/OpenRouter/LAN/self-hosted), OpenWhispr cloud + auth/accounts/workspaces/billing/referrals, cloud sync, notes (tiptap editor, folders, Qdrant vector search, ONNX embeddings, markdown mirror), chat agent + agent tools + voice-agent hotkey, meetings (detection, system-audio capture, AEC, diarization/speaker ID, Google Calendar), onboarding wizard, OAuth deep links/protocol handler, CLI bridge, post-migration flow, realtime streaming STT.

Notes for maintainers of the strip:

- `src/stores/settingsStore.ts` force-sets `transcriptionMode: "local"`, `cleanupMode: "local"`, `useLocalWhisper: true` so stale localStorage can't re-enable cloud paths.
- `src/helpers/audioManager.js` still contains dead cloud branches; the modules they imported are stubbed (`src/lib/auth.ts`, `src/helpers/transcriptionAuth.js`, `src/helpers/selfHostedTranscription.js`, `src/services/SyncService.js`). Removing those branches is a pass-2 cleanup.
- `preload.js` still exposes some APIs whose main-process handlers were removed; no renderer code calls them.
- Unused i18n keys for removed features remain in `src/locales/*` (harmless).

## Architecture

### Core Technologies

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite
- **Desktop**: Electron 41, context isolation
- **Database**: better-sqlite3 (transcription history, dictionary, snippets)
- **STT**: whisper.cpp + NVIDIA Parakeet (sherpa-onnx), both local
- **Cleanup LLM**: llama.cpp (`llama-server`, OpenAI-compatible local endpoint), GGUF models
- **Audio**: FFmpeg via ffmpeg-static
- **Node.js**: 24 (pinned in `.nvmrc`; never regenerate `package-lock.json` with another major)

### Windows

- Main window: dictation overlay (draggable, always on top)
- Control panel: history / upload / dictionary+snippets views + settings modal (general, hotkeys, speechToText, llms, privacyData, system)
- Transcription preview overlay (optional live preview while dictating)

### Key Main-Process Modules (src/helpers/)

- `ipcHandlers.js` - all IPC registration
- `windowManager.js`, `windowConfig.js`, `tray.js`, `menuManager.js`
- `hotkeyManager.js` - dictation hotkey slot; GNOME/Hyprland/KDE Wayland integrations (`gnomeShortcut.js`, `hyprlandShortcut.js`, `kdeShortcut.js`)
- `globeKeyManager.js` (macOS Fn/Globe), `windowsKeyManager.js`, `linuxKeyManager.js` (push-to-talk via native key listeners)
- `whisper.js`, `whisperServer.js`, `whisperCudaManager.js`, `whisperVadConfig.js` - whisper.cpp engine + VAD
- `parakeet.js`, `parakeetServer.js`, `parakeetWsServer.js` - Parakeet engine
- `modelManagerBridge.js`, `llamaServer.js`, `llamaVulkanManager.js`, `llamaCppInstaller.js` - local LLM lifecycle
- `database.js` - SQLite (transcriptions, dictionary, snippets)
- `audioStorage.js` - retained dictation audio for retry
- `clipboard.js` - cross-platform paste (AppleScript / SendKeys+nircmd / XTest+xdotool/wtype/ydotool)
- `textEditMonitor.js` + `smartSpacing.js` - target-field awareness and spacing on paste
- `environment.js`, `secretCrypto.js` - settings persistence (`.env` + safeStorage secrets)
- `mediaPlayer.js` - pause/resume media during dictation
- `sidecarRegistry.js`, `sidecarReaper.js`, `sidecarPidFile.js` - sidecar process lifecycle (whisper, parakeet, llama)
- `i18nMain.js`, `debugLogger.js`, `devServerManager.js`

### Renderer (src/)

- `App.jsx` - dictation overlay; `AppRouter.jsx` routes overlay vs control panel by URL query
- `components/ControlPanel.tsx` + `ControlPanelSidebar.tsx` - home (history) / upload / dictionary views
- `components/SettingsModal.tsx` + `SettingsPage.tsx` - six settings sections
- `components/UploadAudioView.tsx` - local file transcription, saves to history
- `components/DictionaryView.tsx`, `SnippetsView.tsx`
- `hooks/useAudioRecording.js` - MediaRecorder pipeline
- `helpers/audioManager.js` (renderer) - recording/transcription orchestration
- `services/ReasoningService.ts` - local-only cleanup routing via `services/ai/inferenceProviders/local.ts` (IPC `process-local-reasoning`)
- `stores/settingsStore.ts`, `stores/transcriptionStore.ts`
- `models/modelRegistryData.json` - whisper + parakeet + local GGUF model catalog (cloud lists emptied)

### Dictation Flow

1. Hotkey pressed (tap-to-toggle or push-to-talk) -> MediaRecorder starts
2. Stop -> audio blob -> IPC -> temp file -> whisper.cpp or Parakeet
3. Optional: local llama.cpp cleanup (Settings -> LLMs, `useCleanupModel`)
4. Snippet expansion + dictionary hints applied
5. Text pasted into the focused app; saved to SQLite history

### Model Storage

- Whisper GGML models: `~/.cache/openwhispr/whisper-models/`
- Parakeet models: `~/.cache/openwhispr/parakeet-models/`
- GGUF LLM models: managed by `modelManagerBridge.js`
- Whisper VAD model bundled via `download-whisper-vad-model.js`

## Development

```bash
nvm use 24
npm ci
npm run dev          # vite renderer + electron main
npm test             # Electron Node runtime, matching native module ABI
npm run typecheck    # tsc in src/
npm run lint
npm run build:renderer && npx electron-builder --dir   # unsigned local pack
```

- Tests run through Electron's Node runtime so native modules use the same ABI as the packaged app.
- i18n: all user-facing strings use react-i18next; add keys to all 10 `src/locales/*/translation.json` files.
- New IPC channel: register in `src/helpers/ipcHandlers.js` and expose in `preload.js`.

## Platform Notes

- **macOS**: accessibility permission required for auto-paste; Globe/Fn hotkey support; unsigned builds need right-click > Open once.
- **Windows**: NSIS installer + portable exe; native push-to-talk via `windows-key-listener.exe`; paste via SendKeys/nircmd.
- **Linux**: AppImage/deb/rpm/tar.gz; Wayland hotkeys via GNOME/KDE/Hyprland integrations; paste via XTest binary with xdotool/wtype/ydotool fallbacks.
