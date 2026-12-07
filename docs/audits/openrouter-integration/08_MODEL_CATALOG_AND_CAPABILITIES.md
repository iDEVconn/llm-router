# Phase 6 — Model Catalog and Capability Discovery

## Existing package capability

| Item | Status | Evidence |
|------|--------|----------|
| Model registry service | **NOT_IMPLEMENTED** | No catalog fetch code |
| Hardcoded defaults per adapter | **IMPLEMENTED** | e.g. `FALLBACK_DEFAULT_MODEL` in `src/chatgpt/index.ts:15` |
| `LlmModelInfo` | **IMPLEMENTED** (type) | `src/types.ts:231-234` |
| Dynamic discovery | **NOT_IMPLEMENTED** | |

**Conclusion:** No suitable registry today; **must add** catalog client (proposed) rather than hardcoding OpenRouter models.

## OpenRouter as source of truth

| Endpoint | Use |
|----------|-----|
| `GET /api/v1/models` | Public catalog, filters | [Models API](https://openrouter.ai/docs/api/reference/models) |
| `GET /api/v1/models/user` | Key-scoped guardrails | Same |
| `GET /api/v1/model/{author}/{slug}` | Detail / alias resolution | Same |
| `GET /api/v1/models/{author}/{slug}/endpoints` | Per-provider pricing, context | Same |

## Identity model (proposed)

| Field | Example | Purpose |
|-------|---------|---------|
| `logicalId` | `openrouter:meta-llama/llama-3.3-70b-instruct` | Stable in router logs |
| `adapterId` | `openrouter` | `LlmStrategy.providerName` |
| `externalModelId` | `meta-llama/llama-3.3-70b-instruct` | OR API `model` |
| `upstreamProvider` | `DeepInfra` | From response `provider` field when present |
| `variant` | `:free`, `:nitro` | Routing suffix |

## Normalization rules

| OR field | Normalized |
|----------|------------|
| `pricing.prompt` / `completion` | `number \| "dynamic" (-1) \| "free" (0)` |
| `context_length` | `number` |
| `architecture.modality` / filters | `capabilityTags` + `modalities` |
| `supported_parameters` | `supportsTools`, `supportsStructuredOutputs`, etc. |
| `id.endsWith(':free')` | `isFreeVariant: true` |

**Unknown pricing:** store `"unknown"`, exclude from FREE_ONLY and cost-optimized sorts.

## Free vs paid classification

1. **Free variant:** slug ends with `:free` or catalog price `0` ([Models API sentinels](https://openrouter.ai/docs/api/reference/models)).
2. **Paid:** `prompt > 0` after excluding `-1`.
3. **Dynamic router:** `prompt === -1` — not free; requires explicit `AUTO` policy.

## Caching strategy (proposed)

| Setting | Default suggestion |
|---------|-------------------|
| TTL | 15–60 minutes |
| Refresh | Background refresh on stale read |
| Key-scoped catalog | Use `/models/user` when API key present |
| Stale behavior | Serve stale with `catalogStale: true` metadata; block FREE_ONLY if stale and cannot confirm prices |
| Unavailable API | Terminal error for AUTO/COST_OPTIMIZED; allow `EXPLICIT_MODEL` if consumer supplies slug |

## Capability matching

Map OR → existing `CapabilityTag` (`src/task-router.ts:5-14`):

| Tag | Catalog signal |
|-----|----------------|
| `vision` | `input_modalities` includes `image` |
| `code` | Heuristic: model description / author (weak); consumer override |
| `long-context` | `context_length` ≥ threshold (configurable) |
| `cheap` | price below threshold |
| `reasoning` | `supported_parameters` includes `reasoning` or model family |
| `streaming` | chat completions endpoint present |
| `thinking` | reasoning tokens or thinking params supported |
| `multilingual` | REQUIRES_VERIFICATION per model |

Filter before request: `supported_parameters` must include required API features (tools, structured_outputs).

## Deprecation and availability

- Catalog updates continuously ([Models API](https://openrouter.ai/docs/api/reference/models)) — no static list in repo.
- On 404 model errors: refresh catalog entry; surface `ModelUnavailableError` (proposed).
- Endpoint-level availability: `/endpoints` for provider-specific status.