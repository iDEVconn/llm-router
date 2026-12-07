# Acceptance Criteria (Program-Level)

## Existing consumer compatibility

- [ ] All `vitest run` tests pass without modifying existing adapter behavior
- [ ] `src/__tests__/index-exports.test.ts` unchanged expectations pass
- [ ] No required new peer dependencies on main entry `@idevconn/llm-router`
- [ ] Direct Claude/Gemini/Grok/ChatGPT/DeepSeek imports behave as before

## OpenRouter adapter (M1)

- [ ] `OpenRouterStrategy` implements `LlmStrategy` (`src/types.ts:197-228`)
- [ ] Maps chat completions to `LlmResponse` including `usage`, `truncated`, `model`
- [ ] Streaming: `onToken` + final `LlmResponse`; abort → `LlmAbortedError`
- [ ] `validateKey` without billable completion (list models or equivalent)
- [ ] `hasPlatformKey()` consistent with other OpenAI-based adapters
- [ ] `baseURL` defaults to `https://openrouter.ai/api/v1`
- [ ] Attribution headers optional via config
- [ ] Automated tests use mocks only — **no billable CI calls**

## Catalog (M2)

- [ ] Fetches from Models API, not hardcoded slug list as SoT
- [ ] Handles pricing sentinels `0`, `-1`, unknown
- [ ] Cache TTL configurable; stale flag observable
- [ ] Catalog outage: explicit error for policy-driven selection

## Policies (M3)

- [ ] `FREE_ONLY` never issues request to paid-priced catalog entry
- [ ] `FREE_ONLY` rejects `openrouter/auto` and `-1` pricing models
- [ ] Paid fallback requires explicit config flag
- [ ] `EXPLICIT_MODEL` with missing model → `InvalidGenerateOptionsError` class of error
- [ ] Capability requirements validated before HTTP call
- [ ] Unknown pricing not treated as free

## Resilience (M4)

- [ ] `withRetry` not applied to streaming by default (existing rule preserved)
- [ ] OpenRouter `allow_fallbacks` documented and configurable
- [ ] No unbounded retry loops

## Observability (M5)

- [ ] Resolved model id in instrumentation
- [ ] `usage.cost` used when present; omitted when absent
- [ ] No fabricated token or cost numbers

## Security

- [ ] API keys not in errors, responses, or default logs
- [ ] README warns on client-side key exposure

## Documentation

- [ ] README section for OpenRouter subpath
- [ ] Migration note for ChatGptStrategy+baseURL workaround users

## Definition of Done (release)

- Typecheck, lint, test, build pass (`package.json:108-115`)
- Changeset prepared
- Audit docs linked from CHANGELOG or README