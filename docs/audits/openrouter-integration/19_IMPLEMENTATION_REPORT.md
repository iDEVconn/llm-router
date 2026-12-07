# OpenRouter integration — implementation report

**Date:** 2026-12-07  
**Package:** `@idevconn/llm-router@0.14.0` (version unchanged, not published)  
**Reference:** [18_PUBLIC_CONTRACT_COMPATIBILITY_AUDIT.md](./18_PUBLIC_CONTRACT_COMPATIBILITY_AUDIT.md) (Outcome A)

---

## 1. Implementation summary

`OpenRouterStrategy` was added as an opt-in subpath adapter implementing the existing `LlmStrategy` contract. Consumers register it through `LlmRegistry` like other providers. Model selection uses only `defaultModel` and `LlmGenerateOptions.model` (including `openrouter/free`, `:free` slugs, and paid slugs). Images and PDFs map to OpenRouter chat-completion content parts; document processing is delegated to OpenRouter. No changes were made to root public types, root exports, or existing provider defaults.

---

## 2. Approved architecture decisions

| ID | Decision |
|----|----------|
| PCCA-1 | Outcome A — no existing public contract changes |
| PCCA-2 | Subpath `@idevconn/llm-router/openrouter` |
| PCCA-3 | `providerName: "openrouter"` |
| PCCA-4 | Default model `openrouter/free`; per-request `model` override |
| PCCA-6 | Images + PDF via `LlmAttachment`; no local PDF parsing |

---

## 3. Files created

| Path |
|------|
| `src/openrouter/index.ts` |
| `src/__tests__/openrouter.test.ts` |
| `src/__tests__/openrouter-integration.test.ts` |
| `src/__tests__/consumer-compat.test.ts` |
| `docs/audits/openrouter-integration/baseline-api/*` (pre-change `.d.ts` snapshots) |
| `docs/audits/openrouter-integration/fixtures/consumer-0.14.ts` |
| `docs/audits/openrouter-integration/fixtures/tsconfig.json` |
| `docs/audits/openrouter-integration/19_IMPLEMENTATION_REPORT.md` |

(Audit docs from prior phases live under `docs/audits/openrouter-integration/`.)

---

## 4. Files modified

| Path | Change |
|------|--------|
| `package.json` | `./openrouter` export; `openrouter` keyword |
| `tsup.config.ts` | `openrouter` build entry |
| `README.md` | OpenRouter section, provider table, install line |
| `docs/audits/openrouter-integration/00_EXECUTIVE_SUMMARY.md` | Index link to doc 19 |

**Not modified:** `src/index.ts`, `src/types.ts`, existing adapter source files.

---

## 5. Existing components reused

| Component | Usage |
|-----------|--------|
| `assertExactlyOnePromptSource`, `assertApiKeyIfRequired` | Input validation |
| `openAiCacheFields`, `cacheUsageFields` | Usage normalization |
| `resolveAbortUsage` | Streaming abort usage |
| `LlmAbortedError`, `LlmKeyValidationError`, `Unsupported*` errors | Error conventions |
| `openai` peer dependency | HTTP transport (`baseURL` → OpenRouter) |
| `LlmRegistry`, `TaskRouter`, `Orchestrator` | Unchanged; tests register OpenRouter |
| `compose`, `withRetry`, `withInstrumentation`, `withBudget` | Decorator tests |

---

## 6. Public API compatibility verification

| Check | Result |
|-------|--------|
| `src/index.ts` exports | Unchanged |
| `src/types.ts` | Unchanged |
| `dist/index.d.ts` vs `baseline-api/index.d.ts` | **Identical** |
| `dist/index.d.cts` vs baseline | **Identical** |
| Legacy adapter `.d.ts` (chatgpt, claude, gemini, grok, deepseek) vs baseline | **Identical** |
| `src/__tests__/index-exports.test.ts` | Passes (no new root exports) |
| `consumer-compat.test.ts` | Baseline byte compare + fixture `tsc` |

OpenRouter surface is **additive only:** `dist/openrouter.d.ts` / `.d.cts`.

---

## 7. Package export comparison

| Export (before) | Export (after) |
|-----------------|--------------|
| `.` | `.` (unchanged) |
| `./gemini` … `./deepseek` | unchanged |
| `./embeddings/pgvector` | unchanged |
| — | **`./openrouter`** (new) |

