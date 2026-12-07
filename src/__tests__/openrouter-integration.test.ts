import { describe, expect, it, vi } from "vitest";
import { compose, withInstrumentation, type LlmCallEvent } from "../instrumentation";
import { LlmRegistry } from "../registry";
import { TaskRouter } from "../task-router";
import type { LlmStrategy } from "../types";
import { OpenRouterStrategy } from "../openrouter/index";

const mockChatCompletionsCreate = vi.fn();
const mockModelsList = vi.fn();

vi.mock("openai", () => {
  class OpenAI {
    public readonly chat: { completions: { create: typeof mockChatCompletionsCreate } };
    public readonly models: { list: typeof mockModelsList };
    constructor(public readonly opts: { apiKey: string; baseURL?: string }) {
      this.chat = { completions: { create: mockChatCompletionsCreate } };
      this.models = { list: mockModelsList };
    }
  }
  return { default: OpenAI };
});

function makePeer(name: string, capabilities: readonly string[]): LlmStrategy {
  return {
    providerName: name,
    defaultModel: `${name}-default`,
    capabilities,
    hasPlatformKey: () => true,
    generate: vi.fn(),
    validateKey: vi.fn(),
  };
}

describe("OpenRouter integration", () => {
  it("registers on LlmRegistry and resolves by providerName", () => {
    const openrouter = new OpenRouterStrategy({ apiKey: "platform" });
    const registry = new LlmRegistry({
      strategies: [openrouter, makePeer("claude", ["code"])],
      platform: "openrouter",
    });

    expect(registry.get("openrouter")).toBe(openrouter);
    expect(registry.getPlatformProviderName()).toBe("openrouter");
    expect(registry.listProviderNames()).toEqual(expect.arrayContaining(["openrouter", "claude"]));
  });

  it("composes withInstrumentation over OpenRouterStrategy", async () => {
    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [{ message: { content: "ok" } }],
      model: "meta-llama/llama-3.3-70b-instruct:free",
      usage: { prompt_tokens: 4, completion_tokens: 2 },
    });

    const events: LlmCallEvent[] = [];
    const base = new OpenRouterStrategy({ apiKey: "k", defaultModel: "openrouter/free" });
    const wrapped = compose(base, (s) => withInstrumentation(s, { onCall: (e) => events.push(e) }));

    const res = await wrapped.generate({ prompt: "hello" });
    expect(res.text).toBe("ok");
    expect(events).toHaveLength(1);
    expect(events[0]!.provider).toBe("openrouter");
    expect(events[0]!.model).toBe("meta-llama/llama-3.3-70b-instruct:free");
  });

  it("participates in TaskRouter cheap-tag rule matching", async () => {
    const openrouter = new OpenRouterStrategy({ apiKey: "k" });
    const premium = makePeer("claude", ["reasoning"]);
    const registry = new LlmRegistry({
      strategies: [openrouter, premium],
      platform: "claude",
    });
    const router = new TaskRouter({ registry });

    const decisions = await router.route([
      { id: "t1", description: "quick summary", requiredCapabilities: ["cheap"] },
    ]);

    expect(decisions).toEqual([
      {
        subtaskId: "t1",
        provider: "openrouter",
        method: "rule",
        rationale: expect.stringContaining("cheap"),
      },
    ]);
  });
});