# Phase 2 — OpenRouter Capability Matrix

**Sources:** Official OpenRouter documentation reviewed 2026-12-07:

- [API Reference](https://openrouter.ai/docs/api/reference/overview)
- [Models API](https://openrouter.ai/docs/api/reference/models)
- [Provider Routing](https://openrouter.ai/docs/features/provider-routing)
- [Model Routing / Auto Router](https://openrouter.ai/docs/guides/features/model-routing)
- [FAQ](https://openrouter.ai/docs/faq)

**Legend:** OR = OpenRouter platform; Model = depends on chosen model/upstream provider.

| Capability | OR support | Model-dependent? | Doc reference | Notes |
|------------|------------|------------------|---------------|-------|
| Authentication (API key Bearer) | Yes | No | [API Reference — Headers](https://openrouter.ai/docs/api/reference/overview) | `Authorization: Bearer` |
| App attribution headers | Yes | No | Same | `HTTP-Referer`, `X-OpenRouter-Title` optional |
| Chat Completions API | Yes | No | [API Reference](https://openrouter.ai/docs/api/reference/overview) | `POST /api/v1/chat/completions` |
| Responses API | Yes | No | Same | `POST /api/v1/responses` (newer shape) |
| OpenAI SDK compatibility | Yes | No | [FAQ — SDK support](https://openrouter.ai/docs/faq) | `baseURL` → `https://openrouter.ai/api/v1` |
| Official `@openrouter/sdk` | Yes | No | [Quickstart](https://openrouter.ai/docs) | Thin wrapper over REST |
| `GET /api/v1/models` catalog | Yes | No | [Models API](https://openrouter.ai/docs/api/reference/models) | Filters: modalities, `supported_parameters`, price, context |
| `GET /api/v1/models/user` (key-scoped) | Yes | No | Models API | Guardrails reflected |
| Free model identification | Yes | Partial | [Models API — sentinel `0`](https://openrouter.ai/docs/api/reference/models), [FAQ — `:free`](https://openrouter.ai/docs/faq) | `:free` variants; `min_price` filter |
| Paid model / pricing metadata | Yes | Per model | Models API | String USD per M tokens; `-1` for dynamic routers |
| Free Models Router | Yes | REQUIRES_VERIFICATION | [FAQ — `openrouter/free`](https://openrouter.ai/docs/faq) | Auto-select free model |
| Auto model routing | Yes | No | [Auto Router](https://openrouter.ai/docs/guides/features/model-routing) | `openrouter/auto`, `openrouter/auto-code` |
| Explicit model selection | Yes | No | API Reference | `model` slug e.g. `openai/gpt-5.2` |
| Model fallbacks (`models[]`, `route: fallback`) | Yes | No | API Reference — Request | OpenRouter-only fields |
| Provider selection (`provider.order`, `only`, `ignore`) | Yes | No | [Provider Routing](https://openrouter.ai/docs/features/provider-routing) | |
| Provider fallbacks (`allow_fallbacks`) | Yes | Default true | Provider Routing | Transparent to client |
| `provider.max_price` | Yes | No | Provider Routing | **Blocks** request if no endpoint within price |
| `provider.sort` (price/throughput/latency) | Yes | No | Provider Routing | Bypasses default routing |
| Capability metadata in catalog | Yes | Per model | Models API | `supported_parameters`, modalities |
| Context window in catalog | Yes | Per model | Models API | `context` filter |
| Streaming (SSE) | Yes | Model | API Reference | `stream: true`; comment lines ignored |
| Tool calling | Yes | Model | API Reference — `tools` | Filter `supported_parameters=tools` |
| Structured output / JSON schema | Yes | Model | API Reference — `response_format` | Not all models |
| Multimodal input (image, file/PDF) | Yes | Model | FAQ | URLs or base64 |
| Multimodal output (image/audio) | Partial | Model | Models API modalities | Separate media endpoints |
| Embeddings API | Yes | Model | API Reference — endpoints table | `POST /api/v1/embeddings` |
| Reasoning configuration | Partial | Model | API Reference — usage `reasoning_tokens` | Model/plugin specific |
| Usage in response | Yes | Partial | API Reference — `ResponseUsage` | `prompt_tokens`, `completion_tokens`, details |
| Reported cost in response | Yes | Optional | API Reference — `usage.cost` | USD credits; may be omitted |
| Cost breakdown | Yes | Optional | `usage.cost_details` | Upstream split |
| Generation stats query | Yes | No | API Reference — `/api/v1/generation` | By response `id` |
| Rate limits (free models) | Yes | No | [FAQ](https://openrouter.ai/docs/faq) | 50/day or 1000/day with credits |
| Error format | Yes | No | API Reference — `ErrorResponse` | `code`, `message`, `metadata` |
| Request cancellation | Partial | REQUIRES_VERIFICATION | OpenAI-compatible abort | Client-side; provider behavior varies |
| Timeout behavior | Partial | REQUIRES_VERIFICATION | Not fully specified in fetched pages | Use client timeouts |
| Data privacy / retention controls | Yes | No | FAQ — ZDR, privacy settings | `provider.zdr`, account guardrails |
| API key spend limits / budgets | Partial | No | Credits system FAQ | Account credits; not per-request hard cap except `max_price` |
| BYOK | Yes | No | FAQ, Provider Routing | Fee above allowance |
| EU/US regional base URL | Yes | Plan | Provider Routing, FAQ | `eu.openrouter.ai` |

## OpenRouter vs upstream provider

| Feature | Owned by OR | Owned by upstream only |
|---------|-------------|------------------------|
| Pick among providers for one model slug | Yes | |
| Normalize finish_reason | Yes | native_finish_reason preserved |
| Tool schema translation for non-OpenAI providers | Yes | |
| Actual model weights / inference | | Yes |
| Model-specific context limits | Catalog + enforce at route time | Yes |
| Whether tools work well | OR routes with tool awareness | Yes |

## Implications for `@idevconn/llm-router`

1. **Adapter can start with Chat Completions + OpenAI peer dep** — matches `ChatGptStrategy` (`src/chatgpt/index.ts`).
2. **Catalog should use Models API**, not hardcoded slugs ([Models API](https://openrouter.ai/docs/api/reference/models)).
3. **FREE_ONLY cannot rely on `openrouter/auto`** — dynamic routers use `pricing: -1` ([Models API — sentinel prices](https://openrouter.ai/docs/api/reference/models)).
4. **Strict max cost per request:** `provider.max_price` prevents routing above list price threshold; **actual** cost known after `usage.cost` ([API Reference](https://openrouter.ai/docs/api/reference/overview)).
5. **Tooling and structured outputs** require capability checks per model — outside current `LlmGenerateOptions` ([04_GAP_ANALYSIS.md](./04_GAP_ANALYSIS.md)).