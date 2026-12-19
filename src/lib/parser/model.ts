import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";

/** A model object, not a gateway id string, so middleware can wrap it. */
type Model = Exclude<LanguageModel, string>;

/**
 * Free on Groq's plan, with strict JSON output; `npm run eval` checks it is
 * good enough. Other Groq models can be compared with EVAL_MODEL.
 */
export const PARSER_MODEL = "openai/gpt-oss-120b";

/** Without the Groq key, the log page offers only the manual form. */
export function isParserConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY);
}

/**
 * Groq, with the key from GROQ_API_KEY. GROQ_BASE_URL points it at a fake
 * server for end-to-end tests; unset, it is Groq's own API.
 */
export function groqProvider() {
  return createGroq({ baseURL: process.env.GROQ_BASE_URL || undefined });
}

/**
 * Anthropic with the app's key and address, for the web-search agent until
 * its free replacement. Never the provider's defaults, ANTHROPIC_API_KEY and
 * ANTHROPIC_BASE_URL: hosted dev environments often set them for other tools,
 * and that base URL would send the app's key to another tool's endpoint.
 */
export function anthropicProvider() {
  return createAnthropic({
    apiKey: process.env.APP_ANTHROPIC_API_KEY ?? "",
    baseURL: "https://api.anthropic.com/v1",
  });
}

/** The model for an id: "claude-…" goes to Anthropic, anything else to Groq. */
export function languageModel(modelId: string): Model {
  if (modelId.startsWith("claude-")) return anthropicProvider()(modelId);
  return groqProvider()(modelId);
}

/** The model the app reads meals with. */
export function parserModel(): Model {
  return languageModel(PARSER_MODEL);
}
