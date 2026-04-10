/**
 * Execution Mode Configuration
 *
 * Defines execution modes for registered applications.
 * Apps register themselves at startup — no hardcoded app list.
 *
 * @module config/execution/ExecutionMode
 */

/**
 * Supported application names (extensible — any string)
 */
export type AppName = string;

/**
 * Execution context types
 */
export type ExecutionContext = 'web' | 'desktop' | 'hybrid';

/**
 * Test framework options
 */
export type TestFramework = 'playwright' | 'cucumber' | 'both';

/**
 * Execution mode configuration for an application
 */
export interface ExecutionModeConfig {
  /** Application name */
  app: AppName;
  /** Execution context */
  context: ExecutionContext;
  /** Test framework(s) to use */
  framework: TestFramework;
  /** Feature files path pattern */
  featuresPath: string;
  /** Steps path pattern */
  stepsPath: string;
  /** Page objects path */
  pageObjectsPath: string;
  /** Test data path */
  testDataPath: string;
  /** Base URL (for web) */
  baseUrl?: string;
  /** App path (for desktop) */
  appPath?: string;
  /** Required environment variables */
  requiredEnvVars: string[];
  /** Default timeout in ms */
  defaultTimeout: number;
  /** Max parallel workers */
  maxWorkers: number;
  /** Tags to include */
  includeTags: string[];
  /** Tags to exclude */
  excludeTags: string[];
}

/**
 * Mutable registry of execution modes.
 * Apps register themselves via registerExecutionMode().
 */
export const EXECUTION_MODES: Record<AppName, ExecutionModeConfig> = {};

/**
 * Register an execution mode for an app.
 * Call this from each app's config/index.ts.
 */
export function registerExecutionMode(config: ExecutionModeConfig): void {
  EXECUTION_MODES[config.app] = config;
}

/**
 * Get execution mode configuration for an app
 */
export function getExecutionMode(app: AppName): ExecutionModeConfig {
  const mode = EXECUTION_MODES[app];
  if (!mode) {
    throw new Error(
      `Unknown app: ${app}. Registered apps: ${Object.keys(EXECUTION_MODES).join(', ') || '(none)'}`
    );
  }
  return mode;
}

/**
 * Resolve execution mode from environment variable
 */
export function resolveExecutionModeFromEnv(): ExecutionModeConfig | null {
  const app = process.env.TARGET_APP?.toLowerCase();
  if (app && EXECUTION_MODES[app]) {
    return EXECUTION_MODES[app];
  }
  return null;
}

/**
 * Validate required environment variables for execution mode
 */
export function validateEnvVars(
  mode: ExecutionModeConfig
): { valid: boolean; missing: string[] } {
  const missing = mode.requiredEnvVars.filter((v) => !process.env[v]);
  return {
    valid: missing.length === 0,
    missing,
  };
}

/**
 * Get all registered app names
 */
export function getSupportedApps(): AppName[] {
  return Object.keys(EXECUTION_MODES);
}

/**
 * Check if an app name is registered
 */
export function isValidApp(app: string): boolean {
  return app in EXECUTION_MODES;
}

/**
 * Get the default app name
 */
export function getDefaultApp(): AppName {
  const apps = getSupportedApps();
  return apps[0] || 'app';
}
