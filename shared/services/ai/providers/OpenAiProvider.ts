/**
 * OpenAI Provider
 *
 * Adapter for OpenAI GPT models. Uses dynamic import of the openai SDK.
 * Supports native JSON mode via response_format.
 *
 * @module shared/services/ai/providers/OpenAiProvider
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

const logger = createLogger('OpenAiProvider');

const DEFAULT_MODEL = 'gpt-4o';
const DEFAULT_MAX_TOKENS = 4096;
const DEFAULT_TEMPERATURE = 0.3;

export interface OpenAiProviderConfig {
  apiKey?: string;
  baseURL?: string;
  providerName?: AiProviderName;
  defaultModel?: string;
}

export class OpenAiProvider implements AiProvider {
  private readonly available: boolean;
  private readonly defaultModel: string;
  private readonly apiKey: string | undefined;
  private readonly baseURL: string | undefined;
  private readonly name: AiProviderName;

  constructor(config?: OpenAiProviderConfig) {
    this.apiKey = config?.apiKey || process.env.OPENAI_API_KEY;
    this.baseURL = config?.baseURL;
    this.name = config?.providerName || 'openai';
    this.available = !!this.apiKey;
    this.defaultModel = process.env.AI_MODEL || config?.defaultModel || DEFAULT_MODEL;

    if (this.available) {
      logger.info(`OpenAI provider ready (model: ${this.defaultModel})`);
    }
  }

  isAvailable(): boolean {
    return this.available;
  }

  getProviderName(): AiProviderName {
    return this.name;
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
        `${this.name} not configured. Set OPENAI_API_KEY.`
      );
    }

    const model = options?.model || this.defaultModel;
    const maxTokens = options?.maxTokens || DEFAULT_MAX_TOKENS;
    const temperature = options?.temperature ?? DEFAULT_TEMPERATURE;
    const startTime = Date.now();

    try {
      const { default: OpenAI } = await import('openai');

      const client = new OpenAI({
        apiKey: this.apiKey,
        ...(this.baseURL ? { baseURL: this.baseURL } : {}),
      });

      const response = await client.chat.completions.create({
        model,
        max_tokens: maxTokens,
        temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });

      const text = response.choices[0]?.message?.content || '';

      const durationMs = Date.now() - startTime;
      logger.info(`${this.name} request completed in ${durationMs}ms (${model})`);

      return text;
    } catch (error) {
      if (error instanceof AiServiceUnavailableError) throw error;

      const message = error instanceof Error ? error.message : String(error);
      const durationMs = Date.now() - startTime;
      logger.error(`${this.name} request failed after ${durationMs}ms: ${message}`);

      throw new AiRequestError(
        `${this.name} request failed: ${message}`,
        this.name,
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
    if (!this.available) {
      throw new AiServiceUnavailableError(
        `${this.name} not configured. Set OPENAI_API_KEY.`
      );
    }

    const model = options?.model || this.defaultModel;
    const maxTokens = options?.maxTokens || DEFAULT_MAX_TOKENS;
    const temperature = options?.temperature ?? DEFAULT_TEMPERATURE;
    const startTime = Date.now();

    const jsonSystemPrompt = `${systemPrompt}\n\nRespond with JSON matching this schema:\n${JSON.stringify(schema)}`;

    try {
      const { default: OpenAI } = await import('openai');

      const client = new OpenAI({
        apiKey: this.apiKey,
        ...(this.baseURL ? { baseURL: this.baseURL } : {}),
      });

      const response = await client.chat.completions.create({
        model,
        max_tokens: maxTokens,
        temperature,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: jsonSystemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });

      const raw = response.choices[0]?.message?.content || '';

      const durationMs = Date.now() - startTime;
      logger.info(`${this.name} JSON request completed in ${durationMs}ms (${model})`);

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new AiRequestError(
          `${this.name} returned invalid JSON: ${raw.slice(0, 200)}`,
          this.name
        );
      }

      validateJsonResponse(parsed, schema, this.name);
      return parsed as T;
    } catch (error) {
      if (error instanceof AiServiceUnavailableError || error instanceof AiRequestError) throw error;

      const message = error instanceof Error ? error.message : String(error);
      const durationMs = Date.now() - startTime;
      logger.error(`${this.name} JSON request failed after ${durationMs}ms: ${message}`);

      throw new AiRequestError(
        `${this.name} JSON request failed: ${message}`,
        this.name,
        (error as { status?: number }).status
      );
    }
  }
}
