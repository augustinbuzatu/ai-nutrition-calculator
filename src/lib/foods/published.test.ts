import { describe, expect, it } from "vitest";
import {
  type LookupAnswer,
  type ReadPage,
  appearsIn,
  checkPublishedFood,
  pieceCount,
} from "./published";

/** What KFC Romania's Crispy Strips page says (December 2026). */
const kfcPage: ReadPage = {
  url: "https://kfc.ro/meniu/pui/crispy-strips",
  text: "Declarație nutrițională per 100g. Crispy Strips® 1053 252 13.98 1.81 11.04 <0.5 1,36 19.81 1,40. 1 buc. 30g / 3 buc. 90g",
};

const answer: LookupAnswer = {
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

const kfc = { site: "kfc.ro", publishes: "per100" } as const;
const mcdonalds = { site: "mcdonalds.ro", publishes: "perServing" } as const;

const check = (overrides: Partial<LookupAnswer>, page: ReadPage = kfcPage) =>
  checkPublishedFood({
    answer: { ...answer, ...overrides },
    page,
    source: kfc,
    name: "KFC Crispy Strips",
    place: "KFC",
    eaten: "1 strip",
  });

/** What McDonald's Romania's Big Mac page says (December 2026). */
const bigMacPage: ReadPage = {
  url: "https://mcdonalds.ro/produse/vita/big-mactm",
  text: "Declaratie nutritionala/ portie Valoare Energetica (kJ/kcal): 2106/503 Grasimi (g): 25 Glucide (g): 42 Proteine (g): 27",
};

const checkBigMac = (
  overrides: Partial<LookupAnswer>,
  eaten: string | null = "1 burger",
) =>
  checkPublishedFood({
    answer: {
      found: true,
      basis: "perServing",
      kcal: 503,
      proteinG: 27,
      carbsG: 42,
      fatG: 25,
      servingLabel: null,
      servingGrams: null,
      servingMl: null,
      ...overrides,
    },
    page: bigMacPage,
    source: mcdonalds,
    name: "Big Mac",
    place: "McDonald's",
    eaten,
  });

describe("checkPublishedFood", () => {
  it("accepts values read on the place's own page, with that page as the source", () => {
    expect(check({})).toEqual({
      ok: true,
      food: {
        name: "KFC Crispy Strips",
        place: "KFC",
        facts: {
          basis: "per100g",
          nutrients: { kcal: 252, proteinG: 19.81, carbsG: 11.04, fatG: 13.98 },
          serving: { label: "1 buc.", grams: 30 },
        },
        sourceUrl: "https://kfc.ro/meniu/pui/crispy-strips",
      },
    });
  });

  it("treats a missing value as not found", () => {
    expect(check({ found: false })).toEqual({ ok: false, reason: "not-found" });
    expect(check({ kcal: null })).toEqual({ ok: false, reason: "not-found" });
    expect(check({ fatG: null })).toEqual({ ok: false, reason: "not-found" });
  });

  it("refuses a page that ended up off the place's official site", () => {
    // A redirect can take the app anywhere.
    const elsewhere = { ...kfcPage, url: "https://some-blog.example/kfc" };
    expect(check({}, elsewhere)).toEqual({ ok: false, reason: "off-site" });
    const plain = { ...kfcPage, url: "http://kfc.ro/meniu/pui/crispy-strips" };
    expect(check({}, plain)).toEqual({ ok: false, reason: "off-site" });
  });

  it("refuses energy, protein or a serving size the page does not show", () => {
    // What happened once: 170 kcal, from memory, for strips published at 252.
    expect(check({ kcal: 170 })).toEqual({ ok: false, reason: "not-on-page" });
    expect(check({ proteinG: 14.21 })).toEqual({
      ok: false,
      reason: "not-on-page",
    });
    expect(check({ servingGrams: 90 }).ok).toBe(true);
    expect(check({ servingGrams: 45 })).toEqual({
      ok: false,
      reason: "not-on-page",
    });
    expect(check({ servingGrams: null, servingMl: 330 })).toEqual({
      ok: false,
      reason: "not-on-page",
    });
  });

  it("refuses impossible values, whatever the page says", () => {
    const page = { ...kfcPage, text: `${kfcPage.text} 2500 kcal 300 g` };
    expect(check({ kcal: 2500 }, page)).toEqual({
      ok: false,
      reason: "implausible",
    });
  });

  it("drops a piece's weight that is several pieces' weight", () => {
    // What happened once, for 3 strips: it would have counted them as 9.
    const several = check({ servingLabel: "3 buc.", servingGrams: 90 });
    expect(several.ok).toBe(true);
    expect(several.ok && several.food.facts.serving).toBeUndefined();
  });

  it("refuses values per serving for another number of pieces", () => {
    const nuggets = (servingLabel: string, eaten: string) =>
      checkBigMac({ servingLabel }, eaten);
    expect(nuggets("4 buc.", "1 nugget")).toEqual({
      ok: false,
      reason: "other-serving",
    });
    expect(nuggets("6 buc.", "1 serving")).toEqual({
      ok: false,
      reason: "other-serving",
    });
    expect(nuggets("6 buc.", "6 nuggets").ok).toBe(true);
    expect(nuggets("porție medie", "1 medium portion").ok).toBe(true);
    // Only values the page shows are the site's, for another serving.
    expect(
      checkBigMac({ kcal: 170, servingLabel: "4 buc." }, "1 nugget"),
    ).toEqual({ ok: false, reason: "not-on-page" });
    // Eaten in grams: the app cannot use values per serving anyway.
    expect(checkBigMac({ servingLabel: "4 buc." }, null)).toEqual({
      ok: false,
      reason: "other-serving",
    });
  });

  it("drops a serving it cannot use", () => {
    const long = "1 portie mare, cu sos, cartofi si bautura la alegere, 400 g";
    const kept = check({ servingLabel: long });
    expect(kept.ok).toBe(true);
    expect(kept.ok && kept.food.facts.serving).toBeUndefined();
  });

  it("takes values per 100 g or 100 ml from a site that publishes them so", () => {
    expect(check({ basis: "per100ml", servingGrams: null }).ok).toBe(true);
    expect(check({ basis: "perServing" })).toEqual({
      ok: false,
      reason: "implausible",
    });
    expect(check({ basis: null })).toEqual({
      ok: false,
      reason: "implausible",
    });
  });

  it("takes values per serving from a site that publishes them so, whatever basis the model read", () => {
    // What happened once: a Big Mac's values, published per serving, read as per 100 g.
    for (const basis of ["perServing", "per100g", null] as const) {
      expect(checkBigMac({ basis })).toEqual({
        ok: true,
        food: {
          name: "Big Mac",
          place: "McDonald's",
          facts: {
            basis: "perServing",
            nutrients: { kcal: 503, proteinG: 27, carbsG: 42, fatG: 25 },
            serving: { label: "1 serving" },
          },
          sourceUrl: bigMacPage.url,
        },
      });
    }
  });

  it("calls a serving the page does not name “1 serving”", () => {
    for (const servingLabel of [null, " ", "x".repeat(51)]) {
      const result = checkBigMac({ servingLabel });
      expect(result.ok && result.food.facts.serving).toEqual({
        label: "1 serving",
      });
    }
    expect(
      checkBigMac({ servingLabel: "porție medie" }).ok &&
        checkBigMac({ servingLabel: "porție medie" }),
    ).toMatchObject({
      food: { facts: { serving: { label: "porție medie" } } },
    });
  });
});

describe("pieceCount", () => {
  it("counts the pieces a label names", () => {
    expect(pieceCount("1 buc.")).toBe(1);
    expect(pieceCount("6 buc.")).toBe(6);
    expect(pieceCount("3 bucăți asortate")).toBe(3);
    expect(pieceCount("9 nuggets")).toBe(9);
  });

  it("does not count a size or a label without a number", () => {
    expect(pieceCount("330 ml")).toBeNull();
    expect(pieceCount("250g")).toBeNull();
    expect(pieceCount("0,5 l")).toBeNull();
    expect(pieceCount("porție medie")).toBeNull();
    expect(pieceCount("")).toBeNull();
  });
});

describe("appearsIn", () => {
  it("finds a number written as a number of its own", () => {
    expect(appearsIn("19,81 g", 19.81)).toBe(true);
    expect(appearsIn("1053 kJ/252 kcal", 252)).toBe(true);
    expect(appearsIn("sare 1,40", 1.4)).toBe(true);
    expect(appearsIn("252.0 kcal", 252)).toBe(true);
    expect(appearsIn("1 buc. 30g", 30)).toBe(true);
  });

  it("does not find a number inside another one", () => {
    expect(appearsIn("252 kcal", 25)).toBe(false);
    expect(appearsIn("1252 kcal", 252)).toBe(false);
    expect(appearsIn("19.815", 19.81)).toBe(false);
    expect(appearsIn("0.252", 252)).toBe(false);
  });
});
