---
"@idevconn/llm-router": minor
---

Add OpenRouter as an opt-in LLM provider strategy through the existing LlmStrategy and LlmRegistry contracts.

- Support automatic free model selection and explicit free or paid models.
- Support streaming, cancellation, BYOK, images, and PDF attachments.
- Add the @idevconn/llm-router/openrouter subpath export.
- Preserve existing public contracts, provider implementations, and default behaviors.