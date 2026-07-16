import modelData from "./modelRegistryData.json";

export interface WhisperModelInfo {
  name: string;
  description: string;
  descriptionKey?: string;
  size: string;
  sizeMb: number;
  expectedSizeBytes?: number;
  recommended?: boolean;
  downloadUrl: string;
  fileName: string;
}

export interface WhisperModelConfig {
  url: string;
  size: number;
  fileName: string;
}

export type WhisperModelsMap = Record<string, WhisperModelInfo>;

export const WHISPER_MODEL_INFO: WhisperModelsMap = modelData.whisperModels;

export function getWhisperModels(): WhisperModelsMap {
  return WHISPER_MODEL_INFO;
}

export function getWhisperModelInfo(modelId: string): WhisperModelInfo | undefined {
  return WHISPER_MODEL_INFO[modelId];
}

export function getWhisperModelConfig(modelId: string): WhisperModelConfig | null {
  const modelInfo = WHISPER_MODEL_INFO[modelId];
  if (!modelInfo) return null;
  return {
    url: modelInfo.downloadUrl,
    size: modelInfo.expectedSizeBytes || modelInfo.sizeMb * 1_000_000,
    fileName: modelInfo.fileName,
  };
}

export function getValidWhisperModelNames(): string[] {
  return Object.keys(WHISPER_MODEL_INFO);
}
