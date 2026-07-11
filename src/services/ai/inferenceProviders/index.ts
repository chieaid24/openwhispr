import type { InferenceProvider } from "./types";
import { localProvider } from "./local";

export const PROVIDER_REGISTRY: Readonly<Record<string, InferenceProvider>> = Object.freeze({
  local: localProvider,
});

export type { InferenceProvider, ProviderContext, ProviderCallParams } from "./types";
