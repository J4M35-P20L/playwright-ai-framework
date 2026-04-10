#!/usr/bin/env ts-node
/**
 * NL Step Resolution — Warm-up CLI
 *
 * Scans feature files for NL step patterns and pre-resolves them
 * via the NlStepCache. Populates the cache so test runs have zero AI calls.
 *
 * Usage:
 *   npx ts-node scripts/ai-resolve.ts
 *   npx ts-node scripts/ai-resolve.ts --app=todomvc
 *   npx ts-node scripts/ai-resolve.ts --dry-run
 *
 * npm scripts:
 *   npm run ai:resolve
 *   npm run ai:resolve -- --app=todomvc
 *
 * @module scripts/ai-resolve
 */

import * as fs from 'fs';
import * as path from 'path';
import { NlStepCache } from '../shared/services/ai/NlStepCache';
import type { AppName } from '../shared/types/config.types';
import type { NlResolveRequest } from '../shared/services/ai/NlStepResolver';

// ─── Parse CLI Args ─────────────────────────────────────

interface CliOptions {
  app?: AppName;
  dryRun: boolean;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = { dryRun: false };

  for (const arg of args) {
    if (arg.startsWith('--app=')) {
      options.app = arg.split('=')[1] as AppName;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (!arg.startsWith('--')) {
      options.app = arg as AppName;
    }
  }

  return options;
}

// ─── NL Pattern Scanner ────────────────────────────────

/** Regex to match NL step patterns in feature files */
const NL_PATTERN = /(?:Given I need|When I do|Then I expect)\s+"([^"]+)"/g;

interface NlOccurrence {
  text: string;
  keyword: 'Given' | 'When' | 'Then';
  file: string;
}

function scanFeatureFiles(app: AppName): NlOccurrence[] {
  const occurrences: NlOccurrence[] = [];
  const featureDirs = [
    path.resolve(process.cwd(), 'apps', app, 'features'),
    path.resolve(process.cwd(), 'features', app),
  ];

  for (const dir of featureDirs) {
    if (!fs.existsSync(dir)) continue;

    const files = walkDir(dir, '.feature');
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      NL_PATTERN.lastIndex = 0;

      let match: RegExpExecArray | null;
      while ((match = NL_PATTERN.exec(content)) !== null) {
        const fullMatch = match[0];
        let keyword: 'Given' | 'When' | 'Then' = 'When';
        if (fullMatch.startsWith('Given')) keyword = 'Given';
        else if (fullMatch.startsWith('Then')) keyword = 'Then';

        occurrences.push({
          text: match[1],
          keyword,
          file: path.relative(process.cwd(), file),
        });
      }
    }
  }

  return occurrences;
}

function walkDir(dir: string, ext: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkDir(fullPath, ext));
    } else if (entry.name.endsWith(ext)) {
      results.push(fullPath);
    }
  }
  return results;
}

// ─── Main ───────────────────────────────────────────────

async function main(): Promise<void> {
  const options = parseArgs();
  const apps: AppName[] = options.app ? [options.app] : [process.env.TARGET_APP || 'todomvc'];

  console.log('\nNL Step Resolution — Warm-up');
  console.log('─────────────────────────────');

  if (options.dryRun) {
    console.log('  (dry-run mode — no cache writes)\n');
  }

  const cache = options.dryRun ? null : new NlStepCache();
  let totalResolved = 0;
  let totalCached = 0;
  let totalNew = 0;
  let totalFailed = 0;

  for (const app of apps) {
    const occurrences = scanFeatureFiles(app);
    if (occurrences.length === 0) {
      console.log(`\nApp: ${app} (no NL steps found)`);
      continue;
    }

    const featureFiles = new Set(occurrences.map(o => o.file));
    console.log(`\nApp: ${app} (${occurrences.length} NL step(s) found in ${featureFiles.size} feature file(s))\n`);

    // Deduplicate by text+keyword
    const unique = new Map<string, NlOccurrence>();
    for (const occ of occurrences) {
      const key = `${occ.keyword}|${occ.text}`;
      if (!unique.has(key)) unique.set(key, occ);
    }

    for (const occ of unique.values()) {
      const request: NlResolveRequest = { text: occ.text, keyword: occ.keyword, app };

      if (options.dryRun) {
        console.log(`  → "${occ.text}" [${occ.keyword}]`);
        totalResolved++;
        continue;
      }

      try {
        const wasCached = cache!.has(request);
        const result = await cache!.resolve(request);

        if (wasCached) {
          console.log(`  ✔ "${occ.text}"  → ${result.steps.length} step(s)  (cached)`);
          totalCached++;
        } else {
          const avgConf = result.steps.reduce((sum, s) => sum + s.confidence, 0) / result.steps.length;
          console.log(`  ✔ "${occ.text}"  → ${result.steps.length} step(s)  (resolved, ${avgConf.toFixed(2)})`);
          totalNew++;
        }
        totalResolved++;
      } catch (err: any) {
        console.log(`  ✘ "${occ.text}"  → FAILED  (${err.message.split('\n')[0]})`);
        totalFailed++;
      }
    }
  }

  console.log(`\nResolved: ${totalResolved}/${totalResolved + totalFailed} | Cached: ${totalCached} | New: ${totalNew} | Failed: ${totalFailed}\n`);

  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(`\nError: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
