/**
 * Desktop Session Exports
 *
 * Session lifecycle management for Appium and WinAppDriver.
 *
 * @module drivers/desktop/session
 */

// Appium Session (primary)
export {
  AppiumSession,
  createAppiumAppSession,
  launchAppViaAppium,
  attachToWindowViaAppium,
  type AppiumAppConfig,
} from './AppiumSession';

// Legacy WinAppDriver session exports (for backward compatibility)
export {
  WinAppDriverSession,
  createSession,
  launchApp,
  attachToWindow,
  type DesktopAppConfig,
} from './WinAppDriverSession';
