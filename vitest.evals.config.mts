import { existsSync } from "node:fs";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// The evals call the real model, so they run only on request (npm run eval),
// never in CI. They read the API key from .env.local, like `next dev`;
// variables already set in the shell win.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["evals/**/*.eval.ts"],
    // Groq's free plan allows few tokens per minute: one case at a time, with
    // room for the provider's retries after a rate limit.
    testTimeout: 120_000,
    maxConcurrency: 1,
    // Under a coding agent, Vitest's default reporter hides the logs of
    // passing tests, and with them the report when every case passes.
    reporters: ["default"],
  },
});
