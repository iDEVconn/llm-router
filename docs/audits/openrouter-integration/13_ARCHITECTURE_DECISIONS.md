# Architecture Decisions (Pending Approval)

Format: proposal status **PROPOSED** until explicitly approved.

## ADR-OR-001: Integration style

| | |
|---|---|
| **Decision** | Add `OpenRouterStrategy` as opt-in subpath (Option A), document hybrid registry (Option C). |
| **Rationale** | Matches `ChatGptStrategy` + `LlmRegistry` pattern (`src/registry.ts`, `src/chatgpt/index.ts`). |
| **Alternatives rejected** | OR-only backend (Option B); undocumented baseURL hack (Option D). |
| **Status** | PROPOSED |

## ADR-OR-002: HTTP API surface for v1

| | |
|---|---|
| **Decision** | **Chat Completions** (`POST /api/v1/chat/completions`) via `openai` peer. |
| **Rationale** | Existing adapter code path; OR documents OpenAI compatibility ([FAQ](https://openrouter.ai/docs/faq)). |
| **Defer** | Responses API for `openrouter/auto` plugins until M7+ if needed. |
| **Status** | PROPOSED |

## ADR-OR-003: SDK choice

| | |
|---|---|
| **Decision** | Reuse **`openai` npm peer** with custom `baseURL`, not require `@openrouter/sdk` on critical path. |
| **Rationale** | Consistent with package peer graph (`package.json:134-136`); zero new mandatory deps on core. |
| **Optional** | Document `@openrouter/sdk` for consumers who want OR-native types outside router contracts. |
| **Status** | PROPOSED |

## ADR-OR-004: Model catalog source of truth

| | |
|---|---|
| **Decision** | `GET /api/v1/models` (+ `/models/user` when keyed) with TTL cache. |
| **Rationale** | [Models API](https://openrouter.ai/docs/api/reference/models); avoid hardcoded lists. |
| **Status** | PROPOSED |

## ADR-OR-005: FREE_ONLY enforcement location

| | |
|---|---|
| **Decision** | **Local policy layer** in/at OpenRouter adapter before HTTP; never rely on OR auto routers for FREE_ONLY. |
| **Rationale** | Dynamic routers `-1` pricing; `openrouter/auto` picks paid models ([Models API](https://openrouter.ai/docs/api/reference/models)). |
| **Status** | PROPOSED |

## ADR-OR-006: Public contract changes

| | |
|---|---|
| **Decision** | v1: **no required** changes to `LlmGenerateOptions` / `LlmResponse`; tools/structured output in later minor if needed. |
| **Rationale** | Backward compatibility (`README.md:528-530`); parse JSON from `text` today. |
| **Status** | PROPOSED |

## ADR-OR-007: Retry and fallback stacking

| | |
|---|---|
| **Decision** | Default: OR provider fallbacks **on**; `withRetry` **outermost** per README; adapter config to disable OR fallbacks when retry enabled. |
| **Rationale** | Prevent amplification ([09_FALLBACK_AND_ERROR_HANDLING.md](./09_FALLBACK_AND_ERROR_HANDLING.md)). |
| **Status** | PROPOSED |

## ADR-OR-008: Cost accounting

| | |
|---|---|
| **Decision** | Prefer `usage.cost` when returned; else `calculateCost` with catalog-synced pricing table. |
| **Rationale** | [API Reference usage](https://openrouter.ai/docs/api/reference/overview); existing `withBudget` expects post-call cost (`src/budget.ts`). |
| **Status** | PROPOSED |

## ADR-OR-009: Export surface

| | |
|---|---|
| **Decision** | New export `"./openrouter"` only; do **not** add OpenRouter types to main `.` entry in v1. |
| **Rationale** | Consumer independence from OR types. |
| **Status** | PROPOSED |

## Approval gate

Implementation may start after **ADR-OR-001, 002, 004, 005, 006, 009** are approved.