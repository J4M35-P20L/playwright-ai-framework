/**
 * WinAppDriver Client
 *
 * HTTP client for communicating with WinAppDriver server.
 * Implements the WebDriver JSON Wire Protocol for Windows desktop automation.
 *
 * @module drivers/desktop/client/WinAppDriverClient
 */

import { DriverError, DriverErrorCode } from '../../interfaces/DriverError';
import { WinAppDriverElement, type DesktopElement } from './WinAppDriverElement';
import { getLocatorParser, type ParsedLocator } from '../locators/LocatorParser';

/**
 * WinAppDriver response structure
 */
interface WinAppDriverResponse {
  value?: unknown;
  status?: number;
  message?: string;
  sessionId?: string;
}

/**
 * Element reference from WinAppDriver
 */
interface ElementReference {
  ELEMENT?: string;
  'element-6066-11e4-a52e-4f735466cecf'?: string;
}

/**
 * WinAppDriver capabilities
 */
export interface WinAppDriverCapabilities {
  platformName?: string;
  deviceName?: string;
  app?: string;
  appArguments?: string;
  appTopLevelWindow?: string;
  appWorkingDir?: string;
  ms_experimental_webdriver?: boolean;
}

/**
 * WinAppDriver Client
 *
 * Provides session-level operations for WinAppDriver.
 * Handles element finding, keyboard input, window management, and screenshots.
 */
export class WinAppDriverClient {
  private readonly serverUrl: string;
  private readonly sessionId: string;
  private readonly locatorParser = getLocatorParser();

  /**
   * Create a WinAppDriver client
   *
   * @param serverUrl - WinAppDriver server URL
   * @param sessionId - Active session ID
   */
  constructor(serverUrl: string, sessionId: string) {
    this.serverUrl = serverUrl;
    this.sessionId = sessionId;
  }

  /**
   * Get the session ID
   */
  getSessionId(): string {
    return this.sessionId;
  }

  /**
   * Get the server URL
   */
  getServerUrl(): string {
    return this.serverUrl;
  }

