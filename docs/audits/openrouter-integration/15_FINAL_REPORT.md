# Final Report — LLM Router × OpenRouter Integration Audit

**Repository:** `/Users/kudenv/projects/www/idevconn/llm-router`  
**Package:** `@idevconn/llm-router@0.14.0`  
**Audit completion:** 2026-12-07  
**See also:** [18_PUBLIC_CONTRACT_COMPATIBILITY_AUDIT.md](./18_PUBLIC_CONTRACT_COMPATIBILITY_AUDIT.md) (Outcome A — zero public contract changes for v1).  
**Production code modified:** None  
**Dependencies installed:** None  
**Billable API calls:** None  

---

## 1. What is already implemented in the LLM Router?

A provider-neutral **strategy interface** (`LlmStrategy`), **registry** (`LlmRegistry`), **task orchestration** (`TaskRouter`, `Orchestrator`), **five first-party adapters** (Gemini, Claude, Grok, ChatGPT, DeepSeek), **streaming / thinking / multimodal** (provider-dependent), **BYOK**, **cost decorators** (`calculateCost`, `withBudget`), **resilience decorators** (retry, circuit breaker, rate limit), **instrumentation**, **prompt-injection helpers**, and **RAG interfaces** with pgvector storage.

Full classification with file references: [01_CURRENT_ARCHITECTURE.md](./01_CURRENT_ARCHITECTURE.md).

**Not implemented:** tool calling, structured output contracts, dynamic model catalog, free/paid routing policies, OpenRouter adapter.

---

## 2. What can be reused without changes?

- `LlmStrategy`, `LlmRegistry`, `LlmGenerateOptions`, `LlmResponse`, `LlmUsage`
- `validate-generate-options`, `usage-cache`, `usage-estimate`, `LlmAbortedError` handling
- `compose` + `withBudget` / `withRetry` / `withCircuitBreaker` / `withRateLimit` / `withInstrumentation`
- `TaskRouter` / `Orchestrator` for choosing among **registered** strategies including a future OpenRouter strategy
- OpenAI peer dependency pattern from `ChatGptStrategy` (`src/chatgpt/index.ts`)

---

## 3. Can OpenRouter be integrated through existing provider contracts?

