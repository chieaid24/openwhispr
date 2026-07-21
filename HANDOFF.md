# Handoff: OpenWhispr public flip + v1.8.1 release + Windows launch bug

Date: 2026-07-21. Repo now PUBLIC (`chieaid24/openwhispr`).

## Open problem (unresolved - start here)

v1.8.1 installs and **runs on Windows but shows no visible UI**. Three `OpenWhispr.exe`
processes are alive; all report `MainWindowHandle = 0`; no tray icon appears. So it is a
window-visibility failure at startup, not a crash.

State of the tester's machine (Windows host, WSL2 dev):
- Installed build confirmed `ProductVersion 1.8.1`.
- Leftover data wiped: `%APPDATA%\open-whispr` removed. Model cache at
  `%USERPROFILE%\.cache\openwhispr` kept.
- `Start-Process ... -Wait` now blocks (app stays alive) - earlier proof the crash is gone.

Working hypothesis: the control-panel window's renderer never fires `ready-to-show`, so the
window is never shown. `startMinimized` defaults to false (see `src/helpers/environment.js`
`getStartMinimized`), so a window is expected. The dictation overlay (`mainWindow`) has a 10s
safety force-show (`src/helpers/windowManager.js` ~line 722) but also is not visible.

Last instruction given to the tester (awaiting result): relaunch the exe so the
`second-instance` handler (`main.js:663`) force-creates/shows the control panel; if still
nothing, read the newest startup log:
`%APPDATA%\open-whispr\logs\debug-*.log` (tail ~100 lines) and paste it.

Next diagnostic moves if the log is inconclusive:
- Check whether `createControlPanelWindow()` / its `ready-to-show` ever ran, and whether the
  bundled renderer (`src/dist`) loaded (look for load errors / `did-fail-load`).
- Confirm the tray actually created (`trayManager.createTray()` in `main.js` ~line 334).
- Consider a leftover/blocking window position off-screen (data was wiped, so unlikely).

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
