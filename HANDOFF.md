# Handoff: OpenWhispr public flip + v1.8.1 release + Windows launch bug

Date: 2026-07-21. Repo now PUBLIC (`chieaid24/openwhispr`).

## Windows no-window bug (RESOLVED 2026-07-21)

v1.8.1 ran on Windows with no visible UI: three `OpenWhispr.exe` processes alive,
`MainWindowHandle = 0`, no tray icon.

Root cause: `src/helpers/whisper.js` requires `../models/modelRegistryData.json`, but
`electron-builder.json` "files" never included `src/models/`, so the packaged asar lacked
the file. The top-level require in `main.js` threw MODULE_NOT_FOUND during module
evaluation; the `uncaughtException` handler (registered earlier in `main.js`) swallowed it,
leaving a zombie main process that never reached `app.whenReady()` - no windows, no tray.
Dev and `npm test` never see this because the file exists on disk.

Diagnosis path that worked: launch the exe with
`Start-Process <exe> -RedirectStandardError <f> -RedirectStandardOutput <f>` and read the
stack trace from stderr. (No debug log existed because file logging only activates at
`--log-level=debug`.)

Fix (this branch):
- `electron-builder.json`: include `src/models/modelRegistryData.json`.
- `test/helpers/packagedRequires.test.js`: walks the static require graph from `main.js` /
  `preload.js`, fails on dead requires (v1.8.0 class) and on files outside the
  electron-builder "files" globs (v1.8.1 class).
- `release.yml`: Windows job now smoke-launches `dist/win-unpacked/OpenWhispr.exe` and fails
  on early exit or "Uncaught Exception" in stderr before uploading assets.

## What shipped this session (do not redo)

- Repo flipped to public (unblocks free Actions minutes).
- README rewritten public-ready (private framing removed, "fork" only in Origin/license,
  tightened). PR #12, squash-merged to main.
- v1.8.0 released then found broken and **deleted** (release + tag, remote+local).
- v1.8.1 cut from main (`chore(release): 1.8.1`, commit `e17c49e4`), build green (all 5 jobs),
  published as Latest: https://github.com/chieaid24/openwhispr/releases/tag/v1.8.1

## Root cause already fixed (context for the bug above)

v1.8.0 crashed with `Cannot find module './src/helpers/ensureYdotool'` - a dead top-level
`require` in `main.js` left behind when the Linux-only ydotool code was stripped. The release
built from the **v1.8.0 tag tree**, which predated the fix (commit `2245772e` on main removed
the require). Full detail in memory: `openwhispr-release-builds-from-tag.md`. The current Windows
no-window issue is a **different, still-open** problem - the module crash is gone in 1.8.1.

## Key facts for the next agent

- Release workflow builds from the pushed tag's tree (`ref: <tag>`), NOT main. Any tag must
  contain every fix. `.github/workflows/release.yml`, `workflow_dispatch` input `version`.
- `npm test` does not launch the Electron main process, so startup crashes pass CI. A launch
  smoke test in release.yml is a worthwhile follow-up.
- Windows paths: exe `%LOCALAPPDATA%\Programs\OpenWhispr\OpenWhispr.exe`; userData
  `%APPDATA%\open-whispr` (lowercase - from package `name` "open-whispr", not productName
  "OpenWhispr"); logs under that; model cache `%USERPROFILE%\.cache\openwhispr`.
- Diagnostic that surfaces Electron main errors on Windows (uncaught exceptions print to
  STDOUT): `Start-Process <exe> -Wait -RedirectStandardError <f> -RedirectStandardOutput <f>`
  then read both files. `-Wait` returning instantly = crash; blocking = app alive.
- Single-instance lock: a second launch exits 0; the running instance's `second-instance`
  handler shows the control panel.
- Release procedure and module map: see `README.md` and `CLAUDE.md`/`AGENTS.md`.

## Redaction note

No secrets in this session. Release workflow uses `${{ secrets.GH_TOKEN }}` (GitHub secret
store, never in code). Paths here use env-var form to avoid embedding the local username.

## Suggested skills

- `writing-style` - before editing README or writing release notes (house style, ASCII-only).
- No specialized skill fits live Electron/Windows runtime debugging; work from the log and the
  window-creation code paths above. If a code fix lands, use `review` on the diff before
  tagging a new release.
