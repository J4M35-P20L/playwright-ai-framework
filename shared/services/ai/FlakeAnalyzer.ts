/**
 * Flake Analyzer
 *
 * AI-powered root cause classification and fix suggestions for flaky tests.
 * Uses AI provider with heuristic fallback when AI is unavailable.
 *
 * @module shared/services/ai/FlakeAnalyzer
 */

import { createLogger } from '../../utils/logger';
import { getAiClient, AiServiceUnavailableError, AiRequestError } from './index';
import type { FlakinessScore } from './FlakinessDetector';
import type { ScenarioRunRecord } from './TestRunStore';

const logger = createLogger('FlakeAnalyzer');

// ─── Types ──────────────────────────────────────────────

export type FlakeCategory =
  | 'timing'
  | 'test-data'
  | 'environment'
  | 'race-condition'
  | 'element-load'
  | 'infrastructure'
  | 'unknown';

export interface FlakeAnalysis {
  scenarioId: string;
  scenarioName: string;
  app: string;
  flakinessScore: number;
  failRate: number;
  rootCause: string;
  category: FlakeCategory;
  suggestedFix: string;
  fixConfidence: 'high' | 'medium' | 'low';
  relatedScenarios: string[];
}

export interface FlakeAnalysisResult {
  analyzed: FlakeAnalysis[];
  crossAppInsights: string;
  summary: string;
  provider: string;
  usedAi: boolean;
}

// ─── Constants ──────────────────────────────────────────

const MAX_SCENARIOS_PER_AI_CALL = 15;
const MAX_ERROR_SAMPLES = 5;

const SYSTEM_PROMPT = `You are a test flakiness analyst for a Playwright/Cucumber automation framework supporting web and desktop applications.

Analyze the following flaky test scenarios. For each:
1. Classify the root cause category: timing, test-data, environment, race-condition, element-load, infrastructure, or unknown
2. Explain WHY this test is flaky based on the error patterns
3. Suggest a concrete, actionable fix (not generic advice)
4. Rate your confidence in the fix: high/medium/low
5. Note if multiple scenarios share the same underlying cause

Output ONLY a JSON object (no markdown, no code fences) with:
- analyzed: array of { scenarioId, scenarioName, app, rootCause, category, suggestedFix, fixConfidence, relatedScenarios }
- crossAppInsights: string (patterns observed across apps, or "none")
- summary: string (1-2 sentences)`;

const HEURISTIC_CATEGORY_MAP: Array<{ keywords: string[]; category: FlakeCategory }> = [
  { keywords: ['TimeoutError', 'timeout', 'Timeout'], category: 'timing' },
  { keywords: ['AssertionError', 'AssertError', 'expect', 'toBe', 'toEqual'], category: 'test-data' },
  { keywords: ['ElementNotFound', 'NoSuchElement', 'not found', 'not visible'], category: 'element-load' },
  { keywords: ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'fetch failed'], category: 'environment' },
  { keywords: ['StaleElementReference', 'stale element'], category: 'race-condition' },
  { keywords: ['SessionNotCreated', 'NoSuchWindow', 'NoSuchDriver', 'session not created', 'WebDriverError'], category: 'infrastructure' },
];

const HEURISTIC_FIX_MAP: Record<FlakeCategory, string> = {
  'timing': 'Review wait conditions and consider explicit waits before the failing interaction.',
  'test-data': 'Check for shared or stale test data. Consider using unique data per test run.',
  'environment': 'Investigate network/server stability. Add retry logic or health checks before test execution.',
  'race-condition': 'Add synchronization points. Wait for element state to stabilize before interacting.',
  'element-load': 'Verify element exists and is visible before interaction. Check for dynamic rendering.',
  'infrastructure': 'Check driver/session stability. Ensure clean session state between tests.',
  'unknown': 'Manual investigation needed. Review error patterns and recent code changes.',
};

// ─── Implementation ─────────────────────────────────────

