/**
 * Desktop Driver Adapter
 *
 * Implements the unified AutomationDriver interface for Windows desktop automation.
 * Uses Appium + Windows Driver via the extracted session and client components.
 *
 * @module drivers/desktop/DesktopDriverAdapter
 */

import {
  AutomationDriver,
  ElementLocator,
  ElementInfo,
  ClickOptions,
  FillOptions,
  WaitOptions,
  parseLocator,
} from '../interfaces/AutomationDriver';
import {
  DriverLifecycle,
  DriverHealthStatus,
  createHealthStatus,
} from '../interfaces/DriverLifecycle';
import { DriverError, DriverErrorCode } from '../interfaces/DriverError';
import { AppiumSession, type AppiumAppConfig } from './session/AppiumSession';
import { type DesktopElement, WinAppDriverKeys } from './client/WinAppDriverElement';
import { getLocatorParser } from './locators/LocatorParser';

/**
 * Desktop app configuration.
 * Preserves backward compatibility with the WinAppDriverSession config shape.
 */
export interface DesktopAppConfig {
  /** Path to the application executable */
  appPath?: string;
  /** Application arguments */
  appArguments?: string;
  /** Window handle to attach to (for attaching to running app) */
  appTopLevelWindow?: string;
  /** Server URL (Appium server) */
  serverUrl?: string;
  /** Session timeout in ms */
  timeout?: number;
  /** @deprecated No longer needed with Appium. Ignored. */
  deviceName?: string;
  /** Platform name */
  platformName?: string;
  /** Working directory for the app */
  appWorkingDir?: string;
}

/**
 * Desktop locator strategies supported by WinAppDriver
 */
export type DesktopLocatorStrategy =
  | 'AutomationId'
  | 'Name'
  | 'ClassName'
  | 'AccessibilityId'
  | 'XPath'
  | 'TagName'
  | 'Id';

/**
 * Desktop Driver Adapter
 *
 * Wraps Appium session to implement the unified AutomationDriver interface.
 * Enables desktop application automation with the same API as web automation.
 */
export class DesktopDriverAdapter implements AutomationDriver, DriverLifecycle {
  readonly driverType = 'desktop' as const;
  readonly driverName = 'Appium';

  private session: AppiumSession | null = null;
  private readonly config: DesktopAppConfig;
  private readonly defaultTimeout: number;
  private readonly locatorParser = getLocatorParser();

  /**
   * Create a desktop driver adapter
   *
   * @param config - Desktop app configuration
   */
  constructor(config: DesktopAppConfig) {
    this.config = {
      serverUrl: 'http://127.0.0.1:4723',
      platformName: 'Windows',
      timeout: 30000,
      ...config,
    };
    this.defaultTimeout = this.config.timeout || 30000;
  }

  // ─────────────────────────────────────────────
  // Lifecycle Methods
  // ─────────────────────────────────────────────

