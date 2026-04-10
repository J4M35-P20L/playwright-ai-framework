/**
 * Environment Utilities
 *
 * Comprehensive utilities for environment detection, validation,
 * and configuration in CI/CD and local contexts.
 *
 * @module config/execution/EnvironmentUtils
 */

import { type AppName, getExecutionMode, isValidApp, EXECUTION_MODES } from './ExecutionMode';

/**
 * CI provider types
 */
export type CIProvider =
  | 'github'
  | 'gitlab'
  | 'jenkins'
  | 'azure'
  | 'circleci'
  | 'travis'
  | 'bitbucket'
  | 'unknown'
  | 'local';

/**
 * Environment type
 */
export type EnvironmentType = 'ci' | 'local' | 'docker' | 'cloud';

/**
 * Environment info
 */
export interface EnvironmentInfo {
  /** CI provider */
  provider: CIProvider;
  /** Environment type */
  type: EnvironmentType;
  /** Is running in CI */
  isCI: boolean;
  /** Is running in Docker */
  isDocker: boolean;
  /** Is running headless */
  isHeadless: boolean;
  /** Node version */
  nodeVersion: string;
  /** Platform */
  platform: NodeJS.Platform;
  /** Architecture */
  arch: string;
  /** Current branch (if available) */
  branch?: string;
  /** Commit SHA (if available) */
  commitSha?: string;
  /** Pipeline/Build ID (if available) */
  buildId?: string;
  /** Runner ID (if available) */
  runnerId?: string;
}

/**
 * Environment variable summary
 */
export interface EnvVarSummary {
  /** Required vars that are set */
  present: string[];
  /** Required vars that are missing */
  missing: string[];
  /** Optional vars that are set */
  optional: string[];
  /** All valid */
  valid: boolean;
}

/**
 * Detect CI provider from environment
 */
export function detectCIProvider(): CIProvider {
  if (process.env.GITHUB_ACTIONS === 'true') {
    return 'github';
  }
  if (process.env.GITLAB_CI === 'true') {
    return 'gitlab';
  }
  if (process.env.JENKINS_URL) {
    return 'jenkins';
  }
  if (process.env.TF_BUILD === 'True') {
    return 'azure';
  }
  if (process.env.CIRCLECI === 'true') {
    return 'circleci';
  }
  if (process.env.TRAVIS === 'true') {
    return 'travis';
  }
  if (process.env.BITBUCKET_PIPELINE_UUID) {
    return 'bitbucket';
  }
  if (process.env.CI === 'true') {
    return 'unknown';
  }
  return 'local';
}

/**
 * Check if running in CI
 */
export function isCI(): boolean {
  return process.env.CI === 'true' || detectCIProvider() !== 'local';
}

/**
 * Check if running in Docker
 */
export function isDocker(): boolean {
  // Check for Docker-specific files
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs');
    if (fs.existsSync('/.dockerenv')) {
      return true;
    }
    // Check cgroup for docker
    const cgroup = fs.readFileSync('/proc/1/cgroup', 'utf8');
    return cgroup.includes('docker');
  } catch {
    return false;
  }
}

/**
 * Check if headless mode should be used
 */
export function shouldRunHeadless(): boolean {
  // Explicit setting takes precedence
  if (process.env.HEADLESS === 'false') {
    return false;
  }
  if (process.env.HEADLESS === 'true') {
    return true;
  }
  // Default to headless in CI
  return isCI();
}

/**
 * Get comprehensive environment info
 */