`npm pack` produced `idevconn-llm-router-0.14.0.tgz` with **59** files including `dist/openrouter.js`, `.cjs`, `.d.ts`, `.d.cts` and maps.

---

## 8. Baseline validation results

| Command | Result |
|---------|--------|
| `npm ci` | OK |
| `npm run typecheck` | 0 errors |
| `npm run test` | **426 passed** (26 files) |
| `npm run build` | OK (no `openrouter` entry yet) |

Snapshots: `docs/audits/openrouter-integration/baseline-api/`.

---

## 9. Final validation results

| Command | Result |
|---------|--------|
| `npm run typecheck` | 0 errors |
| `npm run test` | **458 passed** (29 files), **+32** tests, 0 regressions |
| `npm run build` | OK |
| `npm run lint` | 0 errors (1 pre-existing warning in `claude.test.ts`) |
| `npm pack` | OK → `idevconn-llm-router-0.14.0.tgz` |

No billable OpenRouter API calls in tests (mocked `openai` SDK).

---

## 10. Consumer compatibility results

| Consumer | Verification |
|----------|----------------|
| `business_assessment/intelligence` | **Source-level:** uses `LlmRegistry`, `LlmStrategy`, BYOK wrappers — compatible when `"openrouter"` added to provider union and strategy registered. Not runtime-tested in that repo. |
| `create-icore/ai-client` `FakeLlmStrategy` | **Fixture pattern** mirrored in `consumer-compat.test.ts` — compiles |
| `fixtures/consumer-0.14.ts` | Typechecks via dedicated `tsconfig.json` in CI test |

**Distinction:** Type/export compatibility verified locally; downstream `npm install` and production runtime not executed in external apps.

---

## 11. Working consumer examples

```ts
import { LlmRegistry } from "@idevconn/llm-router";
import { OpenRouterStrategy } from "@idevconn/llm-router/openrouter";

const registry = new LlmRegistry({
  strategies: [
    new OpenRouterStrategy({
      apiKey: process.env.OPENROUTER_API_KEY,
      defaultModel: "openrouter/free",
      httpReferer: "https://myapp.example",
      appTitle: "My App",
    }),
  ],
  platform: "openrouter",
  providerEnvKeys: { openrouter: "OPENROUTER_API_KEY" },
});

// Automatic free (default)
await registry.getPlatform().generate({ prompt: "Hello" });

// Explicit free slug
await registry.get("openrouter").generate({
  prompt: "Hello",
  model: "meta-llama/llama-3.3-70b-instruct:free",
});

// Explicit paid
await registry.getPlatform().generate({
  prompt: "Hello",
  model: "anthropic/claude-sonnet-4.5",
});

// BYOK
await registry.get("openrouter").generate({
  prompt: "Hello",
  apiKey: user.openRouterKey,
  requireApiKey: true,
});

// Streaming
await registry.getPlatform().generate({
  prompt: "Hello",
  onToken: (d) => process.stdout.write(d),
});
```

Switch providers without changing call sites: set `platform: "claude" | "openrouter"` (or `registry.get(name)`) in configuration only.

---

## 12. Known limitations

- `capabilities` tags indicate what the **adapter can send**, not that every OpenRouter model accepts them — callers must choose a capable model.
- No OpenRouter `provider` object, `models[]` multi-fallback, or catalog API in v1.
- No `usage.cost` on `LlmResponse` / `LlmUsage` — use caller `PricingTable` / app metering.
- Upstream provider name (e.g. DeepInfra) not exposed on `LlmResponse`.
- `thinking`: only `effort` is requested; `adaptive`/`budget` throw `UnsupportedThinkingModeError`.
- PDF/image failures for unsupported models surface as provider/API errors after the request is sent.

---

## 13. Outstanding blockers

None for merge/release approval at **0.14.0** patch level. Recommended before publish:

1. **Version bump** (not done in this implementation) and changelog entry.
2. Optional: live smoke test with a real OpenRouter key outside CI.

---

## 14. Release readiness assessment

| Criterion | Status |
|-----------|--------|
| Outcome A contract preserved | Yes |
| Tests pass | Yes (458/458) |
| Build + pack | Yes |
| Documentation | README + audit report |
| Version / npm publish | **Not done** (per instructions) |

**Ready for human release approval** after changelog + version decision; not ready for automatic publish from this branch alone.