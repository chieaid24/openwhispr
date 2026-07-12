const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const IPC_HANDLERS_PATH = path.join(__dirname, "..", "..", "src", "helpers", "ipcHandlers.js");

const EXPECTED_REGISTRATIONS = `
handle:window-minimize
handle:window-maximize
handle:window-close
handle:window-is-maximized
handle:hide-window
handle:show-dictation-panel
handle:force-stop-dictation
handle:set-main-window-interactivity
handle:set-notification-interactivity
handle:resize-main-window
handle:db-save-transcription
handle:db-get-transcriptions
handle:db-clear-transcriptions
handle:db-delete-transcription
handle:save-transcription-audio
handle:get-audio-path
handle:show-audio-in-folder
handle:get-audio-buffer
handle:delete-transcription-audio
handle:get-audio-storage-usage
handle:delete-all-audio
handle:get-transcription-by-id
on:auto-learn-changed
handle:db-get-dictionary
handle:db-set-dictionary
handle:db-broadcast-dictionary-updated
handle:db-get-snippets
handle:db-set-snippets
handle:db-broadcast-snippets-updated
handle:undo-learned-corrections
handle:export-dictionary
handle:select-audio-file
handle:get-file-size
handle:transcribe-audio-file
handle:paste-text
handle:check-accessibility-permission
handle:prompt-accessibility-permission
handle:read-clipboard
handle:write-clipboard
handle:check-paste-tools
handle:transcribe-local-whisper
handle:check-whisper-installation
handle:get-audio-diagnostics
handle:download-whisper-model
handle:check-model-status
handle:list-whisper-models
handle:delete-whisper-model
handle:delete-all-whisper-models
handle:cancel-whisper-download
handle:whisper-server-start
handle:whisper-server-stop
handle:whisper-server-status
handle:detect-gpu
handle:list-gpus
handle:set-gpu-device-index
handle:get-gpu-device-index
handle:get-cuda-whisper-status
handle:download-cuda-whisper-binary
handle:cancel-cuda-whisper-download
handle:delete-cuda-whisper-binary
handle:check-ffmpeg-availability
handle:transcribe-local-parakeet
handle:check-parakeet-installation
handle:download-parakeet-model
handle:check-parakeet-model-status
handle:list-parakeet-models
handle:delete-parakeet-model
handle:delete-all-parakeet-models
handle:cancel-parakeet-download
handle:get-parakeet-diagnostics
handle:parakeet-server-start
handle:parakeet-server-stop
handle:parakeet-server-status
handle:cleanup-app
handle:update-hotkey
handle:set-hotkey-listening-mode
handle:get-hotkey-mode-info
handle:get-hyprland-config-status
handle:register-cancel-hotkey
handle:unregister-cancel-hotkey
handle:start-window-drag
handle:stop-window-drag
handle:open-external
handle:get-auto-start-enabled
handle:set-auto-start-enabled
handle:model-get-all
handle:model-check
handle:model-download
handle:model-delete
handle:model-delete-all
handle:model-cancel-download
handle:model-check-runtime
handle:get-dictation-key
handle:save-dictation-key
handle:get-active-dictation-key
handle:get-effective-default-hotkey
handle:get-activation-mode
handle:save-activation-mode
handle:get-ui-language
handle:save-ui-language
handle:set-ui-language
handle:save-all-keys-to-env
handle:sync-startup-preferences
handle:process-local-reasoning
handle:check-local-reasoning-available
handle:llama-cpp-check
handle:llama-cpp-install
handle:llama-cpp-uninstall
handle:llama-server-start
handle:llama-server-stop
handle:llama-server-status
handle:llama-gpu-reset
handle:detect-vulkan-gpu
handle:get-llama-vulkan-status
handle:download-llama-vulkan-binary
handle:cancel-llama-vulkan-download
handle:delete-llama-vulkan-binary
handle:get-log-level
handle:app-log
handle:open-microphone-settings
handle:open-sound-input-settings
handle:open-accessibility-settings
handle:toggle-media-playback
handle:pause-media-playback
handle:resume-media-playback
handle:request-microphone-access
handle:check-microphone-access
handle:retry-transcription
handle:start-dictation-preview
on:dictation-preview-audio
handle:dismiss-dictation-preview
handle:complete-dictation-preview
handle:hide-dictation-preview
handle:resize-transcription-preview-window
handle:stop-dictation-preview
handle:update-transcription-text
handle:open-whisper-models-folder
handle:get-ydotool-status
handle:get-debug-state
handle:set-debug-logging
handle:open-logs-folder
handle:get-app-version
handle:acquire-recording-lock
handle:release-recording-lock
handle:get-md5-hash
handle:sync-notification-preferences
handle:whisper-vad-get-config
handle:whisper-vad-set-config
`
  .trim()
  .split("\n");

const EXPECTED_EMISSIONS = `
broadcastToWindows:cuda-fallback-notification
broadcastToWindows:dictionary-updated
broadcastToWindows:corrections-learned
broadcastToWindows:transcription-added
broadcastToWindows:transcriptions-cleared
broadcastToWindows:transcription-updated
broadcastToWindows:dictionary-updated
broadcastToWindows:snippets-updated
broadcastToWindows:dictionary-updated
event.sender.send:no-audio-detected
event.sender.send:whisper-download-progress
event.sender.send:whisper-download-progress
event.sender.send:cuda-download-progress
event.sender.send:no-audio-detected
event.sender.send:parakeet-download-progress
event.sender.send:parakeet-download-progress
event.sender.send:model-download-progress
event.sender.send:llama-vulkan-download-progress
broadcastToWindows:transcription-updated
broadcastToWindows:transcription-deleted
`
  .trim()
  .split("\n");

function getLiteralChannelInventory(source) {
  const registrations = [...source.matchAll(/ipcMain\.(handle|on)\(\s*["']([^"']+)["']/g)].map(
    (match) => `${match[1]}:${match[2]}`
  );
  const emissions = [
    ...[...source.matchAll(/event\.sender\.send\(\s*["']([^"']+)["']/g)].map((match) => ({
      index: match.index,
      value: `event.sender.send:${match[1]}`,
    })),
    ...[
      ...source.matchAll(/(?:this\.)?broadcastToWindows\(\s*["']([^"']+)["']/g),
    ].map((match) => ({
      index: match.index,
      value: `broadcastToWindows:${match[1]}`,
    })),
  ]
    .sort((left, right) => left.index - right.index)
    .map(({ value }) => value);

  return { registrations, emissions };
}

test("ipcHandlers literal channel inventory stays stable", () => {
  const source = fs.readFileSync(IPC_HANDLERS_PATH, "utf8");
  const inventory = getLiteralChannelInventory(source);

  assert.deepEqual(inventory.registrations, EXPECTED_REGISTRATIONS);
  assert.deepEqual(inventory.emissions, EXPECTED_EMISSIONS);
});