  /**
   * Initialize the driver and create an Appium session
   */
  async initialize(): Promise<void> {
    if (this.session) {
      throw new DriverError(
        'Driver already initialized',
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    }

    try {
      this.session = new AppiumSession(this.config);
      await this.session.initialize();
      console.log(`DesktopDriverAdapter: Connected to ${this.config.appPath || 'existing window'}`);
    } catch (error) {
      this.session = null;
      throw error instanceof DriverError
        ? error
        : new DriverError(
            `Failed to initialize: ${error instanceof Error ? error.message : String(error)}`,
            DriverErrorCode.SESSION_CREATION_FAILED,
            'desktop',
            false
          );
    }
  }

  /**
   * Close the driver and session
   */
  async close(): Promise<void> {
    if (this.session) {
      try {
        await this.session.close();
      } catch (error) {
        console.warn('DesktopDriverAdapter: Error closing session:', error);
      }
      this.session = null;
    }
  }

  /**
   * Re-attach to a new window handle.
   *
   * Closes the current Appium session (without killing the app) and creates
   * a new session attached to the given window handle. This is needed when
   * the app replaces its main window (e.g., the app closes the login window
   * and opens the main application window with a different handle).
   *
   * After re-attach, child windows/dialogs of the new window are visible
   * to getWindowHandles() and element searches.
   */
  async reattachToWindow(hexHandle: string): Promise<void> {
    console.log(`DesktopDriverAdapter: Re-attaching to window ${hexHandle}...`);

    // Delete the old session without closing the app window
    if (this.session) {
      try {
        await this.session.getClient().deleteSession();
      } catch {
        // Session may already be gone
      }
      this.session = null;
    }

    // Create a new session attached to the specified window
    const newConfig = {
      ...this.config,
      appPath: undefined, // Don't launch a new app
      appTopLevelWindow: hexHandle,
    };

    this.session = new AppiumSession(newConfig);
    await this.session.initialize();
    console.log(`DesktopDriverAdapter: Re-attached to window ${hexHandle}`);
  }

  /**
   * Check if the driver is connected
   */
  isConnected(): boolean {
    return this.session?.isConnected() ?? false;
  }

  /**
   * Get health status
   */
  getHealthStatus(): DriverHealthStatus {
    return this.session?.getHealthStatus() ?? createHealthStatus();
  }

  /**
   * Attempt to recover the session
   */
  async recover(): Promise<boolean> {
    return this.session?.recover() ?? false;
  }

  // ─────────────────────────────────────────────
  // Locator Conversion
  // ─────────────────────────────────────────────

  /**
   * Convert locator to desktop selector format
   */
  private toSelector(locator: ElementLocator | string): string {
    const parsed = typeof locator === 'string' ? parseLocator(locator) : locator;
    return this.locatorParser.toSelectorString(parsed.strategy, parsed.value);
  }

  /**
   * Get element using locator
   * Ensures app window is focused before searching
   */
  private async getElement(locator: ElementLocator | string): Promise<DesktopElement> {
    this.ensureSession();

    // Ensure we're searching within the correct window context
    await this.ensureAppWindowFocused();

    const selector = this.toSelector(locator);
    return await this.session!.$(selector);
  }

  /**
   * Ensure the application window is focused before element operations.
   * After login, the original window closes and a new one opens — the old handle
   * becomes stale ("Currently selected window has been closed"). This method
   * validates the current handle first and only switches if needed.
   *
   * Uses raw HTTP calls as a fallback because WebdriverIO's getWindowHandles()
   * can itself throw when the current window context is stale on Windows Driver.
   */
  private async ensureAppWindowFocused(): Promise<void> {
    try {
      // First, check if the current window is still valid
      try {
        await this.session!.getClient().getTitle();
        return; // Current window is fine, no switch needed
      } catch {
        // Current window is stale — need to find a valid one
      }

      // WebdriverIO's getWindowHandles() may also fail when the window is stale,
      // so use a raw HTTP request to the Appium session endpoint
      const handles = await this.getWindowHandlesRaw();
      if (handles.length > 0) {
        // Switch to the last handle (most recently opened window)
        const targetHandle = handles[handles.length - 1];
        await this.switchToWindowRaw(targetHandle);
        console.log(`DesktopDriverAdapter: Switched to window handle ${targetHandle} (${handles.length} available)`);
      }
    } catch (error) {
      // Log but don't fail - some scenarios may not have window handles
      console.warn('DesktopDriverAdapter: Could not verify window focus:', error);
    }
  }

  /**
   * Get window handles via raw HTTP request to bypass WebdriverIO error handling
   */
  private async getWindowHandlesRaw(): Promise<string[]> {
    const browser = this.session!.getClient().getBrowser();
    const { protocol, hostname, port } = browser.options;
    const baseUrl = `${protocol}://${hostname}:${port}`;
    const url = `${baseUrl}/session/${browser.sessionId}/window/handles`;

    const response = await fetch(url);
    const json = await response.json() as { value: string[] };
    return json.value || [];
  }

  /**
   * Switch to a window via raw HTTP request to bypass WebdriverIO error handling
   */
  private async switchToWindowRaw(handle: string): Promise<void> {
    const browser = this.session!.getClient().getBrowser();
    const { protocol, hostname, port } = browser.options;
    const baseUrl = `${protocol}://${hostname}:${port}`;
    const url = `${baseUrl}/session/${browser.sessionId}/window`;

    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle }),
    });
  }

  /**
   * Get all matching elements
   */
  private async getElements(locator: ElementLocator | string): Promise<DesktopElement[]> {
    this.ensureSession();
    const selector = this.toSelector(locator);
    return await this.session!.$$(selector);
  }

  /**
   * Ensure session is initialized
   */
  private ensureSession(): void {
    if (!this.session) {
      throw new DriverError(
        'Driver not initialized. Call initialize() first.',
        DriverErrorCode.SESSION_NOT_INITIALIZED,
        'desktop',
        false
      );
    }
  }

  // ─────────────────────────────────────────────
  // Element Actions
  // ─────────────────────────────────────────────

  async click(locator: ElementLocator | string, options?: ClickOptions): Promise<void> {
    const element = await this.getElement(locator);

    if (options?.clickCount === 2) {
      await element.doubleClick();
    } else {
      await element.click();
    }
  }

  async doubleClick(locator: ElementLocator | string): Promise<void> {
    const element = await this.getElement(locator);
    await element.doubleClick();
  }

  async rightClick(locator: ElementLocator | string): Promise<void> {
    const element = await this.getElement(locator);
    // Note: Actual right-click requires Actions API
    await element.click();
    console.warn('DesktopDriverAdapter: Right-click requires Actions API implementation');
  }

  async fill(locator: ElementLocator | string, value: string, options?: FillOptions): Promise<void> {
    const element = await this.getElement(locator);
    const locatorStr = typeof locator === 'string' ? locator : `${locator.strategy}=${locator.value}`;

    // Get current value of the field
    let currentValue = '';
    try {
      currentValue = await element.getValue();
      console.log(`DesktopDriverAdapter: Field "${locatorStr}" current value: "${currentValue}"`);
    } catch (e) {
      console.log(`DesktopDriverAdapter: Could not read field value, will attempt to fill`);
    }

    // Check if current value matches expected value
    if (currentValue === value) {
      console.log(`DesktopDriverAdapter: Field "${locatorStr}" already has correct value "${value}", skipping`);
      return;
    }

    // Current value is different or empty, need to enter data
    console.log(`DesktopDriverAdapter: Filling field "${locatorStr}" with "${value}"`);

    // Clear the field first (unless explicitly disabled)
    if (options?.clear !== false) {
      try {
        await element.clearValue();
        console.log(`DesktopDriverAdapter: Cleared field "${locatorStr}"`);
      } catch (e) {
        console.warn(`DesktopDriverAdapter: Could not clear field "${locatorStr}": ${e}`);
      }
    }

    // Enter the value
    await element.setValue(value);

    // Verify the value was entered correctly
    try {
      await this.pause(200); // Wait for UI to update
      const newValue = await element.getValue();
      if (newValue === value) {
        console.log(`DesktopDriverAdapter: Successfully entered "${value}" in field "${locatorStr}"`);
      } else {
        console.warn(`DesktopDriverAdapter: Value mismatch! Expected "${value}", got "${newValue}"`);
      }
    } catch (e) {
      console.log(`DesktopDriverAdapter: Could not verify field value after entry`);
    }
  }

  async clear(locator: ElementLocator | string): Promise<void> {
    const element = await this.getElement(locator);
    await element.clearValue();
  }

  async type(locator: ElementLocator | string, text: string, options?: FillOptions): Promise<void> {
    const element = await this.getElement(locator);

    if (options?.delay) {
      // Type character by character with delay using element-level input
      await element.click();
      for (const char of text) {
        // Send each character directly to the element
        await element.setValue(char);
        await this.pause(options.delay);
      }
    } else {
      // Use element.setValue() which includes focus verification
      await element.setValue(text);
    }
  }

  async press(key: string): Promise<void> {
    this.ensureSession();

    // Map common key names to WinAppDriver format
    const keyMap: Record<string, string> = {
      Enter: WinAppDriverKeys.ENTER,
      Tab: WinAppDriverKeys.TAB,
      Escape: WinAppDriverKeys.ESCAPE,
      Backspace: WinAppDriverKeys.BACKSPACE,
      Delete: WinAppDriverKeys.DELETE,
      ArrowUp: WinAppDriverKeys.ARROW_UP,
      ArrowDown: WinAppDriverKeys.ARROW_DOWN,
      ArrowLeft: WinAppDriverKeys.ARROW_LEFT,
      ArrowRight: WinAppDriverKeys.ARROW_RIGHT,
      Control: WinAppDriverKeys.CONTROL,
      Alt: WinAppDriverKeys.ALT,
      Shift: WinAppDriverKeys.SHIFT,
      F1: WinAppDriverKeys.F1,
      F2: WinAppDriverKeys.F2,
      F3: WinAppDriverKeys.F3,
      F4: WinAppDriverKeys.F4,
      F5: WinAppDriverKeys.F5,
    };

    const mappedKey = keyMap[key] || key;
    await this.session!.keys(mappedKey);
  }

  async hover(locator: ElementLocator | string): Promise<void> {
    const element = await this.getElement(locator);
    const location = await element.getLocation();
    console.warn(`DesktopDriverAdapter: Hover simulated at (${location.x}, ${location.y})`);
  }

  async select(
    locator: ElementLocator | string,
    value: string | { label?: string; index?: number }
  ): Promise<void> {
    const element = await this.getElement(locator);
    await element.click();

    // Wait for dropdown to open
    await this.pause(500);

    const selector =
      typeof value === 'string' ? `[name="${value}"]` : value.label ? `[name="${value.label}"]` : null;

    if (selector) {
      const option = await this.session!.$(selector);
      await option.click();
    }
  }

  async check(locator: ElementLocator | string): Promise<void> {
    const element = await this.getElement(locator);
    const isChecked = (await element.getAttribute('Toggle.ToggleState')) === '1';

    if (!isChecked) {
      await element.click();
    }
  }

  async uncheck(locator: ElementLocator | string): Promise<void> {
    const element = await this.getElement(locator);
    const isChecked = (await element.getAttribute('Toggle.ToggleState')) === '1';

    if (isChecked) {
      await element.click();
    }
  }

  // ─────────────────────────────────────────────
  // Element Queries
  // ─────────────────────────────────────────────

  async getText(locator: ElementLocator | string): Promise<string> {
    const element = await this.getElement(locator);
    return await element.getText();
  }

  async getValue(locator: ElementLocator | string): Promise<string> {
    const element = await this.getElement(locator);
    return await element.getValue();
  }

  async getAttribute(locator: ElementLocator | string, attribute: string): Promise<string | null> {
    const element = await this.getElement(locator);
    return await element.getAttribute(attribute);
  }

  async isVisible(locator: ElementLocator | string): Promise<boolean> {
    try {
      const element = await this.getElement(locator);
      return await element.isDisplayed();
    } catch {
      return false;
    }
  }

  async isEnabled(locator: ElementLocator | string): Promise<boolean> {
    try {
      const element = await this.getElement(locator);
      return await element.isEnabled();
    } catch {
      return false;
    }
  }

  async exists(locator: ElementLocator | string): Promise<boolean> {
    try {
      const element = await this.getElement(locator);
      return await element.isExisting();
    } catch {
      return false;
    }
  }

  async getElementInfo(locator: ElementLocator | string): Promise<ElementInfo> {
    const element = await this.getElement(locator);

    const [text, isVisible, isEnabled, location, size] = await Promise.all([
      element.getText(),
      element.isDisplayed(),
      element.isEnabled(),
      element.getLocation(),
      element.getSize(),
    ]);

    const controlType = await element.getAttribute('ControlType');
    const value = await element.getAttribute('Value.Value');

    return {
      tagName: controlType || 'unknown',
      text,
      value: value || '',
      isVisible,
      isEnabled,
      boundingBox: {
        x: location.x,
        y: location.y,
        width: size.width,
        height: size.height,
      },
      attributes: {},
    };
  }

  async count(locator: ElementLocator | string): Promise<number> {
    const elements = await this.getElements(locator);
    return elements.length;
  }

  // ─────────────────────────────────────────────
  // Waiting
  // ─────────────────────────────────────────────

  async waitFor(locator: ElementLocator | string, options?: WaitOptions): Promise<void> {
    const element = await this.getElement(locator);
    const timeout = options?.timeout || this.defaultTimeout;

    switch (options?.state) {
      case 'hidden':
        await element.waitForDisplayed({ timeout, reverse: true });
        break;
      case 'enabled':
        await element.waitForEnabled({ timeout });
        break;
      case 'visible':
      default:
        await element.waitForDisplayed({ timeout });
    }
  }

  async waitForVisible(locator: ElementLocator | string, timeout?: number): Promise<void> {
    const effectiveTimeout = timeout || this.defaultTimeout;
    const startTime = Date.now();
    const pollInterval = 500;

    // Poll for the element across all available windows
    while (Date.now() - startTime < effectiveTimeout) {
      try {
        // Try to find the element (this also switches to the active window)
        const element = await this.getElement(locator);
        const isDisplayed = await element.isDisplayed();
        if (isDisplayed) return;
      } catch {
        // Element not found yet — try switching to other windows via raw HTTP
        try {
          const handles = await this.getWindowHandlesRaw();
          for (const handle of handles) {
            try {
              await this.switchToWindowRaw(handle);
              const element = await this.session!.$(this.toSelector(locator));
              const isDisplayed = await element.isDisplayed();
              if (isDisplayed) return;
            } catch {
              // Not in this window, continue
            }
          }
        } catch {
          // Window handles not available
        }
      }

      await this.pause(pollInterval);
    }

    throw new DriverError(
      `Element not visible after ${effectiveTimeout}ms: ${typeof locator === 'string' ? locator : locator.value}`,
      DriverErrorCode.ACTION_TIMEOUT,
      'desktop',
      false
    );
  }

  async waitForHidden(locator: ElementLocator | string, timeout?: number): Promise<void> {
    const element = await this.getElement(locator);
    await element.waitForDisplayed({ timeout: timeout || this.defaultTimeout, reverse: true });
  }

  async waitForEnabled(locator: ElementLocator | string, timeout?: number): Promise<void> {
    const element = await this.getElement(locator);
    await element.waitForEnabled({ timeout: timeout || this.defaultTimeout });
  }

  async waitForCondition(condition: () => Promise<boolean>, options?: WaitOptions): Promise<void> {
    const timeout = options?.timeout || this.defaultTimeout;
    const interval = options?.interval || 100;
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      if (await condition()) {
        return;
      }
      await this.pause(interval);
    }

    throw new DriverError(
      `Condition not met within ${timeout}ms`,
      DriverErrorCode.ACTION_TIMEOUT,
      'desktop',
      false
    );
  }

  // ─────────────────────────────────────────────
  // Screenshots
  // ─────────────────────────────────────────────

  async screenshot(options?: { path?: string; fullPage?: boolean }): Promise<Buffer> {
    this.ensureSession();
    const path = options?.path || `screenshot-${Date.now()}.png`;
    return await this.session!.screenshot(path);
  }

  async screenshotElement(
    locator: ElementLocator | string,
    options?: { path?: string }
  ): Promise<Buffer> {
    const element = await this.getElement(locator);
    const path = options?.path || `element-screenshot-${Date.now()}.png`;
    return await element.saveScreenshot(path);
  }

  // ─────────────────────────────────────────────
  // Window Management
  // ─────────────────────────────────────────────

  /**
   * Get current window handle
   */
  async getWindowHandle(): Promise<string> {
    this.ensureSession();
    return await this.session!.getClient().getWindowHandle();
  }

  /**
   * Get all window handles
   */
  async getWindowHandles(): Promise<string[]> {
    this.ensureSession();
    return await this.session!.getClient().getWindowHandles();
  }

  /**
   * Switch to window by handle
   */
  async switchToWindow(handle: string): Promise<void> {
    this.ensureSession();
    await this.session!.getClient().switchToWindow(handle);
  }

  /**
   * Get window title
   */
  async getTitle(): Promise<string> {
    this.ensureSession();
    return await this.session!.getTitle();
  }

  // ─────────────────────────────────────────────
  // Page Source
  // ─────────────────────────────────────────────

  /**
   * Get the page source (UI Automation tree XML).
   * Used by UITreeDumper to capture the current screen's element tree.
   */
  async getSource(): Promise<string> {
    this.ensureSession();
    return await this.session!.getSource();
  }

  // ─────────────────────────────────────────────
  // Utilities
  // ─────────────────────────────────────────────

  /**
   * Pause execution
   */
  private async pause(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }
}
