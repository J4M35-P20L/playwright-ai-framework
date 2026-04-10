#!/usr/bin/env ts-node
/**
 * AI Test Prioritization CLI
 *
 * Analyzes git diff against a base branch and recommends which tests to run.
 *
 * Usage:
 *   npx ts-node scripts/prioritize-tests.ts
 *   npx ts-node scripts/prioritize-tests.ts --base=main
 *
 * npm script:
 *   npm run ai:prioritize
 *   npm run ai:prioritize -- --base=main
 *
 * @module scripts/prioritize-tests
 */

import { TestPrioritizer, PrioritizationResult } from '../shared/services/ai/TestPrioritizer';

// ─── Parse CLI Args ─────────────────────────────────────

function parseArgs(): { base: string } {
  const args = process.argv.slice(2);
  let base = 'develop';

  for (const arg of args) {
    if (arg.startsWith('--base=')) {
      base = arg.split('=')[1];
    }
  }

  return { base };
}

// ─── Format Output ──────────────────────────────────────

function formatResult(result: PrioritizationResult): string {
  const lines: string[] = [
    '',
    '=== AI Test Prioritization ===',
    `Provider: ${result.provider}`,
    `Base branch: ${result.baseBranch}`,
    `Changed files: ${result.changedFiles}`,
    '',
  ];

  if (result.skipReason) {
    lines.push(`Skip: ${result.skipReason}`);
    return lines.join('\n');
  }

  if (result.prioritizedTests.length === 0) {
    lines.push('No tests to prioritize.');
    return lines.join('\n');
  }

  lines.push(`Summary: ${result.summary}`);
  lines.push('');
  lines.push('Priority Tests:');

  for (const test of result.prioritizedTests) {
    const priority = test.priority.toUpperCase().padEnd(8);
    const tags = test.tags.join(' ');
    lines.push(`  ${priority} ${tags} — ${test.reason}`);
  }

  if (result.suggestedCommand) {
    lines.push('');
    lines.push('Suggested command:');
    lines.push(`  ${result.suggestedCommand}`);
  }

  lines.push('');
  return lines.join('\n');
}

// ─── Main ───────────────────────────────────────────────

async function main(): Promise<void> {
  const { base } = parseArgs();
  const prioritizer = new TestPrioritizer();

  try {
    const result = await prioritizer.prioritize(base);
    console.log(formatResult(result));
    process.exit(0);
  } catch (error) {
    console.error(`\nError: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

main();
