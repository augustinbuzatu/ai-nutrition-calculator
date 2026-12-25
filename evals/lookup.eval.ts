import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeEach, describe, it } from "vitest";
import { findPublishedFood } from "@/lib/foods/lookup";
import type { PublishedResult } from "@/lib/foods/published";
import { formatNumber } from "@/lib/format";
import {
  LOOKUP_MODEL,
  isParserConfigured,
  languageModel,
} from "@/lib/parser/model";
import type { ParsedMeal } from "@/lib/parser/parse";
import { type Call, recordingCalls, usageLines } from "./usage";

// Looks foods up on the real sites with the real model, and compares the
// values with what the sites publish. Two calls a food, on the lookup model's
// own quota. To compare another model: EVAL_MODEL=… npm run eval -- lookup

const modelId = process.env.EVAL_MODEL || LOOKUP_MODEL;
if (!isParserConfigured()) {
  throw new Error(
    "npm run eval calls a real model: add GROQ_API_KEY to .env.local first.",
  );
}

type Published = {
  basis: "per100g" | "per100ml" | "perServing";
  kcal: number;
  proteinG: number;
  /** What one piece weighs, for values per 100 g. */
  grams?: number;
};

type LookupCase = {
  /** The food as the parser gives it: an estimate, with its place. */
  meal: ParsedMeal & { place: string };
  /** What the site publishes, or null when it does not sell the food. */
  published: Published | null;
};

/** A food the parser read, with made-up estimates the lookup should replace. */
function food(
  name: string,
  place: string,
  amount: number,
  servingLabel: string,
): ParsedMeal & { place: string } {
  return {
    fields: {
      name,
      basis: "perServing",
      servingLabel,
      kcal: "200",
      proteinG: "10",
      carbsG: "20",
      fatG: "8",
      amount: String(amount),
      unit: "serving",
    },
    note: null,
    place,
  };
}

// The values are the sites' own, December 2026.
const CASES: LookupCase[] = [
  {
    meal: food("KFC Crispy Strips", "KFC", 3, "1 strip"),
    // kfc.ro/meniu/pui/crispy-strips: per 100 g, "1 buc. 30g".
    published: { basis: "per100g", kcal: 252, proteinG: 19.81, grams: 30 },
  },
  {
    // In English, and by what it is: KFC calls it Pui Kentucky.
    meal: food("KFC Original Recipe chicken", "KFC", 3, "1 piece"),
    // kfc.ro/meniu/pui/kentucky: per 100 g, "1 buc. 75g".
    published: { basis: "per100g", kcal: 248, proteinG: 21.03, grams: 75 },
  },
  {
    meal: food("Big Mac", "McDonald's", 1, "1 burger"),
    // mcdonalds.ro/produse/vita/big-mactm: per serving.
    published: { basis: "perServing", kcal: 503, proteinG: 27 },
  },
  {
    meal: food("Medium fries", "McDonald's", 1, "1 medium portion"),
    // mcdonalds.ro/produse/cartofi/portie-medie-de-cartofi-prajiti.
    published: { basis: "perServing", kcal: 330, proteinG: 3.9 },
  },
  {
    meal: food("McPuișor", "McDonald's", 2, "1 burger"),
    // mcdonalds.ro/produse/pui/mcpuisortm.
    published: { basis: "perServing", kcal: 272, proteinG: 10 },
  },
  {
    meal: food("Chicken McNuggets", "McDonald's", 1, "6 nuggets"),
    // mcdonalds.ro/produse/pui/chicken-mcnuggets: 4, 6 or 9 pieces a serving.
    published: { basis: "perServing", kcal: 268, proteinG: 17 },
  },
  {
    // Published only for 4, 6 or 9 pieces: the estimate should stay.
    meal: food("Chicken McNuggets", "McDonald's", 6, "1 nugget"),
    published: null,
  },
  {
    // KFC Romania sells no pizza: the estimate should stay.
    meal: food("Pizza Margherita", "KFC", 1, "1 pizza"),
    published: null,
  },
];

const calls: Call[] = [];
const model = recordingCalls(languageModel(modelId), calls);

/**
 * Groq's free plan allows 8,000 tokens a minute, and a lookup takes about
 * 3,500: one food every half minute, so the eval measures the lookup, not the
 * rate limit.
 */
const PAUSE_MS = 30_000;

type Graded = {
  result: PublishedResult;
  failures: string[];
  /** What the model answered, call by call. */
  answers: string[];
};
const results = new Map<number, Graded>();

describe(`lookup on ${modelId}`, () => {
  beforeEach(async () => {
    if (calls.length > 0) await sleep(PAUSE_MS);
  }, PAUSE_MS + 5_000);

  CASES.forEach((testCase, index) => {
    it(title(testCase), async ({ expect }) => {
      // One case at a time, so the calls since `first` are this case's.
      const first = calls.length;
      const result = await findPublishedFood(testCase.meal, model);
      const failures = grade(testCase.published, result);
      const answers = calls.slice(first).map((call) => call.text);
      results.set(index, { result, failures, answers });
      expect(failures).toEqual([]);
    });
  });

  afterAll(() => {
    console.log(report());
  });
});

/** "6 × 1 nugget of Chicken McNuggets from McDonald's" */
function title({ meal }: LookupCase): string {
  const { amount, servingLabel, name } = meal.fields;
  return `${amount} × ${servingLabel} of ${name} from ${meal.place}`;
}

/** What differs from the published values, or nothing. */
function grade(published: Published | null, result: PublishedResult): string[] {
  if (!published) {
    return result.ok ? [`found ${result.food.sourceUrl}, which is wrong`] : [];
  }
  if (!result.ok) return [`not found (${result.reason})`];
  const { facts } = result.food;
  const failures: string[] = [];
  const expect = (what: string, got: unknown, wanted: unknown) => {
    if (got !== wanted) failures.push(`${what}: ${got}, published ${wanted}`);
  };
  expect("basis", facts.basis, published.basis);
  expect("kcal", facts.nutrients.kcal, published.kcal);
  expect("protein", facts.nutrients.proteinG, published.proteinG);
  if (published.grams !== undefined) {
    expect("one piece (g)", facts.serving?.grams, published.grams);
  }
  return failures;
}

function report(): string {
  const lines = [`Lookup eval: ${modelId}`, ""];
  let passed = 0;
  CASES.forEach((testCase, index) => {
    const graded = results.get(index);
    if (!graded) return;
    const { result, failures, answers } = graded;
    if (failures.length === 0) passed += 1;
    lines.push(`${failures.length === 0 ? "✓" : "✗"} ${title(testCase)}`);
    if (result.ok) {
      const { facts, sourceUrl } = result.food;
      const { kcal, proteinG } = facts.nutrients;
      const serving = facts.serving
        ? `, ${facts.serving.label}${facts.serving.grams ? ` = ${formatNumber(facts.serving.grams)} g` : ""}`
        : "";
      lines.push(
        `    ${sourceUrl}`,
        `    ${formatNumber(kcal)} kcal, ${formatNumber(proteinG)} g protein ${facts.basis}${serving}`,
      );
    } else {
      lines.push(`    no values (${result.reason})`);
    }
    for (const failure of failures) lines.push(`    ! ${failure}`);
    if (failures.length > 0) {
      for (const answer of answers) lines.push(`    answered ${answer}`);
    }
  });
  lines.push("", `${passed}/${results.size} foods right`, ...usageLines(calls));
  return lines.join("\n");
}
