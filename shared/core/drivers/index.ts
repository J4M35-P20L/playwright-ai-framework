/**
 * Shared Drivers Module
 *
 * Unified automation driver infrastructure for web and desktop contexts.
 *
 * @module shared/core/drivers
 */

// Interfaces
export {
  AutomationDriver,
  ClickOptions,
  FillOptions,
  WaitOptions,
  ElementLocator,
  ElementInfo,
  parseLocator,
  locatorToString,
} from './interfaces/AutomationDriver';

export {
  DriverError,
  DriverErrorCode,
  isDriverError,
  wrapError,
} from './interfaces/DriverError';

export {
  DriverLifecycle,
  DriverHealthStatus,
  SessionConfig,
  DEFAULT_SESSION_CONFIG,
  createHealthStatus,
  calculateHealthState,
} from './interfaces/DriverLifecycle';

// Web Driver
export { WebDriverAdapter } from './web/WebDriverAdapter';

// Desktop Driver Adapter
export { DesktopDriverAdapter } from './desktop/DesktopDriverAdapter';
export type { DesktopAppConfig } from './desktop/DesktopDriverAdapter';

// Desktop Session Manager
export { DesktopSessionManager } from './desktop/DesktopSessionManager';
export type { DesktopServerConfig, WinAppDriverConfig, SessionInfo } from './desktop/DesktopSessionManager';

// Appium Server Manager
export {
  AppiumServerManager,
  getAppiumServerManager,
} from './desktop/AppiumServerManager';
export type { AppiumServerConfig } from './desktop/AppiumServerManager';

// Appium Client
export {
  AppiumClient,
  createAppiumSession,
} from './desktop/client/AppiumClient';
export type { AppiumCapabilities } from './desktop/client/AppiumClient';

// Appium Element
export { AppiumElement } from './desktop/client/AppiumElement';

// Appium Session
export {
  AppiumSession,
  createAppiumAppSession,
  launchAppViaAppium,
  attachToWindowViaAppium,
} from './desktop/session/AppiumSession';
export type { AppiumAppConfig } from './desktop/session/AppiumSession';

// Legacy WinAppDriver Client (backward compatibility)
export {
  WinAppDriverClient,
  createWinAppDriverSession,
  type WinAppDriverCapabilities,
} from './desktop/client/WinAppDriverClient';

export {
  DesktopElement,
  WinAppDriverElement,
  WinAppDriverKeys,
} from './desktop/client/WinAppDriverElement';

// Legacy WinAppDriver Session (backward compatibility)
export {
  WinAppDriverSession,
  createSession,
  launchApp,
  attachToWindow,
} from './desktop/session/WinAppDriverSession';

// Desktop Locators
export {
  LocatorParser,
  getLocatorParser,
  parseDesktopLocator,
  type LocatorStrategy as DesktopLocatorStrategy,
  type ParsedLocator,
} from './desktop/locators/LocatorParser';

// Factory
export {
  DriverFactory,
  HybridDriverManager,
  createHybridManager,
  type AutomationContext,
  type DriverConfig,
  type AppDriverConfig,
} from './DriverFactory';
