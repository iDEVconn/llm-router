import { f as LlmStrategy, a as LlmGenerateOptions, e as LlmResponse } from './types-DyNLQz5i.js';
export { L as LlmAttachment } from './types-DyNLQz5i.js';

type GeminiConnection = "gemini" | "vertex";
interface GeminiStrategyOptions {
    /** Platform API key (used when caller doesn't pass `apiKey` per-call). */
    apiKey?: string;
    /** Default model when caller doesn't pass `model` per-call. */
    defaultModel?: string;
    /**
     * How platform-funded calls connect. `"vertex"` uses Vertex AI + ADC
     * (`GoogleGenAI({ vertexai: true })`) and does not require `apiKey`.
     * Per-call BYOK (`opts.apiKey`) always uses the direct Gemini API.
     */
    connection?: GeminiConnection;
}
/**
 * Google Gemini adapter. The platform key is optional so deployments may
 * run in BYOK-only mode — every call has to supply `apiKey` then. The
 * platform SDK client is lazy-instantiated on first use so a missing
 * platform key only fails calls that actually need it.
 */
declare class GeminiStrategy implements LlmStrategy {
    readonly providerName = "gemini";
    readonly defaultModel: string;
    private platformClient;
    private readonly platformApiKey;
    private readonly connection;
    constructor(opts?: GeminiStrategyOptions);
    /**
     * The direct-API SDK (`@google/generative-ai`) has no thinking support at
     * all, so only a `connection: "vertex"` instance advertises `'thinking'`.
     * Both connection modes support streaming.
     */
    get capabilities(): readonly string[];
    private getPlatformClient;
    generate(opts: LlmGenerateOptions): Promise<LlmResponse>;
    private generateViaDirectApi;
    /**
     * Lightweight key check. `countTokens` is one of the cheapest Gemini
     * calls — accepts the key + model and rejects fast on bad credentials,
     * without spending real generation budget.
     */
    validateKey(apiKey: string, model?: string): Promise<void>;
    private generateViaVertex;
    hasPlatformKey(): boolean;
}

export { type GeminiConnection, GeminiStrategy, type GeminiStrategyOptions };
