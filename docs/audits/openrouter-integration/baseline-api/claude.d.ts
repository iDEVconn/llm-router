import { f as LlmStrategy, a as LlmGenerateOptions, e as LlmResponse } from './types-DyNLQz5i.js';

interface ClaudeStrategyOptions {
    apiKey?: string;
    defaultModel?: string;
}
/**
 * Anthropic Claude adapter. Routes images vs PDFs to the correct content
 * block type (`image` for jpeg/png/gif/webp, `document` for PDF) because
 * Anthropic's Messages API requires the distinction up front. Anything
 * else is forwarded to Claude as an image block and Claude will 400 if it
 * doesn't recognize the media type — we mirror that surface rather than
 * second-guess the SDK.
 */
declare class ClaudeStrategy implements LlmStrategy {
    readonly providerName = "claude";
    readonly capabilities: readonly ["code", "reasoning", "long-context", "streaming", "thinking"];
    readonly defaultModel: string;
    private platformClient;
    private readonly platformApiKey;
    constructor(opts?: ClaudeStrategyOptions);
    private getPlatformClient;
    generate(opts: LlmGenerateOptions): Promise<LlmResponse>;
    private resolveThinking;
    private safeOnToken;
    private buildResponse;
    /**
     * Live key check via a minimal 1-token `messages.create`. Anthropic
     * doesn't expose a free ping endpoint, so the canonical pattern is to
     * spend a single token. Cost ≈ $0.
     */
    validateKey(apiKey: string, model?: string): Promise<void>;
    hasPlatformKey(): boolean;
}

export { ClaudeStrategy, type ClaudeStrategyOptions };
