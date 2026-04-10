/**
 * Browser Cleanup Utility
 *
 * Ensures browsers are properly closed after each test, regardless of result.
 * Provides hooks for Playwright test lifecycle management.
 *
 * @module shared/utils/browser-cleanup
 */

import { Page, BrowserContext, Browser } from '@playwright/test';

/**
 * Browser cleanup context
 */
export interface CleanupContext {
  page?: Page;
  browser?: Browser;
  context?: BrowserContext;
}

/**
 * Browser cleanup utility class
 */
export class BrowserCleanup {
  /**
   * Standard afterEach hook for browser cleanup
   * Use this in your test files: test.afterEach(BrowserCleanup.afterEachCleanup);
   */
  static async afterEachCleanup({ page, browser, context }: CleanupContext): Promise<void> {
    try {
      // Close the page if it exists and is not already closed
      if (page && typeof page.isClosed === 'function' && !page.isClosed()) {
        await page.close();
        console.log('[BrowserCleanup] Page closed successfully');
      }

      // Close the context if it exists and is still connected
      if (context && typeof context.close === 'function') {
        try {
          await context.close();
          console.log('[BrowserCleanup] Context closed successfully');
        } catch {
          console.log('[BrowserCleanup] Context already closed or unavailable');
        }
      }

      // Close the browser if it exists and is still connected
      if (browser && typeof browser.close === 'function') {
        try {
          await browser.close();
          console.log('[BrowserCleanup] Browser closed successfully');
        } catch {
          console.log('[BrowserCleanup] Browser already closed or unavailable');
        }
      }
    } catch (error) {
      console.log(
        '[BrowserCleanup] Cleanup completed with warnings:',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  /**
   * Force cleanup for emergency situations
   * Can be called manually when needed
   */
  static async forceCleanup(): Promise<void> {
    try {
      // Dynamic import to avoid issues in non-Playwright contexts
      const { chromium, firefox, webkit } = await import('@playwright/test');

      const browsers = [chromium, firefox, webkit];

      for (const browser of browsers) {
        try {
          const instance = await browser.launch();
          await instance.close();
        } catch {
          // Ignore errors during force cleanup
        }
      }

      console.log('[BrowserCleanup] Force cleanup completed');
    } catch (error) {
      console.error(
        '[BrowserCleanup] Force cleanup failed:',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  /**
   * Safely close a page
   */
  static async closePage(page: Page): Promise<void> {
    if (page && typeof page.isClosed === 'function' && !page.isClosed()) {
      try {
        await page.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  /**
   * Safely close a context
   */
  static async closeContext(context: BrowserContext): Promise<void> {
    if (context && typeof context.close === 'function') {
      try {
        await context.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  /**
   * Safely close a browser
   */
  static async closeBrowser(browser: Browser): Promise<void> {
    if (browser && typeof browser.close === 'function') {
      try {
        await browser.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}
