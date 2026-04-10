/**
 * CLI: Save screenshots as new baselines.
 * Usage: ts-node scripts/visual-update.ts --app=todomvc [--screen=login-page]
 *
 * Note: Without a running browser/app, this creates the baseline directory
 * and config file. Actual baseline images are captured via Cucumber steps
 * or Playwright specs.
 */

import * as fs from 'fs';
import { getBaselineDir, getConfigPath, loadVisualConfig, DEFAULT_VISUAL_CONFIG } from '../shared/services/ai/visual-config';
import type { AppName } from '../shared/types/config.types';

const args = process.argv.slice(2);
const appArg = args.find((a) => a.startsWith('--app='));
const screenArg = args.find((a) => a.startsWith('--screen='));

if (!appArg) {
  console.error('Usage: ts-node scripts/visual-update.ts --app=<appname> [--screen=<name>]');
  process.exit(1);
}

const app = appArg.split('=')[1] as AppName;
const screen = screenArg ? screenArg.split('=')[1] : undefined;
const validApps: AppName[] = [process.env.TARGET_APP || 'todomvc'];
if (!validApps.includes(app)) {
  console.error(`Invalid app: ${app}. Must be one of: ${validApps.join(', ')}`);
  process.exit(1);
}

function main(): void {
  const baseDir = getBaselineDir(app);
  const configPath = getConfigPath(app);

  // Ensure directory exists
  fs.mkdirSync(baseDir, { recursive: true });

  // Create config file if missing
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify(DEFAULT_VISUAL_CONFIG, null, 2) + '\n');
    console.log(`Created config: ${configPath}`);
  }

  const config = loadVisualConfig(configPath);

  console.log(`\nVisual Baseline Update — ${app}`);
  console.log(`${'='.repeat(50)}`);
  console.log(`Baseline dir: ${baseDir}`);
  console.log(`Default threshold: ${config.defaultThreshold}%`);
  console.log(`Configured screens: ${Object.keys(config.screens).length}`);

  if (screen) {
    console.log(`\nTarget screen: ${screen}`);
    console.log(`To capture a baseline, use the Cucumber step:`);
    console.log(`  When I update the visual baseline for "${screen}"`);
  } else {
    console.log(`\nTo capture baselines, use the Cucumber step:`);
    console.log(`  When I update the visual baseline for "<screenName>"`);
  }

  console.log(`\nOr in a Playwright spec:`);
  console.log(`  const runner = new VisualRegressionRunner();`);
  console.log(`  await runner.updateBaselineWeb(page, '${screen || '<screenName>'}', '${app}');`);
}

main();
