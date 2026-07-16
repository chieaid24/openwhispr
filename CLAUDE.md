# OpenWhispr (Private Copy) Technical Reference for AI Assistants

This document describes the architecture of this stripped-down private copy of OpenWhispr.

## Project Overview

A local-only desktop dictation app for Windows and macOS: press a hotkey, speak, and the transcript is pasted into the focused application. Speech-to-text runs on-device via whisper.cpp. There is no cloud, no account, no telemetry backend, and no LLM cleanup.

## Private Copy Configuration

This repository (chieaid24/openwhispr) is a standalone private copy of upstream OpenWhispr/openwhispr (MIT licensed; LICENSE and copyright notice retained). The local `upstream` git remote points at the original repo. Build/CI divergence from upstream:

- **Unsigned builds**: macOS `identity` is null and `notarize` is false in `electron-builder.json`; Windows `azureSignOptions` removed. To install a macOS build, right-click > Open once, or run `xattr -cr /Applications/OpenWhispr.app`. Windows SmartScreen shows an unknown-publisher warning once.
- **Auto-update removed entirely** (2026-07): `src/updater.js`, `electron-updater`, update UI/notifications all deleted. Install new versions manually from this repo's Releases page.
- **CI**: only `release.yml` triggers automatically, on `v*.*.*` tag push. `tests.yml`, `lockfile-lint.yml`, and helper-binary build workflows are `workflow_dispatch` only.
- **Releasing**: bump the package and lockfile version, tag `v<version>`, and push the tag. Preflight checks gate platform builds (Windows x64, macOS x64/arm64), one publish job uploads the artifact set and checksums to a draft release, and a maintainer publishes that draft.
- **Helper binaries come from upstream**: download scripts fetch prebuilt binaries (whisper.cpp, windows key listener, fast-paste, text-monitor, nircmd) from upstream's public releases.
- **Dependabot disabled**.

## Feature Scope (post-strip)

The 2026-07 refactors (`strip-to-dictation`, then `strip-for-speed`) removed everything not needed for this user's local dictation setup: whisper.cpp on Windows (CUDA) and macOS. If you find dead code referencing a feature below, deleting it is correct.

**Kept**: dictation overlay + control panel, general/hotkeys/speech-to-text/privacy/system settings, local STT via whisper.cpp (with optional CUDA whisper-server), custom dictionary + snippets + auto-learned corrections, transcription history (SQLite) with retained audio and retry, whisper VAD (Silero) config, tray, English UI.

**Stripped in `strip-for-speed`** (2026-07): NVIDIA Parakeet / sherpa-onnx engine, llama.cpp transcript cleanup (llama-server, Vulkan, GGUF model management, reasoning/prompt config), all remaining dead cloud/streaming/BYOK code paths and their settings-store state, encrypted secret storage (no API keys remain), Linux support (key listener, GNOME/KDE/Hyprland Wayland shortcut integrations, ydotool/XTest paste, AppImage/deb/rpm/flatpak targets, XWayland launcher), non-English locales (9 languages), upload-audio transcription view, live transcription preview overlay, media pause on dictation, and ~280 dead preload APIs.

**Stripped earlier** (`strip-to-dictation`): all cloud STT and LLM providers, OpenWhispr cloud + auth/accounts/workspaces/billing/referrals, cloud sync, notes, chat agent + voice-agent hotkey, meetings, onboarding wizard, OAuth deep links, CLI bridge, realtime streaming STT, auto-updater, usage analytics.

**Offline guarantee**: after the Whisper model and optional CUDA binary are downloaded, the app makes no network connections. Remaining outbound code is strictly user-initiated downloads: whisper GGML models (HuggingFace) and the CUDA whisper-server binary (GitHub API).

**Default hotkey**: RightAlt on Windows, RightCommand on macOS (key right of the spacebar). Defined in `src/helpers/hotkeyManager.js` (DEFAULT_HOTKEY, getEffectiveDefaultHotkey) and `src/utils/hotkeys.ts` (getDefaultHotkey).

## Dictation Latency Design

The hotkey-to-paste path avoids per-dictation process spawns and file I/O:

