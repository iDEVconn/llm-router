# Phase 1 — Current Architecture Baseline

**Package:** `@idevconn/llm-router` **v0.14.0** (`package.json:3-4`)

## Package structure and workspace

| Aspect | Finding | Evidence |
|--------|---------|----------|
| Monorepo / workspaces | **NOT_APPLICABLE** — single npm package, flat `src/` | Root `package.json`; no `workspaces` field |
| Source layout | Core + adapters + embeddings + tests | `src/index.ts`, `src/*/index.ts`, `src/__tests__/` |
| Existing docs convention | Design specs under `docs/superpowers/` | `docs/superpowers/specs/`, `docs/superpowers/plans/` |
| Audit location | `docs/audits/openrouter-integration/` (new) | This audit |

## Build and dependencies

| Aspect | Status | Evidence |
|--------|--------|----------|
| Build tool | **IMPLEMENTED** — tsup ESM+CJS + DTS | `tsup.config.ts:3-20`, `package.json:109` |
| TypeScript | **IMPLEMENTED** — `tsc --noEmit` in prepublish | `package.json:114`, `tsconfig.json` |
| Test runner | **IMPLEMENTED** — Vitest | `vitest.config.ts`, `package.json:111-112` |
| Core runtime SDK deps | **IMPLEMENTED** — none on main entry | `package.json:117-140` peer deps all optional |
| Adapter SDK peers | **IMPLEMENTED** — `@anthropic-ai/sdk`, `@google/generative-ai`, `@google/genai`, `openai`, `pg` | `package.json:117-139` |

## Public entry points and exports

| Export path | Symbols | Evidence |
|-------------|---------|----------|
| `@idevconn/llm-router` | `LlmRegistry`, errors, `LlmStrategy` types, `TaskRouter`, `Orchestrator`, pricing, decorators, RAG, injection defense | `src/index.ts:1-69`, `package.json:32-41` |
| `@idevconn/llm-router/gemini` | `GeminiStrategy` | `package.json:42-51`, `src/gemini/index.ts` |
| `@idevconn/llm-router/claude` | `ClaudeStrategy` | `package.json:52-61` |
| `@idevconn/llm-router/grok` | `GrokStrategy` | `package.json:62-71` |
| `@idevconn/llm-router/chatgpt` | `ChatGptStrategy` | `package.json:72-81` |
| `@idevconn/llm-router/deepseek` | `DeepSeekStrategy` | `package.json:82-91` |
| `@idevconn/llm-router/embeddings/pgvector` | `PgVectorStore` | `package.json:92-101` |

Published artifact: `dist/` only (`package.json:103-107`).

## Architecture diagram (current)

```mermaid
flowchart TB
  subgraph consumer [Consumer application]
    App[App / API layer]
  end

  subgraph core [llm-router core - no SDK]
    Registry[LlmRegistry]
    TR[TaskRouter]
    Orch[Orchestrator]
    Decor[compose: budget retry breaker rate-limit instrumentation]
    Types[LlmStrategy / LlmGenerateOptions / LlmResponse]
  end

  subgraph adapters [Opt-in subpath adapters]
    Gemini[GeminiStrategy]
    Claude[ClaudeStrategy]
    ChatGPT[ChatGptStrategy]
    Grok[GrokStrategy]
    DeepSeek[DeepSeekStrategy]
  end

  subgraph rag [RAG - optional]
    Ret[Retriever]
    VS[PgVectorStore]
    Emb[EmbeddingStrategy - consumer-provided]
  end

  App --> Registry
  App --> Orch
  Orch --> TR
  TR --> Registry
  App --> Decor
  Decor --> Types
  Registry --> Gemini
  Registry --> Claude
  Registry --> ChatGPT
  Registry --> Grok
  Registry --> DeepSeek
  App --> Ret
  Ret --> Emb
  Ret --> VS
```

## Core contracts

| Contract | Role | Evidence |
|----------|------|----------|
| `LlmStrategy` | One provider; `generate`, `validateKey`, optional `hasPlatformKey`, `capabilities` | `src/types.ts:197-228` |
| `LlmGenerateOptions` | Per-call: prompt/messages, systemPrompt, attachments, model, apiKey, maxTokens, onToken, thinking, signal | `src/types.ts:18-104` |
| `LlmResponse` | text, model, usage, truncated, optional thinking | `src/types.ts:165-190` |
| `LlmUsage` | Token + cache fields | `src/types.ts:138-163` |
| `LlmModelInfo` / `LlmProviderInfo` | **Types only** — BYOK UI metadata; no built-in catalog | `src/types.ts:230-245` |
| `EmbeddingStrategy` | Embeddings parallel to LLM | `src/embeddings/types.ts:5-9` |
| `VectorStore` | pgvector adapter only shipped | `src/embeddings/vector-store.ts`, `src/embeddings/pgvector/index.ts` |

