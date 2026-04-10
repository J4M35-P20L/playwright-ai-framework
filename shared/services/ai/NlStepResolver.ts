/**
 * NL Step Resolver
 *
 * AI-powered natural language to Cucumber step chain resolution.
 * Sends the step catalog + NL text to Claude, returns ordered resolved steps
 * with confidence scores.
 *
 * @module shared/services/ai/NlStepResolver
 */

import { createLogger } from '../../utils/logger';
import { getAiClient } from './AiClientFactory';
import { AiServiceUnavailableError } from './types';
import type { StepCatalog } from './StepCatalogBuilder';
import type { AppName } from '../../types/config.types';

const logger = createLogger('NlStepResolver');

// ─── Types ──────────────────────────────────────────────

export interface NlResolveRequest {
  text: string;
  keyword: 'Given' | 'When' | 'Then';
  app: AppName;
}

export interface ResolvedStep {
  pattern: string;
  keyword: string;
  parameters: string[];
  confidence: number;
}

export interface NlResolveResult {
  steps: ResolvedStep[];
  originalText: string;
  app: string;
  provider: string;
  usedCache: boolean;
}

// ─── Constants ──────────────────────────────────────────

const DEFAULT_CONFIDENCE_THRESHOLD = 0.7;

const SYSTEM_PROMPT = `You are a step definition resolver for a Cucumber BDD automation framework.
You will be given:
1. A catalog of existing step definitions (with keyword, pattern, parameters, and description)
2. A natural language instruction
3. The keyword context (Given, When, or Then)

Your job:
- Map the natural language text to one or more existing step definitions from the catalog
- For each resolved step, provide the exact pattern, the keyword, concrete parameter values, and a confidence score (0.0-1.0)
- If the NL text describes a sequence of actions, decompose it into multiple steps in order
- ONLY use step patterns that exist in the catalog — never invent new patterns
- If no catalog step matches, return the closest match with a low confidence score

Respond with ONLY a JSON array of objects. No markdown, no explanation. Each object:
{ "pattern": "exact pattern from catalog", "keyword": "Given|When|Then", "parameters": ["value1", ...], "confidence": 0.95 }`;

// ─── Resolver ───────────────────────────────────────────

export class NlStepResolver {
  private readonly confidenceThreshold: number;

  constructor(options?: { confidenceThreshold?: number }) {
    this.confidenceThreshold = options?.confidenceThreshold
      ?? parseFloat(process.env.NL_CONFIDENCE_THRESHOLD || String(DEFAULT_CONFIDENCE_THRESHOLD));
  }

  async resolve(request: NlResolveRequest, catalog: StepCatalog): Promise<NlResolveResult> {
    const client = getAiClient();

    if (!client.isAvailable()) {
      throw new AiServiceUnavailableError(
        'NL Step Interpreter requires an AI provider. Set AWS credentials, OPENAI_API_KEY, etc.'
      );
    }

    const catalogSummary = catalog.steps.map(s =>
      `${s.keyword}('${s.pattern}') — ${s.description || '(no description)'}`
    ).join('\n');

    const userPrompt = `Step catalog for "${catalog.app}":\n${catalogSummary}\n\n` +
      `Keyword context: ${request.keyword}\n` +
      `Natural language instruction: "${request.text}"\n\n` +
      `Resolve this to existing step definition(s). Return a JSON array.`;

    logger.info(`Resolving NL: "${request.text}" [${request.keyword}] for ${request.app}`);

    const responseText = await client.complete(SYSTEM_PROMPT, userPrompt, {
      temperature: 0.1,
      maxTokens: 2048,
    });

    const steps = this.parseResponse(responseText, request.text);
    this.validateConfidence(steps, request.text);

    return {
      steps,
      originalText: request.text,
      app: request.app,
      provider: client.getProviderName(),
      usedCache: false,
    };
  }

  private parseResponse(responseText: string, nlText: string): ResolvedStep[] {
    let cleaned = responseText.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error(`NL resolution failed: invalid JSON response for "${nlText}". Raw: ${responseText.slice(0, 200)}`);
    }

    if (!Array.isArray(parsed)) {
      throw new Error(`NL resolution failed: expected JSON array for "${nlText}", got ${typeof parsed}`);
    }

    return parsed.map((item: any) => ({
      pattern: String(item.pattern || ''),
      keyword: String(item.keyword || 'When'),
      parameters: Array.isArray(item.parameters) ? item.parameters.map(String) : [],
      confidence: typeof item.confidence === 'number' ? item.confidence : 0,
    }));
  }

  private validateConfidence(steps: ResolvedStep[], nlText: string): void {
    const lowConfidence = steps.filter(s => s.confidence < this.confidenceThreshold);

    if (lowConfidence.length > 0) {
      const worst = steps.reduce((min, s) => s.confidence < min.confidence ? s : min, steps[0]);

      const sorted = [...steps].sort((a, b) => b.confidence - a.confidence).slice(0, 3);
      const suggestions = sorted
        .map((s, i) => `  ${i + 1}. ${s.keyword} ${s.pattern}  (confidence: ${s.confidence.toFixed(2)})`)
        .join('\n');

      throw new Error(
        `NL resolution failed for "${nlText}" (best confidence: ${worst.confidence.toFixed(2)}, threshold: ${this.confidenceThreshold})\n\n` +
        `Did you mean:\n${suggestions}`
      );
    }
  }
}
