import OpenAI from "openai";
import {
  InvalidThinkingConfigError,
  LlmAbortedError,
  LlmKeyValidationError,
  UnsupportedAttachmentError,
  UnsupportedThinkingModeError,
} from "../errors";
import { cacheUsageFields, openAiCacheFields, type OpenAiCompatibleUsage } from "../usage-cache";
import { resolveAbortUsage, type ReportedUsage } from "../usage-estimate";
import { assertApiKeyIfRequired, assertExactlyOnePromptSource } from "../validate-generate-options";
import type { LlmGenerateOptions, LlmMessage, LlmResponse, LlmStrategy } from "../types";

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const FALLBACK_DEFAULT_MODEL = "openrouter/free";

const SUPPORTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

const SUPPORTED_ATTACHMENT_TYPES = new Set([...SUPPORTED_IMAGE_TYPES, "application/pdf"]);

type OpenRouterReasoningEffort = "low" | "medium" | "high";
const SUPPORTED_EFFORT_LEVELS = new Set<string>(["low", "medium", "high"]);

interface OpenRouterDelta {
  content?: string | null;
  /** OpenRouter's plaintext reasoning field. */
  reasoning?: string | null;
  /** Legacy alias some upstream providers still emit. */
  reasoning_content?: string | null;
}

interface OpenRouterStreamChunk {
  choices?: Array<{ delta?: OpenRouterDelta; finish_reason?: string | null }>;
  model?: string;
  usage?: OpenAiCompatibleUsage;
}

interface OpenRouterCompletionMessage {
  content?: string | null;
  /** OpenRouter's plaintext reasoning field. */
  reasoning?: string | null;
  /** Legacy alias some upstream providers still emit. */
  reasoning_content?: string | null;
}

function reasoningText(part: OpenRouterDelta | OpenRouterCompletionMessage | undefined): string | undefined {
  return part?.reasoning || part?.reasoning_content || undefined;
}

function resolveReasoningEffort(
  thinking: LlmGenerateOptions["thinking"],
): OpenRouterReasoningEffort | undefined {
  if (!thinking) return undefined;
  if (thinking.type !== "effort") {
    throw new UnsupportedThinkingModeError("openrouter", thinking.type, ["effort"]);
  }
  if (!SUPPORTED_EFFORT_LEVELS.has(thinking.level)) {
    throw new InvalidThinkingConfigError(
      `unsupported effort level "${thinking.level}"; expected one of low, medium, high`,
    );
  }
  return thinking.level as OpenRouterReasoningEffort;
}

export interface OpenRouterStrategyOptions {
  apiKey?: string;
  defaultModel?: string;
  /** Override the OpenRouter API base URL. Default `https://openrouter.ai/api/v1`. */
  baseURL?: string;
  /** Optional OpenRouter attribution header (`HTTP-Referer`). */
  httpReferer?: string;
  /** Optional OpenRouter attribution header (`X-OpenRouter-Title`). */
  appTitle?: string;
}

function toBase64(data: string | Buffer): string {
  if (typeof data === "string") return data;
  return data.toString("base64");
}

function buildDefaultHeaders(opts: OpenRouterStrategyOptions): Record<string, string> | undefined {
  const headers: Record<string, string> = {};
  const referer = opts.httpReferer?.trim();
  const title = opts.appTitle?.trim();
  if (referer) headers["HTTP-Referer"] = referer;
  if (title) headers["X-OpenRouter-Title"] = title;
  return Object.keys(headers).length > 0 ? headers : undefined;
}

/**
 * OpenRouter adapter (OpenAI-compatible chat completions via the `openai` SDK).
 * Images map to `image_url` parts; PDFs map to `file` parts with a
 * `data:application/pdf;base64,...` payload per OpenRouter's chat API.
 *
 * {@link capabilities} are static adapter transport hints for `TaskRouter` rule
 * matching — they do **not** assert that every OpenRouter model slug supports
 * vision, streaming, or multilingual output. Pass an explicit `model` when you
 * need guarantees.
 */
export class OpenRouterStrategy implements LlmStrategy {
  readonly providerName = "openrouter";
  readonly capabilities = ["cheap", "streaming", "multilingual", "vision"] as const;
  readonly defaultModel: string;
  private platformClient: OpenAI | null = null;
  private readonly platformApiKey: string | undefined;
  private readonly baseURL: string;
  private readonly defaultHeaders: Record<string, string> | undefined;

  constructor(opts: OpenRouterStrategyOptions = {}) {
    this.platformApiKey = opts.apiKey?.trim() || undefined;
    this.defaultModel = opts.defaultModel?.trim() || FALLBACK_DEFAULT_MODEL;
    this.baseURL = opts.baseURL?.trim() || DEFAULT_BASE_URL;
    this.defaultHeaders = buildDefaultHeaders(opts);
  }

  private createClient(apiKey: string): OpenAI {
    return new OpenAI({
      apiKey,
      baseURL: this.baseURL,
      ...(this.defaultHeaders ? { defaultHeaders: this.defaultHeaders } : {}),
    });
  }

  private getPlatformClient(): OpenAI {
    if (!this.platformClient) {
      if (!this.platformApiKey) {
        throw new Error(
          "OpenRouter platform API key is not configured. Pass `apiKey` per call (BYOK) or supply one to the strategy constructor.",
        );
      }
      this.platformClient = this.createClient(this.platformApiKey);
    }
    return this.platformClient;
  }

