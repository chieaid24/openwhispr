# OpenWhispr repository guide

## Scope

This private fork is a local-only dictation app for macOS and Windows. WSL is supported for development and CUDA testing, but Linux is not a release target.

Keep the product limited to:

- global-hotkey dictation, automatic paste, and a transcript clipboard (the latest transcription held in main-process memory, pasted by its own hotkey slot without touching the system clipboard until paste time)
- local whisper.cpp transcription, including optional NVIDIA CUDA acceleration
- local SQLite history, retained audio, retry, dictionary entries, snippets, and learned corrections
- the dictation overlay, control panel, settings, tray, and native macOS/Windows helpers

Do not reintroduce accounts, cloud transcription, sync, notes, meetings, agents, LLM cleanup, telemetry, automatic updates, OAuth, Nix, or native Linux packaging.

The retained upstream code is MIT licensed. Keep `LICENSE` and its copyright notice.

## Runtime design

Preserve the low-latency path:

1. Pre-warm `whisper-server` at startup.
2. Capture 16 kHz mono PCM in the renderer.
3. Wrap PCM in a WAV header without a conversion process.
4. Send the WAV over IPC to the resident server.
5. Use FFmpeg only when retrying older stored audio that needs conversion.

Do not add a per-dictation process spawn or temporary-file round trip.

Decode tuning lives in `whisperServer.js`: requests send `beam_size` (default 5, `WHISPER_BEAM_SIZE` overrides; 1 = greedy) and, on CPU-only servers, a clip-length `audio_ctx` trim. The renderer keeps one 16 kHz AudioContext and its worklet module alive across dictations; only `getUserMedia` runs per press. Windows push-to-talk starts capture on key-down and cancels (channel `cancel-dictation`) on releases shorter than 150 ms.

whisper.cpp binaries (bundled CPU and runtime CUDA download) are pinned to the tag in `src/constants/whisperCppVersion.json`; bump it deliberately.

## Main modules

- `main.js`: Electron startup and native event wiring
- `preload.js`: renderer IPC allowlist
- `src/helpers/ipcHandlers.js`: IPC implementations
- `src/helpers/windowManager.js`: dictation and control-panel windows
- `src/helpers/hotkeyManager.js`: hotkey slots and native-listener routing
- `src/helpers/whisper.js`, `whisperServer.js`, `whisperCudaManager.js`: local inference
- `src/helpers/database.js`: the three local SQLite tables
- `src/helpers/audioStorage.js`: retained audio
- `src/helpers/clipboard.js`: macOS and Windows paste paths
- `src/helpers/textEditMonitor.js`: correction learning
- `src/stores/settingsStore.ts`: renderer settings

Add or remove an IPC operation in all three places: handler, preload bridge, and `src/types/electron.ts`. Update `test/helpers/ipcChannelInventory.test.js` when the literal channel list changes.

`electron-builder.json` `files` is an allowlist. A main-process require of a file outside it loads fine in development but throws MODULE_NOT_FOUND in packaged builds, leaving a window-less zombie process. When a require reaches into a new `src/` directory, add that path to `files`; `test/helpers/packagedRequires.test.js` fails otherwise.

## Development

Use Node.js 24, as pinned in `.nvmrc`.

```bash
npm ci
npm run dev
npm test
npm run quality-check
npm run build:renderer
```

Run tests through Electron's Node runtime so `better-sqlite3` uses the application ABI. Build installers on their target operating system.

The only GitHub Actions workflow is `.github/workflows/release.yml`. It creates unsigned Windows x64 and macOS x64/arm64 artifacts from a version tag; the Windows job smoke-launches the packaged app and fails on a startup exception before uploading. Native helper download scripts use upstream public releases.

## Platform notes

- macOS needs Microphone and Accessibility permission. Its native helpers are Swift binaries.
- Windows ships an NSIS installer and portable executable. Native helpers provide push-to-talk, paste, and correction monitoring.
- WSL may run development tests and Linux whisper.cpp/CUDA binaries. Do not treat WSL as a native desktop release target.