export function getEnvironmentInfo(): EnvironmentInfo {
  const provider = detectCIProvider();
  const inCI = isCI();
  const inDocker = isDocker();

  let type: EnvironmentType = 'local';
  if (inDocker) {
    type = 'docker';
  } else if (inCI) {
    type = 'ci';
  }

  const info: EnvironmentInfo = {
    provider,
    type,
    isCI: inCI,
    isDocker: inDocker,
    isHeadless: shouldRunHeadless(),
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
  };

  // Add provider-specific info
  switch (provider) {
    case 'github':
      info.branch = process.env.GITHUB_REF_NAME;
      info.commitSha = process.env.GITHUB_SHA;
      info.buildId = process.env.GITHUB_RUN_ID;
      info.runnerId = process.env.RUNNER_NAME;
      break;
    case 'gitlab':
      info.branch = process.env.CI_COMMIT_REF_NAME;
      info.commitSha = process.env.CI_COMMIT_SHA;
      info.buildId = process.env.CI_PIPELINE_ID;
      info.runnerId = process.env.CI_RUNNER_ID;
      break;
    case 'jenkins':
      info.branch = process.env.GIT_BRANCH;
      info.commitSha = process.env.GIT_COMMIT;
      info.buildId = process.env.BUILD_NUMBER;
      info.runnerId = process.env.NODE_NAME;
      break;
    case 'azure':
      info.branch = process.env.BUILD_SOURCEBRANCHNAME;
      info.commitSha = process.env.BUILD_SOURCEVERSION;
      info.buildId = process.env.BUILD_BUILDID;
      info.runnerId = process.env.AGENT_NAME;
      break;
  }

  return info;
}

/**
 * Get environment variable summary for an app
 */
export function getEnvVarSummary(app: AppName): EnvVarSummary {
  const mode = getExecutionMode(app);
  const present: string[] = [];
  const missing: string[] = [];
  const optional: string[] = [];

  // Check required vars
  for (const varName of mode.requiredEnvVars) {
    if (process.env[varName]) {
      present.push(varName);
    } else {
      missing.push(varName);
    }
  }

  // Check common optional vars
  const optionalVars = [
    'HEADLESS',
    'PLAYWRIGHT_WORKERS',
    'DEBUG',
    'TIMEOUT',
    'RETRIES',
    'BASE_URL',
    'SCREENSHOT_ON_FAILURE',
    'VIDEO_ON_FAILURE',
    'TRACE_ON_FAILURE',
  ];

  for (const varName of optionalVars) {
    if (process.env[varName]) {
      optional.push(varName);
    }
  }

  return {
    present,
    missing,
    optional,
    valid: missing.length === 0,
  };
}

/**
 * Get all environment variable summaries for all apps
 */
export function getAllEnvVarSummaries(): Record<AppName, EnvVarSummary> {
  const summaries = {} as Record<AppName, EnvVarSummary>;

  for (const app of Object.keys(EXECUTION_MODES) as AppName[]) {
    summaries[app] = getEnvVarSummary(app);
  }

  return summaries;
}

/**
 * Set up environment for an app
 */
export function setupEnvironment(
  app: AppName,
  overrides: Record<string, string> = {}
): Record<string, string> {
  const mode = getExecutionMode(app);

  const env: Record<string, string> = {
    TARGET_APP: app,
    AUTOMATION_MODE: mode.context,
    HEADLESS: shouldRunHeadless().toString(),
    CI: isCI().toString(),
    NODE_ENV: process.env.NODE_ENV || 'test',
    ...overrides,
  };

  // Set base URL for web
  if (mode.context === 'web' && mode.baseUrl) {
    env.BASE_URL = mode.baseUrl;
  }

  // Set app path for desktop
  if (mode.context === 'desktop' && mode.appPath) {
    env.APP_PATH = mode.appPath;
  }

  return env;
}

/**
 * Apply environment setup (actually sets process.env)
 */
export function applyEnvironment(env: Record<string, string>): void {
  for (const [key, value] of Object.entries(env)) {
    process.env[key] = value;
  }
}

/**
 * Validate environment is ready for execution
 */
