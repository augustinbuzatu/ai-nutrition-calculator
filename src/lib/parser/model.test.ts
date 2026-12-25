import { describe, expect, it } from "vitest";
import {
  LOOKUP_MODEL,
  PARSER_MODEL,
  languageModel,
  lookupModel,
  parserModel,
} from "./model";

describe("models", () => {
  it("reads meals and looks food up on Groq, with a quota each", () => {
    expect(parserModel().provider).toMatch(/^groq/);
    expect(parserModel().modelId).toBe(PARSER_MODEL);
    expect(lookupModel().provider).toMatch(/^groq/);
    expect(lookupModel().modelId).toBe(LOOKUP_MODEL);
    expect(LOOKUP_MODEL).not.toBe(PARSER_MODEL);
  });

  it("sends any other model id to Groq", () => {
    const model = languageModel("qwen/qwen3-32b");
    expect(model.provider).toMatch(/^groq/);
    expect(model.modelId).toBe("qwen/qwen3-32b");
  });
});
