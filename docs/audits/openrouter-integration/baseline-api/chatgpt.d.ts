import { f as LlmStrategy, a as LlmGenerateOptions, e as LlmResponse } from './types-DyNLQz5i.js';

interface ChatGptStrategyOptions {
    apiKey?: string;
    defaultModel?: string;
    /** Override the OpenAI API base URL. Default `https://api.openai.com/v1`. */
    baseURL?: string;
}
/**
 * OpenAI ChatGPT adapter. Chat Completions' vision input only accepts
 * images, not PDFs — callers must convert PDFs client-side. Hitting the
 * adapter with a non-image MIME yields `UnsupportedAttachmentError` up
 * front rather than an opaque 4xx mid-stream.
 */
declare class ChatGptStrategy implements LlmStrategy {
    readonly providerName = "chatgpt";
    readonly capabilities: readonly ["code", "reasoning", "vision", "multilingual", "streaming", "thinking"];
    readonly defaultModel: string;
    private platformClient;
    private readonly platformApiKey;
    private readonly baseURL;
    constructor(opts?: ChatGptStrategyOptions);
    private getPlatformClient;
    generate(opts: LlmGenerateOptions): Promise<LlmResponse>;
    private toResponse;
    /**
     * Cheapest auth-checked call against OpenAI. `models.list` is free and
     * account-wide — no token spend. `model` is accepted to satisfy
     * `LlmStrategy.validateKey` but ignored, same as the Grok adapter.
     */
    validateKey(apiKey: string, _model?: string): Promise<void>;
    hasPlatformKey(): boolean;
}

export { ChatGptStrategy, type ChatGptStrategyOptions };
