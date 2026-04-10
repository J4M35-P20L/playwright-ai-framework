/**
 * Execution Configuration Exports
 *
 * @module config/execution
 */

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
} from './ExecutionMode';

export {
  type ResolutionSource,
  type ResolvedExecution,
  type ResolutionOptions,
  ExecutionModeResolver,
  getResolver,
  resolveExecution,
} from './ExecutionModeResolver';

export {
  ParallelExecutionManager,
  getParallelExecutionManager,
  runAppTests,
  runAllAppsTests,
  type WorkerStatus,
  type TestResult,
  type WorkerResult,
  type WorkerConfig,
  type ExecutionPlan,
  type ExecutionSummary,
  type ManagerConfig,
} from './ParallelExecutionManager';

export {
  type BrowserType,
  type ReportFormat,
  type TestRunnerConfig,
  createRunnerConfig,
  createConfigFromEnv,
  createCIConfig,
  createLocalConfig,
  mergeConfigs,
  validateConfig,
  configToEnv,
  configToArgs,
  printConfig,
  ConfigPresets,
} from './TestRunnerConfig';

export {
  type CIProvider,
  type EnvironmentType,
  type EnvironmentInfo,
  type EnvVarSummary,
  detectCIProvider,
  isCI,
  isDocker,
  shouldRunHeadless,
  getEnvironmentInfo,
  getEnvVarSummary,
  getAllEnvVarSummaries,
  setupEnvironment,
  applyEnvironment,
  validateEnvironment,
  printEnvironmentInfo,
  printEnvVarSummary,
  getRecommendedWorkers,
  getRecommendedTimeout,
} from './EnvironmentUtils';
