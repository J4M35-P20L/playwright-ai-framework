#!/usr/bin/env ts-node
/**
 * Step Catalog Generation CLI
 *
 * Scans step definition files and generates per-app JSON catalogs.
 *
 * Usage:
 *   npx ts-node scripts/ai-catalog.ts
 *   npx ts-node scripts/ai-catalog.ts --app=todomvc
 *
 * npm scripts:
 *   npm run ai:catalog
 *   npm run ai:catalog -- --app=todomvc
 *
 * @module scripts/ai-catalog
 */

import { StepCatalogBuilder } from '../shared/services/ai/StepCatalogBuilder';
import type { AppName } from '../shared/types/config.types';

// ─── Parse CLI Args ─────────────────────────────────────

interface CliOptions {
  app?: AppName;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = {};

  for (const arg of args) {
    if (arg.startsWith('--app=')) {
      options.app = arg.split('=')[1] as AppName;
    } else if (!arg.startsWith('--')) {
      options.app = arg as AppName;
    }
  }

  return options;
}

// ─── Main ───────────────────────────────────────────────

function main(): void {
  const options = parseArgs();
  const builder = new StepCatalogBuilder();
  const apps: AppName[] = options.app ? [options.app] : [process.env.TARGET_APP || 'todomvc'];

  console.log('\nStep Catalog Generation');
  console.log('───────────────────────');

  let totalSteps = 0;

  for (const app of apps) {
    const catalog = builder.buildForApp(app);
    builder.writeCatalog(catalog);

    const catalogDir = process.env.NL_CATALOG_DIR || '.step-catalog';
    const fileCount = new Set(catalog.steps.map(s => s.source.split(':')[0])).size;
    const pad = app.length < 8 ? ' '.repeat(8 - app.length) : '';
    console.log(`  ${app}:${pad} ${catalog.steps.length} steps extracted from ${fileCount} file(s) → ${catalogDir}/${app}.json`);
    totalSteps += catalog.steps.length;
  }

  console.log(`\nDone. ${totalSteps} total steps written to ${process.env.NL_CATALOG_DIR || '.step-catalog'}/\n`);
}

main();
