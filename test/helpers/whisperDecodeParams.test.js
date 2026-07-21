const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveWhisperBeamSize,
  computeAudioCtx,
} = require("../../src/helpers/whisperServer");

function wavBufferForSeconds(seconds) {
  return Buffer.alloc(44 + Math.round(seconds * 32000));
}

test("resolveWhisperBeamSize defaults to beam search", () => {
  assert.equal(resolveWhisperBeamSize({}), 5);
  assert.equal(resolveWhisperBeamSize({ WHISPER_BEAM_SIZE: "" }), 5);
});

test("resolveWhisperBeamSize honors env override and clamps", () => {
  assert.equal(resolveWhisperBeamSize({ WHISPER_BEAM_SIZE: "1" }), 1);
  assert.equal(resolveWhisperBeamSize({ WHISPER_BEAM_SIZE: "8" }), 8);
  assert.equal(resolveWhisperBeamSize({ WHISPER_BEAM_SIZE: "12" }), 8);
});

test("resolveWhisperBeamSize keeps the default on invalid values", () => {
  assert.equal(resolveWhisperBeamSize({ WHISPER_BEAM_SIZE: "fast" }), 5);
  assert.equal(resolveWhisperBeamSize({ WHISPER_BEAM_SIZE: "0" }), 5);
});

test("computeAudioCtx trims short clips with a margin and floor", () => {
  // 5s: 250 frames + 128 margin = 378, floored to the 512 minimum
  assert.equal(computeAudioCtx(wavBufferForSeconds(5)), 512);
  // 15s: 750 + 128 = 878
  assert.equal(computeAudioCtx(wavBufferForSeconds(15)), 878);
});

test("computeAudioCtx keeps full context for long clips", () => {
  assert.equal(computeAudioCtx(wavBufferForSeconds(28)), null);
  assert.equal(computeAudioCtx(wavBufferForSeconds(120)), null);
});
