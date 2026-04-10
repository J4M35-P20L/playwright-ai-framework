/**
 * Configuration exports
 *
 * @module config
 */

// Environment configuration
export {
  EnvironmentConfig,
  envConfig,
  type EnvironmentName,
  type AuthConfig,
  type EnvironmentSettings,
} from './environment';

// Environment resolver (per-app .env file loading)
export {
  resolveEnvironment,
  getTestEnvironment,
  hasEnvironmentFile,
  type TestEnvironment,
} from './envResolver';

// Automation configuration (legacy)
export {
  getAutomationConfig,
  isDesktopMode,
  isWebMode,
  isHybridMode,
  defaultConfig,
  type ExecutionMode,
  type AutomationConfig,
} from './automation.config';

// Execution mode configuration (new)
export {
  type AppName,
  type ExecutionContext,
  type TestFramework,
  type ExecutionModeConfig,
  EXECUTION_MODES,
  getExecutionMode,
  resolveExecutionModeFromEnv,
  validateEnvVars,
  getSupportedApps,
  isValidApp,
  getDefaultApp,
  type ResolutionSource,
  type ResolvedExecution,
  type ResolutionOptions,
  ExecutionModeResolver,
  getResolver,
  resolveExecution,
} from './execution';
