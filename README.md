<p align="center">
  <img src="src/assets/logo.svg" alt="OpenWhispr" width="120" />
</p>

<h1 align="center">OpenWhispr</h1>

<p align="center">
  Local voice dictation for macOS and Windows.
</p>

This private OpenWhispr fork records speech, transcribes it on your computer with whisper.cpp, and pastes the result into the active application. The microphone is captured directly at the 16 kHz mono format whisper.cpp expects, so each dictation goes from hotkey release to pasted text without an audio conversion step.

The fork does not include cloud transcription, accounts, sync, notes, meetings, AI agents, LLM transcript cleanup, telemetry, automatic updates, or Linux builds. The UI is English only. After you download a Whisper model and the optional CUDA binary, dictation does not require a network connection.

## Install

Download an artifact from the [latest private release](https://github.com/chieaid24/openwhispr/releases/latest).

| Platform            | Artifact                              |
| ------------------- | ------------------------------------- |
| macOS Apple Silicon | arm64 `.dmg`                          |
| macOS Intel         | x64 `.dmg`                            |
| Windows             | x64 NSIS installer or portable `.exe` |

These private builds are unsigned.

- On macOS, right-click OpenWhispr and select Open the first time. If Gatekeeper still blocks it, run `xattr -cr /Applications/OpenWhispr.app`. Grant Microphone and Accessibility access when macOS asks.
- On Windows, open the SmartScreen details and choose Run anyway. Windows displays the warning because the executable has no publisher certificate.
- Install future versions manually. This fork does not check for updates.

## Features

- Dictate into any application with a global hotkey and automatic paste.
- Run Whisper speech-to-text locally, with CUDA acceleration on NVIDIA GPUs.
- Keep local transcription history and optional retained audio.
- Expand snippets and teach the custom dictionary corrections.

The default dictation hotkey is Right Command on macOS and Right Alt on Windows. Change it in Settings.

## Reuse downloaded models

Installing a new build on the same computer and OS user account reuses your downloaded models. Application versions and development channels share this cache directory:

| Model   | macOS                                 | Windows                                           |
| ------- | ------------------------------------- | ------------------------------------------------- |
| Whisper | `~/.cache/openwhispr/whisper-models/` | `%USERPROFILE%\.cache\openwhispr\whisper-models\` |

You need to download or copy a model again only when you change computers or OS users, move between operating systems, clear the OpenWhispr cache, or delete the model from Settings.

The build downloads the matching whisper-server executables, FFmpeg, native helpers, and bundled voice activity detection model. Those files are application resources, not another copy of your selected speech model.

## Run from source

Install Node.js 24, then run:

```bash
git clone https://github.com/chieaid24/openwhispr.git
cd openwhispr
npm ci
npm run dev
```

The first run downloads the small voice activity detection model. Download a speech model from Settings before using local transcription.

## Build locally

Build on the target operating system. The scripts download the matching whisper-server runtime and native helpers before packaging.

Windows x64:

```powershell
npm ci
npm run build:win
```

The Windows build produces an NSIS installer and portable executable in `dist/`. Prebuilt native helpers normally remove the need for Visual Studio Build Tools or MinGW.

macOS Apple Silicon:

```bash
npm ci
npm run build:mac:arm64
```

macOS Intel:

```bash
npm ci
npm run build:mac:x64
```

Install Xcode Command Line Tools so the build can compile the Swift helpers. Full Xcode is optional and adds the macOS 26 layered icon; the build falls back to `icon.icns` without it.

Run an unpacked package check for the current platform with:

```bash
npm run pack
```

## Verify changes

```bash
npm test
npm run quality-check
npm run build:renderer
```

`npm test` runs through Electron's Node runtime so native modules use the same application binary interface as the packaged app.

## Create a release

The release workflow builds Windows x64 and macOS x64 and arm64 artifacts. It validates that the Git tag matches `package.json`, runs the checks, builds each platform without publishing, and uploads the complete artifact set to one draft release with SHA-256 checksums.

```bash
VERSION=1.7.6
npm version "$VERSION" --no-git-tag-version
git add package.json package-lock.json
git commit -m "chore(release): $VERSION"
git push origin main
git tag "v$VERSION"
git push origin "v$VERSION"
```

Publish the draft GitHub Release after every platform job passes. To rerun an existing tagged version, start the Release workflow manually and enter the version without the `v` prefix.

## Architecture

- Electron 41 main process and preload bridge
- React 19, TypeScript, Vite, and Tailwind CSS renderer
- better-sqlite3 for history, dictionary entries, and snippets
- whisper.cpp (`whisper-server`) for local Whisper inference
- FFmpeg, kept only to convert previously stored audio on retry

See [CLAUDE.md](CLAUDE.md) for the maintained feature scope, module map, model storage, and platform notes.

## Origin and license

This repository is a stripped, local-only private copy of [OpenWhispr/openwhispr](https://github.com/OpenWhispr/openwhispr). OpenWhispr and this fork are available under the [MIT License](LICENSE).

Local transcription depends on [OpenAI Whisper](https://github.com/openai/whisper) and [whisper.cpp](https://github.com/ggerganov/whisper.cpp).