  async generate(opts: LlmGenerateOptions): Promise<LlmResponse> {
    assertExactlyOnePromptSource(opts);
    assertApiKeyIfRequired(opts);

    for (const attachment of opts.attachments ?? []) {
      if (!SUPPORTED_ATTACHMENT_TYPES.has(attachment.mimetype)) {
        throw new UnsupportedAttachmentError(
          this.providerName,
          attachment.mimetype,
          "OpenRouter chat completions accept image/jpeg, image/png, image/gif, image/webp, and application/pdf attachments.",
        );
      }
    }

    const reasoningEffort = resolveReasoningEffort(opts.thinking);
    opts.signal?.throwIfAborted();

    const client = opts.apiKey ? this.createClient(opts.apiKey) : this.getPlatformClient();
    const modelName = opts.model?.trim() || this.defaultModel;

    type ChatContentPart =
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string; detail: "high" | "low" | "auto" } }
      | { type: "file"; file: { file_data: string } };

    const attachmentParts: ChatContentPart[] = (opts.attachments ?? []).map((attachment) => {
      const data = toBase64(attachment.data);
      const dataUrl = `data:${attachment.mimetype};base64,${data}`;
      if (attachment.mimetype === "application/pdf") {
        return { type: "file", file: { file_data: dataUrl } };
      }
      return {
        type: "image_url",
        image_url: { url: dataUrl, detail: "high" },
      };
    });

    type ChatMessage = { role: "system" | "user" | "assistant"; content: string | ChatContentPart[] };
    const turns: ChatMessage[] = [];

    if (opts.messages) {
      const history = opts.messages as LlmMessage[];
      history.forEach((message, index) => {
        const isLast = index === history.length - 1;
        if (isLast && attachmentParts.length > 0) {
          turns.push({
            role: message.role,
            content: [...attachmentParts, { type: "text", text: message.content }],
          });
        } else {
          turns.push({ role: message.role, content: message.content });
        }
      });
    } else {
      turns.push({
        role: "user",
        content: [...attachmentParts, { type: "text", text: opts.prompt! }],
      });
    }

    const messages = opts.systemPrompt
      ? [{ role: "system" as const, content: opts.systemPrompt }, ...turns]
      : turns;

    const requestOptions = opts.signal ? { signal: opts.signal } : undefined;

    if (opts.onToken) {
      let text = "";
      let reasoning = "";
      const reported: ReportedUsage = {};
      try {
        const stream = await client.chat.completions.create(
          {
            model: modelName,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            messages: messages as any,
            stream: true,
            stream_options: { include_usage: true },
            ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
            ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
          },
          requestOptions,
        );

        let model = modelName;
        let finishReason: string | undefined;
        let usage: OpenAiCompatibleUsage | undefined;

        for await (const chunk of stream as AsyncIterable<OpenRouterStreamChunk>) {
          if (chunk.model) model = chunk.model;
          const delta = chunk.choices?.[0]?.delta;
          if (typeof delta?.content === "string" && delta.content.length > 0) {
            text += delta.content;
            try {
              opts.onToken(delta.content);
            } catch (err) {
              console.warn("openrouter onToken callback threw; ignoring", err);
            }
          }
          reasoning += reasoningText(delta) ?? "";
          if (chunk.choices?.[0]?.finish_reason) finishReason = chunk.choices[0].finish_reason;
          if (chunk.usage) {
            usage = chunk.usage;
            reported.inputTokens = chunk.usage.prompt_tokens;
            reported.outputTokens = chunk.usage.completion_tokens;
            Object.assign(reported, openAiCacheFields(chunk.usage));
          }
        }

        if (opts.signal?.aborted && !finishReason) {
          throw opts.signal.reason ?? new DOMException("aborted", "AbortError");
        }

        return this.toResponse(
          text,
          model,
          usage,
          finishReason,
          reasoning || undefined,
        );
      } catch (err) {
        if (opts.signal?.aborted) {
          const partialThinking = reasoning || undefined;
          throw new LlmAbortedError({
            providerName: this.providerName,
            partialText: text,
            partialThinking,
            cause: err,
            ...resolveAbortUsage(reported, opts, text, partialThinking),
          });
        }
        throw err;
      }
    }

    const response = await client.chat.completions.create(
      {
        model: modelName,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        messages: messages as any,
        ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
        ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
      },
      requestOptions,
    );

    const message = response.choices[0]?.message as OpenRouterCompletionMessage | undefined;
    const raw = message?.content ?? "";
    const text = typeof raw === "string" ? raw : "";
    const thinking = reasoningText(message);

    return this.toResponse(
      text,
      response.model,
      response.usage,
      response.choices[0]?.finish_reason,
      thinking ?? undefined,
    );
  }

  private toResponse(
    text: string,
    model: string,
    usage: OpenAiCompatibleUsage | null | undefined,
    finishReason: string | undefined,
    thinking?: string,
  ): LlmResponse {
    return {
      text,
      model,
      usage: {
        inputTokens: usage?.prompt_tokens ?? 0,
        outputTokens: usage?.completion_tokens ?? 0,
        ...cacheUsageFields(openAiCacheFields(usage ?? undefined)),
      },
      truncated: finishReason === "length",
      ...(thinking !== undefined ? { thinking } : {}),
    };
  }

  /**
   * Cheapest auth-checked call against OpenRouter. `models.list` is free and
   * account-wide — no token spend. `model` is accepted to satisfy
   * `LlmStrategy.validateKey` but ignored.
   */
  async validateKey(apiKey: string, _model?: string): Promise<void> {
    const client = this.createClient(apiKey);
    try {
      await client.models.list();
    } catch (cause) {
      throw new LlmKeyValidationError(this.providerName, cause);
    }
  }

  hasPlatformKey(): boolean {
    return this.platformApiKey !== undefined;
  }
}