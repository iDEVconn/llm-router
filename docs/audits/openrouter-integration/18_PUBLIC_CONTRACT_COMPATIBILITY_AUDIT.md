# Public Contract Compatibility Audit — OpenRouter Integration

**Repository:** `/Users/kudenv/projects/www/idevconn/llm-router`  
**Package:** `@idevconn/llm-router@0.14.0`  
**Audit date:** 2026-12-07  
**Scope:** Documentation only — no production code, export, or contract changes.

## Established architecture direction (this audit)

These principles **supersede** parts of the earlier OpenRouter audit that proposed a separate policy/catalog routing engine:

| Principle | Implication |
|-----------|-------------|
| OpenRouter is another `LlmStrategy` | New subpath adapter only; same registry |
| `openrouter/free` for automatic free selection | Via `defaultModel` / `LlmGenerateOptions.model` — no new policy API |
| Free and paid share one strategy | Model slug distinguishes cost class |
| No additional routing engine | No mandatory catalog client in v1 |
| Reuse orchestration, resilience, instrumentation | Unchanged decorators and `TaskRouter` |

**Superseded prior recommendations:** standalone **policy resolver module** ([07_ROUTING_AND_COST_POLICIES.md](./07_ROUTING_AND_COST_POLICIES.md) as mandatory), **M2 catalog as blocker for v1**, **FREE_ONLY engine** in router core, and **delegating model selection to `openrouter/auto`** for the initial integration. Those remain **optional future work**, not compatibility requirements.

---

## 1. Executive summary

**Question:** Can OpenRouter integrate as an additional `LlmStrategy` **without modifying the existing public contract**?

**Answer:** **Yes — Outcome A.** The current public API already supports registering a new strategy, supplying credentials, passing arbitrary model identifiers (including `openrouter/free` and `:free` slugs), chat + messages + streaming + usage + cancellation, and wrapping with existing decorators and `LlmRegistry` / `TaskRouter` / `Orchestrator`.

**Implementation path:** Add **`OpenRouterStrategy`** (documentation design below) mirroring **`ChatGptStrategy`** with `baseURL: https://openrouter.ai/api/v1`, optional OpenRouter headers in **adapter constructor options** (not shared DTOs), and a new **`package.json` export subpath** (additive; does not change existing export shapes).

**Non-blocking gaps (initial integration):**

- OpenRouter `usage.cost` has no field on `LlmUsage` — consumers continue token + `PricingTable` / app metering (existing pattern in intelligence service).
- Upstream inference provider name (e.g. `DeepInfra`) is not on `LlmResponse` — `LlmCallEvent.provider` remains adapter id (`openrouter`).
- Full PDF multimodal on OpenRouter vs ChatGPT adapter image-only guard — **adapter implementation choice**, not a contract change (widen MIME handling internally).
- Thinking/reasoning — model-dependent; map where OR/model supports it; otherwise `UnsupportedThinkingModeError` per contract.

**Optional Outcome B** (not required for approval to implement v1): additive optional `LlmUsage.costUsd?: number` for provider-reported spend — see §6.

**Outcome C:** Not indicated — no breaking change required.

---

## 2. Existing public contract inventory

### 2.1 Public vs internal

| Category | Public (exported or subpath) | Internal |
|----------|------------------------------|----------|
| Core types | `src/types.ts` via `src/index.ts:20-28` | — |
| Registry | `LlmRegistry`, options interface **not exported** | `LlmRegistryOptions` `src/registry.ts:8-32` |
| Adapters | Subpath classes + `*StrategyOptions` per file | Adapter private methods |
| Validation helpers | **Not exported** | `assertExactlyOnePromptSource` `src/validate-generate-options.ts:9-30` |
| Usage helpers | **Not exported** | `usage-cache.ts`, `usage-estimate.ts` |
| Errors | `src/index.ts:2-18` | — |

Generated declarations: **`dist/` not present in workspace** (build not run); public types are defined by **`src/index.ts`** and **`tsup.config.ts`** entries. Published surface matches `package.json:31-101`.

### 2.2 `LlmStrategy` — public

