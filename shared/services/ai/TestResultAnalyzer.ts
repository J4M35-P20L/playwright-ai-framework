/**
 * Test Result Analyzer
 *
 * Parses Cucumber JSON reports and summarizes failures with AI-powered root cause analysis.
 * Pipeline: JSON parse -> failure extraction -> grouping -> Claude analysis -> console output
 *
 * @module shared/services/ai/TestResultAnalyzer
 */

import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from '../../utils/logger';
import { getAiClient, AiServiceUnavailableError, AiRequestError } from './index';

const logger = createLogger('TestResultAnalyzer');

// ─── Types ──────────────────────────────────────────────

export interface FailedScenario {
  scenarioName: string;
  tags: string[];
  featureFile: string;
  failedStep: string;
  errorMessage: string;
  stackTrace: string;
}

export interface ParsedReport {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  pending: number;
  failures: FailedScenario[];
}

export interface FailureGroup {
  pattern: string;
  scenarios: FailedScenario[];
}

export interface AnalyzedGroup {
  pattern: string;
  category: string;
  rootCause: string;
  severity: string;
  affectedScenarios: string[];
  suggestedFix: string;
}

export interface AnalysisResult {
  reportPath: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  groups: AnalyzedGroup[];
  overallAssessment: string;
  summary: string;
  provider: string;
  usedAi: boolean;
}

// ─── Constants ──────────────────────────────────────────

const MAX_STACK_TRACE_LINES = 20;
const MAX_FAILURE_GROUPS_FOR_AI = 10;

const ANALYSIS_SYSTEM_PROMPT = `You are a test failure analyst for a Playwright/Cucumber automation framework.
Analyze the following test failures grouped by error pattern. For each group:
1. Hypothesize the root cause (environment, test data, code bug, flaky timing, infrastructure)
2. Classify severity: blocker (core flow broken), major (significant feature), minor (edge case)
3. Suggest concrete fix actions
4. Note if failures appear related across groups

Output ONLY a JSON object (no markdown, no code fences) with:
- groups: array of { pattern: string, category: string, rootCause: string, severity: string, affectedScenarios: string[], suggestedFix: string }
- overallAssessment: string (systemic issue or isolated failures?)
- summary: string (1-2 sentence overview)`;

// ─── Implementation ─────────────────────────────────────

export class TestResultAnalyzer {
  /** Parse Cucumber JSON report data into structured results */
  parseReport(cucumberJson: CucumberFeature[]): ParsedReport {
    let total = 0;
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    let pending = 0;
    const failures: FailedScenario[] = [];

    for (const feature of cucumberJson) {
      for (const element of feature.elements || []) {
        if (element.type !== 'scenario') continue;
        total++;

        const steps = element.steps || [];
        const failedStep = steps.find((s) => s.result?.status === 'failed');
        const hasSkipped = steps.some((s) => s.result?.status === 'skipped');
        const hasPending = steps.some((s) => s.result?.status === 'pending');

        if (failedStep) {
          failed++;
          const errorMessage = failedStep.result?.error_message || 'Unknown error';
          const lines = errorMessage.split('\n');
          const firstLine = lines[0] || '';
          const stackTrace = lines.slice(1).join('\n');

          failures.push({
            scenarioName: element.name,
            tags: (element.tags || []).map((t) => t.name),
            featureFile: feature.uri || '',
            failedStep: failedStep.name,
            errorMessage: firstLine,
            stackTrace: this.truncateStackTrace(stackTrace),
          });
        } else if (hasSkipped && !failedStep) {
          skipped++;
        } else if (hasPending) {
          pending++;
        } else {
          passed++;
        }
      }
    }

    return { total, passed, failed, skipped, pending, failures };
  }

  /** Group failures by error type (first word/class of error message) */
  groupFailures(failures: FailedScenario[]): FailureGroup[] {
    const groupMap = new Map<string, FailedScenario[]>();

    for (const failure of failures) {
      // Extract error type from first word (e.g., "TimeoutError:", "AssertionError:")
      const errorType = failure.errorMessage.split(/[:\s]/)[0] || 'UnknownError';

      if (!groupMap.has(errorType)) {
        groupMap.set(errorType, []);
      }
      groupMap.get(errorType)!.push(failure);
    }

    return Array.from(groupMap.entries()).map(([pattern, scenarios]) => ({
      pattern,
      scenarios,
    }));
  }

  /** Truncate stack trace to MAX_STACK_TRACE_LINES */
  truncateStackTrace(trace: string): string {
    if (!trace) return '';
    const lines = trace.split('\n');
    if (lines.length <= MAX_STACK_TRACE_LINES) return trace;
    return [...lines.slice(0, MAX_STACK_TRACE_LINES), `    ... (${lines.length - MAX_STACK_TRACE_LINES} more lines truncated)`].join('\n');
  }

  /** Find the most recent Cucumber JSON report */
  findReport(options: { app?: string; file?: string }): string | null {
    if (options.file) {
      return fs.existsSync(options.file) ? options.file : null;
    }

    const reportsDir = path.resolve(process.cwd(), 'reports');
    if (!fs.existsSync(reportsDir)) return null;

    const dirs = fs.readdirSync(reportsDir).filter((d) => {
      const fullPath = path.join(reportsDir, d);
      if (!fs.statSync(fullPath).isDirectory()) return false;
      if (options.app) return d.startsWith(options.app);
      return true;
    });

    let newestFile: string | null = null;
    let newestTime = 0;

    for (const dir of dirs) {
      const reportPath = path.join(reportsDir, dir, 'cucumber-report.json');
      if (fs.existsSync(reportPath)) {
        const stat = fs.statSync(reportPath);
        if (stat.mtimeMs > newestTime) {
          newestTime = stat.mtimeMs;
          newestFile = reportPath;
        }
      }
    }

    return newestFile;
  }

