import { describe, expect, it } from "vitest";
import { PARSER_MODEL, languageModel } from "./model";

describe("languageModel", () => {
  it.each([
    [PARSER_MODEL, "groq"],
    ["openai/gpt-oss-20b", "groq"],
    ["claude-haiku-5-5", "anthropic"],
  ])("sends %s to %s", (modelId, provider) => {
    const model = languageModel(modelId);
    expect(model.provider.startsWith(provider)).toBe(true);
    expect(model.modelId).toBe(modelId);
  });
});
