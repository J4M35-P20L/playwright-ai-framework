/**
 * GitHub Models Provider
 *
 * Adapter for GitHub Models API (OpenAI-compatible). Requires explicit opt-in
 * via AI_PROVIDER=github-models because GITHUB_TOKEN is commonly set for other purposes.
 *
 * @module shared/services/ai/providers/GitHubModelsProvider
 */

import { OpenAiProvider } from './OpenAiProvider';

const GITHUB_MODELS_BASE_URL = 'https://models.github.ai/inference';
const DEFAULT_MODEL = 'openai/gpt-4o';

export class GitHubModelsProvider extends OpenAiProvider {
  constructor() {
    const isOptedIn = process.env.AI_PROVIDER === 'github-models';
    const token = process.env.GITHUB_TOKEN;

    super({
      apiKey: isOptedIn && token ? token : undefined,
      baseURL: GITHUB_MODELS_BASE_URL,
      providerName: 'github-models',
      defaultModel: DEFAULT_MODEL,
    });
  }
}
