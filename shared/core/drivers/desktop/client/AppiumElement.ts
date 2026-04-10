/**
 * Appium Element Wrapper
 *
 * Wraps a WebdriverIO Element object to implement the DesktopElement interface.
 * Drop-in replacement for WinAppDriverElement with W3C WebDriver compliance.
 *
 * @module drivers/desktop/client/AppiumElement
 */

import type { DesktopElement } from './WinAppDriverElement';
import { DriverError, DriverErrorCode } from '../../interfaces/DriverError';

/**
 * WebdriverIO Element shape (minimal interface for the subset we use).
 * Avoids importing the full WebdriverIO types at the module level.
 */
export interface WdioElement {
  click(): Promise<void>;
  setValue(value: string | string[]): Promise<void>;
  clearValue(): Promise<void>;
  getText(): Promise<string>;
  getValue(): Promise<string>;
  getAttribute(name: string): Promise<string | null>;
  isDisplayed(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  isExisting(): Promise<boolean>;
  waitForDisplayed(options?: { timeout?: number; reverse?: boolean }): Promise<void>;
  waitForEnabled(options?: { timeout?: number; reverse?: boolean }): Promise<void>;
  getLocation(): Promise<{ x: number; y: number }>;
  getSize(): Promise<{ width: number; height: number }>;
  saveScreenshot(path: string): Promise<Buffer>;
  doubleClick(): Promise<void>;
  elementId: string;
}

/**
 * Appium Element wrapper
 *
 * Wraps a WebdriverIO Element to provide the DesktopElement interface.
 * Delegates all operations to the underlying WebdriverIO element methods.
 */
export class AppiumElement implements DesktopElement {
  private readonly element: WdioElement;

  constructor(element: WdioElement) {
    this.element = element;
  }

  /**
   * Get the underlying WebdriverIO element ID
   */
  getElementId(): string {
    return this.element.elementId;
  }

  async click(): Promise<void> {
    try {
      await this.element.click();
    } catch (error) {
      throw this.wrapError(error, 'click');
    }
  }

  async doubleClick(): Promise<void> {
    try {
      await this.element.doubleClick();
    } catch (error) {
      throw this.wrapError(error, 'doubleClick');
    }
  }

  /**
   * Set value on the element (for input fields).
   * Clicks to focus, waits for keyboard focus, then types the new value.
   */
  async setValue(value: string): Promise<void> {
    try {
      // Click to focus first
      await this.element.click();

      // Wait for and verify element has keyboard focus
      await this.waitForKeyboardFocus(2000);

      // Clear existing value and set new one
      await this.element.setValue(value);
    } catch (error) {
      throw this.wrapError(error, 'setValue');
    }
  }

  /**
   * Clear the element's value.
   */
  async clearValue(): Promise<void> {
    try {
      await this.element.click();
      await this.waitForKeyboardFocus(2000);
      await this.element.clearValue();
    } catch (error) {
      throw this.wrapError(error, 'clearValue');
    }
  }