  /**
   * Make HTTP request to WinAppDriver session endpoint
   *
   * @param method - HTTP method
   * @param path - API path (appended to session endpoint)
   * @param body - Request body
   * @returns Response value
   * @throws {DriverError} If request fails
   */
  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const url = `${this.serverUrl}/session/${this.sessionId}${path}`;

    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });

      const data = (await response.json()) as WinAppDriverResponse;

      if (data.status && data.status !== 0) {
        throw new DriverError(
          data.message || `WinAppDriver error: ${JSON.stringify(data)}`,
          this.mapErrorCode(data.status),
          'desktop',
          false
        );
      }

      return data.value;
    } catch (error) {
      if (error instanceof DriverError) {
        throw error;
      }

      throw new DriverError(
        `WinAppDriver request failed: ${error instanceof Error ? error.message : String(error)}`,
        DriverErrorCode.CONNECTION_FAILED,
        'desktop',
        true
      );
    }
  }

  /**
   * Map WinAppDriver status codes to DriverErrorCode
   */
  private mapErrorCode(status: number): DriverErrorCode {
    switch (status) {
      case 7:
        return DriverErrorCode.ELEMENT_NOT_FOUND;
      case 11:
        return DriverErrorCode.ELEMENT_NOT_VISIBLE;
      case 10:
        return DriverErrorCode.ELEMENT_STALE;
      case 12:
        return DriverErrorCode.ELEMENT_NOT_INTERACTABLE;
      case 21:
        return DriverErrorCode.ACTION_TIMEOUT;
      case 6:
      case 13:
        return DriverErrorCode.SESSION_EXPIRED;
      default:
        return DriverErrorCode.ACTION_FAILED;
    }
  }

  /**
   * Parse a selector string into WinAppDriver format
   *
   * @param selector - Selector string (e.g., "~btnLogin", "[name='Login']", "//Button")
   * @returns Parsed locator for WinAppDriver
   */
  parseSelector(selector: string): ParsedLocator {
    return this.locatorParser.parse(selector);
  }

  /**
   * Find a single element
   *
   * @param selector - Element selector
   * @returns WinAppDriverElement wrapper
   * @throws {DriverError} If element not found
   */
  async $(selector: string): Promise<DesktopElement> {
    const elementId = await this.findElement(selector);
    return new WinAppDriverElement(this.serverUrl, this.sessionId, elementId);
  }

  /**
   * Find multiple elements
   *
   * @param selector - Element selector
   * @returns Array of WinAppDriverElement wrappers
   */
  async $$(selector: string): Promise<DesktopElement[]> {
    const elementIds = await this.findElements(selector);
    return elementIds.map(id => new WinAppDriverElement(this.serverUrl, this.sessionId, id));
  }

  /**
   * Find element and return its ID
   *
   * @param selector - Element selector
   * @returns Element ID
   * @throws {DriverError} If element not found
   */
  private async findElement(selector: string): Promise<string> {
    const parsed = this.parseSelector(selector);
    const result = (await this.request('POST', '/element', {
      using: parsed.using,
      value: parsed.value,
    })) as ElementReference;

    const elementId = result.ELEMENT || result['element-6066-11e4-a52e-4f735466cecf'];

    if (!elementId) {
      throw new DriverError(
        `Element not found: ${selector}`,
        DriverErrorCode.ELEMENT_NOT_FOUND,
        'desktop',
        false
      );
    }

    return elementId;
  }

  /**
   * Find elements and return their IDs
   *
   * @param selector - Element selector
   * @returns Array of element IDs
   */
  private async findElements(selector: string): Promise<string[]> {
    const parsed = this.parseSelector(selector);
    const result = (await this.request('POST', '/elements', {
      using: parsed.using,
      value: parsed.value,
    })) as ElementReference[];

    return result.map(el => el.ELEMENT || el['element-6066-11e4-a52e-4f735466cecf'] || '').filter(Boolean);
  }

  /**
   * Wait for an element to exist
   *
   * @param selector - Element selector
   * @param timeout - Maximum wait time in ms
   * @returns WinAppDriverElement when found
   * @throws {DriverError} If timeout exceeded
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
      await fetch(`${this.serverUrl}/session/${this.sessionId}`, {
        method: 'DELETE',
      });
    } catch (error) {
      // Log but don't throw - session cleanup should be best-effort
      console.warn('WinAppDriverClient: Error deleting session:', error);
    }
  }

  /**
   * Take a screenshot of the current window
   *
   * @param path - Optional path to save the screenshot
   * @returns Screenshot buffer
   */
  async saveScreenshot(path?: string): Promise<Buffer> {
    const data = (await this.request('GET', '/screenshot')) as string;
    const buffer = Buffer.from(data, 'base64');

    if (path) {
      const fs = await import('fs');
      fs.writeFileSync(path, buffer);
    }

    return buffer;
  }

  /**
   * Send key presses to the active element or window
   *
   * @param value - Key(s) to send
   */
  async keys(value: string | string[]): Promise<void> {
    const keysArray = Array.isArray(value) ? value : [value];
    await this.request('POST', '/keys', { value: keysArray });
  }

  /**
   * Pause execution for specified milliseconds
   *
   * @param ms - Milliseconds to pause
   */
  async pause(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get the current window handle
   */
  async getWindowHandle(): Promise<string> {
    return (await this.request('GET', '/window_handle')) as string;
  }

  /**
   * Get all window handles
   */
  async getWindowHandles(): Promise<string[]> {
    return (await this.request('GET', '/window_handles')) as string[];
  }

  /**
   * Switch to a window by handle
   *
   * @param handle - Window handle
   */
  async switchToWindow(handle: string): Promise<void> {
    // WinAppDriver expects 'name' parameter, not 'handle'
    await this.request('POST', '/window', { name: handle });
  }

  /**
   * Close the current window
   */
  async closeWindow(): Promise<void> {
    await this.request('DELETE', '/window');
  }

  /**
   * Maximize the current window
   */
  async maximizeWindow(): Promise<void> {
    await this.request('POST', '/window/maximize');
  }

  /**
   * Get the current window size
   */
  async getWindowSize(): Promise<{ width: number; height: number }> {
    return (await this.request('GET', '/window/size')) as { width: number; height: number };
  }

  /**
   * Set the window size
   *
   * @param width - Window width
   * @param height - Window height
   */
  async setWindowSize(width: number, height: number): Promise<void> {
    await this.request('POST', '/window/size', { width, height });
  }

  /**
   * Get the window position
   */
  async getWindowPosition(): Promise<{ x: number; y: number }> {
    return (await this.request('GET', '/window/position')) as { x: number; y: number };
  }

  /**
   * Set the window position
   *
   * @param x - X coordinate
   * @param y - Y coordinate
   */
  async setWindowPosition(x: number, y: number): Promise<void> {
    await this.request('POST', '/window/position', { x, y });
  }

  /**
   * Get the page/window source (UI Automation tree)
   */
  async getSource(): Promise<string> {
    return (await this.request('GET', '/source')) as string;
  }

  /**
   * Get the current window title
   */
  async getTitle(): Promise<string> {
    return (await this.request('GET', '/title')) as string;
  }

  /**
   * Execute a script (touch actions for WinAppDriver)
   *
   * @param script - Action type
   * @param args - Action arguments
   */
  async execute(script: string, args: unknown[]): Promise<unknown> {
    return await this.request('POST', '/execute', { script, args });
  }

  /**
   * Perform touch/pointer actions
   *
   * @param actions - Actions to perform
   */
  async performActions(actions: unknown[]): Promise<void> {
    await this.request('POST', '/actions', { actions });
  }

  /**
   * Release all action states
   */
  async releaseActions(): Promise<void> {
    await this.request('DELETE', '/actions');
  }

  /**
   * Check if the session is still active
   */
  async isSessionActive(): Promise<boolean> {
    try {
      await this.request('GET', '/title');
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Create a new WinAppDriver session
 *
 * @param serverUrl - WinAppDriver server URL
 * @param capabilities - Session capabilities
 * @returns WinAppDriverClient instance
 */
export async function createWinAppDriverSession(
  serverUrl: string,
  capabilities: WinAppDriverCapabilities
): Promise<WinAppDriverClient> {
  const maxRetries = 5;
  const retryDelay = 2000;
  let lastError = '';

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(`${serverUrl}/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ desiredCapabilities: capabilities }),
      });

      const responseText = await response.text();

      if (response.ok) {
        const data = JSON.parse(responseText) as WinAppDriverResponse & { value?: { sessionId?: string } };
        const sessionId = data.sessionId || data.value?.sessionId;

        if (sessionId) {
          return new WinAppDriverClient(serverUrl, sessionId);
        }
      }

      lastError = responseText;

      // Retry if window not found yet
      if (responseText.includes('Failed to locate opened application window')) {
        console.log(`WinAppDriver: App window not found, retrying... (${attempt}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, retryDelay));
        continue;
      }

      // For other errors, fail immediately
      throw new DriverError(
        `Failed to create session: ${response.status} - ${responseText}`,
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    } catch (error) {
      if (error instanceof DriverError) {
        throw error;
      }

      lastError = error instanceof Error ? error.message : String(error);

      // Connection errors are retryable
      if (attempt < maxRetries) {
        console.log(`WinAppDriver: Connection failed, retrying... (${attempt}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, retryDelay));
        continue;
      }
    }
  }

  throw new DriverError(
    `Failed to create WinAppDriver session after ${maxRetries} attempts: ${lastError}`,
    DriverErrorCode.SESSION_CREATION_FAILED,
    'desktop',
    false
  );
}
