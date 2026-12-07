# Phase 5 — Public Consumer Contract Analysis

## Exported public API (verified)

Main entry exports are fixed in `src/index.ts:1-69`. Subpath adapters export strategy classes only (e.g. `ChatGptStrategy` from `src/chatgpt/index.ts`).

### Core types (`src/types.ts`)

| Symbol | Lines | Consumer use |
|--------|-------|--------------|
| `LlmAttachment` | 6-9 | Vision / file inputs |
| `LlmMessage` | 12-15 | Multi-turn |
| `LlmGenerateOptions` | 18-104 | All generation calls |
| `LlmUsage` | 138-163 | Billing, budgets |
| `LlmResponse` | 165-190 | Generation result |
| `LlmStrategy` | 197-228 | Custom providers |
| `LlmModelInfo` | 231-234 | UI metadata (consumer-filled) |
| `LlmProviderInfo` | 237-245 | UI metadata (consumer-filled) |

### Orchestration (`src/task-router.ts`, `src/orchestrator.ts`)

| Symbol | Lines | Notes |
|--------|-------|-------|
| `CapabilityTag`, `KNOWN_CAPABILITY_TAGS` | 5-16 | Task routing only |
| `Subtask`, `RoutingDecision`, `RouteOptions` | 18-56 | Orchestrator routing |
| `TaskRouter` | 65-199 | Multi-provider pick among **registered** strategies |
| `Orchestrator`, `RunOptions`, `OrchestratorResult` | 6-43, 92-424 | Task decomposition pipeline |

### Cost & resilience

| Symbol | File:lines |
|--------|------------|
| `PricingTable`, `calculateCost`, `splitInputTokens` | `src/pricing.ts` |
| `withBudget`, `WithBudgetOptions` | `src/budget.ts` |
| `withRetry`, `withCircuitBreaker`, `withRateLimit`, `compose`, `withInstrumentation` | respective modules |

## Can current API support OpenRouter without breaking consumers?

**Yes**, if OpenRouter is exposed as:

1. A **new** `LlmStrategy` implementation (`providerName` e.g. `"openrouter"`) registered alongside existing strategies.
2. **OpenRouter model IDs** passed via existing `LlmGenerateOptions.model` (already opaque strings per adapter).
3. OpenRouter-specific request fields kept **adapter-internal** or behind **optional** extended options documented but not required on the main type until a semver-approved addition.

**Today without code changes:** consumers may instantiate `ChatGptStrategy` with `baseURL: "https://openrouter.ai/api/v1"` (`src/chatgpt/index.ts:42-47`, `75-78`, `88`). That uses OpenRouter’s OpenAI-compatible chat completions surface but:

- Cannot send OpenRouter `provider`, `models[]`, `plugins`, or `route` fields.
- Cannot read OpenRouter `usage.cost` into `LlmResponse` (not modeled).
- `providerName` remains `"chatgpt"`, confusing telemetry and `calculateCost` keys.

## Provider-independent requirements — mapping

| Consumer need | Supported today? | Mechanism |
|---------------|------------------|-----------|
| Text generation | Yes | `prompt` or `messages` |
| Chat completion | Yes | Same as above |
| Streaming | Partial | `onToken`; not guaranteed all strategies |
| Structured output | No | Parse `text`; no schema contract |
| Tool calling | No | Not in public API |
| Reasoning | Partial | `thinking` + `LlmResponse.thinking` |
| Vision | Partial | `attachments` + capability tags |
| Min context / max output | Partial | `maxTokens` only; no min context |
| Cost constraints | Partial | `withBudget` + caller `PricingTable` |
| Model quality preferences | Partial | `TaskRouter` tags + LLM fallback |
| Explicit model | Yes | `model` on `LlmGenerateOptions` |

## Conceptual abstractions — reuse vs gap

| Concept | Existing equivalent | Gap |
|---------|---------------------|-----|
| LLM service contract | `LlmStrategy.generate` | Adequate for text chat |
| LLM provider contract | `LlmStrategy` + subpath adapters | Adequate |
| Model catalog contract | **None** (only `LlmModelInfo` type) | Need catalog client + normalized model record (doc-only proposal) |
| Routing strategy contract | `TaskRouter` + `RouteOptions` | No cost/free policies |
| Capability resolver | Static `capabilities` + tags | No dynamic catalog capabilities |
| Cost policy | `withBudget` + manual pricing | No FREE_ONLY; no OpenRouter `usage.cost` |
| Usage metadata | `LlmUsage`, `LlmCallEvent` | No cost, provider slug, request id |
| Normalized error contract | Typed domain errors | Provider errors largely unnormalized |

