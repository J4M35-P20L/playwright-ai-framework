/**
 * Shared Module
 *
 * Core shared infrastructure for the automation framework.
 * Provides types, constants, drivers, pages, utilities, services,
 * infrastructure, and agent components for use across all applications.
 *
 * NOTE: We use explicit re-exports (not `export *`) for modules that have
 * overlapping names (types/drivers, utils/infrastructure, services/agent).
 *
 * @module shared
 */

// Types — canonical definitions for shared interfaces
export * from './types';

// Constants
export * from './constants';

// Core Drivers — re-export without duplicating types already in ./types
// (ClickOptions, FillOptions, WaitOptions, ElementLocator, ElementInfo are in types/driver.types.ts)
export {
  AutomationDriver,
  parseLocator,
  locatorToString,
  DriverError,
  DriverErrorCode,
  isDriverError,
  wrapError,
  DriverLifecycle,
  DriverHealthStatus,
  SessionConfig,
  DEFAULT_SESSION_CONFIG,
  createHealthStatus,
  calculateHealthState,
  WebDriverAdapter,
  DesktopDriverAdapter,
  type DesktopAppConfig,
  DesktopSessionManager,
  type DesktopServerConfig,
  type WinAppDriverConfig,
  type SessionInfo,
  AppiumServerManager,
  getAppiumServerManager,
  type AppiumServerConfig,
  AppiumClient,
  createAppiumSession,
  type AppiumCapabilities,
  AppiumElement,
  AppiumSession,
  createAppiumAppSession,
  launchAppViaAppium,
  attachToWindowViaAppium,
  type AppiumAppConfig,
  WinAppDriverClient,
  createWinAppDriverSession,
  type WinAppDriverCapabilities,
  DesktopElement,
  WinAppDriverElement,
  WinAppDriverKeys,
  WinAppDriverSession,
  createSession,
  launchApp,
  attachToWindow,
  LocatorParser,
  getLocatorParser,
  parseDesktopLocator,
  type ParsedLocator,
  DriverFactory,
  HybridDriverManager,
  createHybridManager,
  type DriverConfig,
  type AppDriverConfig,
} from './core/drivers';

// Core Pages
export * from './core/pages';

// Utilities — re-export without duplicating Logger types already in infrastructure
export {
  logger,
  createLogger,
  setGlobalLogLevel,
  waitFor,
  findFirstMatch,
  clickFirstMatch,
  fillFirstMatch,
  waitForAny,
  BrowserCleanup,
} from './utils';

// Services
export * from './services';

// Infrastructure — re-export explicitly to avoid Logger/LogLevel collisions with utils
export {
  ReportingAdapter,
  getReporter,
  resetReporter,
} from './infrastructure';

// Configuration
export {
  EnvironmentConfig,
  envConfig,
  getAutomationConfig,
  isDesktopMode,
  isWebMode,
  isHybridMode,
  defaultConfig,
  type ExecutionMode,
  type AutomationConfig,
  EXECUTION_MODES,
  getExecutionMode,
  resolveExecutionModeFromEnv,
  validateEnvVars,
  getSupportedApps,
  isValidApp,
  getDefaultApp,
  ExecutionModeResolver,
  getResolver,
  resolveExecution,
} from './config';