export class FlakeAnalyzer {
  /** Full analysis pipeline: AI with heuristic fallback */
  async analyze(
    scores: FlakinessScore[],
    records: Map<string, ScenarioRunRecord[]>
  ): Promise<FlakeAnalysisResult> {
    if (scores.length === 0) {
      return {
        analyzed: [],
        crossAppInsights: 'none',
        summary: 'No flaky scenarios to analyze.',
        provider: 'n/a',
        usedAi: false,
      };
    }

    let client;
    try {
      client = getAiClient();
    } catch (error) {
      if (error instanceof AiServiceUnavailableError) {
        logger.info('AI provider not configured. Using heuristic fallback.');
        return this.analyzeHeuristic(scores, records);
      }
      throw error;
    }

    try {
      // Batch if needed
      const batches: FlakinessScore[][] = [];
      for (let i = 0; i < scores.length; i += MAX_SCENARIOS_PER_AI_CALL) {
        batches.push(scores.slice(i, i + MAX_SCENARIOS_PER_AI_CALL));
      }

      const allAnalyzed: FlakeAnalysis[] = [];
      let crossAppInsights = '';
      let summary = '';

      for (const batch of batches) {
        const userPrompt = this.buildPrompt(batch, records);
        const response = await client.complete(SYSTEM_PROMPT, userPrompt);
        const parsed = JSON.parse(response) as {
          analyzed: FlakeAnalysis[];
          crossAppInsights: string;
          summary: string;
        };
        allAnalyzed.push(...parsed.analyzed);
        crossAppInsights = parsed.crossAppInsights || crossAppInsights;
        summary = parsed.summary || summary;
      }

      return {
        analyzed: allAnalyzed,
        crossAppInsights,
        summary,
        provider: `${client.getProviderName()} (${client.getDefaultModel()})`,
        usedAi: true,
      };
    } catch (error) {
      if (error instanceof AiServiceUnavailableError || error instanceof AiRequestError) {
        logger.warn(`AI request failed, falling back to heuristic: ${error.message}`);
      } else {
        logger.warn(`Failed to parse AI response, falling back to heuristic: ${error instanceof Error ? error.message : error}`);
      }
      return this.analyzeHeuristic(scores, records);
    }
  }

  /** Heuristic fallback analysis (no AI) */
  analyzeHeuristic(
    scores: FlakinessScore[],
    records: Map<string, ScenarioRunRecord[]>
  ): FlakeAnalysisResult {
    // Build error type → scenario mapping for related scenarios
    const errorToScenarios = new Map<string, string[]>();
    for (const score of scores) {
      for (const err of score.distinctErrors) {
        if (!errorToScenarios.has(err)) errorToScenarios.set(err, []);
        errorToScenarios.get(err)!.push(score.scenarioName);
      }
    }

    const analyzed: FlakeAnalysis[] = scores.map((score) => {
      const category = this.categorizeByErrorType(score.distinctErrors);

      // Find related scenarios (same error type, different scenario)
      const related = new Set<string>();
      for (const err of score.distinctErrors) {
        for (const name of errorToScenarios.get(err) || []) {
          if (name !== score.scenarioName) related.add(name);
        }
      }

      return {
        scenarioId: score.scenarioId,
        scenarioName: score.scenarioName,
        app: score.app,
        flakinessScore: score.flakinessScore,
        failRate: score.failRate,
        rootCause: `${score.distinctErrors.join(', ') || 'Unknown error'} — ${category} issue. ${score.totalRuns} runs analyzed, ${score.failCount} failures.`,
        category,
        suggestedFix: HEURISTIC_FIX_MAP[category],
        fixConfidence: 'low' as const,
        relatedScenarios: [...related],
      };
    });

    const categoryCount = new Map<string, number>();
    for (const a of analyzed) {
      categoryCount.set(a.category, (categoryCount.get(a.category) || 0) + 1);
    }
    const topCategory = [...categoryCount.entries()].sort((a, b) => b[1] - a[1])[0];

    return {
      analyzed,
      crossAppInsights: 'Heuristic analysis — cross-app insights require AI.',
      summary: `${analyzed.length} flaky scenario(s) categorized by heuristic. Most common: ${topCategory?.[0] || 'unknown'} (${topCategory?.[1] || 0}).`,
      provider: 'heuristic (no AI)',
      usedAi: false,
    };
  }

  /** Build user prompt for AI analysis */
  buildPrompt(
    scores: FlakinessScore[],
    records: Map<string, ScenarioRunRecord[]>
  ): string {
    const lines: string[] = [
      `Flaky Test Analysis — ${scores.length} scenario(s)`,
      '',
    ];

    for (const score of scores) {
      lines.push(`--- ${score.scenarioName} ---`);
      lines.push(`  App: ${score.app} | Tags: ${score.tags.join(', ')}`);
      lines.push(`  Fail rate: ${Math.round(score.failRate * 100)}% (${score.failCount}/${score.totalRuns})`);
      lines.push(`  Pattern: ${score.pattern} | Trend: ${score.trend}`);
      lines.push(`  Error types: ${score.distinctErrors.join(', ') || 'none'}`);

      // Add sample error messages from records
      const scenarioRecords = records.get(score.scenarioId) || [];
      const failedRecords = scenarioRecords
        .filter((r) => r.status === 'failed' && r.errorMessage)
        .slice(-MAX_ERROR_SAMPLES);

      if (failedRecords.length > 0) {
        lines.push(`  Recent errors:`);
        for (const r of failedRecords) {
          lines.push(`    - ${r.errorMessage}`);
        }
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  /** Categorize error type to FlakeCategory via keyword matching */
  private categorizeByErrorType(errorTypes: string[]): FlakeCategory {
    for (const errorType of errorTypes) {
      for (const mapping of HEURISTIC_CATEGORY_MAP) {
        if (mapping.keywords.some((kw) => errorType.includes(kw))) {
          return mapping.category;
        }
      }
    }
    return 'unknown';
  }
}
