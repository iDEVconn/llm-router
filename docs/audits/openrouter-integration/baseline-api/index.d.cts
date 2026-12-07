import { f as LlmStrategy, g as LlmUsage } from './types-DyNLQz5i.cjs';
export { L as LlmAttachment, a as LlmGenerateOptions, b as LlmMessage, c as LlmModelInfo, d as LlmProviderInfo, e as LlmResponse } from './types-DyNLQz5i.cjs';
import { b as VectorStoreMatch, V as VectorStore } from './vector-store-W1edkkvv.cjs';
export { a as VectorStoreEntry } from './vector-store-W1edkkvv.cjs';

interface LlmRegistryOptions<TName extends string> {
    /** Concrete strategy instances. Order doesn't matter; lookup is by `providerName`. */
    strategies: LlmStrategy[];
    /**
     * Provider name returned by `getPlatform()`. Pass `null` (or omit) to run
     * in BYOK-only mode — every caller must supply their own key.
     */
    platform?: TName | null;
    /**
     * Optional env-key audit. Maps each provider name to the env var that
     * holds its platform-level API key (e.g. `{ gemini: "GEMINI_API_KEY" }`).
     * The registry checks `env[envKey]` at construction time and logs a
     * warning per missing key.
     */
    providerEnvKeys?: Partial<Record<TName, string>>;
    /** Env source for the audit. Defaults to `process.env`. */
    env?: Record<string, string | undefined>;
    /** Optional logger. Defaults to `console`. */
    logger?: {
        warn: (msg: string) => void;
    };
    /**
     * Optional label map used in audit messages (e.g. `{ gemini: "Gemini" }`).
     * Falls back to the provider name when not provided.
     */
    providerLabels?: Partial<Record<TName, string>>;
}
/**
 * Routes LLM calls to one of N registered strategies. The platform-default
 * strategy is chosen at construction time (typically from an env var);
 * callers can override it per request by passing a different provider name
 * to `get(name)`. Keep one instance per process — stateless, cheap, safe
 * to share across concurrent requests.
 */
declare class LlmRegistry<TName extends string = string> {
    private readonly byName;
    private readonly platformStrategy;
    private readonly platformName;
    constructor(opts: LlmRegistryOptions<TName>);
    /** Lookup by provider name. Throws `UnknownProviderError` when unknown. */
    get(name: TName | string): LlmStrategy;
    /** Platform-default strategy. Throws `NoPlatformProviderError` in BYOK-only mode. */
    getPlatform(): LlmStrategy;
    /** Platform-default provider name. `null` in BYOK-only mode. */
    getPlatformProviderName(): TName | null;
    /** Type guard for raw input strings (e.g. from a DB column or query param). */
    isProviderName(value: string): value is TName;
    /** All registered provider names (cheap enumeration helper). */
    listProviderNames(): readonly string[];
    private auditEnvKeys;
}

/**
 * Plain `Error` subclasses so the pkg stays framework-agnostic.
 * Consumers (NestJS, Express, Fastify, …) wrap these at the controller
 * boundary to map onto the right HTTP status:
 *   - `UnknownProviderError`         → 404
 *   - `NoPlatformProviderError`      → 400
 *   - `InvalidPlatformProviderError` → throw at boot (config error)
 *   - `LlmKeyValidationError`        → 400 / 401 depending on caller intent
 *   - `UnsupportedAttachmentError`   → 400
 *   - `TaskDecompositionError`       → 502 (upstream model didn't cooperate)
 *   - `NoAvailableProviderError`     → 400 (no BYOK/platform key for the routed provider)
 *   - `BudgetExceededError`         → 402 (cost budget exhausted)
 *   - `UnsupportedThinkingModeError` → 400
 *   - `InvalidThinkingConfigError`   → 400
 *   - `InvalidGenerateOptionsError`  → 400
 *   - `UnsupportedMultiTurnError`    → 400
 *   - `CircuitBreakerOpenError`      → 503 (breaker open; provider skipped)
 *   - `RateLimitExceededError`       → 429
 *   - `LlmAbortedError`              → caller cancelled; usually no response
 *                                      (persist `partialText`/`usage` instead)
 */

