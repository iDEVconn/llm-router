import { f as LlmStrategy, a as LlmGenerateOptions, e as LlmResponse } from './types-DyNLQz5i.js';

interface DeepSeekStrategyOptions {
    apiKey?: string;
    defaultModel?: string;
    /** Override the DeepSeek API base URL. Default `https://api.deepseek.com`. */
    baseURL?: string;
}
/**
 * DeepSeek adapter. DeepSeek's API is OpenAI-compatible, so this reuses
 * the `openai` SDK with `baseURL` pointed at DeepSeek. DeepSeek has no
 * vision-capable endpoint — any attachment throws
 * `UnsupportedAttachmentError` up front rather than an opaque 4xx
 * mid-stream.
 */
declare class DeepSeekStrategy implements LlmStrategy {
    readonly providerName = "deepseek";
    readonly capabilities: readonly ["code", "reasoning", "cheap", "streaming"];
    readonly defaultModel: string;
    private platformClient;
    private readonly platformApiKey;
    private readonly baseURL;
    constructor(opts?: DeepSeekStrategyOptions);
    private getPlatformClient;
    generate(opts: LlmGenerateOptions): Promise<LlmResponse>;
    validateKey(apiKey: string, _model?: string): Promise<void>;
    hasPlatformKey(): boolean;
}

export { DeepSeekStrategy, type DeepSeekStrategyOptions };
