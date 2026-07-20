<p align="center">
  <img src="src/assets/logo.svg" alt="OpenWhispr" width="120" />
</p>

<h1 align="center">OpenWhispr</h1>

<p align="center">
  Local voice dictation for macOS and Windows.
</p>

OpenWhispr records speech, transcribes it on your machine with whisper.cpp, and pastes the result into the active app. It captures the microphone directly at the 16 kHz mono format whisper.cpp expects, so each dictation goes from hotkey release to pasted text with no audio conversion step.

No cloud transcription, accounts, sync, notes, meetings, AI agents, LLM cleanup, telemetry, auto-updates, Nix, or Linux builds. The UI is English only. Once you download a Whisper model and the optional CUDA binary, dictation runs offline. WSL is supported for development and CUDA testing.

## Install

Download an artifact from the [latest release](https://github.com/chieaid24/openwhispr/releases/latest).

| Platform            | Artifact                              |
| ------------------- | ------------------------------------- |
| macOS Apple Silicon | arm64 `.dmg`                          |
| macOS Intel         | x64 `.dmg`                            |
| Windows             | x64 NSIS installer or portable `.exe` |

Builds are unsigned:

- macOS: right-click OpenWhispr and select Open the first time. If Gatekeeper still blocks it, run `xattr -cr /Applications/OpenWhispr.app`. Grant Microphone and Accessibility access when asked.
- Windows: open the SmartScreen details and choose Run anyway.

Install future versions manually; OpenWhispr does not check for updates.

## Features

- Dictate into any app with a global hotkey and automatic paste.
- Run Whisper locally, with CUDA acceleration on NVIDIA GPUs.
- Keep local transcription history and optional retained audio.
- Expand snippets and teach the dictionary corrections.

Default hotkey: Right Command (macOS), Right Alt (Windows). Change it in Settings.

## Reuse downloaded models

A new build on the same computer and OS user reuses your downloaded models. All versions and channels share one cache:

| Model   | macOS                                 | Windows                                           |
| ------- | ------------------------------------- | ------------------------------------------------- |
| Whisper | `~/.cache/openwhispr/whisper-models/` | `%USERPROFILE%\.cache\openwhispr\whisper-models\` |

You re-download a model only when you change computers or OS users, switch operating systems, clear the cache, or delete the model in Settings. whisper-server, FFmpeg, native helpers, and the VAD model download as application resources, not another copy of your speech model.

## Run from source

Install Node.js 24, then:

```bash
git clone https://github.com/chieaid24/openwhispr.git
cd openwhispr
npm ci
npm run dev
```

The first run downloads the small VAD model. Download a speech model from Settings before transcribing.

## Build locally

Build on the target OS. The scripts download the matching whisper-server runtime and native helpers before packaging.

Windows x64:

```powershell
npm ci
npm run build:win
```

Produces an NSIS installer and portable `.exe` in `dist/`. Prebuilt helpers usually remove the need for Visual Studio Build Tools or MinGW.

macOS Apple Silicon:

```bash
npm ci
npm run build:mac -- --arm64
```

macOS Intel:

```bash
npm ci
npm run build:mac -- --x64
```

Install Xcode Command Line Tools to compile the Swift helpers. Full Xcode is optional; it adds the macOS 26 layered icon, and the build falls back to `icon.icns` without it.

## Verify changes

```bash
npm test
npm run quality-check
npm run build:renderer
```

`npm test` runs through Electron's Node runtime so native modules use the same ABI as the packaged app.

## Create a release

The release workflow builds Windows x64 and macOS x64/arm64 artifacts. It checks that the Git tag matches `package.json`, runs the checks, builds each platform, and uploads the full artifact set to one draft release with SHA-256 checksums.

```bash
VERSION=1.8.0
npm version "$VERSION" --no-git-tag-version
git add package.json package-lock.json
git commit -m "chore(release): $VERSION"
git push origin main
git tag "v$VERSION"
git push origin "v$VERSION"
```

Publish the draft release after every platform job passes. To rerun a tagged version, start the Release workflow manually and enter the version without the `v` prefix.

## Architecture

- Electron 41 main process and preload bridge
- React 19, TypeScript, Vite, and Tailwind CSS renderer
- better-sqlite3 for history, dictionary entries, and snippets
- whisper.cpp (`whisper-server`) for local inference
- FFmpeg, kept only to convert previously stored audio on retry

See [AGENTS.md](AGENTS.md) for feature scope, module map, and platform notes.

## Origin and license

This repository is a stripped, local-only fork of [OpenWhispr/openwhispr](https://github.com/OpenWhispr/openwhispr). OpenWhispr and this fork are available under the [MIT License](LICENSE).

Local transcription depends on [OpenAI Whisper](https://github.com/openai/whisper) and [whisper.cpp](https://github.com/ggerganov/whisper.cpp).
