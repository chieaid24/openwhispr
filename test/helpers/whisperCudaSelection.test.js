const test = require("node:test");
const assert = require("node:assert/strict");

const { resolveUseCuda } = require("../../src/helpers/whisper");

test("uses CUDA when enabled and the binary is downloaded", () => {
  assert.equal(
    resolveUseCuda({ env: { WHISPER_CUDA_ENABLED: "true" }, cudaDownloaded: true }),
    true
  );
});

test("stays on CPU while the CUDA binary is missing", () => {
  assert.equal(
    resolveUseCuda({ env: { WHISPER_CUDA_ENABLED: "true" }, cudaDownloaded: false }),
    false
  );
});

test("stays on CPU when CUDA is disabled or unset", () => {
  assert.equal(resolveUseCuda({ env: {}, cudaDownloaded: true }), false);
  // The string "false" is truthy; only the exact string "true" enables CUDA.
  assert.equal(
    resolveUseCuda({ env: { WHISPER_CUDA_ENABLED: "false" }, cudaDownloaded: true }),
    false
  );
});
