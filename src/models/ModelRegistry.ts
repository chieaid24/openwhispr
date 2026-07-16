import modelData from "./modelRegistryData.json";

interface WhisperModelInfo {
  name: string;
  size: string;
  sizeMb: number;
  expectedSizeBytes?: number;
  recommended?: boolean;
}

type WhisperModelsMap = Record<string, WhisperModelInfo>;

export const WHISPER_MODEL_INFO: WhisperModelsMap = modelData.whisperModels;
