/**
 * Claude Bedrock Provider
 *
 * Adapter for Claude via AWS Bedrock. Uses dynamic import of
 * @anthropic-ai/bedrock-sdk so the SDK is only loaded when needed.
 *
 * @module shared/services/ai/providers/ClaudeBedrockProvider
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

const logger = createLogger('ClaudeBedrockProvider');

const DEFAULT_MODEL = 'anthropic.claude-sonnet-4-20250514-v1:0';
const DEFAULT_MAX_TOKENS = 4096;
const DEFAULT_TEMPERATURE = 0.3;

export class ClaudeBedrockProvider implements AiProvider {
  private readonly available: boolean;
  private readonly defaultModel: string;

  constructor() {
    // Support both explicit key pairs AND SSO/profile-based auth
    this.available = !!(
      (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY)
      || process.env.AWS_PROFILE
    );
    this.defaultModel = process.env.AI_MODEL || DEFAULT_MODEL;

    if (this.available) {
      logger.info(`Claude Bedrock provider ready (model: ${this.defaultModel})`);
    }
  }

  isAvailable(): boolean {
    return this.available;
  }

  getProviderName(): AiProviderName {
    return 'claude-bedrock';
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
        'Claude Bedrock not configured. Set AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY, or AWS_PROFILE for SSO.'
      );
    }

    const model = options?.model || this.defaultModel;
    const maxTokens = options?.maxTokens || DEFAULT_MAX_TOKENS;
    const temperature = options?.temperature ?? DEFAULT_TEMPERATURE;
    const startTime = Date.now();

    try {
      const { default: AnthropicBedrock } = await import('@anthropic-ai/bedrock-sdk');

      // Resolve credentials: explicit env vars first, then AWS credential chain (SSO/profile)
      let awsAccessKey = process.env.AWS_ACCESS_KEY_ID;
      let awsSecretKey = process.env.AWS_SECRET_ACCESS_KEY;
      let awsSessionToken = process.env.AWS_SESSION_TOKEN;

      if (!awsAccessKey || !awsSecretKey) {
        const { fromNodeProviderChain } = await import('@aws-sdk/credential-providers');
        const creds = await fromNodeProviderChain()();
        awsAccessKey = creds.accessKeyId;
        awsSecretKey = creds.secretAccessKey;
        awsSessionToken = creds.sessionToken;
      }

      const client = new AnthropicBedrock({
        awsAccessKey: awsAccessKey!,
        awsSecretKey: awsSecretKey!,
        awsSessionToken: awsSessionToken ?? null,
        awsRegion: process.env.AWS_REGION || 'us-east-2',
      });

      const response = await client.messages.create({
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      });

      const textBlock = response.content.find(
        (block: { type: string }) => block.type === 'text'
      );
      const text = (textBlock as { type: 'text'; text: string })?.text || '';

      const durationMs = Date.now() - startTime;
      logger.info(`Bedrock request completed in ${durationMs}ms (${model})`);

      return text;
    } catch (error) {
      if (error instanceof AiServiceUnavailableError) throw error;

      const message = error instanceof Error ? error.message : String(error);
      const durationMs = Date.now() - startTime;
      logger.error(`Bedrock request failed after ${durationMs}ms: ${message}`);

      throw new AiRequestError(
        `Claude Bedrock request failed: ${message}`,
        'claude-bedrock',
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

    // Strip markdown code fences if present
    const cleaned = raw.replace(/^```json?\s*/m, '').replace(/\s*```$/m, '').trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new AiRequestError(
        `Claude Bedrock returned invalid JSON: ${cleaned.slice(0, 200)}`,
        'claude-bedrock'
      );
    }

    validateJsonResponse(parsed, schema, 'claude-bedrock');
    return parsed as T;
  }
}
