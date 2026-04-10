#!/usr/bin/env ts-node
/**
 * AI Test Result Analysis CLI
 *
 * Parses Cucumber JSON reports and summarizes failures with root cause hypotheses.
 *
 * Usage:
 *   npx ts-node scripts/analyze-results.ts
 *   npx ts-node scripts/analyze-results.ts --app=todomvc
 *   npx ts-node scripts/analyze-results.ts --file=reports/todomvc/cucumber-report.json
 *
 * npm script:
 *   npm run ai:analyze
 *   npm run ai:analyze -- --app=todomvc
 *
 * @module scripts/analyze-results
 */

import { TestResultAnalyzer, AnalysisResult } from '../shared/services/ai/TestResultAnalyzer';

// ─── Parse CLI Args ─────────────────────────────────────

function parseArgs(): { app?: string; file?: string } {
  const args = process.argv.slice(2);
  const options: { app?: string; file?: string } = {};

  for (const arg of args) {
    if (arg.startsWith('--app=')) {
      options.app = arg.split('=')[1];
    } else if (arg.startsWith('--file=')) {
      options.file = arg.split('=')[1];
    }
  }

  return options;
}

// ─── Format Output ──────────────────────────────────────

function formatResult(result: AnalysisResult): string {
  const lines: string[] = [
    '',
    '=== AI Test Result Analysis ===',
    `Provider: ${result.provider}`,
    `Report: ${result.reportPath}`,
    `Run: ${result.total} scenarios | ${result.passed} passed | ${result.failed} failed | ${result.skipped} skipped`,
    '',
  ];

  if (result.failed === 0) {
    lines.push('All tests passed!');
    return lines.join('\n');
  }

  lines.push(`Summary: ${result.summary}`);
  lines.push('');

  for (let i = 0; i < result.groups.length; i++) {
    const group = result.groups[i];
    lines.push(`Failure Group ${i + 1}: ${group.pattern} (${group.affectedScenarios.length} scenario(s))`);
    lines.push(`  Category:  ${group.category}`);
    lines.push(`  Root Cause: ${group.rootCause}`);
    lines.push(`  Severity:  ${group.severity}`);
    lines.push(`  Scenarios: ${group.affectedScenarios.join(', ')}`);
    lines.push(`  Fix:       ${group.suggestedFix}`);
    lines.push('');
  }

  lines.push(`Overall: ${result.overallAssessment}`);
  lines.push('');

  return lines.join('\n');
}

// ─── Main ───────────────────────────────────────────────

async function main(): Promise<void> {
  const options = parseArgs();
  const analyzer = new TestResultAnalyzer();

  try {
    const result = await analyzer.analyze(options);
    console.log(formatResult(result));
    process.exit(result.failed > 0 ? 1 : 0);
  } catch (error) {
    console.error(`\nError: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

main();
