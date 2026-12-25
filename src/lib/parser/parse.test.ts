import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_DESCRIPTION_LENGTH, parseMeal } from "@/lib/meals/form";
import { INSTRUCTIONS } from "./instructions";
import { languageModel } from "./model";
import { isParserConfigured, parseMealDescription } from "./parse";

const chicken = {
  name: "Piept de pui",
  amount: 150,
  unit: "g",
  servingLabel: null,
  kcal: 165,
  proteinG: 31,
  carbsG: 0,
  fatG: 3.6,
  note: null,
  place: null,
};
const eggs = {
  name: "Ouă fierte",
  amount: 2,
  unit: "serving",
  servingLabel: "1 ou",
  kcal: 78,
  proteinG: 6.3,
  carbsG: 0.6,
  fatG: 5.3,
  note: "Assumed large eggs.",
  place: null,
};

/** A model that answers every call with this text. */
function modelAnswering(text: string) {
  return new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: {
          total: 500,
          noCache: 500,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: 100, text: 100, reasoning: undefined },
      },
      warnings: [],
    },
  });
}

const modelFinding = (...foods: object[]) =>
  modelAnswering(JSON.stringify({ foods }));

describe("parseMealDescription", () => {
  beforeEach(() => {
    // Failures are logged on purpose; keep them out of the test output.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("turns each food into the meal form's fields", async () => {
    const result = await parseMealDescription(
      "150 g piept de pui și 2 ouă fierte",
      modelFinding(chicken, eggs),
    );

    expect(result).toEqual({
      ok: true,
      meals: [
        {
          fields: {
            name: "Piept de pui",
            basis: "per100g",
            servingLabel: "",
            kcal: "165",
            proteinG: "31",
            carbsG: "0",
            fatG: "3.6",
            amount: "150",
            unit: "g",
          },
          note: null,
          place: null,
        },
        {
          fields: {
            name: "Ouă fierte",
            basis: "perServing",
            servingLabel: "1 ou",
            kcal: "78",
            proteinG: "6.3",
            carbsG: "0.6",
            fatG: "5.3",
            amount: "2",
            unit: "serving",
          },
          note: "Assumed large eggs.",
          place: null,
        },
      ],
    });
  });

  it("keeps the restaurant or shop a food comes from, trimmed, or null", async () => {
    const strips = {
      ...chicken,
      name: "KFC Crispy Strips",
      unit: "serving",
      servingLabel: "1 strip",
      amount: 3,
      place: " KFC ",
    };
    const result = await parseMealDescription(
      "3 crispy strips de la KFC și piept de pui",
      modelAnswering(
        JSON.stringify({ foods: [strips, { ...chicken, place: " " }] }),
      ),
    );
    expect(result.ok && result.meals.map((meal) => meal.place)).toEqual([
      "KFC",
      null,
    ]);
  });

  it.each([
    ["g", "per100g"],
    ["kg", "per100g"],
    ["ml", "per100ml"],
    ["l", "per100ml"],
    ["serving", "perServing"],
  ])("gives %s the basis %s, which the form accepts", async (unit, basis) => {
    const result = await parseMealDescription(
      "something",
      modelFinding({ ...chicken, unit, servingLabel: "1 piece" }),
    );

    if (!result.ok) throw new Error(result.error);
    const { fields } = result.meals[0];
    expect(fields.basis).toBe(basis);
    expect(parseMeal(fields).ok).toBe(true);
  });

  it("keeps a serving label only for servings", async () => {
    const result = await parseMealDescription(
      "a cup of rice and an egg",
      modelFinding(
        { ...chicken, servingLabel: "1 cup" },
        { ...eggs, servingLabel: null },
      ),
    );

    if (!result.ok) throw new Error(result.error);
    expect(result.meals.map((meal) => meal.fields.servingLabel)).toEqual([
      "",
      "",
    ]);
    // The form then asks for the missing one.
    expect(parseMeal(result.meals[1].fields)).toMatchObject({
      ok: false,
      errors: { servingLabel: "Say what one serving is, like “1 burger”." },
    });
  });

  it("writes the model's spaces as plain ones", async () => {
    // gpt-oss on Groq wrote "Big\u00a0Mac", which matched no typed name.
    const result = await parseMealDescription(
      "un Big Mac",
      modelFinding({
        ...eggs,
        name: " Big\u00a0Mac ",
        servingLabel: "1\u202fburger",
        note: "Assumed\u00a0the  usual size.",
        place: " McDonald\u2019s\u00a0",
      }),
    );

    if (!result.ok) throw new Error(result.error);
    expect(result.meals[0]).toMatchObject({
      fields: { name: "Big Mac", servingLabel: "1 burger" },
      note: "Assumed the usual size.",
      place: "McDonald\u2019s",
    });
  });

  it("drops a note or a place that is only spaces", async () => {
    const result = await parseMealDescription(
      "2 ouă",
      modelFinding({ ...eggs, note: " \u00a0", place: "\u00a0" }),
    );

    if (!result.ok) throw new Error(result.error);
    expect(result.meals[0]).toMatchObject({ note: null, place: null });
  });

  it("rounds values to two decimals", async () => {
    const result = await parseMealDescription(
      "a can of cola",
      modelFinding({
        ...chicken,
        amount: 0.33,
        unit: "l",
        kcal: 42.00000000000001,
        carbsG: 10.6666,
        fatG: 0.005,
      }),
    );

    if (!result.ok) throw new Error(result.error);
    expect(result.meals[0].fields).toMatchObject({
      amount: "0.33",
      kcal: "42",
      carbsG: "10.67",
      fatG: "0.01",
    });
  });

  it("leaves odd values for the form to flag, food by food", async () => {
    const result = await parseMealDescription(
      "chicken and eggs",
      modelFinding({ ...chicken, kcal: -5 }, eggs),
    );

    if (!result.ok) throw new Error(result.error);
    expect(result.meals).toHaveLength(2);
    expect(parseMeal(result.meals[0].fields)).toMatchObject({
      ok: false,
      errors: { kcal: "Enter a number, like 165." },
    });
    expect(parseMeal(result.meals[1].fields).ok).toBe(true);
  });

  it("sends the description as the user's message, after the instructions", async () => {
    const model = modelFinding(chicken);
    await parseMealDescription("  150 g piept de pui \n", model);

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(model.doGenerateCalls[0].prompt).toEqual([
      { role: "system", content: INSTRUCTIONS },
      {
        role: "user",
        content: [{ type: "text", text: "150 g piept de pui" }],
      },
    ]);
  });

  it("does not call the model for an empty or a too long description", async () => {
    const model = modelFinding(chicken);

    expect(await parseMealDescription(" \n ", model)).toEqual({
      ok: false,
      error: "Describe what you ate.",
    });
    expect(
      await parseMealDescription("a".repeat(MAX_DESCRIPTION_LENGTH + 1), model),
    ).toEqual({ ok: false, error: "Use at most 500 characters." });
    expect(model.doGenerateCalls).toHaveLength(0);

    await parseMealDescription("a".repeat(MAX_DESCRIPTION_LENGTH), model);
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("says so when the text has no food in it", async () => {
    expect(
      await parseMealDescription("what's the weather?", modelFinding()),
    ).toEqual({
      ok: false,
      error:
        "No food or drink found. Try something like “150 g chicken breast and 200 g rice”.",
    });
  });

  const unreadable = {
    ok: false,
    error: "Your meal could not be read. Please try again, or add it by hand.",
  };

  it.each([
    ["is not JSON", "Sorry, I can't help with that."],
    ["breaks the schema", JSON.stringify({ foods: [{ name: "Pizza" }] })],
    [
      "uses a unit the app does not know",
      JSON.stringify({ foods: [{ ...chicken, unit: "cup" }] }),
    ],
  ])("fails gently when the answer %s", async (_case, text) => {
    expect(await parseMealDescription("pizza", modelAnswering(text))).toEqual(
      unreadable,
    );
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("fails gently when the provider does", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("Incorrect API key provided");
      },
    });

    expect(await parseMealDescription("pizza", model)).toEqual(unreadable);
    expect(console.error).toHaveBeenCalledOnce();
  });
});

