/**
 * Base Web Page
 *
 * Base class for all web page objects.
 * Provides common methods for Playwright-based web UI automation.
 *
 * @module shared/core/pages/BaseWebPage
 */

import { Page, Locator } from '@playwright/test';
import { Timeouts } from '../../constants';

/**
 * Base Page Object class with common methods for web automation
 */
export class BaseWebPage {
  protected page: Page;
  protected defaultTimeout: number;

  constructor(page: Page, options?: { timeout?: number }) {
    this.page = page;
    this.defaultTimeout = options?.timeout || Timeouts.PAGE_LOAD;
  }

  // ─────────────────────────────────────────────
  // Navigation
  // ─────────────────────────────────────────────

  /**
   * Navigate to URL with complete DOM loading wait
   */
  async navigate(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await this.waitForCompletePageLoad();
  }

  /**
   * Wait for complete page load including DOM and any dynamic content
   */
  async waitForCompletePageLoad(timeout?: number): Promise<void> {
    const waitTimeout = timeout || this.defaultTimeout;

    // Wait for DOM to be fully loaded
    await this.page.waitForLoadState('domcontentloaded', { timeout: waitTimeout });

    // Wait for the page to be stable
    await this.page.waitForLoadState('load', { timeout: waitTimeout });

    // Additional wait for any dynamic content or JavaScript to finish
    await this.page.waitForTimeout(1000);
  }

  /**
   * Get page title
   */
  async getTitle(): Promise<string> {
    return await this.page.title();
  }

  /**
   * Get current URL
   */
  getUrl(): string {
    return this.page.url();
  }

  // ─────────────────────────────────────────────
  // Element Waiting
  // ─────────────────────────────────────────────

  /**
   * Wait for locator to be available and visible
   */
  async waitForLocator(locator: Locator, timeout?: number): Promise<void> {
    const waitTimeout = timeout || this.defaultTimeout;
    await locator.waitFor({ state: 'visible', timeout: waitTimeout });
    await locator.waitFor({ state: 'attached', timeout: waitTimeout });
  }

  /**
   * Wait for element with enhanced loading checks
   */
  async waitForElement(selector: string, timeout?: number): Promise<void> {
    const waitTimeout = timeout || this.defaultTimeout;
    await this.page.waitForSelector(selector, { state: 'visible', timeout: waitTimeout });
    await this.page.waitForSelector(selector, { state: 'attached', timeout: waitTimeout });
  }

  /**
   * Wait for element to be hidden
   */
  async waitForHidden(selector: string, timeout?: number): Promise<void> {
    const waitTimeout = timeout || this.defaultTimeout;
    await this.page.waitForSelector(selector, { state: 'hidden', timeout: waitTimeout });
  }

  /**
   * Wait for navigation to complete
   */
  async waitForNavigation(timeout?: number): Promise<void> {
    const waitTimeout = timeout || this.defaultTimeout;
    await this.page.waitForLoadState('load', { timeout: waitTimeout });
  }

  // ─────────────────────────────────────────────
  // Element Interactions (Selector-based)
  // ─────────────────────────────────────────────

  /**
   * Click element with complete DOM wait
   */
  async clickElement(selector: string): Promise<void> {
    await this.waitForElement(selector);
    await this.page.click(selector);
    await this.waitForCompletePageLoad();
  }

  /**
   * Fill input with DOM wait
   */
  async fillInput(selector: string, text: string): Promise<void> {
    await this.waitForElement(selector);
    await this.page.fill(selector, text);
    await this.page.waitForTimeout(200); // Wait for input processing
  }

  /**
   * Get text content of element
   */
  async getText(selector: string): Promise<string> {
    await this.waitForElement(selector);
    return (await this.page.textContent(selector)) || '';
  }

  /**
   * Check if element is visible
   */
  async isElementVisible(selector: string, timeout?: number): Promise<boolean> {
    try {
      await this.page.waitForSelector(selector, {
        state: 'visible',
        timeout: timeout || Timeouts.SHORT,
      });
      return true;
    } catch {
      return false;
    }
  }

