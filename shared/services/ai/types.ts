/**
 * AI Provider Types & Interface
 *
 * Shared types for the multi-provider AI abstraction layer.
 * All provider adapters implement the AiProvider interface.
 *
 * @module shared/services/ai/types
 */

// ─── Provider Names ─────────────────────────────

export type AiProviderName =
  | 'claude-bedrock'
  | 'claude-direct'
  | 'openai'
  | 'gemini'
  | 'github-models';

// ─── Options ────────────────────────────────────

export interface AiCompletionOptions {
  /** Override the provider's default model */
  model?: string;
  /** Max tokens to generate (default: 4096) */
  maxTokens?: number;
  /** Temperature (default: 0.3) */
  temperature?: number;
}

// ─── JSON Schema ────────────────────────────────

export interface JsonSchema {
  type: string;
  properties: Record<string, unknown>;
  required?: string[];
}

// ─── Interface ──────────────────────────────────

export interface AiProvider {
  /** Check if this provider has valid credentials */
  isAvailable(): boolean;

  /** Provider identifier */
  getProviderName(): AiProviderName;

  /** Default model for this provider */
  getDefaultModel(): string;

  /** Text completion — system + user prompt → string response */
  complete(
    systemPrompt: string,
    userPrompt: string,
    options?: AiCompletionOptions
  ): Promise<string>;

  /**
   * Structured JSON completion — returns parsed object of type T.
   * Providers with native JSON mode (OpenAI, Gemini) use it directly.
   * Providers without (Claude) inject schema into prompt and parse response.
   * All providers validate response against schema before returning.
   */
  completeJson<T>(
    systemPrompt: string,
    userPrompt: string,
    schema: JsonSchema,
    options?: AiCompletionOptions
  ): Promise<T>;

  /**
   * Optional: multimodal completion with images.
   * Vision-capable providers (Claude 3+, GPT-4o, Gemini) implement this for native
   * multimodal calls. Falls back to text-only complete() if not implemented.
   */
  completeWithImages?(
    systemPrompt: string,
    userPrompt: string,
    images: Array<{ base64: string; mimeType: string }>,
    options?: AiCompletionOptions
  ): Promise<string>;
}

// ─── Errors ─────────────────────────────────────

export class AiServiceUnavailableError extends Error {
  constructor(
    message = 'AI provider not configured. Set AWS credentials, ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY.'
  ) {
    super(message);
    this.name = 'AiServiceUnavailableError';
  }
}

export class AiRequestError extends Error {
  public readonly statusCode?: number;
  public readonly provider: string;

  constructor(message: string, provider: string, statusCode?: number) {
    super(message);
    this.name = 'AiRequestError';
    this.provider = provider;
    this.statusCode = statusCode;
  }
}

// ─── JSON Validation Helper ─────────────────────

/**
 * Validates that a parsed object has all required fields from the schema.
 * Throws AiRequestError if validation fails.
 */
export function validateJsonResponse(
  data: unknown,
  schema: JsonSchema,
  provider: string
): void {
  if (typeof data !== 'object' || data === null) {
    throw new AiRequestError(
      `AI response is not a JSON object (got ${typeof data})`,
      provider
    );
  }
  if (schema.required) {
    const obj = data as Record<string, unknown>;
    const missing = schema.required.filter((key) => !(key in obj));
    if (missing.length > 0) {
      throw new AiRequestError(
        `AI response missing required fields: ${missing.join(', ')}`,
        provider
      );
    }
  }
}