```197:228:src/types.ts
export interface LlmStrategy {
  readonly providerName: string;
  readonly defaultModel: string;
  generate(opts: LlmGenerateOptions): Promise<LlmResponse>;
  validateKey(apiKey: string, model?: string): Promise<void>;
  hasPlatformKey?(): boolean;
  readonly capabilities?: readonly string[];
}
```

### 2.3 Request types — public

| Symbol | Location |
|--------|----------|
| `LlmGenerateOptions` | `src/types.ts:18-104` |
| `LlmMessage` | `src/types.ts:12-15` |
| `LlmAttachment` | `src/types.ts:6-9` |

Authentication: `apiKey?`, `requireApiKey?` on `LlmGenerateOptions` (`src/types.ts:54-61`). Platform key via **strategy constructor** (adapter-specific, e.g. `ChatGptStrategyOptions.apiKey` `src/chatgpt/index.ts:42-47`).

Streaming: `onToken?` (`src/types.ts:64-74`). Cancellation: `signal?` (`src/types.ts:99-103`).

No dedicated timeout field — consumers use `AbortSignal` + `AbortController` (documented in README).

### 2.4 Response and usage — public

| Symbol | Location |
|--------|----------|
| `LlmResponse` | `src/types.ts:165-190` |
| `LlmUsage` | `src/types.ts:138-163` |

Cost metadata on responses: **token counts only** on `LlmUsage`. Dollar cost: **`calculateCost`** + caller **`PricingTable`** (`src/pricing.ts:17-31`, `82-98`) or **`withBudget`** (`src/budget.ts:5-10`, `29-30`).

### 2.5 Model / provider configuration types — public

| Symbol | Role | Location |
|--------|------|----------|
| `LlmModelInfo` | UI metadata type | `src/types.ts:231-234` |
| `LlmProviderInfo` | UI metadata type | `src/types.ts:237-245` |
| Per-adapter options | e.g. `ChatGptStrategyOptions` | Exported from subpath only |

`LlmProviderInfo` is **not** instantiated inside this package — consumers fill catalogs.

### 2.6 `LlmRegistry` — public class, internal options

```41:98:src/registry.ts
export class LlmRegistry<TName extends string = string> {
  constructor(opts: LlmRegistryOptions<TName>) { ... }
  get(name: TName | string): LlmStrategy { ... }
  getPlatform(): LlmStrategy { ... }
  getPlatformProviderName(): TName | null { ... }
  isProviderName(value: string): value is TName { ... }
  listProviderNames(): readonly string[] { ... }
}
```

### 2.7 `TaskRouter` / `Orchestrator` — public

| Symbol | Location |
|--------|----------|
| `TaskRouter`, `TaskRouterOptions`, `RouteOptions`, `RoutingDecision`, `Subtask`, `ProviderDescriptor`, `CapabilityTag`, `KNOWN_CAPABILITY_TAGS` | `src/task-router.ts:5-56`, `65-199` |
| `Orchestrator`, `RunOptions`, `OrchestratorResult`, `SubtaskResult` | `src/orchestrator.ts:6-43`, `92+` |

`RoutingDecision.model?` passes through to `generate({ model })` (`src/orchestrator.ts:375`).

### 2.8 Decorators and instrumentation — public

| Symbol | Location |
|--------|----------|
| `withBudget`, `WithBudgetOptions` | `src/budget.ts:5-45` |
| `withInstrumentation`, `LlmCallEvent`, `WithInstrumentationOptions` | `src/instrumentation.ts:3-54` |
| `withRetry`, `WithRetryOptions` | `src/retry.ts:14-96` |
| `withCircuitBreaker`, `WithCircuitBreakerOptions` | `src/circuit-breaker.ts` |
| `withRateLimit`, `WithRateLimitOptions` | `src/rate-limit.ts` |
| `compose` | `src/instrumentation.ts:57-62` |
| `calculateCost`, `splitInputTokens`, `PricingTable`, `ModelPricing` | `src/pricing.ts` |

`LlmCallEvent` (`src/instrumentation.ts:3-11`): `provider`, `model`, `usage`, `truncated`, `latencyMs`, `timestamp`, optional `error`.

### 2.9 Error contracts — public

