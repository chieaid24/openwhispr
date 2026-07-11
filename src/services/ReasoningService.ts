import { getModelProvider } from "../models/ModelRegistry";
import { BaseReasoningService, ReasoningConfig } from "./BaseReasoningService";
import logger from "../utils/logger";
import { PROVIDER_REGISTRY, type ProviderContext } from "./ai/inferenceProviders";

// Local-only reasoning: every request routes to the local llama.cpp provider
// via IPC. Cloud providers were removed in the private-copy strip-down.
class ReasoningService extends BaseReasoningService {
  private readonly providerContext: ProviderContext;

  constructor() {
    super();
    this.providerContext = {
      getApiKey: async () => "",
      getSystemPrompt: this.getSystemPrompt.bind(this),
      getCustomDictionary: this.getCustomDictionary.bind(this),
      getPreferredLanguage: this.getPreferredLanguage.bind(this),
      getUiLanguage: this.getUiLanguage.bind(this),
      callChatCompletionsApi: async () => {
        throw new Error("Cloud chat completions are not available in this build");
      },
      calculateMaxTokens: this.calculateMaxTokens.bind(this),
    };
  }

  async processText(
    text: string,
    model: string = "",
    agentName: string | null = null,
    config: ReasoningConfig = {}
  ): Promise<string> {
    const trimmedModel = model?.trim?.() || "";
    const providerId = config.provider || getModelProvider(trimmedModel);

    if (!trimmedModel) {
      throw new Error("No reasoning model selected");
    }

    logger.logReasoning("PROVIDER_SELECTION", {
      provider: providerId,
      model: trimmedModel,
      agentName,
      textLength: text.length,
    });

    const handler = PROVIDER_REGISTRY[providerId];
    if (!handler) {
      throw new Error(`Unsupported reasoning provider: ${providerId}`);
    }

    const startTime = Date.now();
    try {
      const result = await handler.call({
        text,
        model: trimmedModel,
        agentName,
        config,
        ctx: this.providerContext,
      });

      logger.logReasoning("PROVIDER_SUCCESS", {
        provider: providerId,
        model: trimmedModel,
        processingTimeMs: Date.now() - startTime,
        resultLength: result.length,
      });

      return result;
    } catch (error) {
      logger.logReasoning("PROVIDER_ERROR", {
        provider: providerId,
        model: trimmedModel,
        error: (error as Error).message,
      });
      throw error;
    }
  }

  async isAvailable(): Promise<boolean> {
    return typeof window !== "undefined" && !!window.electronAPI;
  }

  destroy(): void {}
}

const reasoningService = new ReasoningService();
export default reasoningService;