## Proposed contracts (documentation only — not in source)

The following illustrate optional **future** exports; **not implemented** in this audit.

```typescript
/** Illustrative — consumer-level routing intent (could live on a decorator or registry config). */
export type LlmRoutingPolicy =
  | "FREE_ONLY"
  | "FREE_FIRST"
  | "PAID_ONLY"
  | "COST_OPTIMIZED"
  | "BALANCED"
  | "QUALITY_FIRST"
  | "EXPLICIT_MODEL"
  | "AUTO";

/** Illustrative — normalized model record from OpenRouter catalog. */
export interface LlmCatalogModel {
  /** Router-internal stable id, e.g. "openrouter:meta-llama/llama-3.3-70b-instruct" */
  logicalId: string;
  /** Upstream OpenRouter slug */
  externalId: string;
  pricingPromptPer1M: number | "unknown" | "dynamic";
  pricingCompletionPer1M: number | "unknown" | "dynamic";
  contextLength: number | "unknown";
  capabilityTags: readonly CapabilityTag[];
  modalities: { input: string[]; output: string[] };
  supportsTools: boolean | "unknown";
  supportsStructuredOutputs: boolean | "unknown";
  isFreeVariant: boolean;
}

/** Illustrative — enrich instrumentation without breaking LlmCallEvent. */
export interface LlmCallMetadata {
  routingPolicy?: LlmRoutingPolicy;
  requestedModel?: string;
  resolvedModel?: string;
  adapterProvider: string;
  upstreamProvider?: string;
  estimatedCostUsd?: number;
  actualCostUsd?: number;
  generationId?: string;
  fallbackAttempts?: number;
}
```

## Consumer usage examples (documentation only)

### Existing (unchanged)

```typescript
import { LlmRegistry } from "@idevconn/llm-router";
import { ClaudeStrategy } from "@idevconn/llm-router/claude";

const registry = new LlmRegistry({
  strategies: [new ClaudeStrategy({ apiKey: process.env.CLAUDE_API_KEY })],
  platform: "claude",
});

await registry.getPlatform().generate({ prompt: "Hello" });
```

### Proposed OpenRouter as peer strategy (non-breaking)

```typescript
import { LlmRegistry, compose, withBudget, withInstrumentation } from "@idevconn/llm-router";
// Future export:
// import { OpenRouterStrategy } from "@idevconn/llm-router/openrouter";

const openRouter = compose(
  new OpenRouterStrategy({
    apiKey: process.env.OPENROUTER_API_KEY,
    defaultModel: "meta-llama/llama-3.3-70b-instruct",
    routingPolicy: "FREE_ONLY", // illustrative constructor flag
  }),
  (s) => withInstrumentation(s, { onCall: (e) => metrics.record(e) }),
);

const registry = new LlmRegistry({
  strategies: [openRouter /*, ClaudeStrategy, ... */],
  platform: "openrouter",
});
```

### Anti-pattern (avoid)

Exposing `@openrouter/sdk` response types on the main package entry — couples consumers to OpenRouter.

## Potential breaking changes (if pursued later)

| Change | Risk | Mitigation |
|--------|------|------------|
| Extend `LlmGenerateOptions` with tools | Low if optional | Add optional fields only |
| Extend `LlmResponse` with `toolCalls` | Medium | Optional fields; default undefined |
| Change `calculateCost` to accept OpenRouter cost | Low | New overload or optional `actualCost` param |
| Rename `providerName` for OpenRouter-as-chatgpt hack | High | New adapter instead |

## Backward compatibility assessment

Pre-1.0 semver note in README (`README.md:528-530`). Any new fields should remain **optional**. New subpath `@idevconn/llm-router/openrouter` preserves all existing imports.

**Conclusion:** Existing consumers can remain **fully unchanged**. OpenRouter fits the **`LlmStrategy` adapter pattern**; catalog and cost policies need **additive** APIs or adapter configuration, not replacement of core types.