describe("parseMealDescription with Groq", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("asks gpt-oss-120b for strict JSON at medium effort", async () => {
    vi.stubEnv("GROQ_API_KEY", "gsk_test");
    vi.stubEnv("GROQ_BASE_URL", "");
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () =>
        Response.json({
          id: "chatcmpl-1",
          object: "chat.completion",
          created: 1_760_000_000,
          model: "openai/gpt-oss-120b",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: JSON.stringify({ foods: [chicken] }),
              },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 500, completion_tokens: 100 },
        }),
    );
    vi.stubGlobal("fetch", fetch);

    const result = await parseMealDescription("150 g piept de pui");

    expect(result).toMatchObject({
      ok: true,
      meals: [{ fields: { name: "Piept de pui", kcal: "165" } }],
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer gsk_test",
    );
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      model: "openai/gpt-oss-120b",
      max_tokens: 4000,
      reasoning_effort: "medium",
      response_format: { type: "json_schema", json_schema: { strict: true } },
    });
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual([
      "system",
      "user",
    ]);
  });

  it("sends requests to GROQ_BASE_URL when set, for a fake server", async () => {
    vi.stubEnv("GROQ_API_KEY", "gsk_test");
    vi.stubEnv("GROQ_BASE_URL", "http://127.0.0.1:4010/v1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () =>
        Response.json({ error: { message: "nope" } }, { status: 400 }),
    );
    vi.stubGlobal("fetch", fetch);

    await parseMealDescription("150 g piept de pui");

    expect(fetch.mock.calls[0][0]).toBe(
      "http://127.0.0.1:4010/v1/chat/completions",
    );
  });
});

