# Phase 3 — Integration Architecture Alternatives

## Option A — OpenRouter as provider adapter (recommended)

**Shape:** New `OpenRouterStrategy implements LlmStrategy`, subpath export, uses `openai` peer with `baseURL: https://openrouter.ai/api/v1`, maps OR-only fields from **adapter constructor / internal config**, not mandatory consumer types.

| Criterion | Assessment |
|-----------|------------|
| Compatibility | **High** — mirrors `ChatGptStrategy` / `DeepSeekStrategy` (`src/chatgpt/index.ts:42-47`) |
| Code changes | New `src/openrouter/`, `tsup` entry, tests, README; optional catalog module |
| Backward compatibility | **Full** — additive export |
| Complexity | Medium |
| Provider independence | Consumers still use `LlmStrategy`; swap adapter |
| Vendor lock-in | Low at contract level; operational dependency on OR |
| Cost control | Local policies + OR `max_price` + catalog filters |
| Reliability | OR provider fallbacks + local `withRetry` (must coordinate) |
| Extensibility | New OR features behind adapter options |
| Operations | One API key, OR dashboard for credits |
| Testing | Mock OpenAI SDK + fixture OR JSON |
| Routing duplication | **Low** — TaskRouter picks OR vs Claude; OR picks upstream provider |

## Option B — OpenRouter as primary routing backend

**Shape:** Consumers mostly call OR auto routers; `LlmRegistry` becomes thin wrapper; `TaskRouter` demoted or removed for inference path.

| Criterion | Assessment |
|-----------|------------|
| Compatibility | **Medium** — behavior change for orchestration users |
| Backward compatibility | **Risky** — routing semantics shift to OR |
| Provider independence | **Lower** — catalog and slugs OR-centric |
| Cost control | OR guardrails + account settings; weaker local FREE_ONLY without catalog |
| Duplication | Minimal local routing |
| Recommendation | **Not first choice** — conflicts with direct adapter investments (Claude, Gemini BYOK) |

## Option C — Hybrid routing architecture

**Shape:** Registry contains `OpenRouterStrategy` **and** direct adapters. `TaskRouter` / consumer chooses provider; when `openrouter` wins, upstream routing delegated to OR `provider` / `models[]`.

| Criterion | Assessment |
|-----------|------------|
| Compatibility | **High** — matches README custom-provider story (`README.md:236-261`) |
| Complexity | Higher operations (multiple credential types) |
| Use cases | BYOK direct for enterprise; OR for breadth/free tier |
| Recommendation | **Target deployment pattern** combined with Option A |

## Option D (considered) — ChatGptStrategy baseURL only

Document OR as consumer config on existing adapter.

| Criterion | Assessment |
|-----------|------------|
| Effort | Minimal |
| Gaps | Wrong `providerName`, no OR params, PDF blocked, no catalog |
| Recommendation | **Stopgap only**, not strategic integration |

## Comparison matrix

| | Option A | Option B | Option C |
|---|:---:|:---:|:---:|
| Fits existing `LlmStrategy` | Yes | Partial | Yes |
| Preserves direct providers | Yes | No | Yes |
| FREE_ONLY enforceable locally | Yes | Harder | Yes |
| Implementation effort | M | L–M | M–H |
| Operational clarity | Good | Good | Best for mixed estates |

## Recommendation

**Option A + Option C:** implement **OpenRouterStrategy** (A) and document **hybrid registry** patterns (C). Retain `TaskRouter` for cross-adapter orchestration; use **local policy layer** for free/paid and capabilities before setting OR `model` / `models`.

**Rationale (repository evidence):**

- Package mission: “provider-neutral strategy interface + registry” (`package.json:5`).
- No existing dynamic router to replace (`src/registry.ts` is lookup-only).
- OpenAI-compatible path proven (`src/chatgpt/index.ts`, `src/deepseek/index.ts`).
- Orchestrator value remains for multi-subtask flows (`src/orchestrator.ts`).

See [06_TARGET_ARCHITECTURE.md](./06_TARGET_ARCHITECTURE.md).