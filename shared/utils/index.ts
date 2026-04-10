/**
 * Shared Utilities Module
 *
 * Common utilities for automation framework.
 *
 * @module shared/utils
 */

// Selector Helper (Web)
export {
  findFirstMatch,
  clickFirstMatch,
  fillFirstMatch,
  waitForAny,
  textSelector,
  roleSelector,
  testIdSelector,
  dataAttributeSelector,
  ariaSelector,
  type SelectorOptions,
} from './selector-helper';

// Browser Cleanup (Web)
export { BrowserCleanup, type CleanupContext } from './browser-cleanup';

// Logger
export {
  Logger,
  LogLevel,
  createLogger,
  setGlobalLogLevel,
  logger,
  type LogEntry,
  type LoggerConfig,
} from './logger';

// Wait Utilities
export {
  waitFor,
  waitForValue,
  retry,
  retryWhile,
  sleep,
  pause,
  withTimeout,
  debounce,
  throttle,
  type WaitForOptions,
  type RetryOptions,
} from './wait';

// UI Tree Dumper (Desktop)
export {
  dumpScreen,
  dumpExists,
  loadDump,
  parsePageSource,
  correlateLabelsToFields,
  getRecommendedLocator,
  getInteractiveElements,
  getEditFields,
  findByLabel,
  findByAutomationId,
  type UIElement,
  type UIElementPosition,
  type DumpResult,
  type DumpSummary,
  type DumpableDriver,
} from './ui-tree-dumper';
