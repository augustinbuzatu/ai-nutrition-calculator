import { type LanguageModel, wrapLanguageModel } from "ai";
import { formatNumber } from "@/lib/format";

// What the evals' calls used, for the end of their reports.

export type Call = {
  inputTokens: number;
  outputTokens: number;
  seconds: number;
  /** The answer's text: what a failed case chose, in the report. */
  text: string;
};

/** `model`, adding each call's tokens, time and answer to `calls`. */
export function recordingCalls(
  model: Exclude<LanguageModel, string>,
  calls: Call[],
) {
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      wrapGenerate: async ({ doGenerate }) => {
        const start = performance.now();
        const result = await doGenerate();
        calls.push({
          inputTokens: result.usage.inputTokens.total ?? 0,
          outputTokens: result.usage.outputTokens.total ?? 0,
          seconds: (performance.now() - start) / 1000,
          text: result.content
            .map((part) => (part.type === "text" ? part.text : ""))
            .join(""),
        });
        return result;
      },
    },
  });
}

/** How many calls, their tokens and their time, most per call included. */
export function usageLines(calls: readonly Call[]): string[] {
  const input = calls.map((call) => call.inputTokens);
  const output = calls.map((call) => call.outputTokens);
  const seconds = calls.map((call) => call.seconds);
  return [
    `${calls.length} calls · ${formatNumber(sum(input))} input + ${formatNumber(sum(output))} output tokens, at most ${formatNumber(Math.max(0, ...calls.map((call) => call.inputTokens + call.outputTokens)))} in one call · free on Groq's plan`,
    `${(sum(seconds) / Math.max(seconds.length, 1)).toFixed(1)} s per call on average, ${Math.max(0, ...seconds).toFixed(1)} s at most`,
  ];
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
