import * as z from "zod";
import { MEAL_LIMITS } from "@/lib/meals/form";
import { checkNutritionFacts } from "@/lib/nutrition/check";
import {
  type NutritionFacts,
  type Serving,
  nutritionFactsSchema,
} from "@/lib/nutrition/schemas";
import { type OfficialSource, isOnSite } from "./places";

// What the lookup model reads on a restaurant's page, and the checks that
// decide whether to believe it. The page is one the app does not control, so
// the answer is untrusted input: these checks are plain code, not
// instructions to the model.

/** The model's answer. Types only, every field required, as strict outputs need. */
export const lookupAnswerSchema = z.object({
  found: z.boolean(),
  basis: z.enum(["per100g", "per100ml", "perServing"]).nullable(),
  kcal: z.number().nullable(),
  proteinG: z.number().nullable(),
  carbsG: z.number().nullable(),
  fatG: z.number().nullable(),
  servingLabel: z.string().nullable(),
  servingGrams: z.number().nullable(),
  servingMl: z.number().nullable(),
});

export type LookupAnswer = z.infer<typeof lookupAnswerSchema>;

/** The page the model read: where the app fetched it, and the text it gave the model. */
export type ReadPage = { url: string; text: string };

/** Values a restaurant publishes, ready for the cache. */
export type PublishedFood = {
  name: string;
  place: string;
  facts: NutritionFacts;
  sourceUrl: string;
};

export type PublishedResult =
  | { ok: true; food: PublishedFood }
  | {
      ok: false;
      reason:
        | "not-found"
        | "off-site"
        | "not-on-page"
        | "implausible"
        | "other-serving"
        | "failed";
    };

/**
 * The model's answer as values to use, or why not. The page must be on the
 * place's official site, and the energy, protein and serving size the model
 * reports must appear in the text it read: a model that answers from memory
 * can invent numbers, and once did (170 kcal for strips published at 252).
 * The basis is the one the site publishes in, and values per serving must be
 * for as many pieces as the serving eaten.
 */
export function checkPublishedFood({
  answer,
  page,
  source,
  name,
  place,
  eaten,
}: {
  answer: LookupAnswer;
  page: ReadPage;
  source: Pick<OfficialSource, "site" | "publishes">;
  name: string;
  place: string;
  /** What one serving eaten is ("1 nugget"), or null for grams or millilitres. */
  eaten: string | null;
}): PublishedResult {
  const { kcal, proteinG, carbsG, fatG } = answer;
  if (
    !answer.found ||
    kcal === null ||
    proteinG === null ||
    carbsG === null ||
    fatG === null
  ) {
    return { ok: false, reason: "not-found" };
  }
  if (!isOnSite(page.url, source.site)) {
    return { ok: false, reason: "off-site" };
  }

  const basis = publishedBasis(source.publishes, answer.basis);
  if (!basis) return { ok: false, reason: "implausible" };
  const serving = servingFrom(answer, basis);
  const reported = [kcal, proteinG, serving?.grams, serving?.ml];
  if (
    reported.some(
      (value) => value !== undefined && !appearsIn(page.text, value),
    )
  ) {
    return { ok: false, reason: "not-on-page" };
  }
  // McDonald's gives the values of 4, 6 or 9 McNuggets: not one nugget's.
  if (
    basis === "perServing" &&
    serving &&
    (pieceCount(serving.label) ?? 1) !== (pieceCount(eaten ?? "") ?? 1)
  ) {
    return { ok: false, reason: "other-serving" };
  }

  const facts = nutritionFactsSchema.safeParse({
    basis,
    nutrients: { kcal, proteinG, carbsG, fatG },
    ...(serving ? { serving } : {}),
  });
  if (
    !facts.success ||
    checkNutritionFacts(facts.data).some((issue) => issue.severity === "error")
  ) {
    return { ok: false, reason: "implausible" };
  }
  return {
    ok: true,
    food: { name, place, facts: facts.data, sourceUrl: page.url },
  };
}

/**
 * The basis of the values: per serving where the site publishes so, else per
 * 100 g or 100 ml as the model read it; null when the two disagree.
 */
function publishedBasis(
  publishes: OfficialSource["publishes"],
  read: LookupAnswer["basis"],
): NutritionFacts["basis"] | null {
  if (publishes === "perServing") return "perServing";
  return read === "per100g" || read === "per100ml" ? read : null;
}

/**
 * One piece or serving, if the answer says what it is and it fits the form.
 * Values per serving always have one: McDonald's gives a Big Mac's values
 * per "portie", without naming it. Values per 100 g need one piece: the model
 * once gave "3 buc." and 90 g for strips published as "1 buc. 30g / 3 buc.
 * 90g", which would count 3 strips as 9.
 */
function servingFrom(
  answer: LookupAnswer,
  basis: NutritionFacts["basis"],
): Serving | undefined {
  const named = answer.servingLabel?.trim();
  const label =
    named && named.length <= MEAL_LIMITS.servingLabel
      ? named
      : basis === "perServing"
        ? "1 serving"
        : undefined;
  if (!label) return undefined;
  if (basis !== "perServing" && (pieceCount(label) ?? 1) > 1) {
    return undefined;
  }
  return {
    label,
    ...(answer.servingGrams && answer.servingGrams > 0
      ? { grams: answer.servingGrams }
      : {}),
    ...(answer.servingMl && answer.servingMl > 0
      ? { ml: answer.servingMl }
      : {}),
  };
}

const SIZE_UNITS = new Set(["g", "gr", "kg", "mg", "ml", "cl", "dl", "l"]);

/**
 * How many pieces a serving's label counts ("6 buc." and "6 nuggets": 6), or
 * null when it does not count them ("porție medie", "330 ml").
 */
export function pieceCount(label: string): number | null {
  const match = /^\s*(\d+)\s*(\p{L}+)/u.exec(label);
  if (!match || SIZE_UNITS.has(match[2].toLowerCase())) return null;
  return Number(match[1]);
}

/**
 * Whether `value` is written in `text` as a number of its own: 19.81 matches
 * "19,81" and "19.810", 252 matches "252 kcal", but 25 does not match "252".
 */
export function appearsIn(text: string, value: number): boolean {
  const [whole, decimals] = String(value).split(".");
  const pattern = decimals
    ? `${whole}[.,]${decimals}0*`
    : `${whole}(?:[.,]0+)?`;
  return new RegExp(`(?<![\\d.,])${pattern}(?!\\d)`).test(text);
}
