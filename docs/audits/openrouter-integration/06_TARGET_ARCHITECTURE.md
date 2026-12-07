# Target Architecture (Post-Integration — Design Only)

**Status:** Proposed; not implemented. Assumes approved Option A + C.

## Target architecture diagram

```mermaid
flowchart TB
  subgraph consumer [Consumer application]
    App[App layer]
    Policies[Routing and cost policy config]
  end

  subgraph core [llm-router core unchanged]
    Registry[LlmRegistry]
    TR[TaskRouter]
    Orch[Orchestrator]
    Decor[Decorators]
    Types[LlmStrategy contracts]
  end

  subgraph policy [New - proposed module]
    PolEngine[Policy resolver]
    CatCache[Model catalog cache]
    CapFilter[Capability filter]
  end

  subgraph adapters [Adapters]
    OR[OpenRouterStrategy]
    Direct[Claude Gemini ChatGPT ...]
  end

  subgraph external [External]
    ORAPI[OpenRouter API]
    Upstream[Upstream model providers]
  end

  App --> Registry
  App --> Policies
  Policies --> PolEngine
  PolEngine --> CatCache
  PolEngine --> CapFilter
  Registry --> OR
  Registry --> Direct
  OR --> ORAPI
  ORAPI --> Upstream
  Direct --> Upstream
  TR --> Registry
  Orch --> TR
  Decor --> Types
```

## Consumer request lifecycle

```mermaid
sequenceDiagram
  participant App
  participant Registry
  participant Policy as Policy resolver
  participant Adapter as OpenRouterStrategy
  participant OR as OpenRouter API

  App->>Registry: get(openrouter) or getPlatform()
  App->>Adapter: generate(LlmGenerateOptions)
  Adapter->>Policy: resolveModelAndConstraints(opts)
  Policy-->>Adapter: externalModelId, provider prefs, deny paid
  Adapter->>OR: POST chat/completions
  OR-->>Adapter: LlmResponse-shaped payload
  Adapter-->>App: LlmResponse normalized
```

## Model selection lifecycle

```mermaid
flowchart TD
  Start[generate called] --> CapReq{Required capabilities?}
  CapReq -->|from orchestrator tags| Filter[Filter catalog models]
  CapReq -->|none| Policy{Routing policy}
  Filter --> Policy
  Policy -->|FREE_ONLY| FreeList[Catalog: price 0 and :free only]
  Policy -->|EXPLICIT_MODEL| UseModel[opts.model]
  Policy -->|COST_OPTIMIZED| Cheap[sort pricing-low-to-high min_price]
  Policy -->|AUTO| AutoSlug[openrouter/auto - if allowed]
  FreeList --> Validate{Capabilities OK?}
  Cheap --> Validate
  UseModel --> Validate
  AutoSlug --> Validate
  Validate -->|no match| Err[Terminal error - no silent paid]
  Validate -->|ok| Request[Build OR request]
```

## Free-to-paid fallback lifecycle

```mermaid
stateDiagram-v2
  [*] --> FreeAttempt: FREE_FIRST or FREE_ONLY
  FreeAttempt --> Success: 2xx response
  FreeAttempt --> RateLimited: 429
  FreeAttempt --> Unavailable: 5xx / model error
  RateLimited --> FreeExhausted: quota exhausted
  Unavailable --> NextFree: another free slug if configured
  NextFree --> FreeAttempt
  FreeExhausted --> CheckAuth{paidFallbackAuthorized?}
  CheckAuth --> no: TerminalFreeOnly
  CheckAuth --> yes: PaidAttempt
  PaidAttempt --> Success
  PaidAttempt --> Fail: propagate error
  Success --> [*]
  TerminalFreeOnly --> [*]
  Fail --> [*]
```

**Invariant:** FREE_ONLY never transitions to `PaidAttempt`.

## Streaming lifecycle

```mermaid
sequenceDiagram
  participant App
  participant Adapter
  participant OR
  App->>Adapter: generate with onToken + signal
  Adapter->>OR: stream true
  loop SSE chunks
    OR-->>Adapter: delta content
    Adapter->>App: onToken delta
  end
  alt abort mid-stream
    App->>Adapter: signal.abort
    Adapter-->>App: LlmAbortedError partialText usage
  else complete
    Adapter-->>App: LlmResponse full text
  end
```

Matches existing adapter behavior (`src/errors.ts:173-232`, `README.md:166-234`).

## Ownership boundaries

```mermaid
flowchart LR
  subgraph L1 [Consumer]
    C1[Request validation UX]
    C2[Policy authorization paid fallback]
    C3[Credential storage]
  end
  subgraph L2 [Public contracts]
    P1[LlmGenerateOptions LlmResponse]
  end
  subgraph L3 [Router core]
    R1[Registry TaskRouter Orchestrator]
    R2[Decorators budget retry]
  end
  subgraph L4 [Policy layer proposed]
    PL1[FREE_ONLY capability cost]
  end
  subgraph L5 [OpenRouter adapter]
    A1[HTTP mapping normalization]
  end
  subgraph L6 [OpenRouter]
    O1[Catalog provider model fallbacks]
  end
  subgraph L7 [Upstream]
    U1[Inference]
  end
  C1 --> P1
  C2 --> PL1
  C3 --> A1
  P1 --> R1
  R1 --> PL1
  PL1 --> A1
  A1 --> O1
  O1 --> U1
```

## Phase 4 — Responsibility ownership matrix

| Concern | Consumer | Public contracts | Router core | Policy layer (proposed) | OpenRouter adapter | OpenRouter | Upstream provider |
|---------|:--------:|:----------------:|:-----------:|:-----------------------:|:------------------:|:----------:|:-----------------:|
| Request validation (UX) | **O** | Defines shape | | | Enforces shape | | |
| Provider selection (strategy) | Config | | **O** (`LlmRegistry`, `TaskRouter`) | Advises | | | |
| Model selection | Hints (`model`) | `model` field | Orchestrator tags | **O** | Executes | Delegates if auto | |
| Capability matching | Requirements | Tags | TaskRouter rules | **O** (catalog) | Pre-flight | Catalog metadata | Model truth |
| FREE vs paid policy | Authorize paid fallback | | | **O** | Enforces | Partial (`max_price`) | |
| Budget enforcement | Limits | | `withBudget` | Coordinates | Passes usage | `usage.cost` | |
| Provider fallback | | | Retry decor. | Config | Maps `provider.*` | **O** | |
| Model fallback | | | | **O** | `models[]` | **O** | |
| Retry behavior | | | `withRetry` | Limits | Client timeout | Internal retry | |
| Request normalization | | **O** types | | | **O** mapping | Schema normalize | |
| Response normalization | | **O** `LlmResponse` | | | **O** | Partial | Raw inference |
| Usage / cost reporting | Consume | `LlmUsage` | Instrumentation | | Map `cost` | **O** when present | |
| Credential management | **O** storage | `apiKey` field | Registry audit | | **O** transport | Validates key | |
| Error classification | HTTP map | Error classes | Decorators | | **O** at boundary | HTTP codes | Provider errors |

**O** = primary owner. Avoid nested retries: prefer **either** elevated `withRetry` **or** OR `allow_fallbacks`, not both unbounded ([09_FALLBACK_AND_ERROR_HANDLING.md](./09_FALLBACK_AND_ERROR_HANDLING.md)).

See [07_ROUTING_AND_COST_POLICIES.md](./07_ROUTING_AND_COST_POLICIES.md) for policy detail.