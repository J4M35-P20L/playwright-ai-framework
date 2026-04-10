/**
 * Test Runner Configuration
 *
 * Unified configuration system for running tests across different apps.
 * Handles environment setup, cleanup, and execution coordination.
 *
 * @module config/execution/TestRunnerConfig
 */

import { type AppName, getExecutionMode, getSupportedApps, isValidApp } from './ExecutionMode';

/**
 * Browser options for web testing
 */
export type BrowserType = 'chromium' | 'firefox' | 'webkit' | 'chrome' | 'edge';

/**
 * Report format options
 */
export type ReportFormat = 'html' | 'json' | 'junit' | 'allure' | 'console';

/**
 * Test runner configuration
 */
export interface TestRunnerConfig {
  /** Target application */
  app: AppName;
  /** Browser for web tests */
  browser?: BrowserType;
  /** Headless mode */
  headless: boolean;
  /** Number of workers */
  workers: number;
  /** Retry count */
  retries: number;
  /** Timeout in ms */
  timeout: number;
  /** Tags to include */
  tags: string[];
  /** Tags to exclude */
  excludeTags: string[];
  /** Specific feature files or test files */
  testFiles: string[];
  /** Report formats */
  reporters: ReportFormat[];
  /** Output directory */
  outputDir: string;
  /** Screenshot on failure */
  screenshotOnFailure: boolean;
  /** Video recording */
  video: 'on' | 'off' | 'on-first-retry' | 'retain-on-failure';
  /** Trace recording */
  trace: 'on' | 'off' | 'on-first-retry' | 'retain-on-failure';
  /** Base URL override */
  baseUrl?: string;
  /** Environment variables */
  env: Record<string, string>;
  /** CI mode */
  ci: boolean;
  /** Debug mode */
  debug: boolean;
  /** Dry run (don't execute tests) */
  dryRun: boolean;
}

/**
 * Default configuration values
 */
const DEFAULT_CONFIG: Omit<TestRunnerConfig, 'app'> = {
  browser: 'chromium',
  headless: true,
  workers: 1,
  retries: 2,
  timeout: 30000,
  tags: [],
  excludeTags: [],
  testFiles: [],
  reporters: ['console', 'html'],
  outputDir: 'test-results',
  screenshotOnFailure: true,
  video: 'retain-on-failure',
  trace: 'retain-on-failure',
  env: {},
  ci: false,
  debug: false,
  dryRun: false,
};

/**
 * Create a test runner configuration
 */
export function createRunnerConfig(
  app: AppName,
  overrides: Partial<Omit<TestRunnerConfig, 'app'>> = {}
): TestRunnerConfig {
  const mode = getExecutionMode(app);

  return {
    ...DEFAULT_CONFIG,
    app,
    workers: mode.maxWorkers,
    timeout: mode.defaultTimeout,
    tags: mode.includeTags,
    excludeTags: mode.excludeTags,
    ...overrides,
  };
}

/**
 * Create configuration from environment variables
 */
export function createConfigFromEnv(): TestRunnerConfig {
  const app = (process.env.TARGET_APP?.toLowerCase() || 'app') as AppName;

  if (!isValidApp(app)) {
    throw new Error(`Invalid TARGET_APP: ${app}. Valid apps: ${getSupportedApps().join(', ')}`);
  }

  return createRunnerConfig(app, {
    headless: process.env.HEADLESS !== 'false',
    workers: parseInt(process.env.WORKERS || '1', 10),
    retries: parseInt(process.env.RETRIES || '2', 10),
    timeout: parseInt(process.env.TIMEOUT || '30000', 10),
    ci: process.env.CI === 'true',
    debug: process.env.DEBUG === 'true',
    dryRun: process.env.DRY_RUN === 'true',
    baseUrl: process.env.BASE_URL,
  });
}

/**
 * Create configuration for CI environment
 */
export function createCIConfig(app: AppName): TestRunnerConfig {
  return createRunnerConfig(app, {
    headless: true,
    ci: true,
    reporters: ['console', 'junit', 'allure'],
    screenshotOnFailure: true,
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  });
}

/**
 * Create configuration for local development
 */
export function createLocalConfig(app: AppName): TestRunnerConfig {
  return createRunnerConfig(app, {
    headless: false,
    ci: false,
    workers: 1,
    reporters: ['console', 'html'],
    debug: true,
  });
}

/**
 * Merge multiple configurations
 */
export function mergeConfigs(
  base: TestRunnerConfig,
  ...overrides: Partial<TestRunnerConfig>[]
): TestRunnerConfig {
  let config = { ...base };

  for (const override of overrides) {
    config = {
      ...config,
      ...override,
      tags: [...(config.tags || []), ...(override.tags || [])],
      excludeTags: [...(config.excludeTags || []), ...(override.excludeTags || [])],
      reporters: override.reporters || config.reporters,
      env: { ...config.env, ...override.env },
    };
  }

  return config;
}

