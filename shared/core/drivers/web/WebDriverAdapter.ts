/**
 * Web Driver Adapter
 *
 * Wraps Playwright Page to implement the unified AutomationDriver interface.
 * This allows web automation to use the same API as desktop automation.
 */

import { Page, Locator } from '@playwright/test';
import {
  AutomationDriver,
  ElementLocator,
  ElementInfo,
  ClickOptions,
  FillOptions,
  WaitOptions,
  parseLocator,
} from '../interfaces/AutomationDriver';

export class WebDriverAdapter implements AutomationDriver {
  readonly driverType = 'web' as const;
  readonly driverName = 'Playwright';

  private page: Page | null = null;
  private defaultTimeout = 30000;

  constructor(page?: Page, options?: { timeout?: number }) {
    this.page = page || null;
    if (options?.timeout) {
      this.defaultTimeout = options.timeout;
    }
  }

  /**
   * Set the Playwright page instance
   */
  setPage(page: Page): void {
    this.page = page;
  }

  /**
   * Get the underlying Playwright page
   */
  getPage(): Page {
    if (!this.page) {
      throw new Error('WebDriverAdapter: Page not initialized. Call setPage() first.');
    }
    return this.page;
  }

  /**
   * Convert locator to Playwright Locator
   */
  private toPlaywrightLocator(locator: ElementLocator | string): Locator {
    const page = this.getPage();
    const parsed = typeof locator === 'string' ? parseLocator(locator) : locator;

    switch (parsed.strategy.toLowerCase()) {
      case 'css':
      case 'auto':
        return page.locator(parsed.value);
      case 'xpath':
        return page.locator(`xpath=${parsed.value}`);
      case 'text':
        return page.locator(`text=${parsed.value}`);
      case 'role':
        return page.getByRole(parsed.value as Parameters<Page['getByRole']>[0]);
      case 'testid':
      case 'data-testid':
        return page.getByTestId(parsed.value);
      case 'label':
        return page.getByLabel(parsed.value);
      case 'placeholder':
        return page.getByPlaceholder(parsed.value);
      case 'title':
        return page.getByTitle(parsed.value);
      default:
        // Default to CSS selector
        return page.locator(parsed.value);
    }
  }

  // ─────────────────────────────────────────────
  // Element Actions
  // ─────────────────────────────────────────────

