const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(
  path.join(__dirname, "..", "..", "src", "helpers", "ipcHandlers.js"),
  "utf8"
);

const EXPECTED_REGISTRATIONS = `
handle:window-minimize
handle:window-maximize
handle:window-close
handle:window-is-maximized
handle:hide-window
handle:show-dictation-panel
handle:set-main-window-interactivity
handle:resize-main-window
handle:db-save-transcription
handle:db-get-transcriptions
handle:db-clear-transcriptions
handle:db-delete-transcription
handle:save-transcription-audio
handle:show-audio-in-folder
handle:get-audio-storage-usage
handle:delete-all-audio
on:auto-learn-changed
handle:db-get-dictionary
handle:db-set-dictionary
handle:db-get-snippets
handle:db-set-snippets
handle:undo-learned-corrections
handle:export-dictionary
handle:paste-text
handle:check-accessibility-permission
handle:read-clipboard
handle:check-paste-tools
handle:transcribe-local-whisper
handle:check-whisper-installation
handle:download-whisper-model
handle:list-whisper-models
handle:delete-whisper-model
handle:delete-all-whisper-models
handle:cancel-whisper-download
handle:list-gpus
handle:set-gpu-device-index
handle:get-gpu-device-index
handle:get-cuda-whisper-status
handle:download-cuda-whisper-binary
handle:cancel-cuda-whisper-download
handle:delete-cuda-whisper-binary
handle:cleanup-app
handle:update-hotkey
handle:set-hotkey-listening-mode
handle:get-hotkey-mode-info
handle:register-cancel-hotkey
handle:unregister-cancel-hotkey
handle:set-transcript-clipboard
handle:update-transcript-clipboard-hotkey
handle:start-window-drag
handle:stop-window-drag
handle:get-auto-start-enabled
handle:set-auto-start-enabled
handle:get-dictation-key
handle:save-dictation-key
handle:get-active-dictation-key
handle:get-effective-default-hotkey
handle:get-activation-mode
handle:get-ui-language
handle:set-ui-language
handle:sync-startup-preferences
handle:get-log-level
handle:app-log
handle:open-microphone-settings
handle:open-sound-input-settings
handle:open-accessibility-settings
handle:request-microphone-access
handle:check-microphone-access
handle:retry-transcription
handle:open-whisper-models-folder
handle:get-debug-state
handle:set-debug-logging
handle:open-logs-folder
handle:get-app-version
handle:whisper-vad-set-config
`
  .trim()
  .split("\n");

const EXPECTED_EMISSIONS = `
broadcastToWindows:dictionary-updated
broadcastToWindows:corrections-learned
broadcastToWindows:transcription-added
broadcastToWindows:transcriptions-cleared
broadcastToWindows:transcription-updated
broadcastToWindows:dictionary-updated
event.sender.send:no-audio-detected
event.sender.send:whisper-download-progress
event.sender.send:whisper-download-progress
event.sender.send:cuda-download-progress
broadcastToWindows:transcription-updated
broadcastToWindows:transcription-deleted
`
  .trim()
  .split("\n");

function getLiteralChannelInventory() {
  const registrations = [...source.matchAll(/ipcMain\.(handle|on)\(\s*["']([^"']+)["']/g)].map(
    (match) => `${match[1]}:${match[2]}`
  );
  const emissions = [
    ...[...source.matchAll(/event\.sender\.send\(\s*["']([^"']+)["']/g)].map((match) => ({
      index: match.index,
      value: `event.sender.send:${match[1]}`,
    })),
    ...[...source.matchAll(/(?:this\.)?broadcastToWindows\(\s*["']([^"']+)["']/g)].map((match) => ({
      index: match.index,
      value: `broadcastToWindows:${match[1]}`,
    })),
  ]
    .sort((left, right) => left.index - right.index)
    .map(({ value }) => value);

  return { registrations, emissions };
}

test("ipcHandlers literal channel inventory stays stable", () => {
  const inventory = getLiteralChannelInventory();
  assert.deepEqual(inventory.registrations, EXPECTED_REGISTRATIONS);
  assert.deepEqual(inventory.emissions, EXPECTED_EMISSIONS);
});