declare class UnknownProviderError extends Error {
    readonly providerName: string;
    constructor(providerName: string);
}
declare class NoPlatformProviderError extends Error {
    constructor();
}
declare class InvalidPlatformProviderError extends Error {
    readonly providerName: string;
    readonly knownProviders: readonly string[];
    constructor(providerName: string, knownProviders: readonly string[]);
}
declare class LlmKeyValidationError extends Error {
    readonly providerName: string;
    readonly cause: unknown;
    constructor(providerName: string, cause: unknown);
}
declare class UnsupportedAttachmentError extends Error {
    readonly providerName: string;
    readonly mimetype: string;
    readonly hint?: string | undefined;
    constructor(providerName: string, mimetype: string, hint?: string | undefined);
}
declare class TaskDecompositionError extends Error {
    readonly cause: unknown;
    constructor(cause: unknown);
}
declare class NoAvailableProviderError extends Error {
    readonly subtaskId: string;
    constructor(subtaskId: string);
}
declare class BudgetExceededError extends Error {
    readonly kind: "perCall" | "total";
    readonly cost: number;
    readonly limit: number;
    constructor(kind: "perCall" | "total", cost: number, limit: number);
}
declare class UnsupportedThinkingModeError extends Error {
    readonly provider: string;
    readonly requested: string;
    readonly supported: readonly string[];
    constructor(provider: string, requested: string, supported: readonly string[]);
}
declare class InvalidThinkingConfigError extends Error {
    readonly reason: string;
    constructor(reason: string);
}
declare class InvalidGenerateOptionsError extends Error {
    constructor(reason: string);
}
declare class UnsupportedMultiTurnError extends Error {
    readonly providerName: string;
    constructor(providerName: string);
}
declare class CircuitBreakerOpenError extends Error {
    readonly providerName: string;
    readonly retryAfterMs: number;
    constructor(providerName: string, retryAfterMs: number);
}
declare class RateLimitExceededError extends Error {
    readonly providerName: string;
    readonly waitedMs: number;
    constructor(providerName: string, waitedMs: number);
}
interface LlmAbortedErrorInit {
    providerName: string;
    partialText: string;
    partialThinking?: string;
    usage: LlmUsage;
    usageEstimated: boolean;
    cause: unknown;
}
/**
 * Thrown by a strategy when a STREAMING call (`onToken` set) is aborted via
 * `signal`, carrying everything received before the abort so the caller can
 * persist the partial answer and account for the tokens spent.
 *
 * `name` is deliberately `"AbortError"` (not the class name) so existing
 * `err.name === "AbortError"` checks — including `isAbortError`, which keeps
 * `withRetry` / `withCircuitBreaker` from retrying an abort or counting it as
 * a provider failure — keep recognising it. Use `instanceof LlmAbortedError`
 * for the typed check.
 *
 *  - `partialText`: concatenation of every text delta delivered to `onToken`.
 *  - `partialThinking`: reasoning deltas received, for strategies that stream
 *    them (undefined otherwise).
 *  - `usage` / `usageEstimated`: provider-reported counts when the provider
 *    sent both sides mid-stream (`usageEstimated: false`); otherwise the
 *    missing side is a rough `chars / 4` estimate (`usageEstimated: true`).
 *  - `cause`: the original provider/abort error.
 */
declare class LlmAbortedError extends Error {
    /**
     * Brand-based `instanceof`: the CJS build inlines this class separately
     * into the root entry and every provider subpath (`/claude`, `/gemini`,
     * …), so an error thrown by `@idevconn/llm-router/claude` would otherwise
     * fail `instanceof LlmAbortedError` imported from `@idevconn/llm-router`
     * (same for an ESM/CJS dual-package mix). A global-registry symbol makes
     * every copy of the class recognise every other copy's instances.
     * The brand is set in this constructor, so subclasses inherit both it and
     * this `instanceof` behaviour (a subclass instance is also an
     * `LlmAbortedError`, as with ordinary prototype-based `instanceof`).
     */
    static [Symbol.hasInstance](value: unknown): boolean;
    readonly providerName: string;
    readonly partialText: string;
    readonly partialThinking?: string;
    readonly usage: LlmUsage;
    readonly usageEstimated: boolean;
    readonly cause: unknown;
    constructor(init: LlmAbortedErrorInit);
}

