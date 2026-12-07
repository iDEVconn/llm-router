# Phase 7 — Routing and Cost Policies (Design)

## Proposed policy enum (documentation only)

Align with existing `TaskRouter` + registry patterns; implement as **adapter config** and/or **decorator** without breaking `LlmGenerateOptions` initially.

| Policy | Expected behavior |
|--------|-------------------|
| `FREE_ONLY` | Select only catalog models with zero prompt+completion price and/or `:free` slug; reject dynamic routers (`pricing -1`); **never** call paid slugs |
| `FREE_FIRST` | Try free candidates in order; paid only if `paidFallbackAuthorized: true` |
| `PAID_ONLY` | Exclude `:free` and zero-price models |
| `COST_OPTIMIZED` | Among capability matches, pick lowest `pricing.prompt` with `min_price=0.000001` filter ([Models API](https://openrouter.ai/docs/api/reference/models)) |
| `BALANCED` | Default OR routing or local tag + mid-tier price cap |
| `QUALITY_FIRST` | Prefer higher-tier models / `:exacto` variant ([FAQ variants](https://openrouter.ai/docs/faq)) |
| `EXPLICIT_MODEL` | Require `opts.model`; policy validates capabilities and cost class only |
| `AUTO` | Allow `openrouter/auto` only when **not** `FREE_ONLY` and consumer opts in |

## Mandatory invariants vs safeguards

| Invariant | OpenRouter alone? | Local safeguard |
|-----------|-------------------|-----------------|
| FREE_ONLY never silent paid | **No** — `openrouter/auto`, wrong slug, fallbacks | Pre-request catalog check; deny `models[]` paid entries; disable `allow_fallbacks` to paid endpoints |
| Paid fallback needs authorization | Partial | `paidFallbackAuthorized` flag on adapter config |
| Capability before selection | Partial — OR filters tools/context | Map `supported_parameters` + modalities to `CapabilityTag` |
| Cost constraints on fallbacks | Partial — `max_price` | Re-apply policy on each fallback candidate |
| Unknown pricing ≠ zero | Partial — sentinels `-1` | Treat `-1` as `dynamic`; `unknown` excluded from FREE_ONLY |
| Free rate limits explicit | Yes (429) | Map to typed errors; no unbounded retry |
| AUTO must not bypass cost restrictions | **No** | Block AUTO under FREE_ONLY / max budget |
| No capability downgrade on fallback | Partial | Filter fallback list by same capability set |
| No eligible model → actionable error | Yes | `NoAvailableProviderError` pattern (`src/errors.ts:85-89`) |

## OpenRouter mechanisms to use

| Goal | OR mechanism | Doc |
|------|--------------|-----|
| Cheapest paid | `GET /models?sort=pricing-low-to-high&min_price=0.000001` | Models API |
| Free list | `:free` slugs, `openrouter/free` | FAQ |
| Cap tools | `supported_parameters=tools` | Models API |
| Cap price at route | `provider.max_price` | Provider Routing |
| Model fallbacks | `models: [...]` + `route: 'fallback'` | API Reference |
| Provider fallbacks | `provider.allow_fallbacks` | Provider Routing |

## Estimated vs actual cost

| Phase | Source |
|-------|--------|
| Pre-request estimate | Catalog `pricing.*` per 1M tokens × estimated tokens — **estimate only** |
| Post-request actual | `usage.cost` when present ([API Reference](https://openrouter.ai/docs/api/reference/overview)) |
| Budget decorator today | Uses `calculateCost` + caller table post-hoc (`src/budget.ts:29-34`) |

**Limitation:** Strict max cost **per request** cannot be guaranteed before completion unless request is blocked by `provider.max_price` or model price known and output tokens bounded. Document as **best-effort**, not financial guarantee.

## Integration with existing `withBudget`

Extend path (future): if `usage.cost` returned, prefer for `onCost` / `maxCostPerCall`; else fall back to `calculateCost` with catalog-synced `PricingTable`.

**Breaking risk:** Low if optional field on internal adapter metadata only.

## Relation to `TaskRouter`

| Layer | Selects |
|-------|---------|
| `TaskRouter` | **Which registered strategy** (openrouter vs claude) |
| OpenRouter policy module | **Which model slug** inside OpenRouter strategy |

Avoid using `TaskRouter` LLM fallback to pick OpenRouter models — use catalog + rules instead (`src/task-router.ts:165-198` costs an extra LLM call).