## Provider registration and discovery

| Mechanism | Status | Evidence |
|-----------|--------|----------|
| Registration | **IMPLEMENTED** — constructor map by `providerName` | `src/registry.ts:46-52` |
| Lookup | `get(name)`, `getPlatform()`, `listProviderNames()` | `src/registry.ts:73-98` |
| Platform selection | Config `platform: TName \| null` (BYOK-only when null) | `src/registry.ts:54-67` |
| Env key audit | Optional `providerEnvKeys` warnings at boot | `src/registry.ts:100-122` |
| Dynamic discovery | **NOT_IMPLEMENTED** | No runtime provider plugin loader |

## Model registration and selection

| Mechanism | Status | Evidence |
|-----------|--------|----------|
| Per-strategy default model | **IMPLEMENTED** — `defaultModel` + `opts.model` override | `src/types.ts:47-48`, each adapter constructor |
| Curated model lists | **NOT_IMPLEMENTED** in repo (type exists for consumers) | `LlmModelInfo` only in `src/types.ts:230-234` |
| TaskRouter selection | **IMPLEMENTED** — capability tag scoring + LLM fallback | `src/task-router.ts:118-198` |
| Orchestrator model hint | **PARTIALLY_IMPLEMENTED** — `RoutingDecision.model` passed to `generate` | `src/orchestrator.ts:365-376` |

## Routing logic and strategies

| Layer | Behavior | Evidence |
|-------|----------|----------|
| `LlmRegistry` | No automatic routing — explicit `get` / `getPlatform` | `src/registry.ts:34-39` |
| `TaskRouter` | Rule stage: match `requiredCapabilities` to `capabilities` tags; tie → LLM JSON picker | `src/task-router.ts:132-156`, `165-198` |
| `Orchestrator` | Decompose → route → execute → optional critique → optional synthesize | `src/orchestrator.ts:101-424` |
| Provider-level fallback chain | **NOT_IMPLEMENTED** within a single strategy | Adapters issue one upstream request |
| Cost-based routing | **NOT_IMPLEMENTED** at router level | `cheap` tag only, no pricing in router |

**Capability tags:** `KNOWN_CAPABILITY_TAGS` — `vision`, `code`, `long-context`, `cheap`, `reasoning`, `multilingual`, `streaming`, `thinking` (`src/task-router.ts:5-14`).

**Per-adapter capabilities (static):**

| Adapter | `capabilities` | Evidence |
|---------|----------------|----------|
| Claude | code, reasoning, long-context, streaming, thinking | `src/claude/index.ts:44-50` |
| Gemini | dynamic: vertex adds thinking | `src/gemini/index.ts:259-263` |
| ChatGPT | code, reasoning, vision, multilingual, streaming, thinking | `src/chatgpt/index.ts:62-69` |
| Grok | vision, cheap, streaming | `src/grok/index.ts:44` |
| DeepSeek | code, reasoning, cheap, streaming | `src/deepseek/index.ts:96` |

## Configuration and dependency injection

| Mechanism | Status | Evidence |
|-----------|--------|----------|
| Constructor config | Strategy options + `LlmRegistryOptions` | `src/registry.ts:8-32`, adapter `*StrategyOptions` |
| Per-call BYOK | `LlmGenerateOptions.apiKey`, `requireApiKey` | `src/types.ts:54-61`, `src/validate-generate-options.ts` |
| Framework DI | **NOT_APPLICABLE** — plain classes; README notes Nest `@Injectable()` at consumer | `README.md:236-250` |
| Env-driven platform | Documented consumer pattern (`ML_STRATEGY`) | `README.md:39-56` |

## Request / response normalization

| Aspect | Status | Evidence |
|--------|--------|----------|
| Input validation | **IMPLEMENTED** — prompt/messages exclusivity, requireApiKey | `src/validate-generate-options.ts`, called from adapters |
| Output shape | **IMPLEMENTED** — uniform `LlmResponse` | `src/types.ts:165-190` |
| Usage normalization | **IMPLEMENTED** — cache fields + `splitInputTokens` / `calculateCost` | `src/usage-cache.ts`, `src/pricing.ts:52-98` |
| Provider errors | **PARTIALLY_IMPLEMENTED** — validation/abort typed; many SDK errors propagate raw | `src/errors.ts`, adapter catch → `LlmKeyValidationError` only on `validateKey` |

