import { useCallback } from "react";
import { useSettingsStore } from "../../stores/settingsStore";
import TranscriptionModelPicker from "../TranscriptionModelPicker";

// Upload transcription is local-only in this build.
export function UploadTranscriptionPanel() {
  const {
    uploadWhisperModel,
    setUploadWhisperModel,
    uploadLocalTranscriptionProvider,
    setUploadLocalTranscriptionProvider,
    uploadParakeetModel,
    setUploadParakeetModel,
  } = useSettingsStore();

  const handleLocalTranscriptionModelSelect = useCallback(
    (modelId: string) => {
      if (uploadLocalTranscriptionProvider === "nvidia") {
        setUploadParakeetModel(modelId);
      } else {
        setUploadWhisperModel(modelId);
      }
    },
    [uploadLocalTranscriptionProvider, setUploadParakeetModel, setUploadWhisperModel]
  );

  return (
    <div className="space-y-3">
      <TranscriptionModelPicker
        selectedLocalModel={
          uploadLocalTranscriptionProvider === "nvidia" ? uploadParakeetModel : uploadWhisperModel
        }
        onLocalModelSelect={handleLocalTranscriptionModelSelect}
        selectedLocalProvider={uploadLocalTranscriptionProvider}
        onLocalProviderSelect={setUploadLocalTranscriptionProvider}
        useLocalWhisper
        onModeChange={() => {}}
        mode="local"
        variant="settings"
      />
    </div>
  );
}
