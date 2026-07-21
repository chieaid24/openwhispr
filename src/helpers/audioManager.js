import logger from "../utils/logger";
import { isBuiltInMicrophone } from "../utils/audioDeviceUtils";
import { getBaseLanguageCode } from "../utils/languageSupport";
import {
  createLocalSpeechGateState,
  getLocalSpeechGateDecision,
  recordLocalSpeechWindow,
} from "./localSpeechGate.mjs";
import { reacquireIfDead } from "./micTrackHealth.mjs";
import { isStaleDeviceError } from "./staleMicDevice.mjs";
import { shouldSaveDiscardedRecording } from "./discardedRecording.mjs";
import { getSettings } from "../stores/settingsStore";
import { evaluateFinishedRecording } from "./recordingValidation.mjs";
import { matchesDictionaryPrompt } from "../utils/dictionaryEchoFilter.mjs";
import { getDictionaryHintWords } from "../utils/snippets";

// Capture PCM at whisper.cpp's native input format so no per-dictation
// resample/convert step (ffmpeg) is needed between the mic and the model.
const CAPTURE_SAMPLE_RATE = 16000;
// ~256ms per worklet post at 16kHz.
const WORKLET_BUFFER_SAMPLES = 4096;
const WORKLET_FLUSH_TIMEOUT_MS = 500;

// Minimal 16-bit mono PCM WAV wrapper around captured samples.
function buildWavBuffer(chunks, sampleRate) {
  let totalSamples = 0;
  for (const c of chunks) totalSamples += c.length;
  const dataSize = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  const out = new Int16Array(buffer, 44);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return buffer;
}

class AudioManager {
  constructor() {
    this.isRecording = false;
    this.isProcessing = false;
    this.onStateChange = null;
    this.onError = null;
    this.onTranscriptionComplete = null;

    // Invalidate the pinned mic device when the OS adds/removes/suspends inputs.
    // Otherwise wake-after-idle keeps requesting a stale deviceId that yields silence.
    this._onDeviceChange = () => {
      this.cachedMicDeviceId = null;
      this.micDriverWarmedUp = false;
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", this._onDeviceChange);

    this.recordingStartTime = null;
    this.cachedMicDeviceId = null;
    this.micDriverWarmedUp = false;
    this.lastAudioBlob = null;
    this.lastAudioMetadata = null;
    this._localSpeechGateState = null;
    this._cancelRequested = false;
  }

  // The 16kHz context and its worklet module survive across dictations so each
  // press only pays for getUserMedia, not context + module setup.
  async _ensureAudioContext() {
    if (this._audioContext && this._audioContext.state !== "closed") {
      return this._audioContext;
    }
    const context = new AudioContext({ sampleRate: CAPTURE_SAMPLE_RATE });
    await context.audioWorklet.addModule(this.getWorkletBlobUrl());
    this._audioContext = context;
    return context;
  }

  getWorkletBlobUrl() {
    if (this._workletBlobUrl) return this._workletBlobUrl;
    const code = `
const BUFFER_SIZE = ${WORKLET_BUFFER_SAMPLES};
class PCMCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Int16Array(BUFFER_SIZE);
    this._offset = 0;
    this._stopped = false;
    this.port.onmessage = (event) => {
      if (event.data === "stop") {
        if (this._offset > 0) {
          const partial = this._buffer.slice(0, this._offset);
          this.port.postMessage(partial.buffer, [partial.buffer]);
          this._offset = 0;
        }
        this.port.postMessage("flushed");
        this._stopped = true;
      }
    };
  }
  process(inputs) {
    if (this._stopped) return false;
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      this._buffer[this._offset++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this._offset >= BUFFER_SIZE) {
        this.port.postMessage(this._buffer.buffer, [this._buffer.buffer]);
        this._buffer = new Int16Array(BUFFER_SIZE);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PCMCaptureProcessor);
`;
    this._workletBlobUrl = URL.createObjectURL(
      new Blob([code], { type: "application/javascript" })
    );
    return this._workletBlobUrl;
  }

  getCustomDictionaryPrompt() {
    const words = getDictionaryHintWords(getSettings());
    return words.length > 0 ? words.join(", ") : null;
  }

  isDictionaryEcho(text) {
    return matchesDictionaryPrompt(text, this.getCustomDictionaryPrompt());
  }

  setCallbacks({ onStateChange, onError, onTranscriptionComplete }) {
    this.onStateChange = onStateChange;
    this.onError = onError;
    this.onTranscriptionComplete = onTranscriptionComplete;
  }

  async getAudioConstraints(forceDefaultMic = false) {
    const { preferBuiltInMic: preferBuiltIn, selectedMicDeviceId: selectedDeviceId } =
      getSettings();

    // All browser audio processing disabled to avoid OS-level side-effects.
    // AGC off: Chromium's AGC on Windows mutates the system mic volume via WASAPI (#476).
    // Echo cancellation and noise suppression off to avoid latency and speech distortion.
    const noProcessing = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2,
    };

    // Pinned device was unavailable (Chromium rotates IDs / device unplugged); fall back to the
    // system default for this capture without discarding the saved preference. See #900.
    if (forceDefaultMic) {
      logger.debug("Using default microphone (pinned device unavailable)", {}, "audio");
      return { audio: noProcessing };
    }

    if (preferBuiltIn) {
      if (this.cachedMicDeviceId) {
        logger.debug(
          "Using cached microphone device ID",
          { deviceId: this.cachedMicDeviceId },
          "audio"
        );
        return { audio: { deviceId: { exact: this.cachedMicDeviceId }, ...noProcessing } };
      }

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = devices.filter((d) => d.kind === "audioinput");
        const builtInMic = audioInputs.find((d) => isBuiltInMicrophone(d.label));

        if (builtInMic) {
          this.cachedMicDeviceId = builtInMic.deviceId;
          logger.debug(
            "Using built-in microphone (cached for next time)",
            { deviceId: builtInMic.deviceId, label: builtInMic.label },
            "audio"
          );
          return { audio: { deviceId: { exact: builtInMic.deviceId }, ...noProcessing } };
        }
      } catch (error) {
        logger.debug(
          "Failed to enumerate devices for built-in mic detection",
          { error: error.message },
          "audio"
        );
      }
    }

