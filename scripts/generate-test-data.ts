#!/usr/bin/env ts-node
/**
 * AI Test Data Pool Generator CLI
 *
 * Generates varied, AI-powered test data fixtures for app-specific pools.
 *
 * Usage:
 *   npx ts-node scripts/generate-test-data.ts --app=todomvc
 *   npx ts-node scripts/generate-test-data.ts --app=todomvc --entities=todos,users --count=30
 *   npx ts-node scripts/generate-test-data.ts --app=todomvc --count=15
 *
 * npm scripts:
 *   npm run ai:generate-data -- --app=todomvc
 *   npm run ai:generate-data -- --app=todomvc
 *   npm run ai:generate-data:all
 *
 * @module scripts/generate-test-data
 */

import { AiDataPoolGenerator, type GeneratedPool } from '../shared/services/ai/AiDataPoolGenerator';
import { AiClientFactory } from '../shared/services/ai/AiClientFactory';
import type { AppName } from '../shared/types/config.types';

// ─── Parse CLI Args ─────────────────────────────────────

interface CliArgs {
  app: AppName;
  entities?: string[];
  count?: number;
}

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  let app: AppName | undefined;
  let entities: string[] | undefined;
  let count: number | undefined;

  for (const arg of args) {
    if (arg.startsWith('--app=')) {
      app = arg.split('=')[1] as AppName;
    } else if (arg.startsWith('--entities=')) {
      entities = arg.split('=')[1].split(',').map(e => e.trim());
    } else if (arg.startsWith('--count=')) {
      count = parseInt(arg.split('=')[1], 10);
    }
  }

  if (!app || ![process.env.TARGET_APP || 'todomvc'].includes(app)) {
    console.error('Usage: npx ts-node scripts/generate-test-data.ts --app=<appname> [--entities=a,b] [--count=20]');
    process.exit(1);
  }

  return { app, entities, count };
}

// ─── Format Output ──────────────────────────────────────

function formatResults(app: AppName, results: GeneratedPool[], model: string, durationMs: number): string {
  const lines: string[] = [
    '',
    'AI Test Data Generator',
    '──────────────────────',
    `App:      ${app}`,
    `Count:    ${results[0]?.count || 0} items per entity`,
    `Model:    ${model}`,
    '',
  ];

  for (const r of results) {
    const dots = '.'.repeat(Math.max(1, 30 - r.entity.length));
    lines.push(`Generating ${r.entity}${dots} ✓ ${r.count} items → ${r.filePath}`);
  }

  const totalItems = results.reduce((sum, r) => sum + r.count, 0);
  lines.push('');
  lines.push(`Done. ${results.length} pools generated (${totalItems} total items) in ${(durationMs / 1000).toFixed(1)}s.`);
  lines.push('');

  return lines.join('\n');
}

// ─── Main ───────────────────────────────────────────────

async function main(): Promise<void> {
  const { app, entities, count } = parseArgs();

  let client;
  try {
    client = AiClientFactory.create();
  } catch {
    console.error('\n✗ AI provider not configured.');
    console.error('  Set AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY (Bedrock)');
    console.error('  or ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY.\n');
    process.exit(1);
  }

  const generator = new AiDataPoolGenerator(client);
  const startTime = Date.now();

  try {
    const results = await generator.generate({ app, entities, count });
    const durationMs = Date.now() - startTime;
    console.log(formatResults(app, results, client.getDefaultModel(), durationMs));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`\n✗ Generation failed: ${message}\n`);
    process.exit(1);
  }
}

main();
