#!/usr/bin/env ts-node
/**
 * Flakiness Detection CLI
 *
 * Analyzes historical test results for flaky scenarios with optional AI root cause analysis.
 *
 * Usage:
 *   npx ts-node scripts/detect-flakes.ts
 *   npx ts-node scripts/detect-flakes.ts --app=todomvc
 *   npx ts-node scripts/detect-flakes.ts --json
 *   npx ts-node scripts/detect-flakes.ts --stats
 *   npx ts-node scripts/detect-flakes.ts --prune
 *
 * npm scripts:
 *   npm run ai:flaky
 *   npm run ai:flaky -- --app=todomvc
 *
 * @module scripts/detect-flakes
 */

import * as path from 'path';
import { TestRunStore } from '../shared/services/ai/TestRunStore';
import { FlakinessDetector } from '../shared/services/ai/FlakinessDetector';
import { FlakeAnalyzer } from '../shared/services/ai/FlakeAnalyzer';
import { FlakeReporter } from '../shared/services/ai/FlakeReporter';

// ─── Parse CLI Args ─────────────────────────────────────

interface CliOptions {
  app?: string;
  json: boolean;
  prune: boolean;
  stats: boolean;
  threshold?: number;
  depth?: number;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = { json: false, prune: false, stats: false };

  for (const arg of args) {
    if (arg.startsWith('--app=')) {
      options.app = arg.split('=')[1];
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--prune') {
      options.prune = true;
    } else if (arg === '--stats') {
      options.stats = true;
    } else if (arg.startsWith('--threshold=')) {
      options.threshold = parseFloat(arg.split('=')[1]);
    } else if (arg.startsWith('--depth=')) {
      options.depth = parseInt(arg.split('=')[1], 10);
    } else if (!arg.startsWith('--') && !options.app) {
      // Positional arg as app name
      options.app = arg;
    }
  }

  return options;
}

// ─── Main ───────────────────────────────────────────────

async function main(): Promise<void> {
  const options = parseArgs();
  const store = new TestRunStore();
  const detector = new FlakinessDetector(store);
  const analyzer = new FlakeAnalyzer();
  const reporter = new FlakeReporter();

  // Prune if requested
  if (options.prune) {
    const pruned = store.prune();
    console.log(`Pruned ${pruned} old record(s).`);
  }

  // Check if we have any history
  const totalRecords = store.count();
  if (totalRecords === 0) {
    console.log('\nNo test history found. Run tests first to build up history.');
    console.log(`History location: ${process.env.FLAKE_HISTORY_DIR || '.test-history'}/runs.jsonl`);
    process.exit(0);
  }

  // Detect flaky scenarios
  const detection = detector.detect({
    app: options.app,
    threshold: options.threshold,
    historyDepth: options.depth,
  });

  if (options.stats) {
    // Stats-only mode (no AI)
    console.log(`\nFlakiness Stats:`);
    console.log(`  Total records: ${detection.totalRecords}`);
    console.log(`  Total scenarios: ${detection.totalScenarios}`);
    console.log(`  Flaky: ${detection.flaky.length}`);
    console.log(`  Stabilized: ${detection.stabilized.length}`);
    for (const f of detection.flaky) {
      console.log(`  - [${f.app}] ${f.scenarioName}: ${Math.round(f.failRate * 100)}% fail rate (${f.pattern}, ${f.trend})`);
    }
    process.exit(0);
  }

  // Build records map for analyzer
  const recordsMap = new Map<string, ReturnType<typeof store.query>>();
  for (const score of detection.flaky) {
    recordsMap.set(score.scenarioId, store.query(score.scenarioId));
  }

  // Analyze flaky scenarios
  const analysis = await analyzer.analyze(detection.flaky, recordsMap);

  // Output
  reporter.print(analysis, detection);

  // JSON output if requested
  if (options.json) {
    const historyDir = process.env.FLAKE_HISTORY_DIR || '.test-history';
    const jsonPath = path.resolve(process.cwd(), historyDir, 'flake-report.json');
    reporter.writeJson(analysis, detection, jsonPath);
    console.log(`JSON report written to: ${jsonPath}`);
  }

  // Exit with non-zero if flaky tests found (useful for CI)
  process.exit(detection.flaky.length > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(`\nError: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
