/**
 * AI Client Factory
 *
 * Auto-detects the best available AI provider from environment variables.
 * Supports explicit override via AI_PROVIDER env var.
 *
 * Detection priority (when AI_PROVIDER is not set):
 *   1. AWS Bedrock (AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY)
 *   2. Claude Direct (ANTHROPIC_API_KEY)
 *   3. OpenAI (OPENAI_API_KEY)
 *   4. Gemini (GEMINI_API_KEY)
 *   5. GitHub Models (GITHUB_TOKEN + AI_PROVIDER=github-models)
 *
 * @module shared/services/ai/AiClientFactory
 */

import { createLogger } from '../../utils/logger';
import type { AiProvider, AiProviderName } from './types';
import { AiServiceUnavailableError } from './types';
import { ClaudeBedrockProvider } from './providers/ClaudeBedrockProvider';
import { ClaudeDirectProvider } from './providers/ClaudeDirectProvider';
import { OpenAiProvider } from './providers/OpenAiProvider';
import { GeminiProvider } from './providers/GeminiProvider';
import { GitHubModelsProvider } from './providers/GitHubModelsProvider';

const logger = createLogger('AiClientFactory');

// ─── Provider constructors in detection order ───

const PROVIDER_ORDER: { name: AiProviderName; create: () => AiProvider }[] = [
  { name: 'claude-bedrock', create: () => new ClaudeBedrockProvider() },
  { name: 'claude-direct', create: () => new ClaudeDirectProvider() },
  { name: 'openai', create: () => new OpenAiProvider() },
  { name: 'gemini', create: () => new GeminiProvider() },
  { name: 'github-models', create: () => new GitHubModelsProvider() },
];

export class AiClientFactory {
  /** Detect and create the best available provider */
  static create(): AiProvider {
    const override = process.env.AI_PROVIDER as AiProviderName | undefined;

    // If AI_PROVIDER is set, force that provider
    if (override) {
      const entry = PROVIDER_ORDER.find((p) => p.name === override);
      if (!entry) {
        throw new AiServiceUnavailableError(
          `Unknown AI_PROVIDER: "${override}". Valid values: ${PROVIDER_ORDER.map((p) => p.name).join(', ')}`
        );
      }
      const provider = entry.create();
      if (!provider.isAvailable()) {
        throw new AiServiceUnavailableError(
          `AI_PROVIDER="${override}" is set but required credentials are missing.`
        );
      }
      logger.info(`AI provider forced via AI_PROVIDER: ${override}`);
      return provider;
    }

    // Auto-detect: try each provider in priority order
    for (const entry of PROVIDER_ORDER) {
      const provider = entry.create();
      if (provider.isAvailable()) {
        logger.info(`AI provider auto-detected: ${entry.name}`);
        return provider;
      }
    }

    throw new AiServiceUnavailableError();
  }

  /** Create a specific provider by name (throws if credentials missing) */
  static createProvider(name: AiProviderName): AiProvider {
    const entry = PROVIDER_ORDER.find((p) => p.name === name);
    if (!entry) {
      throw new AiServiceUnavailableError(
        `Unknown provider: "${name}". Valid values: ${PROVIDER_ORDER.map((p) => p.name).join(', ')}`
      );
    }
    const provider = entry.create();
    if (!provider.isAvailable()) {
      throw new AiServiceUnavailableError(
        `Provider "${name}" credentials are not configured.`
      );
    }
    return provider;
  }

  /** List all providers that have valid credentials */
  static detectAvailable(): AiProviderName[] {
    return PROVIDER_ORDER
      .filter((entry) => entry.create().isAvailable())
      .map((entry) => entry.name);
  }
}

// ─── Singleton ──────────────────────────────────

let instance: AiProvider | null = null;

/** Get singleton AI client (created on first call via auto-detection) */
export function getAiClient(): AiProvider {
  if (!instance) {
    instance = AiClientFactory.create();
  }
  return instance;
}

/** Reset singleton (for testability) */
export function resetAiClient(): void {
  instance = null;
}
