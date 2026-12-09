import { beforeEach, describe, expect, it, vi } from "vitest";

const mockChatCompletionsCreate = vi.fn();
const mockModelsList = vi.fn();
const openAiConstructors: Array<{
  apiKey: string;
  baseURL?: string;
  defaultHeaders?: Record<string, string>;
}> = [];

vi.mock("openai", () => {
  class OpenAI {
    public readonly chat: { completions: { create: typeof mockChatCompletionsCreate } };
    public readonly models: { list: typeof mockModelsList };
    constructor(
      public readonly opts: {
        apiKey: string;
        baseURL?: string;
        defaultHeaders?: Record<string, string>;
      },
    ) {
      openAiConstructors.push(opts);
      this.chat = { completions: { create: mockChatCompletionsCreate } };
      this.models = { list: mockModelsList };
    }
  }
  return { default: OpenAI };
});

import {
  InvalidGenerateOptionsError,
  InvalidThinkingConfigError,
  LlmAbortedError,
  LlmKeyValidationError,
  UnsupportedAttachmentError,
  UnsupportedThinkingModeError,
} from "../errors";
import { OpenRouterStrategy } from "../openrouter/index";

async function* asyncChunks(chunks: unknown[]) {
  for (const chunk of chunks) yield chunk;
}

describe("OpenRouterStrategy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    openAiConstructors.length = 0;
  });

  it("declares its capability tags (adapter transport hints, not per-model guarantees)", () => {
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    expect(strategy.providerName).toBe("openrouter");
    expect(strategy.defaultModel).toBe("openrouter/free");
    expect(strategy.capabilities).toEqual(["cheap", "streaming", "multilingual", "vision"]);
  });

  it("maps image attachments to image_url parts", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "seen" } }],
      model: "openai/gpt-4o-mini",
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
    const strategy = new OpenRouterStrategy({ apiKey: "k" });

    await strategy.generate({
      prompt: "describe",
      attachments: [{ data: Buffer.from("img"), mimetype: "image/jpeg" }],
    });

    const call = mockChatCompletionsCreate.mock.calls[0]![0];
    const content = call.messages[0].content;
    expect(content[0].type).toBe("image_url");
    expect(content[0].image_url.url).toBe(
      `data:image/jpeg;base64,${Buffer.from("img").toString("base64")}`,
    );
    expect(content[1].type).toBe("text");
    expect(content[1].text).toBe("describe");
    expect(call.models).toBeUndefined();
  });

  it("maps PDF attachments to file parts with data:application/pdf;base64 file_data", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "summarized" } }],
      model: "google/gemini-flash-1.5",
      usage: { prompt_tokens: 20, completion_tokens: 8 },
    });
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    const pdfBytes = Buffer.from("%PDF-1.4");

    await strategy.generate({
      prompt: "summarize",
      attachments: [{ data: pdfBytes, mimetype: "application/pdf" }],
    });

    const call = mockChatCompletionsCreate.mock.calls[0]![0];
    const content = call.messages[0].content;
    expect(content[0].type).toBe("file");
    expect(content[0].file.file_data).toBe(
      `data:application/pdf;base64,${pdfBytes.toString("base64")}`,
    );
    expect(content[1].text).toBe("summarize");
    expect(call.models).toBeUndefined();
  });

  it("defaults to openrouter/free when no model is passed", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "ok" } }],
      model: "meta-llama/llama-3.3-70b-instruct:free",
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    await strategy.generate({ prompt: "hi" });
    expect(mockChatCompletionsCreate.mock.calls[0]![0].model).toBe("openrouter/free");
  });

  it("passes explicit free model slugs through unchanged", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "ok" } }],
      model: "meta-llama/llama-3.3-70b-instruct:free",
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    await strategy.generate({
      prompt: "hi",
      model: "meta-llama/llama-3.3-70b-instruct:free",
    });
    expect(mockChatCompletionsCreate.mock.calls[0]![0].model).toBe(
      "meta-llama/llama-3.3-70b-instruct:free",
    );
    expect(mockChatCompletionsCreate.mock.calls[0]![0].models).toBeUndefined();
  });

  it("passes explicit paid model slugs through unchanged", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "ok" } }],
      model: "anthropic/claude-sonnet-4.5",
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    await strategy.generate({
      prompt: "hi",
      model: "anthropic/claude-sonnet-4.5",
    });
    expect(mockChatCompletionsCreate.mock.calls[0]![0].model).toBe("anthropic/claude-sonnet-4.5");
    expect(mockChatCompletionsCreate.mock.calls[0]![0].models).toBeUndefined();
  });

  it("throws UnsupportedAttachmentError on unsupported MIME types", async () => {
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    await expect(
      strategy.generate({
        prompt: "p",
        attachments: [{ data: Buffer.from("x"), mimetype: "text/plain" }],
      }),
    ).rejects.toBeInstanceOf(UnsupportedAttachmentError);
  });

  it("applies optional OpenRouter attribution headers on the OpenAI client", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "" } }],
      model: "m",
      usage: { prompt_tokens: 0, completion_tokens: 0 },
    });
    const strategy = new OpenRouterStrategy({
      apiKey: "k",
      httpReferer: "https://app.example",
      appTitle: "My App",
    });
    await strategy.generate({ prompt: "p" });
    expect(openAiConstructors[0]!.defaultHeaders).toEqual({
      "HTTP-Referer": "https://app.example",
      "X-OpenRouter-Title": "My App",
    });
    expect(openAiConstructors[0]!.baseURL).toBe("https://openrouter.ai/api/v1");
  });

  it("surfaces reasoning on blocking responses", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "answer", reasoning: "trace" } }],
      model: "deepseek/deepseek-r1",
      usage: { prompt_tokens: 2, completion_tokens: 3 },
    });
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    const result = await strategy.generate({ prompt: "p" });
    expect(result.thinking).toBe("trace");
  });

  it("falls back to legacy reasoning_content on blocking responses", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "answer", reasoning_content: "trace" } }],
      model: "deepseek/deepseek-r1",
      usage: { prompt_tokens: 2, completion_tokens: 3 },
    });
    const strategy = new OpenRouterStrategy({ apiKey: "k" });
    const result = await strategy.generate({ prompt: "p" });
    expect(result.text).toBe("answer");
    expect(result.thinking).toBe("trace");
  });

  it("validateKey calls models.list without spending tokens", async () => {
    mockModelsList.mockResolvedValueOnce({ data: [] });
    const strategy = new OpenRouterStrategy({});
    await strategy.validateKey("u-key");
    expect(mockModelsList).toHaveBeenCalledOnce();
  });

  it("validateKey wraps SDK rejections as LlmKeyValidationError", async () => {
    mockModelsList.mockRejectedValueOnce(new Error("unauthorized"));
    const strategy = new OpenRouterStrategy({});
    await expect(strategy.validateKey("bad")).rejects.toBeInstanceOf(LlmKeyValidationError);
  });

  it("throws if no apiKey is configured AND none is passed per-call", async () => {
    const strategy = new OpenRouterStrategy({});
    await expect(strategy.generate({ prompt: "x" })).rejects.toThrow(
      /platform API key is not configured/,
    );
  });

  it("hasPlatformKey reflects whether a constructor apiKey was given", () => {
    expect(new OpenRouterStrategy({ apiKey: "k" }).hasPlatformKey()).toBe(true);
    expect(new OpenRouterStrategy({}).hasPlatformKey()).toBe(false);
  });

  describe("streaming", () => {
    it("accumulates reasoning deltas", async () => {
      mockChatCompletionsCreate.mockResolvedValueOnce(
        asyncChunks([
          { choices: [{ delta: { reasoning: "r1" } }], model: "m" },
          { choices: [{ delta: { content: "A", reasoning: "r2" }, finish_reason: "stop" }], model: "m" },
        ]),
      );
      const strategy = new OpenRouterStrategy({ apiKey: "k" });
      const result = await strategy.generate({ prompt: "hi", onToken: () => {} });
      expect(result.thinking).toBe("r1r2");
    });

    it("forwards content deltas and accumulates legacy reasoning_content", async () => {
      mockChatCompletionsCreate.mockResolvedValueOnce(
        asyncChunks([
          { choices: [{ delta: { content: "A", reasoning_content: "r1" } }], model: "m" },
          {
            choices: [{ delta: { content: "B" }, finish_reason: "stop" }],
            model: "m",
            usage: { prompt_tokens: 1, completion_tokens: 2 },
          },
        ]),
      );
      const strategy = new OpenRouterStrategy({ apiKey: "k" });
      const deltas: string[] = [];
      const result = await strategy.generate({ prompt: "hi", onToken: (d) => deltas.push(d) });
      expect(deltas).toEqual(["A", "B"]);
      expect(result.text).toBe("AB");
      expect(result.thinking).toBe("r1");
      expect(mockChatCompletionsCreate.mock.calls[0]![0].models).toBeUndefined();
    });
  });

  describe("thinking", () => {
    it("maps effort onto reasoning.effort", async () => {
      mockChatCompletionsCreate.mockResolvedValueOnce({
        choices: [{ message: { content: "ok" } }],
        model: "m",
        usage: { prompt_tokens: 0, completion_tokens: 0 },
      });
      const strategy = new OpenRouterStrategy({ apiKey: "k" });
      await strategy.generate({ prompt: "hi", thinking: { type: "effort", level: "medium" } });
      expect(mockChatCompletionsCreate.mock.calls[0]![0].reasoning).toEqual({ effort: "medium" });
    });

    it("throws UnsupportedThinkingModeError for adaptive, no network call", async () => {
      const strategy = new OpenRouterStrategy({ apiKey: "k" });
      await expect(
        strategy.generate({ prompt: "hi", thinking: { type: "adaptive" } }),
      ).rejects.toBeInstanceOf(UnsupportedThinkingModeError);
      expect(mockChatCompletionsCreate).not.toHaveBeenCalled();
    });

    it("throws InvalidThinkingConfigError for unknown effort levels", async () => {
      const strategy = new OpenRouterStrategy({ apiKey: "k" });
      await expect(
        strategy.generate({
          prompt: "hi",
          thinking: { type: "effort", level: "xhigh" as "low" },
        }),
      ).rejects.toBeInstanceOf(InvalidThinkingConfigError);
    });
  });

  describe("messages (multi-turn)", () => {
    it("throws InvalidGenerateOptionsError when both prompt and messages are set", async () => {
      const strategy = new OpenRouterStrategy({ apiKey: "k" });
      await expect(
        strategy.generate({ prompt: "p", messages: [{ role: "user", content: "m" }] }),
      ).rejects.toBeInstanceOf(InvalidGenerateOptionsError);
    });
  });
});