export function validateEnvironment(app?: AppName): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Determine target app
  const targetApp = app || (process.env.TARGET_APP?.toLowerCase() as AppName);

  if (!targetApp) {
    errors.push('TARGET_APP not specified');
  } else if (!isValidApp(targetApp)) {
    errors.push(`Invalid TARGET_APP: ${targetApp}`);
  } else {
    // Validate app-specific requirements
    const summary = getEnvVarSummary(targetApp);
    for (const missing of summary.missing) {
      errors.push(`Missing required environment variable: ${missing}`);
    }

    const mode = getExecutionMode(targetApp);

    // Desktop-specific validations
    if (mode.context === 'desktop') {
      if (process.platform !== 'win32') {
        warnings.push('Desktop automation requires Windows platform');
      }

      if (!process.env.WINAPPDRIVER_URL) {
        warnings.push('WINAPPDRIVER_URL not set, using default http://127.0.0.1:4723');
      }
    }

    // Worker count validation
    const workers = parseInt(process.env.PLAYWRIGHT_WORKERS || '1', 10);
    if (workers > mode.maxWorkers) {
      warnings.push(
        `PLAYWRIGHT_WORKERS (${workers}) exceeds recommended max (${mode.maxWorkers}) for ${targetApp}`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Print environment info to console
 */
export function printEnvironmentInfo(): void {
  const info = getEnvironmentInfo();

  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('                    ENVIRONMENT INFO');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  Provider:     ${info.provider}`);
  console.log(`  Type:         ${info.type}`);
  console.log(`  CI Mode:      ${info.isCI}`);
  console.log(`  Docker:       ${info.isDocker}`);
  console.log(`  Headless:     ${info.isHeadless}`);
  console.log('───────────────────────────────────────────────────────────────');
  console.log(`  Node:         ${info.nodeVersion}`);
  console.log(`  Platform:     ${info.platform}`);
  console.log(`  Architecture: ${info.arch}`);

  if (info.branch) {
    console.log('───────────────────────────────────────────────────────────────');
    console.log(`  Branch:       ${info.branch}`);
    if (info.commitSha) {
      console.log(`  Commit:       ${info.commitSha.substring(0, 8)}`);
    }
    if (info.buildId) {
      console.log(`  Build ID:     ${info.buildId}`);
    }
    if (info.runnerId) {
      console.log(`  Runner:       ${info.runnerId}`);
    }
  }

  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');
}

/**
 * Print environment variable summary
 */
export function printEnvVarSummary(app: AppName): void {
  const summary = getEnvVarSummary(app);

  console.log('');
  console.log(`Environment Variables for ${app.toUpperCase()}:`);
  console.log('───────────────────────────────────────────────────────────────');

  if (summary.present.length > 0) {
    console.log('  ✓ Present:');
    for (const v of summary.present) {
      console.log(`    - ${v}`);
    }
  }

  if (summary.missing.length > 0) {
    console.log('  ✗ Missing:');
    for (const v of summary.missing) {
      console.log(`    - ${v}`);
    }
  }

  if (summary.optional.length > 0) {
    console.log('  ○ Optional (set):');
    for (const v of summary.optional) {
      console.log(`    - ${v}`);
    }
  }

  console.log('───────────────────────────────────────────────────────────────');
  console.log(`  Status: ${summary.valid ? '✓ Valid' : '✗ Invalid'}`);
  console.log('');
}

/**
 * Get worker count based on environment
 */
export function getRecommendedWorkers(app: AppName): number {
  const mode = getExecutionMode(app);

  // Desktop tests are sequential
  if (mode.context === 'desktop') {
    return 1;
  }

  // Check explicit setting
  if (process.env.PLAYWRIGHT_WORKERS) {
    const workers = parseInt(process.env.PLAYWRIGHT_WORKERS, 10);
    return Math.min(workers, mode.maxWorkers);
  }

  // CI environments can use more workers
  if (isCI()) {
    return Math.min(4, mode.maxWorkers);
  }

  // Local development uses fewer workers
  return Math.min(2, mode.maxWorkers);
}

/**
 * Get timeout based on environment
 */
export function getRecommendedTimeout(app: AppName): number {
  const mode = getExecutionMode(app);

  // Check explicit setting
  if (process.env.TIMEOUT) {
    return parseInt(process.env.TIMEOUT, 10);
  }

  // CI environments may need longer timeouts
  if (isCI()) {
    return mode.defaultTimeout * 1.5;
  }

  return mode.defaultTimeout;
}
