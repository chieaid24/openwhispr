const test = require("node:test");
const assert = require("node:assert/strict");

const { isWav16kMono16bit } = require("../../src/helpers/whisperServer.js");

function makeWavHeader({ sampleRate = 16000, channels = 1, bits = 16, fmt = 1 } = {}) {
  const buf = Buffer.alloc(44 + 4);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + 4, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(fmt, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * (bits / 8), 28);
  buf.writeUInt16LE(channels * (bits / 8), 32);
  buf.writeUInt16LE(bits, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(4, 40);
  return buf;
}

test("accepts canonical 16kHz mono 16-bit PCM WAV", () => {
  assert.equal(isWav16kMono16bit(makeWavHeader()), true);
});

test("rejects other sample rates, channel counts, and bit depths", () => {
  assert.equal(isWav16kMono16bit(makeWavHeader({ sampleRate: 44100 })), false);
  assert.equal(isWav16kMono16bit(makeWavHeader({ channels: 2 })), false);
  assert.equal(isWav16kMono16bit(makeWavHeader({ bits: 32 })), false);
  assert.equal(isWav16kMono16bit(makeWavHeader({ fmt: 3 })), false);
});

test("rejects non-WAV data and short buffers", () => {
  assert.equal(isWav16kMono16bit(Buffer.from("not audio at all")), false);
  assert.equal(isWav16kMono16bit(Buffer.alloc(44)), false);
  const webmish = Buffer.alloc(64);
  webmish.writeUInt32BE(0x1a45dfa3, 0);
  assert.equal(isWav16kMono16bit(webmish), false);
});
