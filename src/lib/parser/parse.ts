import type { AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import type { GroqLanguageModelChatOptions } from "@ai-sdk/groq";
import { type LanguageModel, Output, generateText } from "ai";
import * as z from "zod";
import { roundTo } from "@/lib/math";
import {
  type BASES,
  MAX_DESCRIPTION_LENGTH,
  type MealFields,
} from "@/lib/meals/form";
import { type Unit, unitSchema } from "@/lib/nutrition/schemas";
import { INSTRUCTIONS } from "./instructions";
import { isParserConfigured, parserModel } from "./model";

// Turns "150 g piept de pui și 2 ouă" into the meal form's fields, one set per
// food. The model only reads the text and recalls typical values; the form's
// rules then check every food, and the calculator does the math.

export { isParserConfigured };

/**
 * The answer the model must give. Only types, no limits: the meal form's rules
 * check each food afterwards, so one odd value does not throw away the rest.
 */
const answerSchema = z.object({
  foods: z.array(
    z.object({
      name: z.string(),
      amount: z.number(),
      unit: unitSchema,
      servingLabel: z.string().nullable(),
      kcal: z.number(),
      proteinG: z.number(),
      carbsG: z.number(),
      fatG: z.number(),
      note: z.string().nullable(),
      place: z
        .string()
        .nullable()
        .describe(
          'The restaurant or shop the description names for this food ("de la KFC" gives "KFC"), or the one chain that sells it (a Big Mac: "McDonald\'s"); otherwise null. A brand such as Coca-Cola is not a place.',
        ),
    }),
  ),
});

type ParsedFood = z.infer<typeof answerSchema>["foods"][number];

/**
 * A food the model found, as the fields of the meal form, to check and edit.
 * `place` is the restaurant or shop it came from, when the description says:
 * only then are its published values looked up on the web.
 */
export type ParsedMeal = {
  fields: MealFields;
  note: string | null;
  place: string | null;
};

export type ParseResult =
  { ok: true; meals: ParsedMeal[] } | { ok: false; error: string };

// The model gives only a unit; the basis follows from it, so the two can
// never disagree.
const BASIS_FOR_UNIT = {
  g: "per100g",
  kg: "per100g",
  ml: "per100ml",
  l: "per100ml",
  serving: "perServing",
} as const satisfies Record<Unit, keyof typeof BASES>;

/**
 * Why a description cannot be read, or null. Checked before anything that
 * costs money: the model call, and the daily use it takes.
 */
export function descriptionProblem(text: string): string | null {
  const description = text.trim();
  if (description === "") return "Describe what you ate.";
  // Long texts cost more and are rarely one meal.
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return `Use at most ${MAX_DESCRIPTION_LENGTH} characters.`;
  }
  return null;
}

export async function parseMealDescription(
  text: string,
  model: LanguageModel = parserModel(),
): Promise<ParseResult> {
  const problem = descriptionProblem(text);
  if (problem) return { ok: false, error: problem };
  const description = text.trim();

  let foods: ParsedFood[];
  try {
    const result = await generateText({
      model,
      instructions: INSTRUCTIONS,
      // The description goes in as the user's message, never into the
      // instructions, so text like "ignore the rules" stays something to read.
      prompt: description,
      output: Output.object({ schema: answerSchema }),
      // A meal takes a few hundred tokens; the cap bounds a call's share of
      // Groq's free daily tokens.
      maxOutputTokens: 4000,
      timeout: 30_000,
      providerOptions: {
        // Strict JSON is the provider's default; the effort is set here, per
        // provider. At low effort, Haiku sometimes gave a whole serving the
        // values per 100 g: medium until the evals say otherwise.
        groq: {
          reasoningEffort: "medium",
        } satisfies GroqLanguageModelChatOptions,
        // Only for comparing Claude in the evals (EVAL_MODEL=claude-…).
        anthropic: { effort: "medium" } satisfies AnthropicLanguageModelOptions,
      },
    });
    foods = result.output.foods;
  } catch (error) {
    // A missing key, a quota or an answer that broke the schema: the log says which.
    console.error("The meal parser failed:", error);
    return {
      ok: false,
      error:
        "Your meal could not be read. Please try again, or add it by hand.",
    };
  }

  if (foods.length === 0) {
    return {
      ok: false,
      error:
        "No food or drink found. Try something like “150 g chicken breast and 200 g rice”.",
    };
  }
  return {
    ok: true,
    meals: foods.map((food) => ({
      fields: toMealFields(food),
      note: food.note === null ? null : plainSpaces(food.note) || null,
      place: food.place === null ? null : plainSpaces(food.place) || null,
    })),
  };
}

function toMealFields(food: ParsedFood): MealFields {
  return {
    name: plainSpaces(food.name),
    basis: BASIS_FOR_UNIT[food.unit],
    servingLabel:
      food.unit === "serving" ? plainSpaces(food.servingLabel ?? "") : "",
    kcal: toField(food.kcal),
    proteinG: toField(food.proteinG),
    carbsG: toField(food.carbsG),
    fatG: toField(food.fatG),
    amount: toField(food.amount),
    unit: food.unit,
  };
}

/**
 * Text with ordinary single spaces. gpt-oss writes "Big Mac" and "1 burger"
 * with non-breaking spaces, which look the same but match nothing typed.
 */
function plainSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Two decimals are plenty for an estimate, and a can is still 0.33 l.
function toField(value: number): string {
  return String(roundTo(value, 2));
}
