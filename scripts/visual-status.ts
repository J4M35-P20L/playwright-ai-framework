/**
 * CLI: List screens with baseline status.
 * Usage: ts-node scripts/visual-status.ts [--app=todomvc]
 */

import * as fs from 'fs';
import { getBaselineDir, getConfigPath, loadVisualConfig } from '../shared/services/ai/visual-config';
import type { AppName } from '../shared/types/config.types';

const args = process.argv.slice(2);
const appArg = args.find((a) => a.startsWith('--app='));

const apps: AppName[] = appArg
  ? [appArg.split('=')[1] as AppName]
  : [process.env.TARGET_APP || 'todomvc'];

function main(): void {
  console.log(`\nVisual Baseline Status`);
  console.log(`${'='.repeat(50)}`);

  for (const app of apps) {
    const baseDir = getBaselineDir(app);
    const configPath = getConfigPath(app);

    console.log(`\n  ${app.toUpperCase()}`);
    console.log(`  ${'─'.repeat(40)}`);

    if (!fs.existsSync(baseDir)) {
      console.log(`  No baselines directory`);
      continue;
    }

    const config = loadVisualConfig(configPath);
    const pngs = fs.readdirSync(baseDir).filter((f) => f.endsWith('.png'));

    if (pngs.length === 0) {
      console.log(`  No baseline images`);
    } else {
      for (const file of pngs) {
        const screenName = file.replace('.png', '');
        const screenConf = config.screens[screenName];
        const threshold = screenConf?.threshold ?? config.defaultThreshold;
        const masks = screenConf?.masks?.length ?? 0;
        const size = (fs.statSync(`${baseDir}/${file}`).size / 1024).toFixed(1);
        console.log(`  * ${screenName} — ${size} KB, threshold: ${threshold}%, masks: ${masks}`);
      }
    }

    console.log(`  Default threshold: ${config.defaultThreshold}%`);
    console.log(`  Configured screens: ${Object.keys(config.screens).length}`);
  }

  console.log('');
}

main();
