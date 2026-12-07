import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { OpenRouterStrategy } from "../openrouter/index";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baselineDir = path.join(repoRoot, "docs/audits/openrouter-integration/baseline-api");
const distDir = path.join(repoRoot, "dist");

const unchangedBaselines = [
  "index.d.ts",
  "index.d.cts",
  "chatgpt.d.ts",
  "claude.d.ts",
  "gemini.d.ts",
  "grok.d.ts",
  "deepseek.d.ts",
] as const;

const distReady = existsSync(path.join(distDir, "index.d.ts"));

describe.skipIf(!distReady)("built declaration baseline (run `npm run build` first)", () => {
  for (const file of unchangedBaselines) {
    it(`dist/${file} matches the pre-OpenRouter baseline`, () => {
      const baseline = readFileSync(path.join(baselineDir, file), "utf8");
      const built = readFileSync(path.join(distDir, file), "utf8");
      expect(built).toBe(baseline);
    });
  }
});

describe("consumer compatibility (0.14.x public contracts)", () => {
  it("exports OpenRouterStrategy from the openrouter subpath", () => {
    expect(typeof OpenRouterStrategy).toBe("function");
    expect(new OpenRouterStrategy({ apiKey: "k" }).providerName).toBe("openrouter");
  });

  it("compiles the consumer-0.14 fixture against current sources", () => {
    const tscBin = path.join(repoRoot, "node_modules/typescript/bin/tsc");
    execFileSync(process.execPath, [tscBin, "-p", "docs/audits/openrouter-integration/fixtures/tsconfig.json"], {
      cwd: repoRoot,
      stdio: "pipe",
    });
  });
});