# Open Questions

Items requiring product/engineering decisions or live verification **outside** this audit (no billable calls were made).

## Product and policy

1. Should `FREE_FIRST` be exposed to end users in BYOK SaaS, or remain server-config only?
2. What default `routingPolicy` for platform `openrouter` in templates?
3. Is `openrouter/free` acceptable for production traffic given rate limits ([FAQ](https://openrouter.ai/docs/faq))?

## Technical — REQUIRES_VERIFICATION

4. Exact OpenRouter behavior when `provider.max_price` cannot be satisfied — error code and message shape in production.
5. Whether `usage.cost` is always present for paid completions on Chat Completions, or only sometimes.
6. Client `AbortSignal` propagation through OpenAI SDK to OR — partial charge semantics.
7. `openrouter/free` model pool and guardrail interaction with account privacy settings.
8. PDF attachment path through OpenRouter vs current `ChatGptStrategy` image-only guard — should OpenRouter adapter accept PDF MIME?
9. Reasoning: map OR `reasoning` / `reasoning_details` to `LlmResponse.thinking` consistently across models.
10. EU regional base URL requirements for target customers.

## API evolution

11. Timeline for consumers needing **tools** — extend `LlmGenerateOptions` or separate `LlmAgentGenerateOptions`?
12. Should catalog types be exported from main package for shared UI model pickers?
13. Embed OpenRouter embeddings as `EmbeddingStrategy` or separate package?

## Operations

14. Who owns pricing table sync — consumer app cron vs adapter background refresh?
15. Live integration test credentials storage in CI (likely manual workflow only).

## Compatibility

16. Consumers already using `ChatGptStrategy` + OpenRouter `baseURL` — migration messaging?
17. `calculateCost` provider key: use `openrouter` or map resolved upstream provider?

Record answers in ADR updates when resolved.