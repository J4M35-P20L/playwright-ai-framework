/**
 * Gemini Provider
 *
 * Adapter for Google Gemini models. Uses dynamic import of @google/generative-ai SDK.
 * Supports native structured output via responseMimeType.
 *
 * @module shared/services/ai/providers/GeminiProvider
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

const logger = createLogger('GeminiProvider');

const DEFAULT_MODEL = 'gemini-2.5-pro';
const DEFAULT_MAX_TOKENS = 4096;
const DEFAULT_TEMPERATURE = 0.3;

export class GeminiProvider implements AiProvider {
  private readonly available: boolean;
  private readonly defaultModel: string;

  constructor() {
    this.available = !!process.env.GEMINI_API_KEY;
    this.defaultModel = process.env.AI_MODEL || DEFAULT_MODEL;

    if (this.available) {
      logger.info(`Gemini provider ready (model: ${this.defaultModel})`);
    }
  }

  isAvailable(): boolean {
    return this.available;
  }

  getProviderName(): AiProviderName {
    return 'gemini';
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
        'Gemini not configured. Set GEMINI_API_KEY.'
      );
    }

    const model = options?.model || this.defaultModel;
    const maxTokens = options?.maxTokens || DEFAULT_MAX_TOKENS;
    const temperature = options?.temperature ?? DEFAULT_TEMPERATURE;
    const startTime = Date.now();

    try {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');

      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
      const genModel = genAI.getGenerativeModel({
        model,
        systemInstruction: systemPrompt,
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature,
        },
      });

      const result = await genModel.generateContent(userPrompt);
      const text = result.response.text();

      const durationMs = Date.now() - startTime;
      logger.info(`Gemini request completed in ${durationMs}ms (${model})`);

      return text;
    } catch (error) {
      if (error instanceof AiServiceUnavailableError) throw error;

      const message = error instanceof Error ? error.message : String(error);
      const durationMs = Date.now() - startTime;
      logger.error(`Gemini request failed after ${durationMs}ms: ${message}`);

      throw new AiRequestError(
        `Gemini request failed: ${message}`,
        'gemini',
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
        'Gemini not configured. Set GEMINI_API_KEY.'
      );
    }

    const model = options?.model || this.defaultModel;
    const maxTokens = options?.maxTokens || DEFAULT_MAX_TOKENS;
    const temperature = options?.temperature ?? DEFAULT_TEMPERATURE;
    const startTime = Date.now();

    const jsonSystemPrompt = `${systemPrompt}\n\nRespond with JSON matching this schema:\n${JSON.stringify(schema)}`;

    try {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');

      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
      const genModel = genAI.getGenerativeModel({
        model,
        systemInstruction: jsonSystemPrompt,
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature,
          responseMimeType: 'application/json',
        },
      });

      const result = await genModel.generateContent(userPrompt);
      const raw = result.response.text();

      const durationMs = Date.now() - startTime;
      logger.info(`Gemini JSON request completed in ${durationMs}ms (${model})`);

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new AiRequestError(
          `Gemini returned invalid JSON: ${raw.slice(0, 200)}`,
          'gemini'
        );
      }

      validateJsonResponse(parsed, schema, 'gemini');
      return parsed as T;
    } catch (error) {
      if (error instanceof AiServiceUnavailableError || error instanceof AiRequestError) throw error;

      const message = error instanceof Error ? error.message : String(error);
      const durationMs = Date.now() - startTime;
      logger.error(`Gemini JSON request failed after ${durationMs}ms: ${message}`);

      throw new AiRequestError(
        `Gemini JSON request failed: ${message}`,
        'gemini',
        (error as { status?: number }).status
      );
    }
  }
}