declare const KNOWN_CAPABILITY_TAGS: readonly ["vision", "code", "long-context", "cheap", "reasoning", "multilingual", "streaming", "thinking"];
type CapabilityTag = (typeof KNOWN_CAPABILITY_TAGS)[number];
interface Subtask {
    id: string;
    description: string;
    requiredCapabilities?: readonly string[];
}
interface RoutingDecision {
    subtaskId: string;
    provider: string;
    model?: string;
    method: "rule" | "llm-fallback";
    rationale?: string;
}
interface ProviderDescriptor {
    provider: string;
    capabilities?: readonly string[];
    available?: boolean;
}
interface TaskRouterOptions {
    registry: LlmRegistry;
    /** Defaults to `registry.getPlatform()`'s provider name. */
    metaProvider?: string;
}
interface RouteOptions {
    apiKeys?: Record<string, string>;
    providerOverrides?: readonly ProviderDescriptor[];
    /**
     * Per-call override of the provider used for the LLM-fallback routing stage.
     * Takes precedence over the constructor-time `TaskRouterOptions.metaProvider`,
     * which in turn falls back to `registry.getPlatform()`. Required for
     * BYOK-only registries (`platform: null`), where there is no platform
     * provider to fall back to. `listAvailableProviders()` accepts (and ignores)
     * it so callers can share one options object between both methods.
     */
    metaProvider?: string;
}
declare class TaskRouter {
    private readonly registry;
    private readonly metaProviderName;
    constructor(opts: TaskRouterOptions);
    route(subtasks: readonly Subtask[], opts?: RouteOptions): Promise<RoutingDecision[]>;
    listAvailableProviders(opts?: RouteOptions): Promise<Array<{
        name: string;
        capabilities: readonly string[];
    }>>;
    private resolveProviders;
    private routeOne;
    /** Per-call override wins, then the constructor-time default, then the platform. */
    private getMetaProviderName;
    private llmFallback;
}

interface RunOptions {
    apiKeys?: Record<string, string>;
    providerOverrides?: readonly ProviderDescriptor[];
    /** Critique/retry rounds per subtask. Default 1. */
    maxRounds?: number;
    /** Default "self". */
    critique?: "self" | "cross";
    /** Default false. */
    synthesize?: boolean;
    /** Defaults to `registry.getPlatform()`'s provider name. */
    metaProvider?: string;
    /** Independent subtasks run concurrently, capped. Default 3. */
    maxConcurrency?: number;
    /** Upper bound on decompose() fan-out. Default 20. */
    maxSubtasks?: number;
}
interface SubtaskResult {
    subtask: Subtask;
    /** Absent when routing itself failed — see `error`. */
    decision?: RoutingDecision;
    result: string;
    rounds: number;
    unresolved: boolean;
    error?: string;
}
interface OrchestratorResult {
    subtasks: SubtaskResult[];
    final?: string;
    truncatedSubtaskCount?: number;
    /**
     * Set only when `synthesize: true` was requested and the synthesis call
     * failed. Lets a caller tell "synthesis wasn't asked for" apart from
     * "synthesis was attempted and failed" — both leave `final` unset.
     */
    synthesisError?: string;
}
interface AvailableProvider {
    name: string;
    capabilities: readonly string[];
}
declare class Orchestrator {
    protected readonly registry: LlmRegistry;
    protected readonly taskRouter: TaskRouter;
    constructor(opts: {
        registry: LlmRegistry;
        taskRouter?: TaskRouter;
    });
    run(taskText: string, opts?: RunOptions): Promise<OrchestratorResult>;
    private getMetaProviderName;
    private decompose;
    private tryParseSubtasks;
    protected routeAndExecute(subtask: Subtask, opts: RunOptions, availableProviders: AvailableProvider[]): Promise<SubtaskResult>;
    private synthesize;
    private executeSubtask;
    private generateForSubtask;
    private critique;
    private pickCrossCritic;
}

/**
 * Per-model rates in currency units per 1M tokens.
 *
 * `cacheWritePer1M` / `cacheReadPer1M` are optional: when a usage carries
 * cache counters and the rate is missing, those tokens are priced at
 * `inputPer1M`, which over-prices cache reads (a conservative estimate).
 * For Anthropic set both explicitly, per model
 * (https://platform.claude.com/docs/en/about-claude/pricing): 5-minute
 * cache write is 1.25x input; cache read is 0.1x input by default, 0.05x on
 * Opus 5.5 / Sonnet 5.5 and 0.025x on Fable / Mythos 5.1 and 5.2. For
 * OpenAI-compatible providers, DeepSeek and Gemini set `cacheReadPer1M` to
 * the provider's cached-input price.
 */
interface ModelPricing {
    inputPer1M: number;
    outputPer1M: number;
    cacheWritePer1M?: number;
    cacheReadPer1M?: number;
}
/**
 * Prices are not baked in as a constant — they drift independently of
 * this package's release cycle, so the caller owns and passes the table.
 */
