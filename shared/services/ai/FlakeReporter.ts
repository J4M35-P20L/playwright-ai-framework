/**
 * Flake Reporter
 *
 * Formats flakiness analysis results for CLI output and JSON export.
 *
 * @module shared/services/ai/FlakeReporter
 */

import * as fs from 'fs';
import * as path from 'path';
import type { FlakeAnalysisResult, FlakeAnalysis } from './FlakeAnalyzer';
import type { DetectionResult, FlakinessScore } from './FlakinessDetector';

// ─── Constants ──────────────────────────────────────────

const HIGH_THRESHOLD = 0.3;
const SEPARATOR = '═'.repeat(55);
const THIN_SEPARATOR = '─'.repeat(55);

// ─── Implementation ─────────────────────────────────────

export class FlakeReporter {
  /** Format full report as string for console output */
  formatReport(analysis: FlakeAnalysisResult, detection: DetectionResult): string {
    if (detection.totalScenarios === 0 && detection.stabilized.length === 0) {
      return [
        '',
        SEPARATOR,
        `  Flakiness Report — ${new Date().toISOString().split('T')[0]}`,
        `  No flaky tests detected.`,
        SEPARATOR,
        '',
      ].join('\n');
    }

    const lines: string[] = [
      '',
      SEPARATOR,
      `  Flakiness Report — ${new Date().toISOString().split('T')[0]}`,
      `  History: ${detection.totalRecords} records | ${detection.totalScenarios} scenarios`,
      `  Analysis: ${analysis.provider}`,
      SEPARATOR,
      '',
    ];

    // Build analysis lookup
    const analysisMap = new Map<string, FlakeAnalysis>();
    for (const a of analysis.analyzed) {
      analysisMap.set(a.scenarioId, a);
    }

    // HIGH FLAKINESS (>30%)
    const high = detection.scores
      .filter((s) => s.isFlaky && s.failRate > HIGH_THRESHOLD)
      .sort((a, b) => b.flakinessScore - a.flakinessScore);

    if (high.length > 0) {
      lines.push(`  HIGH FLAKINESS (>${Math.round(HIGH_THRESHOLD * 100)}% fail rate) — ${high.length} scenario(s)`);
      lines.push(`  ${THIN_SEPARATOR}`);
      for (const score of high) {
        this.formatScenario(lines, score, analysisMap.get(score.scenarioId));
      }
    }

    // MODERATE FLAKINESS (threshold to 30%)
    const moderate = detection.scores
      .filter((s) => s.isFlaky && s.failRate <= HIGH_THRESHOLD)
      .sort((a, b) => b.flakinessScore - a.flakinessScore);

    if (moderate.length > 0) {
      lines.push(`  MODERATE FLAKINESS (10-${Math.round(HIGH_THRESHOLD * 100)}% fail rate) — ${moderate.length} scenario(s)`);
      lines.push(`  ${THIN_SEPARATOR}`);
      for (const score of moderate) {
        this.formatScenario(lines, score, analysisMap.get(score.scenarioId));
      }
    }

    // STABILIZED
    if (detection.stabilized.length > 0) {
      lines.push(`  STABILIZED (previously flaky, now stable) — ${detection.stabilized.length} scenario(s)`);
      lines.push(`  ${THIN_SEPARATOR}`);
      for (const score of detection.stabilized) {
        lines.push(`  [${score.app}] ${score.scenarioName}`);
        lines.push(`    Last ${score.totalRuns} runs: 100% pass | Previously tagged @flaky`);
        lines.push(`    Recommend: remove @flaky tag`);
        lines.push('');
      }
    }

    // Tag recommendations
    lines.push(`  ${THIN_SEPARATOR}`);
    lines.push('  Tag Recommendations:');

    const needTag = [...high, ...moderate].filter((s) => !s.hasFlakeTag);
    const removeTag = detection.stabilized;

    if (needTag.length > 0) {
      lines.push(`    + ADD @flaky:    ${needTag.length} scenario(s)`);
    }
    if (removeTag.length > 0) {
      lines.push(`    - REMOVE @flaky: ${removeTag.length} scenario(s)`);
    }
    if (needTag.length === 0 && removeTag.length === 0) {
      lines.push('    No tag changes recommended.');
    }
    lines.push('');

    // Cross-app insights
    if (analysis.crossAppInsights && analysis.crossAppInsights !== 'none') {
      lines.push('  Cross-App Insights:');
      lines.push(`    ${analysis.crossAppInsights}`);
      lines.push('');
    }

    // Summary
    lines.push(`  Summary: ${analysis.summary}`);
    lines.push(SEPARATOR);
    lines.push('');

    return lines.join('\n');
  }

  /** Print formatted report to console */
  print(analysis: FlakeAnalysisResult, detection: DetectionResult): void {
    console.log(this.formatReport(analysis, detection));
  }

  /** Write JSON report to file */
  writeJson(
    analysis: FlakeAnalysisResult,
    detection: DetectionResult,
    outputPath: string
  ): void {
    const dir = path.dirname(outputPath);
    fs.mkdirSync(dir, { recursive: true });

    const report = {
      generatedAt: new Date().toISOString(),
      analysis,
      detection: {
        scores: detection.scores,
        flaky: detection.flaky,
        stabilized: detection.stabilized,
        totalScenarios: detection.totalScenarios,
        totalRecords: detection.totalRecords,
      },
    };

    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
  }

  /** Format a single scenario entry */
  private formatScenario(
    lines: string[],
    score: FlakinessScore,
    analysis?: FlakeAnalysis
  ): void {
    lines.push(`  [${score.app}] ${score.scenarioName}`);
    lines.push(`    Fail rate: ${Math.round(score.failRate * 100)}% (${score.failCount}/${score.totalRuns}) | Pattern: ${score.pattern} | Trend: ${score.trend}`);

    if (analysis) {
      lines.push(`    Root cause: ${analysis.rootCause}`);
      lines.push(`    Category: ${analysis.category}`);
      lines.push(`    Fix: ${analysis.suggestedFix} [confidence: ${analysis.fixConfidence}]`);
      if (analysis.relatedScenarios.length > 0) {
        lines.push(`    Related: ${analysis.relatedScenarios.join(', ')}`);
      }
    }

    if (score.hasFlakeTag) {
      lines.push(`    Tag: has @flaky`);
    } else {
      lines.push(`    Tag: MISSING @flaky — recommend adding`);
    }
    lines.push('');
  }
}