  /** Run full analysis pipeline */
  async analyze(options: { app?: string; file?: string } = {}): Promise<AnalysisResult> {
    // Step 1: Find and read report
    const reportPath = this.findReport(options);
    if (!reportPath) {
      return {
        reportPath: options.file || options.app || 'auto-detect',
        total: 0, passed: 0, failed: 0, skipped: 0,
        groups: [],
        overallAssessment: 'No report found.',
        summary: `No Cucumber JSON report found. Run tests first, then try again.`,
        provider: 'n/a',
        usedAi: false,
      };
    }

    const rawJson = fs.readFileSync(reportPath, 'utf-8');
    const cucumberJson: CucumberFeature[] = JSON.parse(rawJson);
    const report = this.parseReport(cucumberJson);

    // No failures — short circuit
    if (report.failed === 0) {
      return {
        reportPath,
        total: report.total, passed: report.passed, failed: 0, skipped: report.skipped,
        groups: [],
        overallAssessment: 'All tests passed.',
        summary: `All ${report.total} scenarios passed.`,
        provider: 'n/a',
        usedAi: false,
      };
    }

    // Step 2: Group failures
    const failureGroups = this.groupFailures(report.failures);

    // Step 3: Try AI analysis, fall back to heuristic
    let client;
    try {
      client = getAiClient();
    } catch (error) {
      if (error instanceof AiServiceUnavailableError) {
        logger.info('AI provider not configured. Using heuristic fallback.');
        return this.buildHeuristicResult(reportPath, report, failureGroups);
      }
      throw error;
    }

    try {
      const userPrompt = this.buildPrompt(report, failureGroups);
      const response = await client.complete(ANALYSIS_SYSTEM_PROMPT, userPrompt);
      const parsed = JSON.parse(response) as {
        groups: AnalyzedGroup[];
        overallAssessment: string;
        summary: string;
      };

      return {
        reportPath,
        total: report.total,
        passed: report.passed,
        failed: report.failed,
        skipped: report.skipped,
        groups: parsed.groups,
        overallAssessment: parsed.overallAssessment,
        summary: parsed.summary,
        provider: `${client.getProviderName()} (${client.getDefaultModel()})`,
        usedAi: true,
      };
    } catch (error) {
      if (error instanceof AiServiceUnavailableError || error instanceof AiRequestError) {
        logger.warn(`AI request failed, falling back to heuristic: ${error.message}`);
      } else {
        logger.warn(`Failed to parse AI response, falling back to heuristic: ${error instanceof Error ? error.message : error}`);
      }
      return this.buildHeuristicResult(reportPath, report, failureGroups);
    }
  }

  /** Build heuristic result without AI */
  private buildHeuristicResult(reportPath: string, report: ParsedReport, failureGroups: FailureGroup[]): AnalysisResult {
    const groups: AnalyzedGroup[] = failureGroups.map((g) => ({
      pattern: g.pattern,
      category: 'unknown',
      rootCause: `${g.scenarios.length} scenario(s) failed with ${g.pattern}. Manual investigation needed.`,
      severity: g.scenarios.length > 2 ? 'major' : 'minor',
      affectedScenarios: g.scenarios.map((s) => s.scenarioName),
      suggestedFix: `Review error: ${g.scenarios[0]?.errorMessage || 'unknown'}`,
    }));

    return {
      reportPath,
      total: report.total,
      passed: report.passed,
      failed: report.failed,
      skipped: report.skipped,
      groups,
      overallAssessment: `${report.failed} failure(s) in ${failureGroups.length} group(s). AI analysis unavailable — review errors manually.`,
      summary: `${report.failed} of ${report.total} scenarios failed (heuristic analysis).`,
      provider: 'heuristic (no AI)',
      usedAi: false,
    };
  }

  /** Build user prompt from parsed report and failure groups */
  private buildPrompt(report: ParsedReport, groups: FailureGroup[]): string {
    const lines: string[] = [
      `Test Run Summary: ${report.total} total | ${report.passed} passed | ${report.failed} failed | ${report.skipped} skipped`,
      '',
    ];

    const groupsToSend = groups.slice(0, MAX_FAILURE_GROUPS_FOR_AI);

    for (let i = 0; i < groupsToSend.length; i++) {
      const group = groupsToSend[i];
      lines.push(`--- Failure Group ${i + 1}: ${group.pattern} (${group.scenarios.length} scenarios) ---`);
      for (const s of group.scenarios) {
        lines.push(`  Scenario: ${s.scenarioName}`);
        lines.push(`  Tags: ${s.tags.join(', ')}`);
        lines.push(`  Feature: ${s.featureFile}`);
        lines.push(`  Failed Step: ${s.failedStep}`);
        lines.push(`  Error: ${s.errorMessage}`);
        if (s.stackTrace) {
          lines.push(`  Stack: ${s.stackTrace}`);
        }
        lines.push('');
      }
    }

    if (groups.length > MAX_FAILURE_GROUPS_FOR_AI) {
      lines.push(`(${groups.length - MAX_FAILURE_GROUPS_FOR_AI} additional failure groups not shown)`);
    }

    return lines.join('\n');
  }
}

// ─── Cucumber JSON Types (minimal) ─────────────────────

interface CucumberTag {
  name: string;
}

interface CucumberStepResult {
  status: string;
  duration?: number;
  error_message?: string;
}

interface CucumberStep {
  name: string;
  result?: CucumberStepResult;
}

interface CucumberElement {
  id?: string;
  name: string;
  tags?: CucumberTag[];
  type: string;
  steps?: CucumberStep[];
}

interface CucumberFeature {
  id?: string;
  name: string;
  uri?: string;
  elements?: CucumberElement[];
}
