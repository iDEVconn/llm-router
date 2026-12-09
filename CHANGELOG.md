# @idevconn/llm-router

## 0.15.1

### Patch Changes

- 34d11ad: Publish `CHANGELOG.md` in the npm package (added to `files`) so registries show the changelog.

## 0.15.0

### Minor Changes

- e8a311e: Add OpenRouter as an opt-in LLM provider strategy through the existing LlmStrategy and LlmRegistry contracts.
  
  - Support automatic free model selection and explicit free or paid models.
  - Support streaming, cancellation, BYOK, images, and PDF attachments.
  - Add the @idevconn/llm-router/openrouter subpath export.
  - Preserve existing public contracts, provider implementations, and default behaviors.

### Patch Changes

- 7010f0b: OpenRouter: send effort as `reasoning: { effort }` and read reasoning text from `reasoning` (falling back to legacy `reasoning_content`) so `thinking` is populated.

## 0.14.0

### Minor Changes

- a83b771: `LlmUsage` now reports prompt-cache tokens. New optional fields: `cacheCreationInputTokens`, `cacheReadInputTokens` and `inputTokensIncludeCache`. They are filled on normal, streaming and aborted-stream (`LlmAbortedError.usage`) results. Claude: `cache_creation_input_tokens` / `cache_read_input_tokens`, reported in addition to `inputTokens` (which stays Anthropic's uncached `input_tokens`). ChatGPT and Grok: `prompt_tokens_details.cached_tokens`. DeepSeek: `prompt_cache_hit_tokens`. Gemini: `cachedContentTokenCount`. For these four, `inputTokens` already includes the cached tokens, so `inputTokensIncludeCache: true` is set. The fields are omitted when the provider reports nothing. `inputTokens` keeps its old meaning for every provider.
  
  New `splitInputTokens(usage)` returns disjoint uncached / cache-write / cache-read / total input counts for any provider. `PricingTable` entries accept optional `cacheWritePer1M` / `cacheReadPer1M`, and `calculateCost` / `withBudget` price the cache tokens at those rates, falling back to `inputPer1M`. A usage without cache fields costs exactly the same as before. Claude cache rates are per model (https://platform.claude.com/docs/en/about-claude/pricing): 5-minute cache write 1.25x input (the only TTL this package requests); cache read 0.1x input by default, 0.05x on Opus 5.5 / Sonnet 5.5, 0.025x on Fable / Mythos 5.1 and 5.2.
  
  **Claude budgets now see higher costs.** Because Claude results now carry their cache tokens, `maxCostPerCall`, `maxCostTotal` and `onCost` in `withBudget` (and `calculateCost`) now include tokens that were left out before. Add `cacheWritePer1M` / `cacheReadPer1M` to your Claude pricing entries to price them exactly. Without them, cache reads are priced at the full input rate (a conservative over-estimate, 10-40x the real read price) and 5-minute writes at 0.8x their real price. Example, `claude-sonnet-4-5` with a 50k-token cached system prompt read, 1k input and 1k output: $0.018 before, $0.168 now with an old table, $0.033 with the cache rates (true cost). A `maxCostPerCall: 0.05` that used to pass can now throw `BudgetExceededError` after the call was already paid for.
  
  **Usage objects gain fields.** ChatGPT and Grok usage objects now often carry `cacheReadInputTokens: 0` and `inputTokensIncludeCache: true` (OpenAI returns `prompt_tokens_details.cached_tokens: 0` on uncached calls); DeepSeek and Gemini set them when the provider reports a cache count, and Claude sets `cacheCreationInputTokens` / `cacheReadInputTokens` (often `0`). Consumer tests that compare `usage` with `toEqual` or snapshots may need updating.
  
  New optional `requireApiKey` on `LlmGenerateOptions`: when true, a missing or blank `apiKey` throws `InvalidGenerateOptionsError` before any network call instead of silently falling back to the platform key (or Vertex ADC). The default behaviour is unchanged.

## 0.13.0

### Minor Changes

- ae726bf: Add `LlmAbortedError`: when a streaming `generate()` call (`onToken` set) is aborted via `signal`, all five built-in strategies (Claude, Gemini, ChatGPT, Grok, DeepSeek) now reject with an `LlmAbortedError` that carries what was received so far — `partialText` (the deltas delivered to `onToken`), `partialThinking` (where the strategy streams reasoning), `usage` plus `usageEstimated` (provider-reported counts when both sides were already reported mid-stream, otherwise a deliberately rough `chars / 4` estimate for the missing side), `providerName`, and the original error (or the signal's abort reason) as `cause`. Callers can persist the partial answer and account for the tokens spent.
  
  Additive and backwards-compatible: the error's `name` is `"AbortError"`, so existing `err.name === "AbortError"` catch blocks keep working, and `withRetry` / `withCircuitBreaker` keep treating the abort as intentional (never retried, never a provider failure). Non-streaming calls, calls aborted before the request starts (these still throw the plain `signal.reason`; Claude's streaming path gains the same pre-start check the other strategies already had), and non-abort errors are unchanged. For ChatGPT/Grok/DeepSeek, whose `openai` SDK ends an aborted stream silently, a stream that stops without a `finish_reason` after the signal aborted now rejects with `LlmAbortedError` instead of resolving with truncated text and zero usage; an abort after `finish_reason` still resolves normally.
  
  Also fixes an unhandled promise rejection in the Gemini direct-API streaming path: `result.response` (derived from the same SDK stream) rejected unobserved whenever stream iteration failed, which could crash the process.

## 0.12.1

### Patch Changes

- 01b59e0: Fix GeminiStrategy.generate() dropping opts.maxTokens — now forwarded as generationConfig.maxOutputTokens (direct API) and config.maxOutputTokens (Vertex).

## 0.12.0

### Minor Changes

- 8414686: Add `withRetry` (exponential backoff), `withCircuitBreaker` (per-strategy auto-recovery), and `withRateLimit` (token bucket) decorators — hand-rolled, no new runtime dependencies. New `CircuitBreakerOpenError` and `RateLimitExceededError` typed errors. All three compose with the existing `withBudget`/`withInstrumentation` via `compose()`.

## 0.11.0

### Minor Changes

- dfe2095: Add multi-turn `messages[]` support across all provider adapters (Claude, Gemini, ChatGPT, Grok, DeepSeek); prompt is now optional, InvalidGenerateOptionsError when both/neither of prompt/messages are set.

## 0.10.0

### Minor Changes

- 1ae1da5: Add streaming and reasoning/thinking support across all five strategies. `LlmGenerateOptions` gains `onToken?: (delta: string) => void` (incremental text deltas; silently unused by strategies without streaming), `thinking?: {type:'adaptive'} | {type:'budget', tokens} | {type:'effort', level}` (provider-agnostic reasoning-depth request), and `signal?: AbortSignal` (cancels the in-flight call, including open streams). `LlmResponse` gains `thinking?: string` for a returned reasoning trace. New typed errors `UnsupportedThinkingModeError` and `InvalidThinkingConfigError` in `src/errors.ts`. New `'streaming'`/`'thinking'` tags in `KNOWN_CAPABILITY_TAGS`.
  
  All changes are additive and backward compatible — the non-streaming, non-thinking code path is unchanged in every strategy.
  
  Per-provider support, verified against each installed SDK's own type definitions (not assumed):
  - **Claude**: streaming via `messages.stream()`; thinking `adaptive` and `budget` (`budget_tokens` validated ≥1024 and < `maxTokens`); `effort` unsupported.
  - **Gemini**: streaming via `generateContentStream` on both connection modes. Thinking only on the `vertex` connection (`@google/genai`'s `thinkingConfig`) — the direct API's `@google/generative-ai` SDK has no thinking support at all in the installed version, so any `thinking` request on that connection throws `UnsupportedThinkingModeError`. `capabilities` is now connection-dependent.
  - **ChatGPT (OpenAI)**: streaming via `stream:true` + `stream_options.include_usage`; thinking `effort` only (maps to Chat Completions' `reasoning_effort`, validated against the `low`/`medium`/`high` allow-list). Chat Completions never returns a reasoning trace, so `LlmResponse.thinking` is always `undefined` for this strategy.
  - **Grok (xAI)**: streaming fully implemented (same OpenAI-compatible pattern). **Thinking is not implemented** — xAI's reasoning-effort parameter contract could not be independently verified against primary documentation this round (the docs site is unreachable to raw fetch, and no reliable confirmation of the exact parameter name/shape was obtained), so any `thinking` request throws `UnsupportedThinkingModeError`. Revisit once verified against docs.x.ai directly.
  - **DeepSeek**: streaming fully implemented. **Thinking is not implemented as a request option** for the same reason as Grok — no independently verified request-side toggle. `deepseek-reasoner`'s `reasoning_content` is instead surfaced passively via `LlmResponse.thinking` whenever the model returns it (blocking or streamed), regardless of whether `thinking` was requested, since that's inherent to the model rather than a caller-controlled option.
  
  `onToken` callback errors are caught and logged (`console.warn`), never propagate out of `generate()`. `signal` is honored natively by each SDK's own request options, not via `Promise.race`. `withBudget`/`withInstrumentation` already forward all three fields unmodified via their existing `...strategy` spread and untouched `genOpts` passthrough — confirmed with new passthrough tests, no changes needed to either decorator.
  
  **Security**: reasoning/thinking budget and effort level are runtime-validated against allow-lists before any network call (never forwarded as unvalidated strings); `response.thinking` is untrusted model output exactly like `response.text` and must be sanitized before being re-fed into another prompt.

## 0.9.0

### Minor Changes

- 38c46a9: Add cost control: `calculateCost(usage, provider, model, pricing)` in `src/pricing.ts` computes cost from a caller-supplied `PricingTable` (prices are not baked in, since they drift independently of this package), and `withBudget(strategy, opts)` in `src/budget.ts` wraps any `LlmStrategy` to track spend across calls, throwing the new `BudgetExceededError` when `maxCostPerCall` is exceeded by a call's actual cost, or when `maxCostTotal` has already been reached before the next call starts. `opts.onCost` fires with `{ provider, model, cost, usage }` after each successful call.
- 38c46a9: Add `withInstrumentation(strategy, { onCall })` in `src/instrumentation.ts`, a decorator that wraps any `LlmStrategy` and emits an `LlmCallEvent` (`{ provider, model, usage, truncated, latencyMs, timestamp, error? }`) on both success and failure, without imposing a specific logger — the caller's `onCall` decides where events go. Also adds `compose(strategy, ...decorators)` so `withBudget` and `withInstrumentation` (or any other `LlmStrategy` decorator) can be chained without manual nesting: `compose(s, a, b)` behaves like `b(a(s))`.
- 38c46a9: Add prompt injection defense in `src/injection-defense.ts`: `sanitizeUntrustedContent(text, opts?)` wraps untrusted text (retrieved documents, tool output, ...) in explicit delimiters and a data-only instruction before it's embedded in a prompt, and `detectPromptInjection(text)` is a cheap, synchronous regex/keyword gate that flags common injection phrasing ("ignore previous instructions", role reassignment, fake `system:` prefixes, premature closing of a delimited block) before any generation call is made. For a probabilistic second opinion, `detectPromptInjectionWithModel(text, strategy)` runs the same check through an `LlmStrategy` — deliberately separate and opt-in, since it costs a model call and can't be part of the cheap pre-generation gate.
- 38c46a9: Add RAG support. `EmbeddingStrategy` (`src/embeddings/types.ts`) mirrors `LlmStrategy` for embeddings providers, and `VectorStore` (`src/embeddings/vector-store.ts`) is a provider-neutral upsert/query/delete interface. `Retriever` (`src/rag.ts`) ties them together: `retrieve(query, opts?)` embeds the query, queries the store, and returns `{ chunks, sources }` — every chunk is run through `sanitizeUntrustedContent` before it's returned, since retrieved content is a classic prompt-injection vector and this is not optional.
  
  Ships one concrete adapter, `PgVectorStore`, via the new `@idevconn/llm-router/embeddings/pgvector` subpath export (same optional-peer-dependency pattern as the LLM adapters — declare `pg` yourself). It covers Postgres directly and Supabase in one shot, since Supabase is Postgres with pgvector built in; Mongo Atlas Vector Search and Vertex AI-backed stores need their own adapters later. It expects a table with `id text primary key`, `embedding vector(n)`, and `metadata jsonb` columns and never runs DDL. Filter keys are validated against a simple-identifier pattern before being interpolated into SQL (values are always parametrized) to prevent injection through metadata filter keys.

## 0.8.0

### Minor Changes

- cbe2187: `GeminiStrategy` accepts `connection: "vertex"` to run platform-funded calls through Vertex AI with Application Default Credentials, using `@google/genai`. Per-call BYOK still routes through the direct Gemini API. No automatic failover.

## Unreleased

### Minor Changes

- `GeminiStrategy` accepts `connection: "vertex"` for platform-funded calls through Vertex AI (ADC, `@google/genai`). `providerName` stays `"gemini"`. Per-call BYOK still uses the direct Gemini API. No automatic failover.

## 0.7.0

### Minor Changes

- a240b54: Add `TaskRouter` and `Orchestrator` for capability-based multi-provider task routing, plus `ChatGptStrategy` and `DeepSeekStrategy` adapters. `LlmStrategy` gains two optional members, `hasPlatformKey?()` and `capabilities?`, which existing custom strategies can ignore without breaking.

## 0.6.0

### Minor Changes

- 622498f: Add `truncated` to `LlmResponse`, reporting whether the provider stopped generating because it hit the output-token limit rather than finishing naturally — `text` is very likely incomplete when this is `true` (e.g. truncated JSON that will fail to parse).
  
  Each strategy reads its own provider's exact signal rather than guessing from token counts:
  
  - **Claude**: `response.stop_reason === "max_tokens"`
  - **Gemini**: `response.candidates[0].finishReason === "MAX_TOKENS"`
  - **Grok**: `response.choices[0].finish_reason === "length"`
  
  Callers that previously had to inspect a provider-specific field (e.g. Anthropic's `stop_reason`) to detect truncation can now check `result.truncated` uniformly across all three providers.

## 0.5.0

### Minor Changes

- dd0d374: Add `systemPrompt` to `LlmGenerateOptions` for stable, cacheable instructions separate from the per-call `prompt`.
  
  - **Claude**: `systemPrompt` is sent as a `cache_control: ephemeral` system block, so repeated calls that reuse the same instructions (the common case for report-generation prompts) are billed at Anthropic's cheaper cache-read rate instead of full input-token price.
  - **Gemini**: `systemPrompt` is passed as `systemInstruction` — correctly separates instructions from the prompt, but does not reduce cost (Gemini's actual Cached Content API is a separate create/lifecycle/TTL flow with a much higher minimum token count, out of scope here).
  - **Grok**: `systemPrompt` is sent as a leading `system`-role message — correct OpenAI-wire-format shape, and positions the request to benefit from any automatic prefix-based caching xAI's backend may apply (undocumented, not guaranteed).
  
  `systemPrompt` is optional and fully backward compatible — omitting it preserves the exact existing single-message behavior for all three strategies.

## 0.2.0

### Minor Changes

- d736bdc: Initial release.

  Library-agnostic LLM router. Main entry ships pure types + `LlmRegistry`
  with env-driven platform selection, BYOK support, and boot-time env-key
  audit — zero SDK dependencies. Concrete adapters for Gemini, Claude,
  and Grok live behind subpath exports (`@idevconn/llm-router/gemini`,
  `/claude`, `/grok`) with their SDKs declared as **optional** peer
  dependencies, so consumers install only what they actually use.

  Errors are plain `Error` subclasses (`UnknownProviderError`,
  `NoPlatformProviderError`, `InvalidPlatformProviderError`,
  `LlmKeyValidationError`, `UnsupportedAttachmentError`) — callers map
  them to framework-specific exceptions at their controller boundary.