    if (!preferBuiltIn && selectedDeviceId) {
      logger.debug("Using selected microphone", { deviceId: selectedDeviceId }, "audio");
      return { audio: { deviceId: { exact: selectedDeviceId }, ...noProcessing } };
    }

    logger.debug("Using default microphone", {}, "audio");
    return { audio: noProcessing };
  }

  // Briefly acquire and release the mic so the OS audio driver is warm before
  // the first real recording, reducing cold-start empty captures. See #871.
  async warmupMicDriver() {
    if (this.micDriverWarmedUp) return;
    // Skip while a recording is active so we don't double-acquire the mic. See #871.
    if (this.isRecording || this.isProcessing) return;
    try {
      const constraints = await this.getAudioConstraints();
      const tempStream = await navigator.mediaDevices.getUserMedia(constraints);
      tempStream.getTracks().forEach((track) => track.stop());
      this.micDriverWarmedUp = true;
      logger.debug("Microphone driver pre-warmed", {}, "audio");
    } catch (e) {
      logger.debug("Mic driver warmup failed (non-critical)", { error: e.message }, "audio");
    }
  }

  async startRecording(forceDefaultMic = false) {
    try {
      if (this.isRecording || this.isProcessing) {
        return false;
      }
      // Keep a cancel that arrived mid-attempt sticky across the stale-device retry.
      if (!forceDefaultMic) this._cancelRequested = false;

      const constraints = await this.getAudioConstraints(forceDefaultMic);
      const micStream = await reacquireIfDead(
        await navigator.mediaDevices.getUserMedia(constraints),
        () => {
          this.cachedMicDeviceId = null;
          return this.getAudioConstraints();
        },
        logger
      );
      const audioTrack = micStream.getAudioTracks()[0];

      if (audioTrack) {
        const settings = audioTrack.getSettings();
        logger.info(
          "Recording started with microphone",
          {
            label: audioTrack.label,
            deviceId: settings.deviceId?.slice(0, 20) + "...",
            sampleRate: settings.sampleRate,
            channelCount: settings.channelCount,
            muted: audioTrack.muted,
            readyState: audioTrack.readyState,
          },
          "audio"
        );
      }

      // One 16kHz context feeds both the speech gate analyser and the PCM
      // capture worklet, so the captured samples are already in whisper.cpp's
      // required format and no ffmpeg conversion runs per dictation.
      this._micStream = micStream;
      await this._ensureAudioContext();
      if (this._audioContext.state === "suspended") {
        // Not awaited — resume() can hang when the output device is wedged.
        this._audioContext.resume().catch(() => {});
      }
      const sourceNode = this._audioContext.createMediaStreamSource(micStream);
      this._sourceNode = sourceNode;

      try {
        this._silenceAnalyser = this._audioContext.createAnalyser();
        this._silenceAnalyser.fftSize = 2048;
        sourceNode.connect(this._silenceAnalyser);
        this._localSpeechGateState = createLocalSpeechGateState();
        const dataArray = new Uint8Array(this._silenceAnalyser.fftSize);
        this._silenceInterval = setInterval(() => {
          // A stalled context reads flat silence; recording no windows fails the gate open.
          if (this._audioContext?.state !== "running") return;
          this._silenceAnalyser.getByteTimeDomainData(dataArray);
          let sum = 0;
          let peak = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const v = (dataArray[i] - 128) / 128;
            sum += v * v;
            const abs = Math.abs(v);
            if (abs > peak) peak = abs;
          }
          const rms = Math.sqrt(sum / dataArray.length);
          recordLocalSpeechWindow(this._localSpeechGateState, rms, peak);
        }, 100);
      } catch (e) {
        logger.warn("Audio level gate setup failed, skipping", { error: e.message }, "audio");
        this._localSpeechGateState = null;
      }

      this._pcmNode = new AudioWorkletNode(this._audioContext, "pcm-capture-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCount: 1,
      });
      this._pcmChunks = [];
      this._receivedAudioData = false;
      this._flushResolve = null;
      this._pcmNode.port.onmessage = (event) => {
        if (event.data === "flushed") {
          this._flushResolve?.();
          return;
        }
        this._receivedAudioData = true;
        this._pcmChunks.push(new Int16Array(event.data));
      };
      sourceNode.connect(this._pcmNode);

      // Push-to-talk released while getUserMedia was still in flight.
      if (this._cancelRequested) {
        this._cancelRequested = false;
        this._teardownCapture();
        return false;
      }

      this.recordingStartTime = Date.now();
      this.isRecording = true;
      this.onStateChange?.({ isRecording: true, isProcessing: false });

      return true;
    } catch (error) {
      this._teardownCapture();
      if (isStaleDeviceError(error) && !forceDefaultMic) {
        // Pinned mic is gone (Chromium rotates IDs / device unplugged). Retry once on the default mic. See #900.
        logger.warn("Pinned microphone unavailable, retrying on default mic", {}, "audio");
        this.cachedMicDeviceId = null;
        return this.startRecording(true);
      }

      let errorTitle = "Recording Error";
      let errorDescription = `Failed to access microphone: ${error.message}`;

      if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
        errorTitle = "Microphone Access Denied";
        errorDescription =
          "Please grant microphone permission in your system settings and try again.";
      } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
        errorTitle = "No Microphone Found";
        errorDescription = "No microphone was detected. Please connect a microphone and try again.";
      } else if (error.name === "NotReadableError" || error.name === "TrackStartError") {
        errorTitle = "Microphone In Use";
        errorDescription =
          "The microphone is being used by another application. Please close other apps and try again.";
      }

      this.onError?.({
        title: errorTitle,
        description: errorDescription,
      });
      return false;
    }
  }

  // Ask the worklet to flush its partial buffer, then wait for the sentinel so
  // the tail of speech isn't cut off. Bounded so a wedged audio thread can't
  // hang the stop path.
  _flushWorklet() {
    if (!this._pcmNode) return Promise.resolve();
    return new Promise((resolve) => {
      const timeout = setTimeout(resolve, WORKLET_FLUSH_TIMEOUT_MS);
      this._flushResolve = () => {
        clearTimeout(timeout);
        resolve();
      };
      this._pcmNode.port.postMessage("stop");
    });
  }

  _teardownCapture() {
    if (this._silenceInterval) {
      clearInterval(this._silenceInterval);
      this._silenceInterval = null;
    }
    this._silenceAnalyser = null;
    if (this._pcmNode) {
      this._pcmNode.port.onmessage = null;
      try {
        this._pcmNode.disconnect();
      } catch {}
      this._pcmNode = null;
    }
    this._flushResolve = null;
    if (this._sourceNode) {
      try {
        this._sourceNode.disconnect();
      } catch {}
      this._sourceNode = null;
    }
    this._micStream?.getTracks().forEach((track) => track.stop());
    this._micStream = null;
  }

  stopRecording() {
    if (!this.isRecording) {
      return false;
    }
    void this._finalizeRecording();
    return true;
  }

  async _finalizeRecording() {
    this.isRecording = false;
    this.isProcessing = true;
    this.onStateChange?.({ isRecording: false, isProcessing: true });

    const durationSeconds = this.recordingStartTime
      ? (Date.now() - this.recordingStartTime) / 1000
      : null;
    this.recordingStartTime = null;

    await this._flushWorklet();
    const chunks = this._pcmChunks;
    this._pcmChunks = [];
    const receivedAudioData = this._receivedAudioData;
    this._teardownCapture();

    const wavBuffer = buildWavBuffer(chunks, CAPTURE_SAMPLE_RATE);
    const audioBlob = new Blob([wavBuffer], { type: "audio/wav" });
    this.lastAudioBlob = audioBlob;

    logger.info(
      "Recording stopped",
      {
        blobSize: audioBlob.size,
        blobType: audioBlob.type,
        chunksCount: chunks.length,
      },
      "audio"
    );

    // Drop header-only / no-frame recordings before transcription. See #871.
    const recordingCheck = evaluateFinishedRecording({
      blobSize: audioBlob.size,
      receivedAudioData,
    });
    if (!recordingCheck.usable) {
      logger.info(
        "Dropping degenerate recording before transcription",
        {
          blobSize: audioBlob.size,
          reason: recordingCheck.reason,
          receivedAudioData,
        },
        "audio"
      );
      this.isProcessing = false;
      this._localSpeechGateState = null;
      this.onStateChange?.({ isRecording: false, isProcessing: false });
      this.onTranscriptionComplete?.({ success: true, text: "" });
      return;
    }

    await this.processAudio(audioBlob, { durationSeconds });
  }

  // Cancel that also covers the window while startRecording is still awaiting
  // getUserMedia (push-to-talk released before capture finished starting).
  requestCancel() {
    if (this.isRecording) {
      return this.cancelRecording();
    }
    this._cancelRequested = true;
    return true;
  }

  cancelRecording() {
    if (!this.isRecording) {
      return false;
    }

    this.isRecording = false;
    this._localSpeechGateState = null;

    const durationSeconds = this.recordingStartTime
      ? (Date.now() - this.recordingStartTime) / 1000
      : null;
    this.recordingStartTime = null;

    const chunks = this._pcmChunks;
    this._pcmChunks = [];
    this._teardownCapture();

    this.onStateChange?.({ isRecording: false, isProcessing: false });

    const shouldSave =
      shouldSaveDiscardedRecording(getSettings(), durationSeconds) && chunks.length > 0;
    if (shouldSave) {
      const blob = new Blob([buildWavBuffer(chunks, CAPTURE_SAMPLE_RATE)], { type: "audio/wav" });
      this.saveDiscardedTranscription(blob, durationSeconds).catch((err) => {
        logger.warn("Failed to save discarded transcription", { error: err.message }, "audio");
      });
    }

    return true;
  }

  cancelProcessing() {
    if (this.isProcessing) {
      this.isProcessing = false;
      this.onStateChange?.({ isRecording: false, isProcessing: false });
      return true;
    }
    return false;
  }

  async processAudio(audioBlob, metadata = {}) {
    const pipelineStart = performance.now();
    const settings = getSettings();
    const speechGateDecision = getLocalSpeechGateDecision(this._localSpeechGateState);
    this._localSpeechGateState = null;

    if (speechGateDecision.skip) {
      logger.info(
        "Speech gate skipped transcription",
        {
          reason: speechGateDecision.reason,
          peakRms: speechGateDecision.peakRms?.toFixed(4),
          peakAmplitude: speechGateDecision.peakAmplitude?.toFixed(4),
          speechWindowCount: speechGateDecision.speechWindowCount,
          maxConsecutiveSpeechWindows: speechGateDecision.maxConsecutiveSpeechWindows,
        },
        "audio"
      );
      this.isProcessing = false;
      this.onStateChange?.({ isRecording: false, isProcessing: false });
      this.onTranscriptionComplete?.({ success: true, text: "" });
      return;
    }

    try {
      const whisperModel = settings.whisperModel;
      const result = await this.processWithLocalWhisper(audioBlob, whisperModel);

      if (!this.isProcessing) {
        return;
      }

      this.lastAudioMetadata = {
        durationMs: metadata?.durationSeconds
          ? Math.round(metadata.durationSeconds * 1000)
          : Math.round(performance.now() - pipelineStart),
        provider: "whisper",
        model: whisperModel || null,
      };

      this.onTranscriptionComplete?.(result);

      logger.info(
        "Pipeline timing",
        {
          model: whisperModel,
          audioDurationMs: metadata.durationSeconds
            ? Math.round(metadata.durationSeconds * 1000)
            : null,
          transcriptionProcessingDurationMs:
            result?.timings?.transcriptionProcessingDurationMs ?? null,
          roundTripDurationMs: Math.round(performance.now() - pipelineStart),
          audioSizeBytes: audioBlob.size,
          audioFormat: audioBlob.type,
          outputTextLength: result?.text?.length,
        },
        "performance"
      );
    } catch (error) {
      const errorAtMs = Math.round(performance.now() - pipelineStart);

      logger.error("Pipeline failed", { errorAtMs, error: error.message }, "performance");

      if (error.message !== "No audio detected") {
        this.onError?.({
          title: "Transcription Error",
          description: `Transcription failed: ${error.message}`,
          code: error.code,
        });

        // Save failed transcription with audio so the user can retry later
        if (this.lastAudioBlob) {
          this.saveFailedTranscription(error.message, error.code || null, metadata);
        }
      }
    } finally {
      if (this.isProcessing) {
        this.isProcessing = false;
        this.onStateChange?.({ isRecording: false, isProcessing: false });
      }
    }
  }

  async processWithLocalWhisper(audioBlob, model = "base") {
    const timings = {};

    try {
      // Send original audio to main process - FFmpeg in main process handles conversion
      const arrayBuffer = await audioBlob.arrayBuffer();
      const language = getBaseLanguageCode(getSettings().preferredLanguage);
      const options = { model };
      if (language) {
        options.language = language;
      }

      // Add custom dictionary as initial prompt to help Whisper recognize specific words
      const dictionaryPrompt = this.getCustomDictionaryPrompt();
      if (dictionaryPrompt) {
        options.initialPrompt = dictionaryPrompt;
      }

      logger.debug(
        "Local transcription starting",
        {
          audioFormat: audioBlob.type,
          audioSizeBytes: audioBlob.size,
        },
        "performance"
      );

      const transcriptionStart = performance.now();
      const result = await window.electronAPI.transcribeLocalWhisper(arrayBuffer, options);
      timings.transcriptionProcessingDurationMs = Math.round(
        performance.now() - transcriptionStart
      );

      logger.debug(
        "Local transcription complete",
        {
          transcriptionProcessingDurationMs: timings.transcriptionProcessingDurationMs,
          success: result.success,
        },
        "performance"
      );

      if (result.success && result.text) {
        if (this.isDictionaryEcho(result.text)) {
          throw new Error("No audio detected");
        }
        const text = result.text.trim();
        if (!text) {
          throw new Error("No text transcribed");
        }
        return { success: true, text, rawText: result.text, source: "local", timings };
      } else if (result.success === false && result.message === "No audio detected") {
        throw new Error("No audio detected");
      } else {
        throw new Error(result.message || result.error || "Local Whisper transcription failed");
      }
    } catch (error) {
      if (error.message === "No audio detected") {
        throw error;
      }
      throw new Error(`Local Whisper failed: ${error.message}`);
    }
  }

  async safePaste(text, options = {}) {
    try {
      await window.electronAPI.pasteText(text, options);
      return true;
    } catch (error) {
      const message =
        error?.message ??
        (typeof error?.toString === "function" ? error.toString() : String(error));
      this.onError?.({
        title: "Paste Error",
        description: `Failed to paste text. Please check accessibility permissions. ${message}`,
      });
      return false;
    }
  }

  async saveTranscription(text, rawText = null) {
    if (!getSettings().dataRetentionEnabled) {
      logger.debug("Skipping transcription save — data retention disabled", {}, "audio");
      this.lastAudioBlob = null;
      this.lastAudioMetadata = null;
      return true;
    }

    try {
      const result = await window.electronAPI.saveTranscription(text, rawText);

      // Save audio if we have a captured blob and the transcription was saved successfully
      if (result?.id && this.lastAudioBlob) {
        try {
          const arrayBuffer = await this.lastAudioBlob.arrayBuffer();
          await window.electronAPI.saveTranscriptionAudio(
            result.id,
            arrayBuffer,
            this.lastAudioMetadata
          );
        } catch (audioErr) {
          // Non-blocking: transcription is saved even if audio save fails
          logger.warn("Failed to save transcription audio", { error: audioErr.message }, "audio");
        }
        this.lastAudioBlob = null;
        this.lastAudioMetadata = null;
      }

      return true;
    } catch {
      return false;
    }
  }

  async saveFailedTranscription(errorMessage, errorCode = null, metadata = {}) {
    if (!getSettings().dataRetentionEnabled) {
      logger.debug("Skipping failed transcription save — data retention disabled", {}, "audio");
      this.lastAudioBlob = null;
      this.lastAudioMetadata = null;
      return;
    }

    try {
      const result = await window.electronAPI.saveTranscription("", null, {
        status: "failed",
        errorMessage,
        errorCode,
      });

      if (result?.id && this.lastAudioBlob) {
        try {
          const durationMs = metadata?.durationSeconds
            ? Math.round(metadata.durationSeconds * 1000)
            : null;
          const arrayBuffer = await this.lastAudioBlob.arrayBuffer();
          await window.electronAPI.saveTranscriptionAudio(result.id, arrayBuffer, {
            durationMs,
            provider: null,
            model: null,
          });
        } catch (audioErr) {
          logger.warn(
            "Failed to save audio for failed transcription",
            { error: audioErr.message },
            "audio"
          );
        }
        this.lastAudioBlob = null;
        this.lastAudioMetadata = null;
      }
    } catch (error) {
      logger.error("Failed to save failed transcription record", { error: error.message }, "audio");
    }
  }

  async saveDiscardedTranscription(blob, durationSeconds) {
    let savedId = null;
    try {
      const result = await window.electronAPI.saveTranscription("", null, {
        status: "discarded",
      });
      if (!result?.id) return;
      savedId = result.id;

      if (blob) {
        const durationMs = durationSeconds ? Math.round(durationSeconds * 1000) : null;
        const arrayBuffer = await blob.arrayBuffer();
        await window.electronAPI.saveTranscriptionAudio(savedId, arrayBuffer, {
          durationMs,
          provider: null,
          model: null,
        });
      }
    } catch (error) {
      logger.error(
        "Failed to save discarded transcription record",
        { error: error.message },
        "audio"
      );
      // A discarded row is only recoverable through its audio; if the audio save
      // failed, drop the dead row instead of leaving an empty unrecoverable entry. See #907.
      if (savedId != null) {
        try {
          await window.electronAPI.deleteTranscription(savedId);
        } catch (cleanupError) {
          logger.warn(
            "Failed to clean up discarded row after audio save failure",
            { error: cleanupError.message },
            "audio"
          );
        }
      }
    }
  }

  getState() {
    return {
      isRecording: this.isRecording,
      isProcessing: this.isProcessing,
    };
  }

  cleanup() {
    this.isRecording = false;
    this._pcmChunks = [];
    this._teardownCapture();
    this._audioContext?.close().catch(() => {});
    this._audioContext = null;
    navigator.mediaDevices?.removeEventListener?.("devicechange", this._onDeviceChange);
  }
}

export default AudioManager;