  async click(locator: ElementLocator | string, options?: ClickOptions): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.click({
      position: options?.offset,
      clickCount: options?.clickCount,
      button: options?.button,
      force: options?.force,
      timeout: this.defaultTimeout,
    });
  }

  async doubleClick(locator: ElementLocator | string): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.dblclick({ timeout: this.defaultTimeout });
  }

  async rightClick(locator: ElementLocator | string): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.click({ button: 'right', timeout: this.defaultTimeout });
  }

  async fill(locator: ElementLocator | string, value: string, options?: FillOptions): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    if (options?.clear) {
      await element.clear({ timeout: this.defaultTimeout });
    }
    await element.fill(value, { timeout: this.defaultTimeout });
  }

  async clear(locator: ElementLocator | string): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.clear({ timeout: this.defaultTimeout });
  }

  async type(locator: ElementLocator | string, text: string, options?: FillOptions): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.pressSequentially(text, {
      delay: options?.delay,
      timeout: this.defaultTimeout,
    });
  }

  async press(key: string): Promise<void> {
    const page = this.getPage();
    await page.keyboard.press(key);
  }

  async hover(locator: ElementLocator | string): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.hover({ timeout: this.defaultTimeout });
  }

  async select(
    locator: ElementLocator | string,
    value: string | { label?: string; index?: number }
  ): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    if (typeof value === 'string') {
      await element.selectOption(value, { timeout: this.defaultTimeout });
    } else if (value.label) {
      await element.selectOption({ label: value.label }, { timeout: this.defaultTimeout });
    } else if (value.index !== undefined) {
      await element.selectOption({ index: value.index }, { timeout: this.defaultTimeout });
    }
  }

  async check(locator: ElementLocator | string): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.check({ timeout: this.defaultTimeout });
  }

  async uncheck(locator: ElementLocator | string): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.uncheck({ timeout: this.defaultTimeout });
  }

  // ─────────────────────────────────────────────
  // Element Queries
  // ─────────────────────────────────────────────

  async getText(locator: ElementLocator | string): Promise<string> {
    const element = this.toPlaywrightLocator(locator);
    return (await element.textContent({ timeout: this.defaultTimeout })) || '';
  }

  async getValue(locator: ElementLocator | string): Promise<string> {
    const element = this.toPlaywrightLocator(locator);
    return await element.inputValue({ timeout: this.defaultTimeout });
  }

  async getAttribute(locator: ElementLocator | string, attribute: string): Promise<string | null> {
    const element = this.toPlaywrightLocator(locator);
    return await element.getAttribute(attribute, { timeout: this.defaultTimeout });
  }

  async isVisible(locator: ElementLocator | string): Promise<boolean> {
    const element = this.toPlaywrightLocator(locator);
    return await element.isVisible();
  }

  async isEnabled(locator: ElementLocator | string): Promise<boolean> {
    const element = this.toPlaywrightLocator(locator);
    return await element.isEnabled();
  }

  async exists(locator: ElementLocator | string): Promise<boolean> {
    const element = this.toPlaywrightLocator(locator);
    const count = await element.count();
    return count > 0;
  }

  async getElementInfo(locator: ElementLocator | string): Promise<ElementInfo> {
    const element = this.toPlaywrightLocator(locator);

    const [tagName, text, boundingBox, isVisible, isEnabled] = await Promise.all([
      element.evaluate((el) => el.tagName.toLowerCase()),
      element.textContent(),
      element.boundingBox(),
      element.isVisible(),
      element.isEnabled(),
    ]);

    let value = '';
    try {
      value = await element.inputValue();
    } catch {
      // Not an input element
    }

    return {
      tagName,
      text: text || '',
      value,
      isVisible,
      isEnabled,
      boundingBox,
      attributes: {},
    };
  }

  async count(locator: ElementLocator | string): Promise<number> {
    const element = this.toPlaywrightLocator(locator);
    return await element.count();
  }

  // ─────────────────────────────────────────────
  // Waiting
  // ─────────────────────────────────────────────

  async waitFor(locator: ElementLocator | string, options?: WaitOptions): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    const timeout = options?.timeout || this.defaultTimeout;

    switch (options?.state) {
      case 'hidden':
        await element.waitFor({ state: 'hidden', timeout });
        break;
      case 'enabled':
        await element.waitFor({ state: 'visible', timeout });
        await this.waitForEnabled(locator, timeout);
        break;
      case 'disabled':
        await element.waitFor({ state: 'visible', timeout });
        break;
      case 'attached':
        await element.waitFor({ state: 'attached', timeout });
        break;
      case 'visible':
      default:
        await element.waitFor({ state: 'visible', timeout });
    }
  }

  async waitForVisible(locator: ElementLocator | string, timeout?: number): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.waitFor({ state: 'visible', timeout: timeout || this.defaultTimeout });
  }

  async waitForHidden(locator: ElementLocator | string, timeout?: number): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    await element.waitFor({ state: 'hidden', timeout: timeout || this.defaultTimeout });
  }

  async waitForEnabled(locator: ElementLocator | string, timeout?: number): Promise<void> {
    const element = this.toPlaywrightLocator(locator);
    const maxTime = timeout || this.defaultTimeout;
    const startTime = Date.now();

    while (Date.now() - startTime < maxTime) {
      if (await element.isEnabled()) {
        return;
      }
      await this.getPage().waitForTimeout(100);
    }

    throw new Error(`Element not enabled within ${maxTime}ms: ${locator}`);
  }

  async waitForCondition(condition: () => Promise<boolean>, options?: WaitOptions): Promise<void> {
    const timeout = options?.timeout || this.defaultTimeout;
    const interval = options?.interval || 100;
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      if (await condition()) {
        return;
      }
      await this.getPage().waitForTimeout(interval);
    }

    throw new Error(`Condition not met within ${timeout}ms`);
  }

  // ─────────────────────────────────────────────
  // Screenshots
  // ─────────────────────────────────────────────

  async screenshot(options?: { path?: string; fullPage?: boolean }): Promise<Buffer> {
    const page = this.getPage();
    return await page.screenshot({
      path: options?.path,
      fullPage: options?.fullPage,
    });
  }

  async screenshotElement(
    locator: ElementLocator | string,
    options?: { path?: string }
  ): Promise<Buffer> {
    const element = this.toPlaywrightLocator(locator);
    return await element.screenshot({ path: options?.path });
  }

  // ─────────────────────────────────────────────
  // Lifecycle
  // ─────────────────────────────────────────────

  async initialize(): Promise<void> {
    // Page is typically provided externally for web testing
    if (!this.page) {
      throw new Error('WebDriverAdapter: Page must be set before initialization');
    }
  }

  async close(): Promise<void> {
    if (this.page && !this.page.isClosed()) {
      await this.page.close();
    }
    this.page = null;
  }

  isConnected(): boolean {
    return this.page !== null && !this.page.isClosed();
  }
}
