/**
 * Appium Client
 *
 * WebdriverIO-based client for communicating with Appium server.
 * Replaces WinAppDriverClient with W3C WebDriver-compliant session management.
 *
 * @module drivers/desktop/client/AppiumClient
 */

import { remote, type Browser } from 'webdriverio';
import { DriverError, DriverErrorCode } from '../../interfaces/DriverError';
import { AppiumElement } from './AppiumElement';
import type { DesktopElement } from './WinAppDriverElement';
import { getLocatorParser, type ParsedLocator } from '../locators/LocatorParser';

/**
 * Appium W3C capabilities for Windows automation
 */
export interface AppiumCapabilities {
  platformName: string;
  'appium:automationName': string;
  'appium:app'?: string;
  'appium:appArguments'?: string;
  'appium:appTopLevelWindow'?: string;
  'appium:appWorkingDir'?: string;
  'appium:newCommandTimeout'?: number;
}

/**
 * Appium Client
 *
 * Provides session-level operations via WebdriverIO remote connection to Appium.
 * Same public API as WinAppDriverClient for drop-in replacement.
 */
export class AppiumClient {
  private readonly browser: Browser;
  private readonly locatorParser = getLocatorParser();

  /**
   * Create an Appium client wrapping an existing WebdriverIO browser instance.
   * Use `createAppiumSession()` factory to create a new session.
   */
  constructor(browser: Browser) {
    this.browser = browser;
  }

  /**
   * Get the session ID
   */
  getSessionId(): string {
    return this.browser.sessionId;
  }

  /**
   * Get the Appium server URL
   */
  getServerUrl(): string {
    const { protocol, hostname, port, path } = this.browser.options;
    return `${protocol}://${hostname}:${port}${path || ''}`;
  }

  /**
   * Get the underlying WebdriverIO browser instance
   */
  getBrowser(): Browser {
    return this.browser;
  }

  /**
   * Parse a selector string into locator format
   */
  parseSelector(selector: string): ParsedLocator {
    return this.locatorParser.parse(selector);
  }

  /**
   * Convert a parsed locator to a WebdriverIO-native selector string.
   * WebdriverIO supports `~accessibilityId`, `[name="value"]`, and xpath natively.
   */
  private toWdioSelector(parsed: ParsedLocator): string {
    return this.locatorParser.toSelectorString(
      // Reverse-map the protocol strategy back to a user-facing strategy name
      // so toSelectorString() produces the correct WebdriverIO format
      parsed.using,
      parsed.value
    );
  }