  // ─────────────────────────────────────────────
  // Element Interactions (Locator-based)
  // ─────────────────────────────────────────────

  /**
   * Click locator with complete DOM wait
   */
  async clickLocator(locator: Locator): Promise<void> {
    await this.waitForLocator(locator);
    await locator.click();
    await this.waitForCompletePageLoad();
  }

  /**
   * Fill locator input with DOM wait
   */
  async fillLocatorInput(locator: Locator, text: string): Promise<void> {
    await this.waitForLocator(locator);
    await locator.fill(text);
    await this.page.waitForTimeout(200); // Wait for input processing
  }

  /**
   * Get text content from locator
   */
  async getLocatorText(locator: Locator): Promise<string> {
    await this.waitForLocator(locator);
    return (await locator.textContent()) || '';
  }

  /**
   * Check if locator is visible
   */
  async isLocatorVisible(locator: Locator, timeout?: number): Promise<boolean> {
    try {
      await locator.waitFor({
        state: 'visible',
        timeout: timeout || Timeouts.MEDIUM,
      });
      return true;
    } catch {
      return false;
    }
  }

  // ─────────────────────────────────────────────
  // Screenshots
  // ─────────────────────────────────────────────

  /**
   * Take screenshot of current page
   */
  async screenshot(path?: string): Promise<Buffer> {
    return await this.page.screenshot({ path });
  }

  /**
   * Take screenshot of specific element
   */
  async screenshotElement(selector: string, path?: string): Promise<Buffer> {
    await this.waitForElement(selector);
    const element = this.page.locator(selector);
    return await element.screenshot({ path });
  }

  // ─────────────────────────────────────────────
  // Utility Methods
  // ─────────────────────────────────────────────

  /**
   * Get underlying Playwright page
   */
  getPage(): Page {
    return this.page;
  }

  /**
   * Wait for loading overlay to disappear
   */
  async waitForLoadingOverlayToDisappear(timeout?: number): Promise<void> {
    const waitTimeout = timeout || this.defaultTimeout;
    const loadingOverlay = this.page.locator('#full-overlay, #loading-center');
    try {
      await loadingOverlay.waitFor({ state: 'hidden', timeout: waitTimeout });
    } catch {
      // Overlay may not exist or already hidden
    }
  }

  /**
   * Wait for network idle state
   */
  async waitForNetworkIdle(timeout: number = 10000): Promise<void> {
    try {
      await this.page.waitForLoadState('networkidle', { timeout });
    } catch {
      // Network may not fully idle in some cases, continue
    }
  }

  /**
   * Click locator then wait for full page load
   */
  async clickAndWaitForLoad(locator: Locator): Promise<void> {
    await locator.waitFor({ state: 'visible', timeout: this.defaultTimeout });
    await locator.click();
    await this.waitForCompletePageLoad();
  }

  /**
   * Fill a locator-based input after waiting for visibility
   */
  async fillLocatorField(locator: Locator, text: string): Promise<void> {
    await locator.waitFor({ state: 'visible', timeout: this.defaultTimeout });
    await locator.fill(text);
  }

  /**
   * Wait for a new page (tab) to open in the browser context during a trigger action
   */
  async waitForNewPageInContext(trigger: () => Promise<void>, timeout: number = 30000): Promise<Page> {
    const context = this.page.context();
    const [newPage] = await Promise.all([
      context.waitForEvent('page', { timeout }),
      trigger(),
    ]);
    const startTime = Date.now();
    while (Date.now() - startTime < timeout) {
      const url = newPage.url();
      if (url && url !== 'about:blank') {
        try {
          await newPage.waitForLoadState('domcontentloaded', { timeout: 5000 });
        } catch {
          // Some pages don't fire this event
        }
        return newPage;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return newPage;
  }

  /**
   * Pause execution (use sparingly)
   */
  protected async pause(ms: number): Promise<void> {
    await this.page.waitForTimeout(ms);
  }

  /**
   * Execute keyboard shortcut
   */
  protected async keyboard(key: string): Promise<void> {
    await this.page.keyboard.press(key);
  }
}