/**
 * Validate runner configuration
 */
export function validateConfig(config: TestRunnerConfig): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!isValidApp(config.app)) {
    errors.push(`Invalid app: ${config.app}`);
  }

  if (config.workers < 1) {
    errors.push('Workers must be at least 1');
  }

  if (config.timeout < 1000) {
    errors.push('Timeout must be at least 1000ms');
  }

  if (config.retries < 0) {
    errors.push('Retries cannot be negative');
  }

  const mode = getExecutionMode(config.app);

  // Check required environment variables
  for (const envVar of mode.requiredEnvVars) {
    if (!process.env[envVar] && !config.env[envVar]) {
      errors.push(`Missing required environment variable: ${envVar}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Convert configuration to environment variables
 */
export function configToEnv(config: TestRunnerConfig): Record<string, string> {
  return {
    TARGET_APP: config.app,
    HEADLESS: config.headless.toString(),
    WORKERS: config.workers.toString(),
    RETRIES: config.retries.toString(),
    TIMEOUT: config.timeout.toString(),
    CI: config.ci.toString(),
    DEBUG: config.debug.toString(),
    DRY_RUN: config.dryRun.toString(),
    ...(config.baseUrl && { BASE_URL: config.baseUrl }),
    ...config.env,
  };
}

/**
 * Convert configuration to CLI arguments
 */
export function configToArgs(config: TestRunnerConfig): string[] {
  const args: string[] = [];
  const mode = getExecutionMode(config.app);

  if (mode.framework === 'cucumber' || mode.framework === 'both') {
    // Cucumber arguments
    args.push('--config', `config/cucumber/cucumber.${config.app}.js`);

    if (config.tags.length > 0) {
      args.push('--tags', config.tags.join(' and '));
    }

    if (config.excludeTags.length > 0) {
      const excludeExpr = config.excludeTags.map(t => `not ${t}`).join(' and ');
      args.push('--tags', excludeExpr);
    }

    if (config.retries > 0) {
      args.push('--retry', config.retries.toString());
    }

    if (config.dryRun) {
      args.push('--dry-run');
    }

    if (config.testFiles.length > 0) {
      args.push(...config.testFiles);
    }
  } else {
    // Playwright arguments
    args.push('--project', config.app);

    if (config.workers > 1) {
      args.push('--workers', config.workers.toString());
    }

    if (config.retries > 0) {
      args.push('--retries', config.retries.toString());
    }

    if (config.timeout) {
      args.push('--timeout', config.timeout.toString());
    }

    if (config.tags.length > 0) {
      args.push('--grep', config.tags.join('|'));
    }

    for (const reporter of config.reporters) {
      args.push('--reporter', reporter);
    }

    if (config.testFiles.length > 0) {
      args.push(...config.testFiles);
    }
  }

  return args;
}

/**
 * Print configuration summary
 */
export function printConfig(config: TestRunnerConfig): void {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('                  TEST RUNNER CONFIGURATION');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  App:        ${config.app.toUpperCase()}`);
  console.log(`  Browser:    ${config.browser || 'N/A'}`);
  console.log(`  Headless:   ${config.headless}`);
  console.log(`  Workers:    ${config.workers}`);
  console.log(`  Retries:    ${config.retries}`);
  console.log(`  Timeout:    ${config.timeout}ms`);
  console.log(`  CI Mode:    ${config.ci}`);
  console.log(`  Debug:      ${config.debug}`);
  console.log('───────────────────────────────────────────────────────────────');
  console.log(`  Tags:       ${config.tags.join(', ') || 'none'}`);
  console.log(`  Exclude:    ${config.excludeTags.join(', ') || 'none'}`);
  console.log(`  Reporters:  ${config.reporters.join(', ')}`);
  console.log(`  Output:     ${config.outputDir}`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');
}

/**
 * Configuration presets for common scenarios
 */
export const ConfigPresets = {
  /**
   * Quick smoke test configuration
   */
  smoke: (app: AppName): TestRunnerConfig =>
    createRunnerConfig(app, {
      tags: ['@smoke'],
      workers: 1,
      retries: 0,
      timeout: 60000,
    }),

  /**
   * Full regression configuration
   */
  regression: (app: AppName): TestRunnerConfig =>
    createRunnerConfig(app, {
      tags: ['@regression'],
      workers: 4,
      retries: 2,
      timeout: 120000,
    }),

  /**
   * Critical path configuration
   */
  critical: (app: AppName): TestRunnerConfig =>
    createRunnerConfig(app, {
      tags: ['@critical'],
      workers: 1,
      retries: 3,
      timeout: 180000,
    }),

  /**
   * Debug configuration
   */
  debug: (app: AppName): TestRunnerConfig =>
    createRunnerConfig(app, {
      headless: false,
      workers: 1,
      retries: 0,
      debug: true,
      video: 'on',
      trace: 'on',
    }),
};