  /**
   * Wait for the element to receive keyboard focus.
   * Polls the HasKeyboardFocus attribute until true or timeout.
   */
  private async waitForKeyboardFocus(timeoutMs: number): Promise<void> {
    const startTime = Date.now();
    const pollInterval = 100;

    while (Date.now() - startTime < timeoutMs) {
      try {
        const hasFocus = await this.element.getAttribute('HasKeyboardFocus');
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
    console.warn('AppiumElement: Element may not have keyboard focus, proceeding anyway');
  }

  /**
   * Get the element's text content.
   * Falls back to Value.Value attribute for edit controls.
   */
  async getText(): Promise<string> {
    try {
      const text = await this.element.getText();
      if (text) return text;
    } catch {
      // Fall through to try attribute
    }

    try {
      const value = await this.element.getAttribute('Value.Value');
      if (value) return value;
    } catch {
      // Ignore
    }

    return '';
  }

  /**
   * Get the element's value.
   * Tries multiple methods: getValue, Value.Value attribute, text, Name attribute.
   */
  async getValue(): Promise<string> {
    // 1. Try WebdriverIO getValue
    try {
      const value = await this.element.getValue();
      if (value) return value;
    } catch {
      // Continue to next method
    }

    // 2. Try Value.Value attribute
    try {
      const value = await this.element.getAttribute('Value.Value');
      if (value) return value;
    } catch {
      // Continue to next method
    }

    // 3. Try text
    try {
      const text = await this.element.getText();
      if (text) return text;
    } catch {
      // Continue to next method
    }

    // 4. Try Name attribute
    try {
      const name = await this.element.getAttribute('Name');
      if (name) return name;
    } catch {
      // Ignore
    }

    return '';
  }

  async getAttribute(name: string): Promise<string | null> {
    try {
      return await this.element.getAttribute(name);
    } catch (error) {
      throw this.wrapError(error, `getAttribute(${name})`);
    }
  }

  async isDisplayed(): Promise<boolean> {
    try {
      return await this.element.isDisplayed();
    } catch {
      return false;
    }
  }

  async isEnabled(): Promise<boolean> {
    try {
      return await this.element.isEnabled();
    } catch {
      return false;
    }
  }

  async isExisting(): Promise<boolean> {
    try {
      return await this.element.isExisting();
    } catch {
      return false;
    }
  }

  async waitForDisplayed(options?: { timeout?: number; reverse?: boolean }): Promise<void> {
    const timeout = options?.timeout || 30000;
    const reverse = options?.reverse || false;

    try {
      await this.element.waitForDisplayed({ timeout, reverse });
    } catch (error) {
      throw new DriverError(
        `Element ${reverse ? 'still visible' : 'not visible'} after ${timeout}ms`,
        DriverErrorCode.ACTION_TIMEOUT,
        'desktop',
        false
      );
    }
  }

  async waitForEnabled(options?: { timeout?: number }): Promise<void> {
    const timeout = options?.timeout || 30000;

    try {
      await this.element.waitForEnabled({ timeout });
    } catch (error) {
      throw new DriverError(
        `Element not enabled after ${timeout}ms`,
        DriverErrorCode.ACTION_TIMEOUT,
        'desktop',
        false
      );
    }
  }

  async getLocation(): Promise<{ x: number; y: number }> {
    try {
      return await this.element.getLocation();
    } catch (error) {
      throw this.wrapError(error, 'getLocation');
    }
  }

  async getSize(): Promise<{ width: number; height: number }> {
    try {
      return await this.element.getSize();
    } catch (error) {
      throw this.wrapError(error, 'getSize');
    }
  }

  async saveScreenshot(path: string): Promise<Buffer> {
    try {
      return await this.element.saveScreenshot(path);
    } catch (error) {
      throw this.wrapError(error, 'saveScreenshot');
    }
  }

  /**
   * Wrap a WebdriverIO error into a DriverError
   */
  private wrapError(error: unknown, operation: string): DriverError {
    if (error instanceof DriverError) {
      return error;
    }

    const message = error instanceof Error ? error.message : String(error);
    const code = this.inferErrorCode(message);

    return new DriverError(
      `Appium element ${operation} failed: ${message}`,
      code,
      'desktop',
      this.isRecoverable(code)
    );
  }

  /**
   * Infer DriverErrorCode from error message
   */
  private inferErrorCode(message: string): DriverErrorCode {
    const lower = message.toLowerCase();
    if (lower.includes('no such element') || lower.includes('element could not be located')) {
      return DriverErrorCode.ELEMENT_NOT_FOUND;
    }
    if (lower.includes('not visible') || lower.includes('not displayed')) {
      return DriverErrorCode.ELEMENT_NOT_VISIBLE;
    }
    if (lower.includes('stale')) {
      return DriverErrorCode.ELEMENT_STALE;
    }
    if (lower.includes('not interactable') || lower.includes('not clickable')) {
      return DriverErrorCode.ELEMENT_NOT_INTERACTABLE;
    }
    if (lower.includes('timeout')) {
      return DriverErrorCode.ACTION_TIMEOUT;
    }
    if (lower.includes('session') && (lower.includes('not found') || lower.includes('terminated'))) {
      return DriverErrorCode.SESSION_EXPIRED;
    }
    return DriverErrorCode.ACTION_FAILED;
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

  private async pause(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }
}
