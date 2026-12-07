# Phase 12 — Implementation Roadmap (Pending Approval)

Adjust milestones to **additive** changes only; preserve `src/index.ts` exports unless semver bump approved.

## M0 — Architecture decisions and contract baseline

| Item | Detail |
|------|--------|
| **Objective** | Lock ADRs: adapter-only vs public type extensions; Chat Completions vs Responses v1 |
| **Scope** | Docs + ADR files only |
| **Reuse** | Current `LlmStrategy` |
| **Extend** | None |
| **New** | ADR entries in `13_ARCHITECTURE_DECISIONS.md` |
| **Files** | `docs/audits/`, future `docs/adr/` if desired |
| **Dependencies** | Stakeholder sign-off |
| **Risks** | Scope creep on tools/structured output |
| **Acceptance** | Signed ADR list |
| **Tests** | N/A |
| **DoD** | No implementation PRs until approved |

## M1 — OpenRouter adapter integration

| Item | Detail |
|------|--------|
| **Objective** | `OpenRouterStrategy` subpath with parity to ChatGPT mapping |
| **Scope** | `generate`, `validateKey`, `hasPlatformKey`, streaming, abort, usage |
| **Reuse** | `usage-cache`, `validate-generate-options`, `resolveAbortUsage`, `ChatGptStrategy` structure |
| **Extend** | `tsup.config.ts` entry, `package.json` exports |
| **New** | `src/openrouter/index.ts` |
| **Files** | `src/openrouter/**`, `src/__tests__/openrouter.test.ts`, `package.json`, `tsup.config.ts`, `README.md` |
| **Dependencies** | optional peer `openai` (existing) |
| **Risks** | PDF vs image MIME differences vs ChatGPT adapter |
| **Acceptance** | Mocked tests; no live API in CI |
| **Tests** | Request mapping, response normalization, stream abort |
| **DoD** | Consumers register strategy; existing tests green |

## M2 — Model catalog and capability discovery

| Item | Detail |
|------|--------|
| **Objective** | Cached catalog client; capability filter |
| **Reuse** | `KNOWN_CAPABILITY_TAGS` |
| **New** | `src/openrouter/catalog.ts` (or colocated module) |
| **Risks** | Stale pricing; sentinel `-1` |
| **Acceptance** | FREE_ONLY selects only zero-price entries; unknown price rejected |
| **Tests** | Fixture JSON from Models API; cache TTL unit tests |

## M3 — Routing and cost policy enforcement

| Item | Detail |
|------|--------|
| **Objective** | Policy resolver wired into adapter |
| **Reuse** | `withBudget` hook for actual cost |
| **New** | Policy module |
| **Risks** | Misconfigured AUTO + FREE_ONLY |
| **Acceptance** | Invariant tests per `07_ROUTING_AND_COST_POLICIES.md` |
| **Tests** | Policy matrix unit tests |

## M4 — Fallback and error normalization

| Item | Detail |
|------|--------|
| **Objective** | OR HTTP → typed errors; coordinated retry |
| **Reuse** | `resilience-errors`, `withRetry` rules |
| **New** | Error mapper |
| **Risks** | Duplicate billing |
| **Acceptance** | No retry on streaming; documented timeout policy |
| **Tests** | Error fixture tests |

## M5 — Usage, cost tracking, observability

| Item | Detail |
|------|--------|
| **Objective** | Map `usage.cost`, optional extend `LlmCallEvent` |
| **Reuse** | `withInstrumentation` |
| **Extend** | Optional fields on event type (semver) |
| **Acceptance** | Missing `cost` → unknown, not 0 |
| **Tests** | Instrumentation with cost present/absent |

## M6 — Consumer compatibility verification

| Item | Detail |
|------|--------|
| **Objective** | Hybrid registry examples; export test |
| **Reuse** | `index-exports.test.ts` pattern |
| **Acceptance** | Zero changes required for existing importers |
| **Tests** | Contract + regression suite |

## M7 — Documentation and release readiness

| Item | Detail |
|------|--------|
| **Objective** | README, CHANGELOG, migration notes |
| **Acceptance** | Changeset; peer dep documented |
| **Optional** | Live integration job (manual / scheduled), not default CI |

## Blocking decisions (approval required)

1. Subpath name: `openrouter` vs `open-router`
2. Chat Completions only vs dual Responses support in v1
3. Public export of catalog types from main entry vs subpath only
4. Whether to extend `LlmGenerateOptions` for tools in same release
5. Semver: minor 0.15.0 vs pre-1.0 minor per README

See [13_ARCHITECTURE_DECISIONS.md](./13_ARCHITECTURE_DECISIONS.md).

## Phase 11 — Testing strategy

| Area | Approach |
|------|----------|
| Existing consumer compatibility | Run full `vitest run`; keep `index-exports.test.ts` as contract guard |
| Public contract tests | Snapshot/export tests; TypeScript compile consumer fixtures |
| Provider adapter contract | Table-driven tests: each adapter maps to `LlmResponse` shape |
| OpenRouter request mapping | Mock `openai` client; assert body includes model, stream, messages; OR headers when configured |
| Response normalization | Fixtures from [API Reference](https://openrouter.ai/docs/api/reference/overview) examples |
| Streaming normalization | Async iterable chunks → `onToken` + final response; abort mid-stream |
| Model catalog discovery | Mock `fetch` Models API JSON; sentinel `-1`, `0`, paid |
| Capability filtering | Given tags + catalog fixture → selected slug or error |
| FREE_ONLY enforcement | Assert HTTP client never called with paid slug |
| Explicit paid fallback | Flag false → no paid slug after free failure |
| Budget enforcement | `withBudget` + mocked `usage.cost` |
| Rate-limit handling | 429 fixture → typed error; bounded retry |
| Error normalization | OR error JSON → router error classes |
| Cancellation | `AbortSignal` during stream → `LlmAbortedError` |
| Timeout handling | Client timeout simulation; document uncertain billing |
| Fallback behavior | Mock sequential OR responses when `models[]` configured |
| Missing pricing metadata | Catalog entry unknown → exclude from FREE_ONLY |
| Catalog unavailability | Policy AUTO fails fast; EXPLICIT_MODEL may proceed |
| Duplicate retry prevention | Assert retry count + OR fallback count ceilings |
| Credential protection | Assert logs/events omit `apiKey` |

**Live integration:** separate npm script e.g. `test:integration:openrouter` gated on env `OPENROUTER_API_KEY`, **not** in CI default (aligns with `package.json` prepublish using unit tests only).

Follow existing patterns in `src/__tests__/chatgpt.test.ts`, `src/__tests__/task-router.test.ts`.