import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedMeal } from "@/lib/parser/parse";
import {
  CHOOSE_INSTRUCTIONS,
  READ_INSTRUCTIONS,
  findPublishedFood,
} from "./lookup";
import { forgetProductLists } from "./pages";

const SITEMAP = "https://kfc.ro/sitemap.xml";
const PAGE = "https://kfc.ro/meniu/pui/crispy-strips";

const strips: ParsedMeal & { place: string } = {
  fields: {
    name: "KFC Crispy Strips",
    basis: "perServing",
    servingLabel: "1 fâșie",
    kcal: "127",
    proteinG: "7",
    carbsG: "9",
    fatG: "7",
    amount: "3",
    unit: "serving",
  },
  note: null,
  place: "KFC",
};

const sitemap = `<urlset>
  <url><loc>https://kfc.ro/meniu/pui</loc></url>
  <url><loc>https://kfc.ro/meniu/pui/crispy-strips</loc></url>
  <url><loc>https://kfc.ro/meniu/meniuri/meniu-crispy-strips</loc></url>
  <url><loc>https://kfc.ro/meniu/pui/hot-wings</loc></url>
</urlset>`;

/** KFC Romania's Crispy Strips page, cut down (December 2026). */
const page = `<html><head><title>KFC Crispy Strips®</title><script>window.kcal = 170;</script></head><body>
  <nav>Meniu Comandă Restaurante</nav>
  <p>CRISPY STRIPS® (Fasii din piept de pui picant pane) 1 buc. 30g / 3 buc. 90g</p>
  <table><tr><th>Valoare energetică (kcal)</th><th>Proteine (g)</th></tr>
  <tr><td>Crispy Strips®</td><td>1053</td><td>252</td><td>13.98</td><td>11.04</td><td>19.81</td></tr></table>
</body></html>`;
const pageText =
  "Meniu Comandă Restaurante CRISPY STRIPS® (Fasii din piept de pui picant pane) 1 buc. 30g / 3 buc. 90g Valoare energetică (kcal) Proteine (g) Crispy Strips® 1053 252 13.98 11.04 19.81";

const answer = {
  found: true,
  basis: "per100g",
  kcal: 252,
  proteinG: 19.81,
  carbsG: 11.04,
  fatG: 13.98,
  servingLabel: "1 buc.",
  servingGrams: 30,
  servingMl: null,
};

/** A site that serves `pages` by address, and turns anything else away. */
function site(pages: Record<string, string>) {
  return vi.fn(async (url: string) => {
    const body = pages[url];
    const response = new Response(body ?? "Not found", {
      status: body === undefined ? 404 : 200,
    });
    Object.defineProperty(response, "url", { value: url });
    return response;
  });
}

/** A model that gives these answers, one per call. */
function modelAnswering(...replies: object[]) {
  let calls = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(replies[calls++]) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: {
          total: 1500,
          noCache: 1500,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: 300, text: 100, reasoning: 200 },
      },
      warnings: [],
    }),
  });
}

