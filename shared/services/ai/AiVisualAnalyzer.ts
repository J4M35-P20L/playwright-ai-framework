/**
 * AI Visual Analyzer
 *
 * Classifies visual diffs as regression, noise, or uncertain using AI vision.
 * Invoked only when pixel diff exceeds the threshold.
 * Falls back to text-only prompt if provider lacks completeWithImages().
 *
 * @module shared/services/ai/AiVisualAnalyzer
 */

import { getAiClient } from './AiClientFactory';
import { createLogger } from '../../utils/logger';
import type { AppName } from '../../types/config.types';
import type { VisualVerdict, VisualAnalysis } from './visual-config';

const logger = createLogger('AiVisualAnalyzer');

const SYSTEM_PROMPT = `You are a visual regression analyst for a test automation framework.
You compare UI screenshots to detect meaningful visual regressions vs harmless noise.

Classify the diff as one of:
- "regression": A real, meaningful UI change (layout shift, missing element, wrong color, broken component)
- "noise": Harmless rendering variation (anti-aliasing, sub-pixel font rendering, animation frame, dynamic content not covered by masks)
- "uncertain": Cannot determine confidently — flag for human review

Respond ONLY with JSON (no markdown, no explanation outside JSON):
{ "verdict": "regression|noise|uncertain", "confidence": 0.0-1.0, "reasoning": "...", "categories": ["..."] }`;

export class AiVisualAnalyzer {
  async classify(
    baseline: Buffer,
    actual: Buffer,
    diff: Buffer,
    context: { app: AppName; screenName: string; diffPercent: number }
  ): Promise<VisualAnalysis> {
    const client = getAiClient();

    if (!client.isAvailable()) {
      logger.warn('AI provider unavailable — defaulting to regression verdict');
      return {
        verdict: 'regression',
        confidence: 0,
        reasoning: 'AI provider unavailable — treating diff as potential regression.',
        categories: [],
      };
    }

    const userPrompt = this.buildUserPrompt(context);

    try {
      let rawResponse: string;

      if (typeof client.completeWithImages === 'function') {
        const images = [
          { base64: baseline.toString('base64'), mimeType: 'image/png' },
          { base64: actual.toString('base64'), mimeType: 'image/png' },
          { base64: diff.toString('base64'), mimeType: 'image/png' },
        ];
        rawResponse = await client.completeWithImages(SYSTEM_PROMPT, userPrompt, images);
      } else {
        logger.info('Provider lacks completeWithImages — using text-only fallback');
        const fallbackPrompt = `${userPrompt}\n\n` +
          `[Baseline image base64: ${baseline.toString('base64').slice(0, 200)}...]\n` +
          `[Actual image base64: ${actual.toString('base64').slice(0, 200)}...]\n` +
          `[Diff image base64: ${diff.toString('base64').slice(0, 200)}...]`;
        rawResponse = await client.complete(SYSTEM_PROMPT, fallbackPrompt);
      }

      return this.parseResponse(rawResponse);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error(`AI classification failed: ${msg}`);
      return {
        verdict: 'uncertain',
        confidence: 0,
        reasoning: `AI classification error: ${msg}`,
        categories: [],
      };
    }
  }

  private buildUserPrompt(context: { app: AppName; screenName: string; diffPercent: number }): string {
    return [
      `Analyze this visual diff:`,
      `- App: ${context.app}`,
      `- Screen: ${context.screenName}`,
      `- Diff percentage: ${context.diffPercent.toFixed(4)}%`,
      `- Images: baseline (1st), actual (2nd), diff (3rd)`,
    ].join('\n');
  }

  private parseResponse(raw: string): VisualAnalysis {
    let jsonStr = raw.trim();
    const fenceMatch = jsonStr.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (fenceMatch) {
      jsonStr = fenceMatch[1].trim();
    }
    try {
      const parsed = JSON.parse(jsonStr);
      return {
        verdict: this.validateVerdict(parsed.verdict),
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0,
        reasoning: typeof parsed.reasoning === 'string' ? parsed.reasoning : '',
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      };
    } catch {
      logger.warn(`Failed to parse AI response — returning uncertain verdict`);
      return {
        verdict: 'uncertain',
        confidence: 0,
        reasoning: `Failed to parse AI response: ${raw.slice(0, 200)}`,
        categories: [],
      };
    }
  }

  private validateVerdict(verdict: unknown): VisualVerdict {
    if (verdict === 'regression' || verdict === 'noise' || verdict === 'uncertain') {
      return verdict;
    }
    return 'uncertain';
  }
}