Exported from `src/index.ts:2-18`: `UnknownProviderError`, `NoPlatformProviderError`, `InvalidPlatformProviderError`, `LlmKeyValidationError`, `UnsupportedAttachmentError`, `TaskDecompositionError`, `NoAvailableProviderError`, `BudgetExceededError`, `UnsupportedThinkingModeError`, `InvalidThinkingConfigError`, `InvalidGenerateOptionsError`, `UnsupportedMultiTurnError`, `CircuitBreakerOpenError`, `RateLimitExceededError`, `LlmAbortedError`, `LlmAbortedErrorInit`.

Adapters map key failures to `LlmKeyValidationError` (e.g. `src/chatgpt/index.ts:271-277`). Other provider HTTP errors often propagate as SDK errors.

### 2.10 Subpath adapter pattern (reference)

`ChatGptStrategy` — OpenAI SDK, `baseURL`, implements full `LlmStrategy` (`src/chatgpt/index.ts:60-283`).

---

## 3. OpenRouter compatibility matrix

OpenRouter: [Chat Completions](https://openrouter.ai/docs/api/reference/overview), [FAQ — `openrouter/free`](https://openrouter.ai/docs/faq), OpenAI SDK compatibility [FAQ](https://openrouter.ai/docs/faq).

| # | Requirement | Classification | Evidence |
|---|-------------|----------------|----------|
| 1 | Register additional provider | **SUPPORTED_AS_IS** | `strategies: LlmStrategy[]` `src/registry.ts:10`; duplicate `providerName` rejected `46-51` |
| 2 | Provider-specific credentials | **SUPPORTED_AS_IS** | Constructor `apiKey` + `LlmGenerateOptions.apiKey` `src/types.ts:54-54`; `requireApiKey` `55-61` |
| 3 | Arbitrary external model identifiers | **SUPPORTED_AS_IS** | `model?: string` `src/types.ts:47-48`; adapter uses `opts.model \|\| defaultModel` `src/chatgpt/index.ts:113` |
| 4 | `openrouter/free` | **SUPPORTED_AS_IS** | Valid `model` / `defaultModel` string; OR FAQ documents Free Models Router |
| 5 | Explicit free model ids | **SUPPORTED_AS_IS** | e.g. `vendor/model:free` as `model` |
| 6 | Explicit paid model ids | **SUPPORTED_AS_IS** | e.g. `openai/gpt-4.1` as `model` |
| 7 | Chat completion requests | **SUPPORTED_VIA_EXISTING_EXTENSION_POINT** | `generate()` contract; OR `POST /api/v1/chat/completions` via OpenAI SDK (same as ChatGPT adapter) |
| 8 | Message mapping | **SUPPORTED_AS_IS** | `messages`, `systemPrompt` `src/types.ts:34-45`; ChatGPT mapping pattern `src/chatgpt/index.ts:127-152` |
| 9 | Streaming | **SUPPORTED_AS_IS** | `onToken` + stream path `src/chatgpt/index.ts:156-220` |
| 10 | Thinking / reasoning | **SUPPORTED_VIA_EXISTING_EXTENSION_POINT** | `thinking` union `src/types.ts:94-97`; honor per model or throw `UnsupportedThinkingModeError`; OR returns reasoning on some models ([API Reference](https://openrouter.ai/docs/api/reference/overview)) — map to `LlmResponse.thinking` when present |
| 11 | Multimodal | **INTERNAL_ADAPTER_CHANGE_ONLY** | `attachments` `src/types.ts:46`; OR FAQ supports images/PDF; ChatGPT adapter image-only `src/chatgpt/index.ts:97-104` — OpenRouter adapter should accept PDF/image per OR without changing `LlmAttachment` |
| 12 | Token usage | **SUPPORTED_AS_IS** | Map `prompt_tokens` / `completion_tokens` to `LlmUsage` `src/chatgpt/index.ts:256-261` |
| 13 | Actual provider-reported cost | **NOT_REQUIRED_FOR_INITIAL_INTEGRATION**; optional **OPTIONAL_PUBLIC_CONTRACT_EXTENSION_REQUIRED** only if consumers demand `usage.cost` on the shared type instead of app-level metering | No `cost` on `LlmUsage`; `withBudget` uses `calculateCost` `src/budget.ts:30` |
| 14 | Resolved model identity | **SUPPORTED_AS_IS** | `LlmResponse.model` documents “model provider actually used” `src/types.ts:168-169`; OR sets `response.model` to resolved slug |
| 15 | Provider identity (upstream) | **NOT_REQUIRED_FOR_INITIAL_INTEGRATION** | `LlmCallEvent.provider` = `strategy.providerName` `src/instrumentation.ts:32`; OR `provider` field on completion is adapter-internal metadata |
| 16 | Error normalization | **INTERNAL_ADAPTER_CHANGE_ONLY** | Wrap `LlmKeyValidationError`; map 401/402/429 to stable errors where practical; no new mandatory interface methods |
| 17 | Cancellation / timeout | **SUPPORTED_AS_IS** | `signal` `src/types.ts:103`; streaming → `LlmAbortedError` `src/chatgpt/index.ts:205-218`; timeout = consumer abort |
| 18 | Resilience decorators | **SUPPORTED_AS_IS** | Decorators wrap `LlmStrategy.generate` unchanged |
| 19 | Instrumentation | **SUPPORTED_AS_IS** | `withInstrumentation` uses `response.model` on success |
| 20 | TaskRouter / Orchestrator | **SUPPORTED_AS_IS** | Register `openrouter` with `hasPlatformKey` + `capabilities`; BYOK via `RouteOptions.apiKeys` `src/task-router.ts:106-107` |

**Not required for initial integration:** tool calling, structured output, dynamic catalog, advanced OR `provider` object, automatic paid fallback, separate free/paid strategies.

---

## 4. Minimal adapter design (documentation only)

### 4.1 Class sketch

```typescript
// Documentation only — not in repository.
import OpenAI from "openai";
import type { LlmGenerateOptions, LlmResponse, LlmStrategy } from "@idevconn/llm-router";

export interface OpenRouterStrategyOptions {
  apiKey?: string;
  defaultModel?: string; // e.g. "openrouter/free" or explicit slug
  baseURL?: string; // default "https://openrouter.ai/api/v1"
  httpReferer?: string;
  appTitle?: string;
}

export class OpenRouterStrategy implements LlmStrategy {
  readonly providerName = "openrouter";
  readonly defaultModel: string;
  readonly capabilities = ["cheap", "code", "streaming", "multilingual", "vision"] as const;
  // implementation mirrors ChatGptStrategy: generate, validateKey, hasPlatformKey
}
```

### 4.2 Request mapping

| `LlmGenerateOptions` | OpenRouter / OpenAI chat body |
|--------------------|-------------------------------|
| `prompt` / `messages` | `messages[]` (same as `ChatGptStrategy` `src/chatgpt/index.ts:127-152`) |
| `systemPrompt` | leading `system` message |
| `attachments` | `image_url` parts; **PDF** as supported by OR (FAQ) — unlike ChatGPT adapter |
| `model` | `model` field — `openrouter/free`, `:free`, or paid slug |
| `maxTokens` | `max_tokens` |
| `onToken` | `stream: true`, `stream_options.include_usage` |
| `thinking` | Map `effort` → `reasoning_effort` where model supports; else throw |
| `signal` | OpenAI SDK request options `{ signal }` `src/chatgpt/index.ts:154` |

OpenRouter-only body fields (`provider`, `models`, `route`) — **out of scope for v1 per architecture**; defer to later adapter options object on subpath export only.

Default headers: `Authorization`, optional `HTTP-Referer`, `X-OpenRouter-Title` ([API Reference](https://openrouter.ai/docs/api/reference/overview)).

### 4.3 Response normalization

Mirror `ChatGptStrategy.toResponse` (`src/chatgpt/index.ts:247-263`):

- `text` ← assistant content  
- `model` ← `response.model` (resolved slug after `openrouter/free`)  
- `usage` ← tokens + `openAiCacheFields` when present  
- `truncated` ← `finish_reason === "length"`  
- `thinking` ← optional reasoning content when OR returns it (model-dependent)

### 4.4 Streaming

Same loop as ChatGPT (`src/chatgpt/index.ts:177-190`); abort → `LlmAbortedError` + `resolveAbortUsage`.

### 4.5 Registry integration

```typescript
const registry = new LlmRegistry<"claude" | "openrouter">({
  strategies: [
    new ClaudeStrategy({ apiKey: process.env.CLAUDE_API_KEY }),
    new OpenRouterStrategy({
      apiKey: process.env.OPENROUTER_API_KEY,
      defaultModel: "openrouter/free",
    }),
  ],
  platform: "openrouter",
  providerEnvKeys: { openrouter: "OPENROUTER_API_KEY", claude: "CLAUDE_API_KEY" },
});
```

Pattern matches README (`README.md:39-56`).

### 4.6 Comparison to existing adapters

| Aspect | ChatGPT | DeepSeek | OpenRouter (proposed) |
|--------|---------|----------|------------------------|
| Transport | `openai` SDK | `openai` SDK | **Same** |
| `baseURL` | `api.openai.com` | `api.deepseek.com` | `openrouter.ai/api/v1` |
| PDF attachments | Rejected | — | Allow per OR docs |
| `validateKey` | `models.list` | `models.list` | Same |

Reuse **existing OpenAI-compatible transport** — no new abstraction layer.

---

## 5. Public contract gap analysis

Resolution order applied for each gap:

| Gap | (1) Existing contract | (2) Extension point | (3) Adapter-only | (4) Adapter config | (5) Public extension |
|-----|----------------------|---------------------|------------------|--------------------|-----------------------|
| OR chat API | ✓ `generate` | ✓ subpath + OpenAI SDK | ✓ | ✓ `baseURL`, headers | — |
| Model `openrouter/free` | ✓ `model` / `defaultModel` | — | ✓ | ✓ defaultModel | — |
| OR `usage.cost` | — | `withBudget` + pricing table | Can log in adapter privately | — | Optional `LlmUsage.costUsd?` |
| Upstream provider name | — | — | Log/metrics side channel | Constructor | Optional metadata later |
| OR `provider` routing prefs | — | — | v2 adapter options | ✓ non-exported opts | — |
| PDF multimodal | ✓ `LlmAttachment` | — | ✓ MIME handling | — | — |
| Tools / JSON schema | — | — | Future | — | Future optional fields |
| Dynamic catalog | — | — | Not in v1 | — | Not in v1 |

---

## 6. Proposed contract extensions (optional — Outcome B subset)

**Not required to implement OpenRouter v1.** Include only if stakeholders require provider-reported dollars on the shared type.

### 6.1 Optional `LlmUsage.costUsd`

**Current** (`src/types.ts:138-163`):

```typescript
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
  inputTokensIncludeCache?: boolean;
}
```

**Proposed (additive):**

```typescript
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
  inputTokensIncludeCache?: boolean;
  /** USD reported by provider when available (e.g. OpenRouter usage.cost). Omitted = unknown. */
  costUsd?: number;
}
```

| Impact | Assessment |
|--------|------------|
| Source compatibility | Existing objects still valid (optional field) |
| Runtime | Unchanged when field absent |
| Existing providers | No change required |
| Consumers | Compile unchanged; may ignore new field |
| Exports | Same paths |

**Why adapter-only may suffice:** `business_assessment` intelligence computes cost from tokens via `ModelPricesService` / `costMicros` (`ml-resolver.service.ts` imports `LlmStrategy` only).

**Recommended:** Defer `costUsd` unless a consumer explicitly needs it on `LlmUsage`; otherwise implement OpenRouter under **Outcome A**.

No other public extensions are **essential**.

---

## 7. Before / after summary

| Type | Change for Outcome A |
|------|----------------------|
| All `src/index.ts` exports | **Unchanged** |
| `LlmStrategy` | **Unchanged** |
| `LlmGenerateOptions` / `LlmResponse` | **Unchanged** |
| `LlmRegistry` | **Unchanged** |
| New export | **`@idevconn/llm-router/openrouter`** (additive `package.json` export — implementation phase only) |

---

## 8. Existing consumer compatibility analysis

### 8.1 In-repo patterns (verified read-only)

| Consumer | Path | Integration |
|----------|------|-------------|
| Intelligence ML stack | `business_assessment/.../intelligence/` | `LlmRegistry`, `LlmStrategy`, `LlmGenerateOptions`, `LlmResponse`, `LlmAbortedError`, `splitInputTokens` |
| iCore ai-client | `create-icore/libs/ai-client/` | `FakeLlmStrategy implements LlmStrategy` |
| ai-orchestrator | `create-icore/.../ai-orchestrator/` | `LlmRegistry`, `Orchestrator`, `PricingTable` |

**Custom strategies:** `FakeLlmStrategy` implements only required methods + optional `hasPlatformKey` / `capabilities` (`fake-llm.strategy.ts:14-43`) — OpenRouter adapter fits same shape.

**Metering wrappers:** `MeteredStrategy` / `ByokStrategy` delegate to `LlmStrategy.generate` — transparent to new provider name `"openrouter"`.

**Limitation:** Downstream apps on **npm** `@idevconn/llm-router@0.14.0` were **not** runtime-tested in this audit (no `node_modules` in router repo). Compatibility inferred from **unchanged public types** and import usage above.

### 8.2 Checklist

| Check | Compatible without contract change? |
|-------|-------------------------------------|
| Strategy construction | Yes — new class on new subpath |
| Registry registration | Yes |
| Registry resolution | Yes — new `providerName` |
| Request construction | Yes |
| Response handling | Yes — same `LlmResponse` |
| Streaming consumers | Yes — `discuss-stream.ts` uses `LlmAbortedError` |
| BYOK | Yes — `apiKey` + `model` on generate |
| TaskRouter / Orchestrator | Yes — if strategy registered + capabilities |
| Custom strategies | Yes — no new mandatory methods |
| Imports / subpaths | Yes — existing subpaths unchanged |

Adding OpenRouter **does not** require intelligence or ai-orchestrator code changes until those apps **opt in** to register the strategy.

---

## 9. Test and build baseline

Recorded **2026-12-07** without installing dependencies (per restrictions).

| Item | Status |
|------|--------|
| Package version | `0.14.0` (`package.json:3`) |
| Public exports | `package.json:31-101` — `.`, `./gemini`, `./claude`, `./grok`, `./chatgpt`, `./deepseek`, `./embeddings/pgvector` |
| `node_modules` | **Absent** — `tsc`, `vitest`, `tsup` not on PATH |
| `npm run typecheck` | **Not executed** (tool missing) |
| `npm run test` | **Not executed** (tool missing) |
| `npm run build` | **Not executed** (tool missing); **`dist/` absent** |
| Declaration structure | Produced by `tsup` from `src/index.ts` + adapter entries (`tsup.config.ts:4-12`) |

**Existing test suite (source):** 30 files under `src/__tests__/` including `index-exports.test.ts` guarding public exports.

### Future regression tests (implementation phase)

1. `index-exports.test.ts` — unchanged export list.  
2. Consumer fixture package: compile against `0.14.0` types + register mock `OpenRouterStrategy`.  
3. Adapter unit tests cloned from `chatgpt.test.ts` patterns (mock OpenAI SDK).  
4. Optional: intelligence `FakeLlmStrategy` / `MeteredStrategy` tests with `providerName: "openrouter"`.  
5. CI: same `vitest run` as today; no billable OR calls.

---

## 10. Consumer usage examples (documentation only)

Uses **actual** 0.14.0 signatures from `src/types.ts` and `src/registry.ts`.

### 10.1 Existing provider (unchanged)

```typescript
import { LlmRegistry } from "@idevconn/llm-router";
import { ClaudeStrategy } from "@idevconn/llm-router/claude";

const registry = new LlmRegistry({
  strategies: [new ClaudeStrategy({ apiKey: process.env.CLAUDE_API_KEY })],
  platform: "claude",
});

const result = await registry.getPlatform().generate({
  prompt: "Summarize this.",
});
```

### 10.2 OpenRouter registration

```typescript
import { LlmRegistry } from "@idevconn/llm-router";
// Future: import { OpenRouterStrategy } from "@idevconn/llm-router/openrouter";

const registry = new LlmRegistry({
  strategies: [
    new OpenRouterStrategy({ apiKey: process.env.OPENROUTER_API_KEY }),
  ],
  platform: "openrouter",
  providerEnvKeys: { openrouter: "OPENROUTER_API_KEY" },
});
```

### 10.3 Automatic free model (`openrouter/free`)

```typescript
const strategy = new OpenRouterStrategy({
  apiKey: process.env.OPENROUTER_API_KEY,
  defaultModel: "openrouter/free",
});

await strategy.generate({ prompt: "Hello" });
// Or per call:
await strategy.generate({ prompt: "Hello", model: "openrouter/free" });
```

[OpenRouter FAQ — Free Models Router](https://openrouter.ai/docs/faq).

### 10.4 Explicit free model

```typescript
await strategy.generate({
  prompt: "Hello",
  model: "meta-llama/llama-3.3-70b-instruct:free",
});
```

### 10.5 Explicit paid model

```typescript
await strategy.generate({
  prompt: "Hello",
  model: "anthropic/claude-sonnet-4.5",
});
```

### 10.6 Provider switching (configuration / DI)

```typescript
type Provider = "claude" | "openrouter";

const registry = new LlmRegistry<Provider>({
  strategies: [claudeStrategy, openRouterStrategy],
  platform: (process.env.ML_STRATEGY as Provider) ?? "claude",
});

async function run(prompt: string) {
  const strategy = registry.getPlatform();
  return strategy.generate({ prompt });
}
```

Business logic calls `run()`; platform selection is config-only — same as README env pattern (`README.md:49-50`).

BYOK switching (intelligence pattern): pass `apiKey` and `model` on `generate` (`src/types.ts:54-48`) resolved by app resolver.

### 10.7 Decorators (unchanged API)

```typescript
import { compose, withInstrumentation, withRetry } from "@idevconn/llm-router";

const resilient = compose(
  openRouterStrategy,
  (s) => withRetry(s, { maxAttempts: 3, initialBackoffMs: 200, maxBackoffMs: 2000, multiplier: 2 }),
  (s) => withInstrumentation(s, { onCall: (e) => console.log(e) }),
);
```

---

## 11. Backward compatibility acceptance criteria

- [ ] No changes to symbols exported from `@idevconn/llm-router` root for 0.14.x consumers upgrading patch/minor with OpenRouter release.
- [ ] No new mandatory fields on `LlmGenerateOptions` / `LlmResponse` / `LlmStrategy`.
- [ ] No new mandatory peer on root entry.
- [ ] Existing five adapter subpaths behavior unchanged.
- [ ] `TaskRouter` / `Orchestrator` signatures unchanged.
- [ ] Custom `LlmStrategy` implementations compile without edits.
- [ ] OpenRouter behind **new** subpath export only.
- [ ] Consumers not registering OpenRouter have **zero** new env vars.

---

## 12. Minimal implementation scope (post-approval)

1. `src/openrouter/index.ts` — `OpenRouterStrategy` + `OpenRouterStrategyOptions`.  
2. `tsup.config.ts` + `package.json` exports entry `./openrouter`.  
3. Unit tests mocking `openai` (mirror `src/__tests__/chatgpt.test.ts`).  
4. README section — registration, `openrouter/free`, BYOK, compose decorators.  
5. **No** changes to `src/types.ts`, `src/index.ts` exports, or registry API for v1 (Outcome A).

Explicitly **out of scope v1:** catalog module, policy enum, tools/structured output on public types, OR `provider` object in requests.

---

## 13. Architecture conclusion

### **Outcome A — No public contract changes required**

`OpenRouterStrategy` can implement the existing `LlmStrategy` contract and register through `LlmRegistry`. Free vs paid selection uses **`defaultModel` / `model`** including **`openrouter/free`**. Existing orchestration, configuration, resilience, and instrumentation are reused without API changes.

Optional **Outcome B** enhancement: `LlmUsage.costUsd?` — not blocking.

### **Outcome C — Not applicable**

---

## 14. Decisions requiring explicit approval

| ID | Decision | Default recommendation |
|----|----------|------------------------|
| PCCA-1 | Adopt **Outcome A** (zero public contract changes for v1) | **Approve** |
| PCCA-2 | New subpath export name `@idevconn/llm-router/openrouter` | **Approve** |
| PCCA-3 | `providerName` string value `"openrouter"` | **Approve** |
| PCCA-4 | Default model for free tier: `openrouter/free` in docs/examples | **Approve** |
| PCCA-5 | Defer `LlmUsage.costUsd` to later minor | **Approve** |
| PCCA-6 | PDF attachments enabled in OpenRouter adapter (broader than ChatGPT) | **Approve** — adapter-only |
| PCCA-7 | OpenRouter request `provider` / `models[]` fallbacks — defer past v1 | **Approve** |

Implementation may proceed after **PCCA-1–4** approval.