## Feature matrix (implementation status)

| Feature | Status | Notes | Primary evidence |
|---------|--------|-------|------------------|
| Text / chat completion | **IMPLEMENTED** | Via `generate()` | `src/types.ts:203-204` |
| Multi-turn `messages` | **IMPLEMENTED** | All five adapters | `README.md:81-115` |
| Streaming | **IMPLEMENTED** | `onToken`; non-streaming guarantee | `src/types.ts:64-74` |
| Tool / function calling | **NOT_IMPLEMENTED** | Not on `LlmGenerateOptions` or `LlmResponse` | Grep `src/` — no tools API |
| Structured output / JSON schema | **NOT_IMPLEMENTED** | Callers parse `text` themselves | `src/types.ts:166-167` |
| Reasoning / thinking | **PARTIALLY_IMPLEMENTED** | Provider-specific; `thinking` option | `src/types.ts:94-97`, `README.md:146-154` |
| Vision / multimodal input | **PARTIALLY_IMPLEMENTED** | `LlmAttachment`; PDF on Claude/Gemini only | `src/types.ts:6-8`, adapter MIME checks |
| Multimodal output | **NOT_IMPLEMENTED** | Text-only `LlmResponse.text` | `src/types.ts:165-167` |
| Embeddings generation | **NOT_IMPLEMENTED** in adapters | `EmbeddingStrategy` interface only | `src/embeddings/types.ts:5-9` |
| Embedding storage (pgvector) | **IMPLEMENTED** | Subpath export | `src/embeddings/pgvector/index.ts` |
| Retry | **IMPLEMENTED** | `withRetry`; skips streaming | `src/retry.ts:58-96` |
| Fallback (provider/model) | **PARTIALLY_IMPLEMENTED** | TaskRouter picks among registered strategies only | `src/task-router.ts` |
| Circuit breaker | **IMPLEMENTED** | `withCircuitBreaker` | `src/circuit-breaker.ts` |
| Rate limit (client-side) | **IMPLEMENTED** | `withRateLimit` token bucket | `src/rate-limit.ts` |
| Timeout | **PARTIALLY_IMPLEMENTED** | `AbortSignal` only; no default timeout | `src/types.ts:99-103` |
| Cancellation | **IMPLEMENTED** | `signal`; `LlmAbortedError` on streaming abort | `src/errors.ts:173-232` |
| Budget / cost caps | **IMPLEMENTED** | Post-hoc per call; pre-call total | `src/budget.ts:19-45` |
| Token usage tracking | **IMPLEMENTED** | `LlmUsage` on success | `src/types.ts:138-163` |
| Cost from provider | **NOT_IMPLEMENTED** | Caller pricing table required | `src/pricing.ts:24-27` |
| Logging / observability | **IMPLEMENTED** | `withInstrumentation` → `LlmCallEvent` | `src/instrumentation.ts:3-54` |
| Prompt injection helpers | **IMPLEMENTED** | Heuristic + optional LLM check | `src/injection-defense.ts` |
| Key validation | **IMPLEMENTED** | Per adapter cheap probe | e.g. `src/chatgpt/index.ts:267-278` |

## Tests and consumer patterns

| Area | Status | Evidence |
|------|--------|----------|
| Unit tests | **IMPLEMENTED** — broad coverage per module | `src/__tests__/*.test.ts` (30 files) |
| Public export contract test | **IMPLEMENTED** | `src/__tests__/index-exports.test.ts` |
| Live integration tests | **NOT_IMPLEMENTED** | All tests mock SDKs |
| Consumer pattern | Registry + optional subpath strategies + compose decorators | `README.md:31-79`, `README.md:428-441` |

## Wiring verification notes

- `TaskRouter` treats strategies **without** `hasPlatformKey` as unavailable unless `apiKeys` or `providerOverrides.available` (`src/task-router.ts:108-112`).
- `withRetry` **does not** wrap streaming calls (`src/retry.ts:64-66`).
- `calculateCost` **throws** if pricing entry missing (`src/pricing.ts:88-90`) — unknown price is not treated as zero.

## Summary

The package is a **library-agnostic router core** plus **opt-in provider strategies** and **orchestration** built on static capability tags and explicit registry wiring. It is **not** a dynamic model marketplace router today; OpenRouter would add catalog-backed selection and upstream multi-provider routing behind a new or extended adapter.