1. `whisper-server` is pre-warmed at startup (`whisperManager.initializeAtStartup`) and kept resident, so the model is already loaded when dictation stops.
2. The renderer captures microphone audio through an AudioWorklet on a 16 kHz AudioContext, producing 16-bit mono PCM — exactly what whisper.cpp requires. On stop it wraps the samples in a WAV header (`buildWavBuffer` in `src/helpers/audioManager.js`) and sends the buffer over IPC.
3. `whisperServer.transcribe` detects canonical 16 kHz mono WAV (`isWav16kMono16bit`) and posts it directly to the resident server. FFmpeg only runs as a fallback for retrying legacy stored audio in other formats.
4. A wake-from-sleep re-warm reloads the CUDA server because sleep evicts the model from VRAM (see #766).

Keep these properties when changing the audio path; anything that reintroduces a per-dictation ffmpeg spawn or temp-file round trip is a regression.

## Architecture

### Core Technologies

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite
- **Desktop**: Electron 41, context isolation
- **Database**: better-sqlite3 (transcription history, dictionary, snippets)
- **STT**: whisper.cpp (`whisper-server`), local only, optional CUDA binary
- **Audio**: FFmpeg via ffmpeg-static (legacy-audio retry conversion only)
- **Node.js**: 24 (pinned in `.nvmrc`; never regenerate `package-lock.json` with another major)

### Windows

- Main window: dictation overlay (draggable, always on top)
- Control panel: history / dictionary+snippets views + settings modal (general, hotkeys, speechToText, privacyData, system)

### Key Main-Process Modules (src/helpers/)

- `ipcHandlers.js` - all IPC registration
- `windowManager.js`, `windowConfig.js`, `tray.js`, `menuManager.js`
- `hotkeyManager.js` - dictation hotkey slot (globalShortcut + native listeners)
- `globeKeyManager.js` (macOS Fn/Globe + right-side modifiers + mouse buttons), `windowsKeyManager.js` (push-to-talk via native key listener)
- `whisper.js`, `whisperServer.js`, `whisperCudaManager.js`, `whisperVadConfig.js` - whisper.cpp engine + VAD
- `database.js` - SQLite (transcriptions, dictionary, snippets)
- `audioStorage.js` - retained dictation audio for retry
- `clipboard.js` - paste (AppleScript/CGEvent on macOS, SendInput/nircmd/SendKeys on Windows)
- `textEditMonitor.js` + `smartSpacing.js` - target-field awareness, spacing, auto-learned corrections
- `environment.js` - settings persistence (userData `.env`)
- `sidecarRegistry.js`, `sidecarReaper.js`, `sidecarPidFile.js` - whisper-server process lifecycle
- `i18nMain.js` (English-only), `debugLogger.js`, `devServerManager.js`

### Renderer (src/)

- `App.jsx` - dictation overlay; `AppRouter.jsx` routes overlay vs control panel by URL query
- `components/ControlPanel.tsx` + `ControlPanelSidebar.tsx` - home (history) / dictionary views
- `components/SettingsModal.tsx` + `SettingsPage.tsx` - five settings sections
- `components/DictionaryView.tsx`, `SnippetsView.tsx`, `TranscriptionModelPicker.tsx` (whisper models + CUDA banner)
- `hooks/useAudioRecording.js` - recording lifecycle around `helpers/audioManager.js`
- `helpers/audioManager.js` (renderer) - AudioWorklet PCM capture, speech gate, WAV build, transcription orchestration
- `stores/settingsStore.ts` (dictation-only state), `stores/transcriptionStore.ts`
- `models/modelRegistryData.json` - whisper GGML model catalog

### Dictation Flow

1. Hotkey pressed (tap-to-toggle or push-to-talk) -> AudioWorklet PCM capture starts
2. Stop -> WAV built in renderer -> IPC -> resident whisper-server (`/inference`)
3. Snippet expansion + dictionary hints applied
4. Text pasted into the focused app; saved to SQLite history (with audio when retention is on)

### Model Storage

- Whisper GGML models: `~/.cache/openwhispr/whisper-models/`
- CUDA whisper-server binary: `<userData>/bin/`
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
- User-facing strings use react-i18next with the single English bundle in `src/locales/en/translation.json`.
- New IPC channel: register in `src/helpers/ipcHandlers.js`, expose in `preload.js`, and regenerate the inventory lists in `test/helpers/ipcChannelInventory.test.js`.

## Platform Notes

- **macOS**: accessibility permission required for auto-paste; Globe/Fn hotkey support; unsigned builds need right-click > Open once.
- **Windows**: NSIS installer + portable exe; native push-to-talk via `windows-key-listener.exe`; paste via fast-paste SendInput with nircmd/SendKeys fallback; CUDA whisper-server downloadable from Settings.
