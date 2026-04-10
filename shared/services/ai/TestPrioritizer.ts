/**
 * Smart Test Prioritizer
 *
 * Analyzes git diff to determine which tests are most relevant to run.
 * Pipeline: git diff → file classification → impact mapping → Claude ranking → console output
 *
 * @module shared/services/ai/TestPrioritizer
 */

import { execSync } from 'child_process';
import { createLogger } from '../../utils/logger';
import { getAiClient, AiServiceUnavailableError, AiRequestError } from './index';

const logger = createLogger('TestPrioritizer');

// ─── Types ──────────────────────────────────────────────

export type FileClassification =
  | 'page' | 'step' | 'feature' | 'config' | 'support'
  | 'core' | 'services' | 'utils' | 'constants' | 'dependencies'
  | 'unknown';

export interface ClassifiedFile {
  filePath: string;
  classification: FileClassification;
  app: string | null;
  impactsAllApps: boolean;
}

export interface ImpactSummary {
  affectedApps: string[];
  impactsAllApps: boolean;
  classifications: ClassifiedFile[];
  changedFileCount: number;
}

export interface PrioritizedTest {
  tags: string[];
  reason: string;
  priority: 'critical' | 'high' | 'medium';
}

export interface PrioritizationResult {
  summary: string;
  prioritizedTests: PrioritizedTest[];
  skipReason: string | null;
  suggestedCommand: string | null;
  provider: string;
  baseBranch: string;
  changedFiles: number;
  usedAi: boolean;
}

// ─── Classification Rules ───────────────────────────────

const APP_PATTERN = /^apps\/([^/]+)\//;

