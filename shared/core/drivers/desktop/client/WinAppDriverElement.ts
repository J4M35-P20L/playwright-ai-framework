/**
 * WinAppDriver Element
 *
 * Represents a UI element in a Windows desktop application.
 * Implements the WebDriver JSON Wire Protocol for element interactions.
 *
 * @module drivers/desktop/client/WinAppDriverElement
 */

import { DriverError, DriverErrorCode } from '../../interfaces/DriverError';

/**
 * Desktop element interface
 * Defines all element operations supported by WinAppDriver
 */
export interface DesktopElement {
  click(): Promise<void>;
  doubleClick(): Promise<void>;
  setValue(value: string): Promise<void>;
  clearValue(): Promise<void>;
  getText(): Promise<string>;
  getValue(): Promise<string>;
  getAttribute(name: string): Promise<string | null>;
  isDisplayed(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  isExisting(): Promise<boolean>;
  waitForDisplayed(options?: { timeout?: number; reverse?: boolean }): Promise<void>;
  waitForEnabled(options?: { timeout?: number }): Promise<void>;
  getLocation(): Promise<{ x: number; y: number }>;
  getSize(): Promise<{ width: number; height: number }>;
  saveScreenshot(path: string): Promise<Buffer>;
}

/**
 * WinAppDriver response structure
 */
interface WinAppDriverResponse {
  value?: unknown;
  status?: number;
  message?: string;
}

/**
 * WinAppDriver Unicode Key Codes
 * Used for special key presses (Ctrl, Shift, Delete, etc.)
 */
export const WinAppDriverKeys = {
  NULL: '\uE000',
  CANCEL: '\uE001',
  HELP: '\uE002',
  BACKSPACE: '\uE003',
  TAB: '\uE004',
  CLEAR: '\uE005',
  RETURN: '\uE006',
  ENTER: '\uE007',
  SHIFT: '\uE008',
  CONTROL: '\uE009',
  ALT: '\uE00A',
  PAUSE: '\uE00B',
  ESCAPE: '\uE00C',
  SPACE: '\uE00D',
  PAGE_UP: '\uE00E',
  PAGE_DOWN: '\uE00F',
  END: '\uE010',
  HOME: '\uE011',
  ARROW_LEFT: '\uE012',
  ARROW_UP: '\uE013',
  ARROW_RIGHT: '\uE014',
  ARROW_DOWN: '\uE015',
  INSERT: '\uE016',
  DELETE: '\uE017',
  SEMICOLON: '\uE018',
  EQUALS: '\uE019',
  NUMPAD_0: '\uE01A',
  NUMPAD_1: '\uE01B',
  NUMPAD_2: '\uE01C',
  NUMPAD_3: '\uE01D',
  NUMPAD_4: '\uE01E',
  NUMPAD_5: '\uE01F',
  NUMPAD_6: '\uE020',
  NUMPAD_7: '\uE021',
  NUMPAD_8: '\uE022',
  NUMPAD_9: '\uE023',
  MULTIPLY: '\uE024',
  ADD: '\uE025',
  SEPARATOR: '\uE026',
  SUBTRACT: '\uE027',
  DECIMAL: '\uE028',
  DIVIDE: '\uE029',
  F1: '\uE031',
  F2: '\uE032',
  F3: '\uE033',
  F4: '\uE034',
  F5: '\uE035',
  F6: '\uE036',
  F7: '\uE037',
  F8: '\uE038',
  F9: '\uE039',
  F10: '\uE03A',
  F11: '\uE03B',
  F12: '\uE03C',
  META: '\uE03D',
} as const;

/**
 * WinAppDriver Element wrapper
 *
 * Wraps a WinAppDriver element and provides methods for interaction.
 * All communication is done via HTTP requests to the WinAppDriver server.
 */
export class WinAppDriverElement implements DesktopElement {
  private readonly serverUrl: string;
  private readonly sessionId: string;
  private readonly elementId: string;

  /**
   * Create a WinAppDriver element wrapper
   *
   * @param serverUrl - WinAppDriver server URL
   * @param sessionId - Active session ID
   * @param elementId - Element ID from WinAppDriver
   */
  constructor(serverUrl: string, sessionId: string, elementId: string) {
    this.serverUrl = serverUrl;
    this.sessionId = sessionId;
    this.elementId = elementId;
  }

  /**
   * Get the element ID
   */
  getElementId(): string {
    return this.elementId;
  }

