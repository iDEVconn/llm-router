# Phase 9 — Configuration and Security

## Existing configuration patterns

| Pattern | Evidence |
|---------|----------|
| Constructor options on strategies | `ChatGptStrategyOptions` (`src/chatgpt/index.ts:42-47`) |
| `LlmRegistryOptions` | `src/registry.ts:8-32` |
| Per-call `apiKey`, `requireApiKey` | `src/types.ts:54-61` |
| Env audit optional | `providerEnvKeys`, `env` on registry |
| No global singleton | One registry per process (`src/registry.ts:34-39`) |

Consumers supply config as plain objects — **no framework dependency** (matches README).

## Proposed OpenRouter configuration (documentation only)

```typescript
/** Illustrative OpenRouterStrategyOptions — not in source. */
interface OpenRouterStrategyOptions {
  apiKey?: string;
  defaultModel?: string;
  /** Default https://openrouter.ai/api/v1 */
  baseURL?: string;
  /** EU/US regional hosts when applicable */
  regionalBaseURL?: string;
  routingPolicy?: LlmRoutingPolicy;
  paidFallbackAuthorized?: boolean;
  allowedModels?: string[];
  excludedModels?: string[];
  allowedProviders?: string[];
  excludeFree?: boolean;
  catalogCacheTtlMs?: number;
  defaultProviderPreferences?: Record<string, unknown>; // maps to OR provider object
  maxPricePerMillion?: { prompt?: number; completion?: number };
  timeoutMs?: number;
  maxOpenRouterFallbacks?: number;
  retry?: { maxAttempts: number }; // or use compose(withRetry)
  httpReferer?: string;
  appTitle?: string;
  enableRouterMetadata?: boolean; // X-OpenRouter-Metadata
  zdr?: boolean;
}
```

Align naming with existing adapters: `apiKey`, `defaultModel`, `baseURL` mirror `ChatGptStrategy`/`GrokStrategy`.

## Credential management

| Rule | Implementation |
|------|----------------|
| Keys in constructor or per-call `apiKey` only | Same as BYOK today |
| Never return keys in `LlmResponse` | N/A today |
| Never log Authorization headers | Adapter responsibility |
| `validateKey` uses cheap call | Pattern: `models.list` (`src/chatgpt/index.ts:267-274`) or OR `/models` HEAD |
| Client-side bundles | Document: only public OR key with limits; prefer server-side registry |

## OpenRouter-specific headers

Per [API Reference](https://openrouter.ai/docs/api/reference/overview):

- `HTTP-Referer`, `X-OpenRouter-Title` — optional attribution
- `X-OpenRouter-Metadata: enabled` — auto router diagnostics ([Model Routing](https://openrouter.ai/docs/guides/features/model-routing))

## Privacy

- Account privacy settings gate providers ([FAQ](https://openrouter.ai/docs/faq)).
- `provider.zdr`, `data_collection` on requests ([Provider Routing](https://openrouter.ai/docs/features/provider-routing)).
- Adapter should pass through **optional** privacy prefs from consumer config, not hardcode.

## Security review checklist (implementation phase)

- [ ] Redact `partialText` in logs (existing README guidance `README.md:211-214`)
- [ ] Do not expose catalog API key in browser
- [ ] Rate-limit client retries on 401
- [ ] Treat model output (`text`, `thinking`) as untrusted (existing `src/types.ts:185-187`)