const CLASSIFICATION_RULES: { pattern: RegExp; classification: FileClassification; appSpecific: boolean }[] = [
  { pattern: /^apps\/[^/]+\/pages\//, classification: 'page', appSpecific: true },
  { pattern: /^apps\/[^/]+\/steps\//, classification: 'step', appSpecific: true },
  { pattern: /^apps\/[^/]+\/features\//, classification: 'feature', appSpecific: true },
  { pattern: /^apps\/[^/]+\/config\//, classification: 'config', appSpecific: true },
  { pattern: /^apps\/[^/]+\/support\//, classification: 'support', appSpecific: true },
  { pattern: /^apps\/[^/]+\/flows\//, classification: 'step', appSpecific: true },
  { pattern: /^shared\/core\//, classification: 'core', appSpecific: false },
  { pattern: /^shared\/services\//, classification: 'services', appSpecific: false },
  { pattern: /^shared\/utils\//, classification: 'utils', appSpecific: false },
  { pattern: /^shared\/constants\//, classification: 'constants', appSpecific: false },
  { pattern: /^shared\/infrastructure\//, classification: 'services', appSpecific: false },
  { pattern: /^shared\/types\//, classification: 'services', appSpecific: false },
  { pattern: /^package\.json$/, classification: 'dependencies', appSpecific: false },
];

// ─── System Prompt ──────────────────────────────────────

const PRIORITIZATION_SYSTEM_PROMPT = `You are a test prioritization engine for a Playwright/Cucumber automation framework.
Given the list of changed files and their impact mappings, rank which test scenarios should run first.

Consider:
- Direct impact: file changed = test directly affected (highest priority)
- Indirect impact: shared code changes affect multiple tests
- Risk: config changes = higher risk, infrastructure changes = broad impact

Output ONLY a JSON object (no markdown, no code fences) with:
- prioritizedTests: array of { tags: string[], reason: string, priority: "critical"|"high"|"medium" }
- skipReason: string | null (if no tests need to run, e.g. only docs changed)
- summary: string (1-2 sentence overview)

Tags should use existing Cucumber tags like @smoke, @regression, @critical, or app-specific tags (e.g. @<appname>).`;

// ─── Implementation ─────────────────────────────────────

export class TestPrioritizer {
  /** Classify a single file path */
  classifyFile(filePath: string): ClassifiedFile {
    // Normalize path separators
    const normalized = filePath.replace(/\\/g, '/');

    for (const rule of CLASSIFICATION_RULES) {
      if (rule.pattern.test(normalized)) {
        const appMatch = normalized.match(APP_PATTERN);
        return {
          filePath: normalized,
          classification: rule.classification,
          app: appMatch ? appMatch[1] : null,
          impactsAllApps: !rule.appSpecific,
        };
      }
    }

    return {
      filePath: normalized,
      classification: 'unknown',
      app: null,
      impactsAllApps: false,
    };
  }

  /** Build impact summary from a list of changed files */
  buildImpactSummary(files: string[]): ImpactSummary {
    const classifications = files.map((f) => this.classifyFile(f));
    const apps = new Set<string>();
    let impactsAllApps = false;

    for (const c of classifications) {
      if (c.app) apps.add(c.app);
      if (c.impactsAllApps) impactsAllApps = true;
    }

    return {
      affectedApps: Array.from(apps).sort(),
      impactsAllApps,
      classifications,
      changedFileCount: files.length,
    };
  }

  /** Get changed files from git diff */
  getChangedFiles(baseBranch: string = 'develop'): string[] {
    try {
      const output = execSync(`git diff ${baseBranch} --name-only`, {
        encoding: 'utf-8',
        cwd: process.cwd(),
      });
      return output.trim().split('\n').filter(Boolean);
    } catch (error) {
      logger.warn(`Failed to get git diff against ${baseBranch}: ${error instanceof Error ? error.message : error}`);
      return [];
    }
  }

  /** Build heuristic fallback (no AI) */
  buildHeuristicResult(summary: ImpactSummary, baseBranch: string): PrioritizationResult {
    const tests: PrioritizedTest[] = [];

    // If shared code changed, run all smoke tests
    if (summary.impactsAllApps) {
      tests.push({
        tags: ['@smoke'],
        reason: 'Shared infrastructure changed — run smoke tests for all apps',
        priority: 'high',
      });
    }

    // Add app-specific tests
    for (const app of summary.affectedApps) {
      const appClassifications = summary.classifications.filter((c) => c.app === app);
      const hasPageChange = appClassifications.some((c) => c.classification === 'page');
      const hasConfigChange = appClassifications.some((c) => c.classification === 'config' || c.classification === 'support');

      if (hasConfigChange) {
        tests.push({
          tags: [`@${app}`, '@smoke'],
          reason: `${app} config/support changed — run all ${app} smoke tests`,
          priority: 'critical',
        });
      } else if (hasPageChange) {
        tests.push({
          tags: [`@${app}`, '@regression'],
          reason: `${app} page objects changed — run ${app} regression tests`,
          priority: 'high',
        });
      } else {
        tests.push({
          tags: [`@${app}`],
          reason: `${app} files changed`,
          priority: 'medium',
        });
      }
    }

    const tagExpr = tests.map((t) => t.tags.join(' and ')).join(' or ');
    const suggestedCommand = tests.length > 0
      ? `npx cucumber-js --tags "${tagExpr}"`
      : null;

    return {
      summary: `Heuristic analysis: ${summary.changedFileCount} files changed across ${summary.affectedApps.length} app(s).`,
      prioritizedTests: tests,
      skipReason: tests.length === 0 ? 'No test-related files changed.' : null,
      suggestedCommand,
      provider: 'heuristic (no AI)',
      baseBranch,
      changedFiles: summary.changedFileCount,
      usedAi: false,
    };
  }

  /** Run full prioritization pipeline */
  async prioritize(baseBranch: string = 'develop'): Promise<PrioritizationResult> {
    // Step 1: Get changed files
    const changedFiles = this.getChangedFiles(baseBranch);
    if (changedFiles.length === 0) {
      return {
        summary: 'No changed files detected.',
        prioritizedTests: [],
        skipReason: `No files changed compared to ${baseBranch}.`,
        suggestedCommand: null,
        provider: 'n/a',
        baseBranch,
        changedFiles: 0,
        usedAi: false,
      };
    }

    // Step 2 & 3: Classify and build impact summary
    const summary = this.buildImpactSummary(changedFiles);

    // Step 4: Try AI ranking, fall back to heuristic
    let client;
    try {
      client = getAiClient();
    } catch (error) {
      if (error instanceof AiServiceUnavailableError) {
        logger.info('AI provider not configured. Using heuristic fallback.');
        return this.buildHeuristicResult(summary, baseBranch);
      }
      throw error;
    }

    try {
      const userPrompt = this.buildPrompt(summary);
      const response = await client.complete(PRIORITIZATION_SYSTEM_PROMPT, userPrompt);
      const parsed = JSON.parse(response) as {
        prioritizedTests: PrioritizedTest[];
        skipReason: string | null;
        summary: string;
      };

      const tagExpr = parsed.prioritizedTests
        .map((t) => `(${t.tags.join(' and ')})`)
        .join(' or ');
      const suggestedCommand = parsed.prioritizedTests.length > 0
        ? `npx cucumber-js --tags "${tagExpr}"`
        : null;

      return {
        summary: parsed.summary,
        prioritizedTests: parsed.prioritizedTests,
        skipReason: parsed.skipReason,
        suggestedCommand,
        provider: `${client.getProviderName()} (${client.getDefaultModel()})`,
        baseBranch,
        changedFiles: changedFiles.length,
        usedAi: true,
      };
    } catch (error) {
      if (error instanceof AiServiceUnavailableError || error instanceof AiRequestError) {
        logger.warn(`AI request failed, falling back to heuristic: ${error.message}`);
      } else {
        logger.warn(`Failed to parse AI response, falling back to heuristic: ${error instanceof Error ? error.message : error}`);
      }
      return this.buildHeuristicResult(summary, baseBranch);
    }
  }

  /** Build user prompt from impact summary */
  private buildPrompt(summary: ImpactSummary): string {
    const lines: string[] = [
      `Changed files (${summary.changedFileCount}):`,
      '',
    ];

    for (const c of summary.classifications) {
      lines.push(`  [${c.classification}] ${c.filePath}${c.app ? ` (app: ${c.app})` : ''}${c.impactsAllApps ? ' (impacts all apps)' : ''}`);
    }

    lines.push('');
    lines.push(`Affected apps: ${summary.affectedApps.join(', ') || 'none'}`);
    lines.push(`Impacts all apps: ${summary.impactsAllApps}`);
    lines.push('');
    lines.push(`Available apps: ${summary.affectedApps.join(', ') || 'unknown'}`);
    lines.push('Common tags: @smoke, @regression, @critical, @flaky');

    return lines.join('\n');
  }
}
