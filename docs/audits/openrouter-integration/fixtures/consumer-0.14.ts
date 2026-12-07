/**
 * Illustrative consumer on @idevconn/llm-router@0.14.x public contracts.
 * Typechecked by src/__tests__/consumer-compat.test.ts — not published.
 */
import {
  LlmRegistry,
  TaskRouter,
  compose,
  withInstrumentation,
  withRetry,
  type LlmGenerateOptions,
  type LlmResponse,
} from "../../../../src/index.js";
import { ClaudeStrategy } from "../../../../src/claude/index.js";
import { OpenRouterStrategy } from "../../../../src/openrouter/index.js";

type Providers = "claude" | "openrouter";

export function createRegistry(env: Record<string, string | undefined>) {
  const claude = new ClaudeStrategy({
    apiKey: env.CLAUDE_API_KEY,
    defaultModel: env.CLAUDE_MODEL,
  });
  const openrouter = new OpenRouterStrategy({
    apiKey: env.OPENROUTER_API_KEY,
    defaultModel: env.OPENROUTER_MODEL ?? "openrouter/free",
    httpReferer: env.OPENROUTER_HTTP_REFERER,
    appTitle: env.OPENROUTER_APP_TITLE,
  });

  return new LlmRegistry<Providers>({
    strategies: [claude, openrouter],
    platform: (env.ML_STRATEGY as Providers | undefined) ?? "claude",
    providerEnvKeys: {
      claude: "CLAUDE_API_KEY",
      openrouter: "OPENROUTER_API_KEY",
    },
    env,
  });
}

export function createResilientOpenRouter(platformKey: string) {
  const base = new OpenRouterStrategy({ apiKey: platformKey, defaultModel: "openrouter/free" });
  return compose(
    base,
    (s) => withRetry(s, { maxAttempts: 2, initialBackoffMs: 50, maxBackoffMs: 200, multiplier: 2 }),
    (s) => withInstrumentation(s, { onCall: () => {} }),
  );
}

export async function runCheapSubtask(
  registry: LlmRegistry<Providers>,
  description: string,
): Promise<{ response: LlmResponse; provider: string | undefined }> {
  const router = new TaskRouter({ registry });
  const [decision] = await router.route([
    { id: "sub", description, requiredCapabilities: ["cheap"] },
  ]);

  const opts: LlmGenerateOptions = { prompt: description };
  if (decision?.provider === "openrouter") {
    opts.model = "meta-llama/llama-3.3-70b-instruct:free";
  }

  const strategy = registry.get(decision?.provider ?? registry.getPlatformProviderName() ?? "claude");
  const response = await strategy.generate(opts);
  return { response, provider: decision?.provider };
}