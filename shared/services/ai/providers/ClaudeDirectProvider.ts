/**
 * Claude Direct Provider
 *
 * Adapter for Claude via the direct Anthropic API. Uses dynamic import of
 * @anthropic-ai/sdk so the SDK is only loaded when needed.
 *
 * @module shared/services/ai/providers/ClaudeDirectProvider
 */

import { createLogger } from '../../../utils/logger';
import type {
  AiProvider,
  AiProviderName,
  AiCompletionOptions,
  JsonSchema,
} from '../types';
import {
  AiServiceUnavailableError,
  AiRequestError,
  validateJsonResponse,
} from '../types';

const logger = createLogger('ClaudeDirectProvider');

const DEFAULT_MODEL = 'claude-sonnet-4-20250514';
const DEFAULT_MAX_TOKENS = 4096;
const DEFAULT_TEMPERATURE = 0.3;

export class ClaudeDirectProvider implements AiProvider {
  private readonly available: boolean;
  private readonly defaultModel: string;

  constructor() {
    this.available = !!process.env.ANTHROPIC_API_KEY;
    this.defaultModel = process.env.AI_MODEL || DEFAULT_MODEL;

    if (this.available) {
      logger.info(`Claude Direct provider ready (model: ${this.defaultModel})`);
    }
  }

  isAvailable(): boolean {
    return this.available;
  }

  getProviderName(): AiProviderName {
    return 'claude-direct';
  }

  getDefaultModel(): string {
    return this.defaultModel;
  }

  async complete(
    systemPrompt: string,
    userPrompt: string,
    options?: AiCompletionOptions
  ): Promise<string> {
    if (!this.available) {
      throw new AiServiceUnavailableError(
        'Claude Direct not configured. Set ANTHROPIC_API_KEY.'
      );
    }

    const model = options?.model || this.defaultModel;
    const maxTokens = options?.maxTokens || DEFAULT_MAX_TOKENS;
    const temperature = options?.temperature ?? DEFAULT_TEMPERATURE;
    const startTime = Date.now();

    try {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');

      const client = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });

      const response = await client.messages.create({
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      });

      const textBlock = response.content.find((block) => block.type === 'text');
      const text = textBlock?.type === 'text' ? textBlock.text : '';

      const durationMs = Date.now() - startTime;
      logger.info(`Direct request completed in ${durationMs}ms (${model})`);

      return text;
    } catch (error) {
      if (error instanceof AiServiceUnavailableError) throw error;

      const message = error instanceof Error ? error.message : String(error);
      const durationMs = Date.now() - startTime;
      logger.error(`Direct request failed after ${durationMs}ms: ${message}`);

      throw new AiRequestError(
        `Claude Direct request failed: ${message}`,
        'claude-direct',
        (error as { status?: number }).status
      );
    }
  }

  async completeJson<T>(
    systemPrompt: string,
    userPrompt: string,
    schema: JsonSchema,
    options?: AiCompletionOptions
  ): Promise<T> {
    const jsonSystemPrompt = `${systemPrompt}\n\nIMPORTANT: Respond with ONLY valid JSON matching this schema. No markdown fences, no explanation, just the JSON object.\nSchema: ${JSON.stringify(schema)}`;

    const raw = await this.complete(jsonSystemPrompt, userPrompt, options);

    const cleaned = raw.replace(/^```json?\s*/m, '').replace(/\s*```$/m, '').trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new AiRequestError(
        `Claude Direct returned invalid JSON: ${cleaned.slice(0, 200)}`,
        'claude-direct'
      );
    }

    validateJsonResponse(parsed, schema, 'claude-direct');
    return parsed as T;
  }
}