  /**
   * Find a single element
   */
  async $(selector: string): Promise<DesktopElement> {
    try {
      const parsed = this.parseSelector(selector);
      const wdioSelector = this.toWdioSelector(parsed);
      const wdioElement = await this.browser.$(wdioSelector);

      // WebdriverIO returns a lazy element — check if it actually exists
      if (!(await wdioElement.isExisting())) {
        throw new DriverError(
          `Element not found: ${selector}`,
          DriverErrorCode.ELEMENT_NOT_FOUND,
          'desktop',
          false
        );
      }

      return new AppiumElement(wdioElement as unknown as import('./AppiumElement').WdioElement);
    } catch (error) {
      if (error instanceof DriverError) throw error;

      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes('no such element') || message.toLowerCase().includes('unable to locate')) {
        throw new DriverError(
          `Element not found: ${selector}`,
          DriverErrorCode.ELEMENT_NOT_FOUND,
          'desktop',
          false
        );
      }

      throw new DriverError(
        `Failed to find element "${selector}": ${message}`,
        DriverErrorCode.ACTION_FAILED,
        'desktop',
        true
      );
    }
  }

  /**
   * Find multiple elements
   */
  async $$(selector: string): Promise<DesktopElement[]> {
    try {
      const parsed = this.parseSelector(selector);
      const wdioSelector = this.toWdioSelector(parsed);
      const wdioElements = await this.browser.$$(wdioSelector);

      return wdioElements.map(
        el => new AppiumElement(el as unknown as import('./AppiumElement').WdioElement)
      );
    } catch (error) {
      if (error instanceof DriverError) throw error;
      return [];
    }
  }

  /**
   * Wait for an element to exist
   */
  async waitForElement(selector: string, timeout = 30000): Promise<DesktopElement> {
    const startTime = Date.now();
    const pollInterval = 100;

    while (Date.now() - startTime < timeout) {
      try {
        return await this.$(selector);
      } catch (error) {
        if (error instanceof DriverError && error.code === DriverErrorCode.ELEMENT_NOT_FOUND) {
          await this.pause(pollInterval);
          continue;
        }
        throw error;
      }
    }

    throw new DriverError(
      `Element not found after ${timeout}ms: ${selector}`,
      DriverErrorCode.ACTION_TIMEOUT,
      'desktop',
      false
    );
  }

  /**
   * Delete the current session
   */
  async deleteSession(): Promise<void> {
    try {
      await this.browser.deleteSession();
    } catch (error) {
      console.warn('AppiumClient: Error deleting session:', error);
    }
  }

  /**
   * Take a screenshot of the current window
   */
  async saveScreenshot(path?: string): Promise<Buffer> {
    const base64 = await this.browser.takeScreenshot();
    const buffer = Buffer.from(base64, 'base64');

    if (path) {
      const fs = await import('fs');
      fs.writeFileSync(path, buffer);
    }

    return buffer;
  }

  /**
   * Send key presses to the active element or window.
   *
   * Uses the active element's `setValue`/`addValue` for text input,
   * and falls back to a direct POST to the legacy `/session/{id}/keys` endpoint
   * for special keys (Tab, Enter, etc.) since WinAppDriver does not support
   * the W3C Actions API for key input sources.
   */
  async keys(value: string | string[]): Promise<void> {
    const keysArray = Array.isArray(value) ? value : [value];

    // Use a direct HTTP request to the legacy /keys endpoint
    // WinAppDriver (underlying Appium Windows Driver) supports this
    const { protocol, hostname, port } = this.browser.options;
    const baseUrl = `${protocol}://${hostname}:${port}`;
    const url = `${baseUrl}/session/${this.browser.sessionId}/keys`;

    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: keysArray }),
      });
    } catch (error) {
      throw new DriverError(
        `Failed to send keys: ${error instanceof Error ? error.message : String(error)}`,
        DriverErrorCode.ACTION_FAILED,
        'desktop',
        true
      );
    }
  }

  /**
   * Pause execution for specified milliseconds
   */
  async pause(ms: number): Promise<void> {
    await this.browser.pause(ms);
  }

  /**
   * Get the current window handle
   */
  async getWindowHandle(): Promise<string> {
    return await this.browser.getWindowHandle();
  }

  /**
   * Get all window handles
   */
  async getWindowHandles(): Promise<string[]> {
    return await this.browser.getWindowHandles();
  }

  /**
   * Switch to a window by handle
   */
  async switchToWindow(handle: string): Promise<void> {
    await this.browser.switchToWindow(handle);
  }

  /**
   * Close the current window
   */
  async closeWindow(): Promise<void> {
    await this.browser.closeWindow();
  }

  /**
   * Maximize the current window
   */
  async maximizeWindow(): Promise<void> {
    await this.browser.maximizeWindow();
  }

  /**
   * Get the current window size
   */
  async getWindowSize(): Promise<{ width: number; height: number }> {
    const rect = await this.browser.getWindowRect();
    return { width: rect.width, height: rect.height };
  }

  /**
   * Set the window size
   */
  async setWindowSize(width: number, height: number): Promise<void> {
    await this.browser.setWindowRect(null, null, width, height);
  }

  /**
   * Get the window position
   */
  async getWindowPosition(): Promise<{ x: number; y: number }> {
    const rect = await this.browser.getWindowRect();
    return { x: rect.x, y: rect.y };
  }

  /**
   * Set the window position
   */
  async setWindowPosition(x: number, y: number): Promise<void> {
    await this.browser.setWindowRect(x, y, null, null);
  }

  /**
   * Get the page/window source (UI Automation tree)
   */
  async getSource(): Promise<string> {
    return await this.browser.getPageSource();
  }

  /**
   * Get the current window title
   */
  async getTitle(): Promise<string> {
    return await this.browser.getTitle();
  }

  /**
   * Execute a script
   */
  async execute(script: string, args: unknown[]): Promise<unknown> {
    return await this.browser.execute(script, ...args);
  }

  /**
   * Perform W3C actions
   */
  async performActions(actions: unknown[]): Promise<void> {
    await this.browser.performActions(actions as never);
  }

  /**
   * Release all action states
   */
  async releaseActions(): Promise<void> {
    await this.browser.releaseActions();
  }

  /**
   * Check if the session is still active
   */
  async isSessionActive(): Promise<boolean> {
    try {
      await this.browser.getTitle();
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Kill a process by executable name (best-effort, ignores errors).
 * Used to clean up stale app instances between session creation retries.
 */
function killProcessByName(exeName: string): void {
  try {
    const { execSync } = require('child_process');
    execSync(`taskkill /F /T /IM "${exeName}" 2>nul`, { stdio: 'ignore' });
  } catch {
    // Process may not exist — that's fine
  }
}

/**
 * Extract the executable name from an appium:app capability path.
 * e.g. "C:\\Program Files\\MyApp\\MyApp.exe" → "MyApp.exe"
 */
function getExeNameFromCapabilities(capabilities: AppiumCapabilities): string | null {
  const appPath = capabilities['appium:app'];
  if (!appPath) return null;
  return appPath.split(/[/\\]/).pop() || null;
}

/**
 * Create a new Appium session via WebdriverIO
 *
 * @param serverUrl - Appium server URL (e.g., http://127.0.0.1:4723)
 * @param capabilities - W3C Appium capabilities
 * @returns AppiumClient instance
 */
export async function createAppiumSession(
  serverUrl: string,
  capabilities: AppiumCapabilities
): Promise<AppiumClient> {
  const maxRetries = 5;
  const retryDelay = 2000;
  let lastError = '';

  // Parse the server URL
  const url = new URL(serverUrl);
  const exeName = getExeNameFromCapabilities(capabilities);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const browser = await remote({
        protocol: url.protocol.replace(':', '') as 'http' | 'https',
        hostname: url.hostname,
        port: parseInt(url.port, 10) || 4723,
        path: '/',
        capabilities: capabilities as unknown as Record<string, unknown>,
        logLevel: 'warn',
        connectionRetryTimeout: 30000,
        connectionRetryCount: 3,
      });

      return new AppiumClient(browser);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);

      // Retry on window-not-found or connection errors
      if (
        lastError.includes('Failed to locate opened application window') ||
        lastError.includes('ECONNREFUSED') ||
        lastError.includes('ECONNRESET')
      ) {
        console.log(`AppiumClient: Session creation failed (attempt ${attempt}/${maxRetries}): ${lastError}`);

        // Kill the app process that was already launched by the failed remote() call.
        // Without this, the next retry launches a SECOND instance, causing duplicates.
        if (exeName && lastError.includes('Failed to locate opened application window')) {
          console.log(`AppiumClient: Killing stale "${exeName}" before retry...`);
          killProcessByName(exeName);
          await new Promise(resolve => setTimeout(resolve, 2000));
        }

        await new Promise(resolve => setTimeout(resolve, retryDelay));
        continue;
      }

      // For other errors, fail immediately
      throw new DriverError(
        `Failed to create Appium session: ${lastError}`,
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    }
  }

  throw new DriverError(
    `Failed to create Appium session after ${maxRetries} attempts: ${lastError}`,
    DriverErrorCode.SESSION_CREATION_FAILED,
    'desktop',
    false
  );
}