describe("findPublishedFood", () => {
  beforeEach(() => {
    forgetProductLists();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", site({ [SITEMAP]: sitemap, [PAGE]: page }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("returns the values the place's page publishes, with the page as the source", async () => {
    const model = modelAnswering({ path: "pui/crispy-strips" }, answer);
    expect(await findPublishedFood(strips, model)).toEqual({
      ok: true,
      food: {
        name: "KFC Crispy Strips",
        place: "KFC",
        facts: {
          basis: "per100g",
          nutrients: { kcal: 252, proteinG: 19.81, carbsG: 11.04, fatG: 13.98 },
          serving: { label: "1 buc.", grams: 30 },
        },
        sourceUrl: PAGE,
      },
    });
  });

  it("asks for the page from the site's list, then for the values in its text", async () => {
    const model = modelAnswering({ path: "pui/crispy-strips" }, answer);
    await findPublishedFood(strips, model);

    // Not how many: told "3 ×", the model once gave 3 strips' weight as one's.
    const food = "Product: KFC Crispy Strips\nFrom: KFC\nOne serving: 1 fâșie";
    const [choose, read] = model.doGenerateCalls;
    expect(choose.prompt).toEqual([
      { role: "system", content: CHOOSE_INSTRUCTIONS },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `${food}\n\nPages:\npui/crispy-strips\npui/hot-wings`,
          },
        ],
      },
    ]);
    // The page's text, without its markup or scripts: what the checks read too.
    expect(read.prompt).toEqual([
      { role: "system", content: READ_INSTRUCTIONS },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `${food}\n\nPage pui/crispy-strips, “KFC Crispy Strips®”:\n${pageText}`,
          },
        ],
      },
    ]);
  });

  it("opens the one listed page an answer cut short means", async () => {
    const model = modelAnswering({ path: "crispy-strips" }, answer);
    expect((await findPublishedFood(strips, model)).ok).toBe(true);
  });

  it("opens only a page from the site's list", async () => {
    const fetch = site({ [SITEMAP]: sitemap, [PAGE]: page });
    vi.stubGlobal("fetch", fetch);
    for (const path of ["pui/zinger", "../../evil.example", null]) {
      expect(
        await findPublishedFood(strips, modelAnswering({ path }, answer)),
      ).toEqual({ ok: false, reason: "not-found" });
    }
    // The list, once: it is kept.
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([SITEMAP]);
  });

  it("refuses values the page does not show", async () => {
    const model = modelAnswering(
      { path: "pui/crispy-strips" },
      { ...answer, kcal: 170 },
    );
    expect(await findPublishedFood(strips, model)).toEqual({
      ok: false,
      reason: "not-on-page",
    });
  });

  it("reports a site that turns it away, without asking the model", async () => {
    vi.stubGlobal("fetch", site({}));
    const model = modelAnswering({ path: "pui/crispy-strips" }, answer);
    expect(await findPublishedFood(strips, model)).toEqual({
      ok: false,
      reason: "failed",
    });
    expect(model.doGenerateCalls).toHaveLength(0);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("reports a sitemap without product pages: the site has changed", async () => {
    vi.stubGlobal("fetch", site({ [SITEMAP]: "<urlset></urlset>" }));
    const model = modelAnswering({ path: "pui/crispy-strips" }, answer);
    expect(await findPublishedFood(strips, model)).toEqual({
      ok: false,
      reason: "failed",
    });
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("reports a failed call instead of throwing", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("Rate limit reached for model openai/gpt-oss-20b");
      },
    });
    expect(await findPublishedFood(strips, model)).toEqual({
      ok: false,
      reason: "failed",
    });
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("does nothing for a place it cannot read", async () => {
    const fetch = site({});
    vi.stubGlobal("fetch", fetch);
    const model = modelAnswering({ path: null }, answer);
    expect(
      await findPublishedFood({ ...strips, place: "Bistro Ana" }, model),
    ).toEqual({ ok: false, reason: "not-found" });
    expect(fetch).not.toHaveBeenCalled();
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("reads with gpt-oss-20b on Groq, with strict JSON, by default", async () => {
    vi.stubEnv("GROQ_API_KEY", "gsk_test");
    const replies = [{ path: "pui/crispy-strips" }, answer];
    const groq = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () =>
        Response.json({
          id: "chatcmpl-1",
          object: "chat.completion",
          created: 0,
          model: "openai/gpt-oss-20b",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: JSON.stringify(replies.shift()),
              },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 1500, completion_tokens: 300 },
        }),
    );
    const fromSite = site({ [SITEMAP]: sitemap, [PAGE]: page });
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      url.startsWith("https://api.groq.com/") ? groq(url, init) : fromSite(url),
    );

    expect((await findPublishedFood(strips)).ok).toBe(true);
    expect(groq).toHaveBeenCalledTimes(2);
    for (const [url, init] of groq.mock.calls) {
      expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
      expect(JSON.parse(String(init.body))).toMatchObject({
        model: "openai/gpt-oss-20b",
        max_tokens: 2000,
        reasoning_effort: "low",
        response_format: { type: "json_schema", json_schema: { strict: true } },
      });
    }
  });
});
