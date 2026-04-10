/**
 * Desktop Driver Exports
 *
 * Central export point for all desktop automation components.
 *
 * @module drivers/desktop
 */

// Desktop Driver Adapter
export {
  DesktopDriverAdapter,
  type DesktopLocatorStrategy,
  type DesktopAppConfig,
} from './DesktopDriverAdapter';

// Session Manager
export {
  DesktopSessionManager,
  getDesktopSessionManager,
  type DesktopServerConfig,
  type WinAppDriverConfig,
  type SessionInfo,
} from './DesktopSessionManager';

// Appium Server Manager
export {
  AppiumServerManager,
  getAppiumServerManager,
  type AppiumServerConfig,
} from './AppiumServerManager';

// Appium Session (primary)
export {
  AppiumSession,
  createAppiumAppSession,
  launchAppViaAppium,
  attachToWindowViaAppium,
  type AppiumAppConfig,
} from './session';

// Appium Client (primary)
export {
  AppiumClient,
  createAppiumSession,
  type AppiumCapabilities,
} from './client';

// Appium Element
export {
  AppiumElement,
} from './client';

// Legacy WinAppDriver Session
export {
  WinAppDriverSession,
  createSession,
  launchApp,
  attachToWindow,
} from './session';

// Legacy WinAppDriver Client
export {
  WinAppDriverClient,
  createWinAppDriverSession,
  type WinAppDriverCapabilities,
} from './client';

// WinAppDriver Element & Keys (still used for key constants)
export {
  WinAppDriverElement,
  WinAppDriverKeys,
  type DesktopElement,
} from './client';

// Locator Parser
export {
  LocatorParser,
  getLocatorParser,
  parseDesktopLocator,
  type LocatorStrategy,
  type ParsedLocator,
} from './locators';