describe("OpenRouterStrategy streaming abort", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    openAiConstructors.length = 0;
  });

  const chunk = (content: string) => ({ choices: [{ delta: { content } }] });

  async function* abortingChunks(
    chunks: unknown[],
    controller: AbortController,
    abortErr: unknown,
    mode: "silent" | "throw" = "silent",
  ) {
    for (const c of chunks) yield c;
    controller.abort();
    if (mode === "throw") throw abortErr;
  }

  async function runAborted(chunks: unknown[], mode: "silent" | "throw" = "silent") {
    const controller = new AbortController();
    const abortErr = new Error("Request was aborted.");
    mockChatCompletionsCreate.mockResolvedValueOnce(
      abortingChunks(chunks, controller, abortErr, mode),
    );
    const err = await new OpenRouterStrategy({ apiKey: "k" })
      .generate({
        prompt: "12345678",
        onToken: () => {},
        signal: controller.signal,
      })
      .catch((e: unknown) => e);
    return { err: err as LlmAbortedError, reason: controller.signal.reason };
  }

  it("wraps a silently-ended aborted stream as LlmAbortedError", async () => {
    const { err, reason } = await runAborted([chunk("Hel"), chunk("lo")]);
    expect(err).toBeInstanceOf(LlmAbortedError);
    expect(err.cause).toBe(reason);
    expect(err.partialText).toBe("Hello");
    expect(err.message).toBe("openrouter request aborted (5 chars received)");
  });

  it("leaves a non-streaming abort unchanged", async () => {
    const controller = new AbortController();
    const abortErr = new Error("Request was aborted.");
    mockChatCompletionsCreate.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(abortErr);
    });
    await expect(
      new OpenRouterStrategy({ apiKey: "k" }).generate({ prompt: "p", signal: controller.signal }),
    ).rejects.toBe(abortErr);
  });
});