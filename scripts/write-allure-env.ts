/**
 * Write Allure environment.properties file.
 *
 * Populates the "Environment" widget in Allure reports with
 * app metadata, git branch, host info, and key config values.
 */
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import * as os from 'os';

export interface AllureEnvOptions {
  resultsDir: string;
  app: string;
  extra?: Record<string, string>;
}

export function writeAllureEnvironment(options: AllureEnvOptions): void {
  const { resultsDir, app, extra = {} } = options;

  // Ensure directory exists
  fs.mkdirSync(resultsDir, { recursive: true });

  // Gather metadata
  let gitBranch = 'unknown';
  let gitCommit = 'unknown';
  try {
    gitBranch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();
    gitCommit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    // Not in a git repo or git not available
  }

  const env: Record<string, string> = {
    'App': app,
    'Automation.Mode': process.env.AUTOMATION_MODE || 'desktop',
    'Node.Version': process.version,
    'OS': `${process.platform} ${process.arch}`,
    'Hostname': os.hostname(),
    'Git.Branch': gitBranch,
    'Git.Commit': gitCommit,
    'Cucumber.Timeout': process.env.CUCUMBER_TIMEOUT || '90000',
    'Appium.URL': process.env.WINAPPDRIVER_URL || 'http://127.0.0.1:4723',
    ...extra,
  };

  // Add DB host if configured (without credentials)
  if (process.env.DB_HOST) {
    env['DB.Host'] = process.env.DB_HOST;
    env['DB.Name'] = process.env.DB_NAME || '';
  }

  // Write as key=value properties file
  const content = Object.entries(env)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  fs.writeFileSync(path.join(resultsDir, 'environment.properties'), content);
}
