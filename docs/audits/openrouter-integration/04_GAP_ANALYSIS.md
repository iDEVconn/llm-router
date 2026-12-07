# Phase 4 — Gap Analysis

Cross-reference: [01_CURRENT_ARCHITECTURE.md](./01_CURRENT_ARCHITECTURE.md), [03_OPENROUTER_CAPABILITY_MATRIX.md](./03_OPENROUTER_CAPABILITY_MATRIX.md).

## Functional gaps

| Gap | Current state | OpenRouter offers | Severity | Evidence |
|-----|---------------|-------------------|----------|----------|
| Dynamic model catalog | Types only (`LlmModelInfo`) | `GET /api/v1/models` | High | `src/types.ts:230-234` |
| OpenRouter adapter | None | OpenAI-compatible API | High | No `openrouter` in `tsup.config.ts:4-12` |
| Tool calling in contract | Not implemented | `tools` / `tool_choice` | Medium | `src/types.ts` |
| Structured outputs | Not implemented | `response_format` | Medium | `src/types.ts:166-167` |
| Upstream provider metadata | Not in `LlmResponse` | `provider` field in completions | Medium | `src/types.ts:165-190` |
| Actual USD cost from provider | Not implemented | `usage.cost` | Medium | `src/pricing.ts:82-98` |
| FREE_ONLY / paid policy | Not implemented | `:free`, `openrouter/free`, catalog filters | High | No policy code in `src/` |
| Model-level fallback inside strategy | Not implemented | `models[]`, `route` | Medium | Adapters single-request |
| OpenRouter `provider` object | Not implemented | Provider routing docs | Medium | `ChatGptStrategy` maps subset of OpenAI |
| Embeddings adapter | Interface only | `/api/v1/embeddings` | Low | `src/embeddings/types.ts` |
| Reasoning token accounting | Partial (`thinking` string) | `completion_tokens_details.reasoning_tokens` | Low | `src/types.ts:189` |
| PDF on OpenRouter | N/A in chatgpt adapter | FAQ: PDF supported OR-wide | Low | `src/chatgpt/index.ts:97-104` |

## Architectural gaps

| Gap | Description |
|-----|-------------|
| Identity model | No separation of `adapter id` (`openrouter`), `logical model`, `external slug`, `upstream provider` |
| Policy engine | `TaskRouter` uses tags, not cost or free/paid |
| Catalog cache | No TTL, stale handling, or offline behavior |
| Error normalization | SDK errors not mapped to stable router error codes |
| Retry coordination | `withRetry` + OpenRouter internal fallbacks risk amplification |
| Metadata pipeline | `LlmCallEvent` lacks cost, generation id, fallback count (`src/instrumentation.ts:3-11`) |

## What OpenRouter does not replace

| Responsibility | Why keep local |
|----------------|----------------|
| Consumer validation | Framework-specific; `assertExactlyOnePromptSource` stays (`src/validate-generate-options.ts`) |
| FREE_ONLY invariant | OR can route to paid if misconfigured (`openrouter/auto`, wrong slug) |
| Public API stability | OR types must not leak |
| Multi-provider orchestration across **direct** adapters + OR | `Orchestrator` still valid |
| BYOK per direct provider | Registry pattern unchanged |

## Reuse without modification

| Component | Reuse for OpenRouter |
|-----------|---------------------|
| `LlmRegistry` | Register `OpenRouterStrategy` |
| `LlmGenerateOptions` / `LlmResponse` | Map chat completions |
| `usage-cache` / `openAiCacheFields` | OpenAI-compatible usage |
| `resolveAbortUsage` / `LlmAbortedError` | Same streaming abort pattern as ChatGPT |
| `compose` + decorators | Budget/retry on adapter instance |
| `validate-generate-options` | Same input guards |

## Partial workaround today (no package change)

`ChatGptStrategy({ baseURL: "https://openrouter.ai/api/v1", apiKey, defaultModel: "<openrouter/slug>" })` — **PARTIALLY_IMPLEMENTED** integration; gaps in naming, cost, routing, PDF rejection in adapter.

## Priority ranking for implementation

1. **P0:** OpenRouter subpath adapter (Chat Completions), map usage + model id + truncated.
2. **P0:** Catalog client + cache (no hardcoded model list).
3. **P0:** Routing policy layer with FREE_ONLY safeguards.
4. **P1:** Map `usage.cost` into budget/instrumentation metadata.
5. **P1:** Error normalization for common OR HTTP codes.
6. **P2:** Tools / structured output (needs public API decision).
7. **P2:** Embeddings subpath.
8. **P3:** Responses API path (if needed for auto router plugins).