describe("parseMealDescription with Claude", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("uses the app's key and Anthropic's API, not the defaults in the environment", async () => {
    vi.stubEnv("APP_ANTHROPIC_API_KEY", "sk-ant-app");
    // What another tool in a hosted dev environment may set for itself.
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-other-tool");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://other-tool.invalid/v1");
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () =>
        Response.json({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-haiku-5-5",
          content: [
            // Adaptive thinking comes first, empty unless asked for.
            { type: "thinking", thinking: "", signature: "sig" },
            { type: "text", text: JSON.stringify({ foods: [chicken] }) },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 500, output_tokens: 100 },
        }),
    );
    vi.stubGlobal("fetch", fetch);

    const result = await parseMealDescription(
      "150 g piept de pui",
      languageModel("claude-haiku-5-5"),
    );

    expect(result).toMatchObject({
      ok: true,
      meals: [{ fields: { name: "Piept de pui", kcal: "165" } }],
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(new Headers(init.headers).get("x-api-key")).toBe("sk-ant-app");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      model: "claude-haiku-5-5",
      max_tokens: 4000,
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    // The API rejects sampling settings since October 2026.
    expect(body).not.toHaveProperty("temperature");
    // Thinking stays the model's default, without summaries nothing reads.
    expect(body).not.toHaveProperty("thinking");
  });
});

describe("languageModel for Claude without the app's key", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("never falls back to another tool's key", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("APP_ANTHROPIC_API_KEY", undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-other-tool");
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () =>
        Response.json(
          {
            type: "error",
            error: {
              type: "authentication_error",
              message: "invalid x-api-key",
            },
          },
          { status: 401 },
        ),
    );
    vi.stubGlobal("fetch", fetch);

    await parseMealDescription("pizza", languageModel("claude-haiku-5-5"));

    const [, init] = fetch.mock.calls[0];
    expect(new Headers(init.headers).get("x-api-key")).toBe("");
  });
});

describe("isParserConfigured", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("needs the Groq key, and only that", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("APP_ANTHROPIC_API_KEY", "sk-ant-app");
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    expect(isParserConfigured()).toBe(false);
    vi.stubEnv("GROQ_API_KEY", "gsk_test");
    expect(isParserConfigured()).toBe(true);
  });
});