type PricingTable = Record<string, Record<string, ModelPricing>>;
/** Disjoint input-side token counts of one usage. */
interface InputTokenSplit {
    /** Input tokens billed at the normal input rate. */
    uncachedInputTokens: number;
    /** Input tokens written to the prompt cache. */
    cacheCreationInputTokens: number;
    /** Input tokens read from the prompt cache. */
    cacheReadInputTokens: number;
    /** Sum of the three above: the whole prompt as the model saw it. */
    totalInputTokens: number;
}
/**
 * Splits a usage's input side into disjoint uncached / cache-write /
 * cache-read counts, whatever the provider's convention
 * (`inputTokensIncludeCache`). Missing, NaN or negative cache counters
 * count as 0; with `inputTokensIncludeCache` the uncached part never goes
 * below 0.
 */
declare function splitInputTokens(usage: LlmUsage): InputTokenSplit;
/**
 * Cost of one call. A usage without cache counters is priced exactly as
 * before (input + output). Cache counters are priced at
 * `cacheWritePer1M` / `cacheReadPer1M` (falling back to `inputPer1M`), and
 * tokens already inside `inputTokens` (`inputTokensIncludeCache`) are not
 * counted twice.
 */
declare function calculateCost(usage: LlmUsage, provider: string, model: string, pricing: PricingTable): number;

interface WithBudgetOptions {
    pricing: PricingTable;
    maxCostPerCall?: number;
    maxCostTotal?: number;
    onCost?: (event: {
        provider: string;
        model: string;
        cost: number;
        usage: LlmUsage;
    }) => void;
}
/**
 * Wraps a strategy so cost is tracked across calls. Cost can only be known
 * after a call returns (token counts come from the response), so
 * `maxCostPerCall` is enforced post-hoc on the call that just finished,
 * while `maxCostTotal` is enforced up front against the accumulated total
 * from prior calls, blocking the next call before it starts.
 */
declare function withBudget(strategy: LlmStrategy, opts: WithBudgetOptions): LlmStrategy;

interface LlmCallEvent {
    provider: string;
    model: string;
    usage: LlmUsage;
    truncated: boolean;
    latencyMs: number;
    timestamp: string;
    error?: string;
}
interface WithInstrumentationOptions {
    onCall: (event: LlmCallEvent) => void;
}
/**
 * No bundled logger — callers decide where `onCall` events go (pino,
 * winston, a NestJS Logger, a test spy, ...).
 */
declare function withInstrumentation(strategy: LlmStrategy, opts: WithInstrumentationOptions): LlmStrategy;
/** Applies decorators left-to-right: `compose(s, a, b)` behaves like `b(a(s))`. */
declare function compose(strategy: LlmStrategy, ...decorators: Array<(s: LlmStrategy) => LlmStrategy>): LlmStrategy;

interface CircuitBreakerStateChangeEvent {
    providerName: string;
    state: "closed" | "open" | "half-open";
}
interface WithCircuitBreakerOptions {
    /**
     * Failures within the rolling window before the breaker opens (not
     * required to be consecutive — a success in between does not reset the
     * count, only time-based pruning does).
     */
    threshold: number;
    /** Rolling window (ms) failures are counted over. */
    samplingWindowMs: number;
    /** How long the breaker stays open before allowing one half-open trial call. */
    resetTimeoutMs: number;
    onStateChange?: (event: CircuitBreakerStateChangeEvent) => void;
}
/**
 * Wraps a strategy so repeated provider failures trip a breaker: once
 * `threshold` failures land inside `samplingWindowMs`, further calls fail
 * immediately with `CircuitBreakerOpenError` (no network hit) until
 * `resetTimeoutMs` elapses, at which point exactly one trial call is let
 * through to test recovery.
 */
declare function withCircuitBreaker(strategy: LlmStrategy, opts: WithCircuitBreakerOptions): LlmStrategy;

interface RetryEvent {
    providerName: string;
    /** 1-based: which attempt just failed. */
    attempt: number;
    error: unknown;
    /** How long before the next attempt. */
    delayMs: number;
}
interface WithRetryOptions {
    maxAttempts: number;
    initialBackoffMs: number;
    maxBackoffMs: number;
    multiplier: number;
    /** Randomize each computed delay to 0.5x-1.0x of its base value. Default true. */
    jitter?: boolean;
    onRetry?: (event: RetryEvent) => void;
}
/**
 * Wraps a strategy with exponential-backoff retry. Never retries a
 * streaming call (`genOpts.onToken` set) — a mid-stream failure means some
 * tokens already reached the caller, and retrying would re-emit them from
 * the start. Never retries caller-fault errors, an open circuit breaker, an
 * exhausted rate limit, or an intentional abort — only genuine
 * provider-side failures are retried.
 */
