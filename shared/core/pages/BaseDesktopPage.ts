/**
 * Base Desktop Page
 *
 * Base class for all desktop page objects.
 * Provides common methods for desktop UI automation using the unified driver interface.
 *
 * @module shared/core/pages/BaseDesktopPage
 */

import { DesktopDriverAdapter } from '../drivers/desktop/DesktopDriverAdapter';
import { WaitOptions } from '../drivers/interfaces/AutomationDriver';
import { Timeouts } from '../../constants';

/**
 * Desktop element locator helper
 * Provides fluent API for building locators
 */
export class DesktopLocator {
  static byAutomationId(id: string): string {
    return `AutomationId=${id}`;
  }

  static byName(name: string): string {
    return `Name=${name}`;
  }

  static byClassName(className: string): string {
    return `ClassName=${className}`;
  }

  static byXPath(xpath: string): string {
    return `XPath=${xpath}`;
  }

  static byAccessibilityId(id: string): string {
    return `AccessibilityId=${id}`;
  }

  static byTagName(tag: string): string {
    return `TagName=${tag}`;
  }
}

/**
 * Base class for desktop page objects
 */
export abstract class BaseDesktopPage {
  protected driver: DesktopDriverAdapter;
  protected defaultTimeout: number;

  constructor(driver: DesktopDriverAdapter, options?: { timeout?: number }) {
    this.driver = driver;
    this.defaultTimeout = options?.timeout || Timeouts.DEFAULT;
  }

  // ─────────────────────────────────────────────
  // Navigation & Window Management
  // ─────────────────────────────────────────────

  /**
   * Wait for page/window to be ready
   */
  async waitForReady(): Promise<void> {
    // Override in subclasses to wait for specific elements
    await this.driver.waitForCondition(async () => this.driver.isConnected(), {
      timeout: this.defaultTimeout,
    });
  }

  /**
   * Get current window handle
   */
  async getWindowHandle(): Promise<string> {
    return await this.driver.getWindowHandle();
  }

  /**
   * Switch to window by handle
   */
  async switchToWindow(handle: string): Promise<void> {
    await this.driver.switchToWindow(handle);
  }

  // ─────────────────────────────────────────────
  // Element Interactions
  // ─────────────────────────────────────────────

  /**
   * Click an element
   */
  protected async click(locator: string): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.click(locator);
  }

  /**
   * Double-click an element
   */
  protected async doubleClick(locator: string): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.doubleClick(locator);
  }

  /**
   * Fill text into an input
   */
  protected async fill(locator: string, value: string): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.fill(locator, value);
  }

  /**
   * Clear an input
   */
  protected async clear(locator: string): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.clear(locator);
  }

  /**
   * Type text character by character
   */
  protected async type(locator: string, text: string, delay?: number): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.type(locator, text, { delay });
  }

  /**
   * Press a key
   */
  protected async pressKey(key: string): Promise<void> {
    await this.driver.press(key);
  }

  /**
   * Select from dropdown/combo box
   */
  protected async select(locator: string, value: string): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.select(locator, value);
  }

  /**
   * Check a checkbox
   */
  protected async check(locator: string): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.check(locator);
  }

  /**
   * Uncheck a checkbox
   */
  protected async uncheck(locator: string): Promise<void> {
    await this.waitForVisible(locator);
    await this.driver.uncheck(locator);
  }

  // ─────────────────────────────────────────────
  // Element Queries
  // ─────────────────────────────────────────────

  /**
   * Get text content of an element
   */
  protected async getText(locator: string): Promise<string> {
    await this.waitForVisible(locator);
    return await this.driver.getText(locator);
  }

  /**
   * Get value of an input element
   */
  protected async getValue(locator: string): Promise<string> {
    await this.waitForVisible(locator);
    return await this.driver.getValue(locator);
  }

  /**
   * Get attribute value
   */
  protected async getAttribute(locator: string, attribute: string): Promise<string | null> {
    return await this.driver.getAttribute(locator, attribute);
  }

  /**
   * Check if element is visible
   */
  protected async isVisible(locator: string): Promise<boolean> {
    return await this.driver.isVisible(locator);
  }

  /**
   * Check if element is enabled
   */
  protected async isEnabled(locator: string): Promise<boolean> {
    return await this.driver.isEnabled(locator);
  }

  /**
   * Check if element exists
   */
  protected async exists(locator: string): Promise<boolean> {
    return await this.driver.exists(locator);
  }

  // ─────────────────────────────────────────────
  // Waiting
  // ─────────────────────────────────────────────

  /**
   * Wait for element to be visible
   */
  protected async waitForVisible(locator: string, timeout?: number): Promise<void> {
    await this.driver.waitForVisible(locator, timeout || this.defaultTimeout);
  }

  /**
   * Wait for element to be hidden
   */
  protected async waitForHidden(locator: string, timeout?: number): Promise<void> {
    await this.driver.waitForHidden(locator, timeout || this.defaultTimeout);
  }

  /**
   * Wait for element to be enabled
   */
  protected async waitForEnabled(locator: string, timeout?: number): Promise<void> {
    await this.driver.waitForEnabled(locator, timeout || this.defaultTimeout);
  }

  /**
   * Wait for custom condition
   */
  protected async waitFor(condition: () => Promise<boolean>, options?: WaitOptions): Promise<void> {
    await this.driver.waitForCondition(condition, {
      timeout: options?.timeout || this.defaultTimeout,
      ...options,
    });
  }

  /**
   * Wait for text to appear in element
   */
  protected async waitForText(
    locator: string,
    expectedText: string,
    timeout?: number
  ): Promise<void> {
    await this.waitFor(
      async () => {
        const text = await this.driver.getText(locator);
        return text.includes(expectedText);
      },
      { timeout: timeout || this.defaultTimeout }
    );
  }

  // ─────────────────────────────────────────────
  // Screenshots
  // ─────────────────────────────────────────────

  /**
   * Take screenshot of current window
   */
  async screenshot(path?: string): Promise<Buffer> {
    return await this.driver.screenshot({ path });
  }

  /**
   * Take screenshot of specific element
   */
  async screenshotElement(locator: string, path?: string): Promise<Buffer> {
    return await this.driver.screenshotElement(locator, { path });
  }

  // ─────────────────────────────────────────────
  // Utility Methods
  // ─────────────────────────────────────────────

  /**
   * Build locator using fluent API
   */
  protected locator(
    strategy: 'AutomationId' | 'Name' | 'ClassName' | 'XPath' | 'AccessibilityId',
    value: string
  ): string {
    return `${strategy}=${value}`;
  }

  /**
   * Pause execution (use sparingly)
   */
  protected async pause(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Execute keyboard shortcut
   */
  protected async shortcut(keys: string[]): Promise<void> {
    // Hold modifier keys and press final key
    const modifiers = keys.slice(0, -1);
    const finalKey = keys[keys.length - 1];

    for (const modifier of modifiers) {
      // Press down modifier
      await this.driver.press(`${modifier}Down`);
    }

    await this.driver.press(finalKey);

    for (const modifier of modifiers.reverse()) {
      // Release modifier
      await this.driver.press(`${modifier}Up`);
    }
  }

  /**
   * Get the underlying driver
   */
  getDriver(): DesktopDriverAdapter {
    return this.driver;
  }
}