**Yes.** OpenRouter documents OpenAI-compatible Chat Completions ([FAQ](https://openrouter.ai/docs/faq)). The contract `LlmStrategy.generate(LlmGenerateOptions) => Promise<LlmResponse>` is sufficient for text chat, streaming, and model override via `model`.

**Partial today:** `ChatGptStrategy({ baseURL: "https://openrouter.ai/api/v1" })` without package changes — missing OR routing, catalog, cost fields, correct `providerName`.

**Insufficient for:** tools, structured outputs, and OR-only routing without contract or adapter extensions ([02_PUBLIC_CONTRACTS_AUDIT.md](./02_PUBLIC_CONTRACTS_AUDIT.md)).

---

## 4. What should be delegated to OpenRouter?

- Multi-provider routing **for a given model slug**
- Provider fallbacks (`provider.allow_fallbacks`)
- Model fallbacks when using `models[]` / `route: 'fallback'`
- Live model catalog and pricing metadata ([Models API](https://openrouter.ai/docs/api/reference/models))
- Optional auto routers (`openrouter/auto`, `openrouter/free` per [FAQ](https://openrouter.ai/docs/faq))
- Reporting `usage.cost` when available ([API Reference](https://openrouter.ai/docs/api/reference/overview))

---

## 5. What must remain inside the LLM Router?

- Stable **public TypeScript contracts** not tied to OpenRouter DTOs
- **FREE_ONLY** and paid-fallback **authorization**
- **Capability matching** before model selection
- **Coordination** of retries vs OR fallbacks (avoid amplification)
- **Credential** handling and key validation entry points
- **Normalization** to `LlmResponse` and domain errors
- **Cross-adapter orchestration** (direct providers + OpenRouter in one registry)

Responsibility map: [06_TARGET_ARCHITECTURE.md](./06_TARGET_ARCHITECTURE.md).

---

## 6. Can existing consumers remain unchanged?

**Yes**, if OpenRouter is delivered as a **new subpath export** and existing exports are untouched ([ADR-OR-009](./13_ARCHITECTURE_DECISIONS.md)).

---

## 7. How should free and paid models be selected?

Use **catalog-backed selection** with explicit policy ([07_ROUTING_AND_COST_POLICIES.md](./07_ROUTING_AND_COST_POLICIES.md)):

- Free: `:free` variants and `pricing === 0`, optionally `openrouter/free` when policy allows AUTO/FREE_FIRST
- Paid: `min_price` filter excluding free sentinels ([Models API](https://openrouter.ai/docs/api/reference/models))
- Never use `openrouter/auto` under `FREE_ONLY`

`TaskRouter` `cheap` tag is orthogonal — it selects among **registered strategies**, not OR models (`src/task-router.ts`).

---

## 8. How can unexpected paid requests be prevented?

1. Pre-flight catalog price check (exclude `-1` and unknown).
2. `FREE_ONLY` blocks paid slugs and multi-model lists containing paid entries.
3. Disable OR fallbacks that widen price class when needed.
4. Use `provider.max_price` for upper bounds ([Provider Routing](https://openrouter.ai/docs/features/provider-routing)) — blocks request if no endpoint qualifies.
5. Do **not** treat missing price as zero (`src/pricing.ts:88-90` already throws on missing table entry — mirror for catalog).

---

## 9. How should models and capabilities be discovered dynamically?

Implement cached client against `GET /api/v1/models` with filters (`supported_parameters`, modalities, `context`, price sort) per [08_MODEL_CATALOG_AND_CAPABILITIES.md](./08_MODEL_CATALOG_AND_CAPABILITIES.md). No hardcoded slug list as primary SoT.

---

## 10. What public contract changes, if any, are required?

**v1 recommended:** none mandatory. Optional later: tools, structured output, enriched `LlmCallEvent`, catalog types on subpath export ([02_PUBLIC_CONTRACTS_AUDIT.md](./02_PUBLIC_CONTRACTS_AUDIT.md)).

---

## 11. What architectural gaps exist?

Catalog/registry, cost policy engine, OR error normalization, metadata on responses, tool/structured-output contracts — [04_GAP_ANALYSIS.md](./04_GAP_ANALYSIS.md).

---

## 12. Which integration approach is recommended and why?

**Option A (OpenRouter provider adapter) + Option C (hybrid registry)** — preserves investments in direct adapters and `LlmRegistry`, minimizes lock-in at the contract layer, reuses OpenAI SDK wiring evidenced in `src/chatgpt/index.ts` and `src/deepseek/index.ts`.

[05_INTEGRATION_ALTERNATIVES.md](./05_INTEGRATION_ALTERNATIVES.md).

---

## 13. What are the implementation milestones?

M0–M7 in [11_IMPLEMENTATION_PLAN.md](./11_IMPLEMENTATION_PLAN.md): decisions → adapter → catalog → policies → errors → observability → compatibility → docs.

---

## 14. Which decisions require explicit approval?

ADR-OR-001, 002, 004, 005, 006, 009 ([13_ARCHITECTURE_DECISIONS.md](./13_ARCHITECTURE_DECISIONS.md)) plus open questions in [14_OPEN_QUESTIONS.md](./14_OPEN_QUESTIONS.md).

---

## Testing strategy summary

[11_IMPLEMENTATION_PLAN.md](./11_IMPLEMENTATION_PLAN.md) and [12_ACCEPTANCE_CRITERIA.md](./12_ACCEPTANCE_CRITERIA.md):

- Mock OR/OpenAI responses in Vitest (existing adapter test style in `src/__tests__/chatgpt.test.ts`)
- Policy invariant tests without network
- Optional manual live integration suite — excluded from default `vitest run`

---

## Evidence index

| Kind | Location |
|------|----------|
| Package exports | `package.json:31-101`, `src/index.ts` |
| Strategy contract | `src/types.ts:197-228` |
| Registry | `src/registry.ts` |
| Routing | `src/task-router.ts`, `src/orchestrator.ts` |
| OpenRouter API | https://openrouter.ai/docs/api/reference/overview |
| OpenRouter models | https://openrouter.ai/docs/api/reference/models |
| OpenRouter provider routing | https://openrouter.ai/docs/features/provider-routing |

---

## Stop condition

This audit is **complete**. **Do not implement** until architecture decisions and implementation plan are explicitly approved.