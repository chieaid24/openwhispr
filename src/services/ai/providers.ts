import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

// Renderer-side AI SDK factory. Local llama.cpp only — llama-server exposes an
// OpenAI-compatible Chat Completions endpoint, so the OpenAI SDK client is
// pointed at the local baseURL.

export async function getAIModel(
  provider: string,
  model: string,
  _apiKey: string,
  baseURL?: string
): Promise<LanguageModel> {
  switch (provider) {
    case "local":
      return createOpenAI({ apiKey: "no-key", baseURL }).chat(model);
    default:
      throw new Error(`Unsupported AI SDK provider for renderer: ${provider}`);
  }
}