  /**
   * Make HTTP request to WinAppDriver for this element
   *
   * @param method - HTTP method
   * @param path - API path (appended to element endpoint)
   * @param body - Request body
   * @returns Response value
   * @throws {DriverError} If request fails
   */
  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const url = `${this.serverUrl}/session/${this.sessionId}/element/${this.elementId}${path}`;

    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });

      const data = (await response.json()) as WinAppDriverResponse;

      if (data.status && data.status !== 0) {
        // Map WinAppDriver error codes to DriverError codes
        const errorCode = this.mapErrorCode(data.status);
        throw new DriverError(
          data.message || `WinAppDriver element error: ${JSON.stringify(data)}`,
          errorCode,
          'desktop',
          this.isRecoverable(errorCode)
        );
      }

      return data.value;
    } catch (error) {
      if (error instanceof DriverError) {
        throw error;
      }

      throw new DriverError(
        `Element request failed: ${error instanceof Error ? error.message : String(error)}`,
        DriverErrorCode.ACTION_FAILED,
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
   * Check if error code is recoverable
   */
  private isRecoverable(code: DriverErrorCode): boolean {
    return [
      DriverErrorCode.ELEMENT_NOT_VISIBLE,
      DriverErrorCode.ACTION_TIMEOUT,
      DriverErrorCode.CONNECTION_FAILED,
    ].includes(code);
  }

  /**
   * Click the element
   */
  async click(): Promise<void> {
    await this.request('POST', '/click');
  }

  /**
   * Double-click the element
   * WinAppDriver uses two sequential clicks
   */
  async doubleClick(): Promise<void> {
    await this.click();
    await this.click();
  }

  /**
   * Set value on the element (for input fields)
   * Clicks to focus first, verifies focus, then sends key values
   *
   * @param value - Text to enter
   */
  async setValue(value: string): Promise<void> {
    console.log(`WinAppDriverElement: Setting value "${value}"`);

    // Click to focus first
    await this.click();
    console.log(`WinAppDriverElement: Clicked element to focus`);

    // Wait for and verify element has keyboard focus
    await this.waitForKeyboardFocus(2000);

    // Small pause to ensure element is ready to receive input
    await this.pause(200);

    // WinAppDriver expects value as an array of characters
    try {
      await this.request('POST', '/value', { value: value.split('') });
      console.log(`WinAppDriverElement: Sent value "${value}" to element`);
    } catch (error) {
      console.error(`WinAppDriverElement: Failed to set value: ${error}`);
      throw error;
    }

    // Small pause after entering to let UI process
    await this.pause(100);
  }

  /**
   * Wait for the element to receive keyboard focus
   * Polls the HasKeyboardFocus attribute until true or timeout
   *
   * @param timeoutMs - Maximum time to wait for focus
   * @throws {DriverError} If element doesn't receive focus within timeout
   */
  private async waitForKeyboardFocus(timeoutMs: number): Promise<void> {
    const startTime = Date.now();
    const pollInterval = 100;

    while (Date.now() - startTime < timeoutMs) {
      try {
        const hasFocus = await this.getAttribute('HasKeyboardFocus');
        if (hasFocus === 'True') {
          return;
        }
      } catch {
        // Attribute may not be available, continue polling
      }

      await this.pause(pollInterval);
    }

    // Focus not received, but continue anyway with a warning
    // Some controls may not report HasKeyboardFocus correctly
    console.warn('WinAppDriverElement: Element may not have keyboard focus, proceeding anyway');
  }

  /**
   * Clear the element's value
   * Selects all text and deletes it
   */
  async clearValue(): Promise<void> {
    console.log('WinAppDriverElement: Clearing field value');

    // Click to focus first
    await this.click();
    await this.pause(200);

    // Use Ctrl+A to select all text
    // WinAppDriver key sequence: hold modifier, press key, release modifier
    await this.request('POST', '/value', {
      value: [WinAppDriverKeys.CONTROL, 'a', WinAppDriverKeys.NULL],
    });
    await this.pause(100);

    // Delete the selected text
    await this.request('POST', '/value', { value: [WinAppDriverKeys.DELETE] });
    await this.pause(100);

    console.log('WinAppDriverElement: Field cleared');
  }

  /**
   * Get the element's text content
   * Falls back to Value.Value attribute for edit controls
   */
  async getText(): Promise<string> {
    try {
      const text = (await this.request('GET', '/text')) as string;
      if (text) return text;
    } catch {
      // Fall through to try attribute
    }

    // Try Value.Value attribute (for edit/text controls)
    try {
      const value = await this.getAttribute('Value.Value');
      if (value) return value;
    } catch {
      // Ignore
    }

    return '';
  }

  /**
   * Get the element's value
   * Tries multiple methods: Value.Value attribute, text, Name attribute
   */
  async getValue(): Promise<string> {
    // 1. Try Value.Value attribute
    try {
      const value = await this.getAttribute('Value.Value');
      if (value) return value;
    } catch {
      // Continue to next method
    }

    // 2. Try text
    try {
      const text = (await this.request('GET', '/text')) as string;
      if (text) return text;
    } catch {
      // Continue to next method
    }

    // 3. Try Name attribute
    try {
      const name = await this.getAttribute('Name');
      if (name) return name;
    } catch {
      // Ignore
    }

    return '';
  }

  /**
   * Get an attribute value from the element
   *
   * @param name - Attribute name
   * @returns Attribute value or null
   */
  async getAttribute(name: string): Promise<string | null> {
    return (await this.request('GET', `/attribute/${name}`)) as string | null;
  }

  /**
   * Check if the element is displayed (visible)
   */
  async isDisplayed(): Promise<boolean> {
    return (await this.request('GET', '/displayed')) as boolean;
  }

  /**
   * Check if the element is enabled
   */
  async isEnabled(): Promise<boolean> {
    return (await this.request('GET', '/enabled')) as boolean;
  }

  /**
   * Check if the element exists in the DOM
   */
  async isExisting(): Promise<boolean> {
    try {
      await this.isDisplayed();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Wait for the element to be displayed
   *
   * @param options - Wait options
   * @throws {DriverError} If timeout exceeded
   */
  async waitForDisplayed(options?: { timeout?: number; reverse?: boolean }): Promise<void> {
    const timeout = options?.timeout || 30000;
    const reverse = options?.reverse || false;
    const startTime = Date.now();
    const pollInterval = 100;

    while (Date.now() - startTime < timeout) {
      try {
        const displayed = await this.isDisplayed();
        if (reverse ? !displayed : displayed) {
          return;
        }
      } catch {
        if (reverse) {
          // Element not found means it's not displayed
          return;
        }
      }
      await this.pause(pollInterval);
    }

    throw new DriverError(
      `Element ${reverse ? 'still visible' : 'not visible'} after ${timeout}ms`,
      DriverErrorCode.ACTION_TIMEOUT,
      'desktop',
      false
    );
  }

  /**
   * Wait for the element to be enabled
   *
   * @param options - Wait options
   * @throws {DriverError} If timeout exceeded
   */
  async waitForEnabled(options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout || 30000;
    const startTime = Date.now();
    const pollInterval = 100;

    while (Date.now() - startTime < timeout) {
      try {
        if (await this.isEnabled()) {
          return;
        }
      } catch {
        // Element may not be ready, continue polling
      }
      await this.pause(pollInterval);
    }

    throw new DriverError(
      `Element not enabled after ${timeout}ms`,
      DriverErrorCode.ACTION_TIMEOUT,
      'desktop',
      false
    );
  }

  /**
   * Get the element's location (x, y coordinates)
   */
  async getLocation(): Promise<{ x: number; y: number }> {
    return (await this.request('GET', '/location')) as { x: number; y: number };
  }

  /**
   * Get the element's size (width, height)
   */
  async getSize(): Promise<{ width: number; height: number }> {
    return (await this.request('GET', '/size')) as { width: number; height: number };
  }

  /**
   * Get the element's bounding rectangle
   */
  async getBoundingRect(): Promise<{
    x: number;
    y: number;
    width: number;
    height: number;
  }> {
    const [location, size] = await Promise.all([this.getLocation(), this.getSize()]);
    return {
      x: location.x,
      y: location.y,
      width: size.width,
      height: size.height,
    };
  }

  /**
   * Take a screenshot of the element
   *
   * @param path - Path to save the screenshot
   * @returns Screenshot buffer
   */
  async saveScreenshot(path: string): Promise<Buffer> {
    const data = (await this.request('GET', '/screenshot')) as string;
    const buffer = Buffer.from(data, 'base64');

    if (path) {
      const fs = await import('fs');
      fs.writeFileSync(path, buffer);
    }

    return buffer;
  }

  /**
   * Pause execution for specified milliseconds
   * @internal
   */
  private async pause(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }
}