declare function withRetry(strategy: LlmStrategy, opts: WithRetryOptions): LlmStrategy;

interface ThrottleEvent {
    providerName: string;
    waitedMs: number;
}
interface WithRateLimitOptions {
    tokensPerSecond: number;
    maxConcurrent?: number;
    /** Max time to wait for capacity before throwing. Default 30_000. */
    maxWaitMs?: number;
    onThrottle?: (event: ThrottleEvent) => void;
}
/**
 * Wraps a strategy with a token-bucket rate limiter (capacity =
 * `max(1, tokensPerSecond)`, refilling continuously from elapsed time rather than a
 * running interval timer) plus an optional `maxConcurrent` in-flight cap.
 * A call with no available capacity blocks until capacity frees up, up to
 * `maxWaitMs`, then throws `RateLimitExceededError`.
 */
declare function withRateLimit(strategy: LlmStrategy, opts: WithRateLimitOptions): LlmStrategy;

interface SanitizeUntrustedContentOptions {
    label?: string;
}
/**
 * Wraps untrusted text (retrieved documents, tool output, user-supplied
 * content embedded in a prompt) in explicit delimiters plus an
 * instruction to treat it as inert data. Purely textual — does not call
 * an LLM and does not attempt to detect or strip anything.
 */
declare function sanitizeUntrustedContent(text: string, opts?: SanitizeUntrustedContentOptions): string;
interface PromptInjectionDetection {
    suspicious: boolean;
    reasons: string[];
}
declare function detectPromptInjection(text: string): PromptInjectionDetection;
/**
 * Separate from `detectPromptInjection`: this one calls an LLM, so it's
 * slower, costs money, and is probabilistic — use it as a second-opinion
 * classifier on top of the cheap heuristic gate, not in place of it.
 * Fails safe: unparseable model output is reported as suspicious rather
 * than silently waved through.
 */
declare function detectPromptInjectionWithModel(text: string, strategy: LlmStrategy): Promise<PromptInjectionDetection>;

/**
 * Mirrors `LlmStrategy` in spirit — one implementation per embeddings
 * provider, kept out of core so heavy SDKs stay opt-in.
 */
interface EmbeddingStrategy {
    readonly providerName: string;
    readonly dimensions: number;
    embed(texts: string[]): Promise<number[][]>;
}

interface RetrieverOptions {
    embeddingStrategy: EmbeddingStrategy;
    vectorStore: VectorStore;
}
interface RetrieveOptions {
    topK?: number;
    filter?: Record<string, unknown>;
}
interface RetrieveResult {
    chunks: string[];
    sources: VectorStoreMatch[];
}
/**
 * Retrieved content is a classic prompt-injection vector, so every chunk
 * is run through `sanitizeUntrustedContent` before it's handed back —
 * not optional, not a caller-provided flag.
 */
declare class Retriever {
    private readonly opts;
    constructor(opts: RetrieverOptions);
    retrieve(query: string, opts?: RetrieveOptions): Promise<RetrieveResult>;
}

export { BudgetExceededError, type CapabilityTag, CircuitBreakerOpenError, type CircuitBreakerStateChangeEvent, type EmbeddingStrategy, type InputTokenSplit, InvalidGenerateOptionsError, InvalidPlatformProviderError, InvalidThinkingConfigError, KNOWN_CAPABILITY_TAGS, LlmAbortedError, type LlmAbortedErrorInit, type LlmCallEvent, LlmKeyValidationError, LlmRegistry, LlmStrategy, LlmUsage, type ModelPricing, NoAvailableProviderError, NoPlatformProviderError, Orchestrator, type OrchestratorResult, type PricingTable, type PromptInjectionDetection, type ProviderDescriptor, RateLimitExceededError, type RetrieveOptions, type RetrieveResult, Retriever, type RetrieverOptions, type RetryEvent, type RouteOptions, type RoutingDecision, type RunOptions, type SanitizeUntrustedContentOptions, type Subtask, type SubtaskResult, TaskDecompositionError, TaskRouter, type TaskRouterOptions, type ThrottleEvent, UnknownProviderError, UnsupportedAttachmentError, UnsupportedMultiTurnError, UnsupportedThinkingModeError, VectorStore, VectorStoreMatch, type WithBudgetOptions, type WithCircuitBreakerOptions, type WithInstrumentationOptions, type WithRateLimitOptions, type WithRetryOptions, calculateCost, compose, detectPromptInjection, detectPromptInjectionWithModel, sanitizeUntrustedContent, splitInputTokens, withBudget, withCircuitBreaker, withInstrumentation, withRateLimit, withRetry };
