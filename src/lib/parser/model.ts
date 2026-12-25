import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";

/** A model object, not a gateway id string, so middleware can wrap it. */
type Model = Exclude<LanguageModel, string>;

/**
 * Free on Groq's plan, with strict JSON output; `npm run eval` checks it is
 * good enough. Other Groq models can be compared with EVAL_MODEL.
 */
export const PARSER_MODEL = "openai/gpt-oss-120b";

/**
 * Reads restaurant pages. Groq's free plan limits each model on its own, so
 * lookups do not use up the 100 requests a day that descriptions have.
 */
export const LOOKUP_MODEL = "openai/gpt-oss-20b";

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

/** A Groq model by id, such as EVAL_MODEL. */
export function languageModel(modelId: string): Model {
  return groqProvider()(modelId);
}

/** The model the app reads meals with. */
export function parserModel(): Model {
  return languageModel(PARSER_MODEL);
}

/** The model the app reads restaurant pages with. */
export function lookupModel(): Model {
  return languageModel(LOOKUP_MODEL);
}
