import { afterAll, describe, it } from "vitest";
import {
  PARSER_MODEL,
  isParserConfigured,
  languageModel,
} from "@/lib/parser/model";
import { parseMealDescription } from "@/lib/parser/parse";
import { CASES } from "./cases";
import { type Grade, gradeCase } from "./grade";
import { type Call, recordingCalls, usageLines } from "./usage";

// Runs every case against the real model and prints a report. To compare
// another model: EVAL_MODEL=qwen/qwen3.8-27b npm run eval -- parser

const modelId = process.env.EVAL_MODEL || PARSER_MODEL;
if (!isParserConfigured()) {
  throw new Error(
    "npm run eval calls a real model: add GROQ_API_KEY to .env.local first.",
  );
}

const calls: Call[] = [];
const model = recordingCalls(languageModel(modelId), calls);

const grades = new Map<number, Grade>();

describe.concurrent(`meal parser on ${modelId}`, () => {
  CASES.forEach((testCase, index) => {
    it(`${testCase.description} (${testCase.why})`, async ({ expect }) => {
      const result = await parseMealDescription(testCase.description, model);
      const grade = gradeCase(testCase, result);
      grades.set(index, grade);
      expect(grade.failures).toEqual([]);
    });
  });

  afterAll(() => {
    console.log(report());
  });
});

function report(): string {
  const lines = [`Meal parser eval: ${modelId}`, ""];
  let passed = 0;
  CASES.forEach((testCase, index) => {
    const grade = grades.get(index);
    if (!grade) return;
    if (grade.failures.length === 0) passed += 1;
    lines.push(
      `${grade.failures.length === 0 ? "✓" : "✗"} ${testCase.description}`,
    );
    for (const food of grade.found) lines.push(`    ${food}`);
    for (const failure of grade.failures) lines.push(`    ! ${failure}`);
  });

  lines.push("", `${passed}/${grades.size} cases passed`, ...usageLines(calls));
  return lines.join("\n");
}
