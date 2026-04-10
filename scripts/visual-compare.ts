/**
 * CLI: Run visual comparison for an app.
 * Usage: ts-node scripts/visual-compare.ts --app=todomvc
 */

import * as fs from 'fs';
import * as path from 'path';
import { getBaselineDir, getConfigPath, loadVisualConfig } from '../shared/services/ai/visual-config';
import type { AppName } from '../shared/types/config.types';

const args = process.argv.slice(2);
const appArg = args.find((a) => a.startsWith('--app='));

if (!appArg) {
  console.error('Usage: ts-node scripts/visual-compare.ts --app=<appname>');
  process.exit(1);
}

const app = appArg.split('=')[1] as AppName;
const validApps: AppName[] = [process.env.TARGET_APP || 'todomvc'];
if (!validApps.includes(app)) {
  console.error(`Invalid app: ${app}. Must be one of: ${validApps.join(', ')}`);
  process.exit(1);
}

function main(): void {
  const baseDir = getBaselineDir(app);
  if (!fs.existsSync(baseDir)) {
    console.log(`No baselines directory found for ${app} at ${baseDir}`);
    console.log('Run visual:update first to create baselines.');
    return;
  }

  const configPath = getConfigPath(app);
  const config = loadVisualConfig(configPath);

  const files = fs.readdirSync(baseDir).filter((f) => f.endsWith('.png'));
  if (files.length === 0) {
    console.log(`No baseline images found in ${baseDir}`);
    return;
  }

  console.log(`\nVisual Regression Compare — ${app}`);
  console.log(`${'='.repeat(50)}`);
  console.log(`Baselines: ${files.length} screens\n`);

  for (const file of files) {
    const screenName = file.replace('.png', '');
    const baselinePath = path.join(baseDir, file);
    const baseline = fs.readFileSync(baselinePath);
    const screenConf = config.screens[screenName];
    const threshold = screenConf?.threshold ?? config.defaultThreshold;
    console.log(`  * ${screenName} — ${(baseline.length / 1024).toFixed(1)} KB, threshold: ${threshold}%`);
  }

  console.log(`\nTo run actual comparisons, use Cucumber steps or Playwright specs.`);
  console.log(`Example: Then the "login-page" screen should match the visual baseline`);
}

main();
