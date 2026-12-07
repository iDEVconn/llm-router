# Phase 8 — Fallback and Error Handling

## Existing implementation

| Mechanism | Behavior | Evidence |
|-----------|----------|----------|
| `withRetry` | Retries non-streaming provider failures | `src/retry.ts:42-96` |
| Streaming retry | **Disabled** — mid-stream duplicate risk | `src/retry.ts:64-66` |
| Caller-fault | No retry, no breaker count | `src/resilience-errors.ts:17-25` |
| `TaskRouter` | No HTTP retry; LLM fallback once | `src/task-router.ts:165-198` |
| `Orchestrator` critique loop | Subtask regeneration | `src/orchestrator.ts:303-363` |
| Abort | `LlmAbortedError` streaming | `src/errors.ts:173-232` |

## OpenRouter behaviors to integrate

| OR feature | Default | Doc |
|------------|---------|-----|
| Provider fallback | `allow_fallbacks: true` | Provider Routing |
| Model fallback | `models[]` + `route: 'fallback'` | API Reference |
| Auto router | Picks model + effort | Model Routing guide |

**Risk:** OR fallback + `withRetry` + local model fallback = **request amplification** and **duplicate billing** if a request succeeded upstream but client timed out.

## Error classification (proposed)

| Condition | Retryable? | Model fallback? | Provider fallback? | Paid fallback? |
|-----------|------------|-----------------|--------------------|----------------|
| 429 rate limit (free tier) | After backoff, limited | Another free model if FREE_FIRST | OR internal | Only if authorized |
| Free quota exhausted | No infinite retry | Next free or stop | OR | Authorized only |
| 5xx provider down | Yes (bounded) | Yes | OR + optional local | Per policy |
| 404 model | No | Refresh catalog; alternate slug | No | Per policy |
| 400 invalid request | **Terminal** | No | No | No |
| 401/403 auth | **Terminal** | No | No | No |
| 402 / insufficient credits | **Terminal** | No | No | No |
| Budget exhausted (`BudgetExceededError`) | **Terminal** | No | No | No |
| Timeout (client) | **Uncertain billing** | Only with idempotency policy | Cautious | Per policy |
| Context overflow | **Terminal** | Model with larger context | No | Per policy |
| Unsupported capability | **Terminal** | No | No | No |
| Invalid structured output | **Terminal** (caller) | No | No | No |
| Streaming interruption | Partial response | **No retry** after `onToken` | Same as today | N/A |
| Consumer cancel | **Terminal** | No | No | No |

## Duplicate billing mitigation

1. Do not `withRetry` streaming calls (already enforced).
2. For non-streaming OR: retry only on **idempotent-safe** errors (5xx, 429) with same `model` or explicit policy.
3. Prefer OR generation `id` for audit ([API Reference — generation query](https://openrouter.ai/docs/api/reference/overview)).
4. Document: **uncertain execution** after timeout — consumer must reconcile via OR Activity API.

## Streaming fallback limitations

After first `onToken` delta:

- **No** automatic model fallback (user saw partial output).
- Abort → `LlmAbortedError` with `partialText` (`src/errors.ts:186-188`).
- OR provider switch mid-stream: treat as adapter error; do not restart stream silently.

## Normalized errors (proposed additions)

Map OR `ErrorResponse` (`code`, `message`, `metadata`) to router errors alongside existing classes (`src/errors.ts`). Suggested categories:

- `LlmRateLimitError` (distinct from client `RateLimitExceededError`)
- `LlmInsufficientCreditsError`
- `LlmModelUnavailableError`
- `LlmContextOverflowError`

Provider SDK errors today often propagate raw — OpenRouter adapter should normalize common HTTP statuses at boundary.