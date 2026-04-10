/**
 * Desktop Client Exports
 *
 * Appium and WinAppDriver client components for Windows desktop automation.
 *
 * @module drivers/desktop/client
 */

// Appium Client (primary)
export {
  AppiumClient,
  createAppiumSession,
  type AppiumCapabilities,
} from './AppiumClient';

// Appium Element (primary)
export {
  AppiumElement,
  type WdioElement,
} from './AppiumElement';

// Legacy WinAppDriver exports (for backward compatibility)
export {
  WinAppDriverElement,
  WinAppDriverKeys,
  type DesktopElement,
} from './WinAppDriverElement';

export {
  WinAppDriverClient,
  createWinAppDriverSession,
  type WinAppDriverCapabilities,
} from './WinAppDriverClient';
