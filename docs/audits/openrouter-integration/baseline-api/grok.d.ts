import { f as LlmStrategy, a as LlmGenerateOptions, e as LlmResponse } from './types-DyNLQz5i.js';

interface GrokStrategyOptions {
    apiKey?: string;
    defaultModel?: string;
    /** Override the xAI API base URL. Default `https://api.x.ai/v1`. */
    baseURL?: string;
}
/**
 * xAI Grok adapter. xAI's REST API is OpenAI-compatible, so this reuses
 * the `openai` SDK with `baseURL` pointed at xAI. Grok's vision endpoint
 * does NOT accept PDF — callers must convert PDFs client-side. Hitting
 * the adapter with a non-image MIME yields `UnsupportedAttachmentError`
 * up front rather than an opaque 4xx mid-stream.
 */
declare class GrokStrategy implements LlmStrategy {
    readonly providerName = "grok";
    readonly capabilities: readonly ["vision", "cheap", "streaming"];
    readonly defaultModel: string;
    private platformClient;
    private readonly platformApiKey;
    private readonly baseURL;
    constructor(opts?: GrokStrategyOptions);
    private getPlatformClient;
    generate(opts: LlmGenerateOptions): Promise<LlmResponse>;
    private generateStreaming;
    private shapeResponse;
    /**
     * Cheapest auth-checked call against xAI. `models.list` is free and
     * provider-wide, which is exactly what's needed for key validation —
     * no token spend, no quota impact. The `model` parameter is accepted
     * to satisfy `LlmStrategy.validateKey` but ignored, because xAI has no
     * per-model auth gate beyond what `models.list` already verifies.
     */
    validateKey(apiKey: string, _model?: string): Promise<void>;
    hasPlatformKey(): boolean;
}

export { GrokStrategy, type GrokStrategyOptions };
