import { useCallback } from "react";
import { useShallow } from "zustand/react/shallow";
import { useTranslation } from "react-i18next";
import {
  useSettingsStore,
  selectResolvedLLMConfig,
  setResolvedLLMConfig,
} from "../../stores/settingsStore";
import ReasoningModelSelector from "../ReasoningModelSelector";
import { Toggle } from "../ui/toggle";
import type { InferenceMode } from "../../types/electron";
import type { InferenceScope } from "../../config/inferenceScopes";
import { getLocalModel } from "../../models/ModelRegistry";

interface InferenceConfigEditorProps {
  scope: InferenceScope;
  onModeChange?: (mode: InferenceMode) => void;
}

// Local llama.cpp is the only inference mode in this build; the old
// cloud/self-hosted/enterprise mode selector is gone.
export default function InferenceConfigEditor({ scope }: InferenceConfigEditorProps) {
  const { t } = useTranslation();
  const config = useSettingsStore(useShallow((s) => selectResolvedLLMConfig(s, scope)));

  const setField = useCallback(
    <K extends keyof Omit<typeof config, "scope">>(field: K) =>
      (value: NonNullable<(typeof config)[K]>) => {
        setResolvedLLMConfig(scope, { [field]: value });
      },
    [scope]
  );

  const showThinkingToggle = !!getLocalModel(config.model)?.supportsThinking;

  return (
    <div className="space-y-3">
      <ReasoningModelSelector
        reasoningModel={config.model}
        setReasoningModel={setField("model")}
        localReasoningProvider={config.provider}
        setLocalReasoningProvider={setField("provider")}
        setReasoningMode={setField("mode")}
        mode="local"
      />

      {showThinkingToggle && (
        <div className="flex items-start justify-between gap-3 pt-1">
          <div className="flex-1 min-w-0">
            <h4 className="text-sm font-medium text-foreground">
              {t("reasoning.disableThinking.label")}
            </h4>
            <p className="text-xs text-muted-foreground">{t("reasoning.disableThinking.help")}</p>
          </div>
          <Toggle checked={config.disableThinking} onChange={setField("disableThinking")} />
        </div>
      )}
    </div>
  );
}
