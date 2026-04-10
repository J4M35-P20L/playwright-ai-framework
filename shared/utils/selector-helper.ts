/**
 * Selector Helper Utility
 *
 * Provides robust element location with multiple selector fallback strategies.
 * Reduces code duplication for common patterns like trying multiple selectors.
 *
 * @module shared/utils/selector-helper
 */

import { Page, Locator } from '@playwright/test';
import { Timeouts } from '../constants';

/**
 * Selector options for finding elements
 */
export interface SelectorOptions {
  timeout?: number;
  state?: 'visible' | 'attached' | 'detached' | 'hidden';
}

/**
 * Try multiple selectors and return the first one that matches
 */
export async function findFirstMatch(
  page: Page,
  selectors: string[],
  options: SelectorOptions = {}
): Promise<Locator | null> {
  const { timeout = Timeouts.SHORT, state = 'visible' } = options;

  for (const selector of selectors) {
    try {
      const locator = page.locator(selector).first();
      await locator.waitFor({ state, timeout });
      return locator;
    } catch {
      // Continue to next selector
    }
  }

  return null;
}

/**
 * Click the first matching element from a list of selectors
 */
export async function clickFirstMatch(
  page: Page,
  selectors: string[],
  options: SelectorOptions = {}
): Promise<boolean> {
  const locator = await findFirstMatch(page, selectors, options);

  if (locator) {
    await locator.click();
    return true;
  }

  return false;
}

/**
 * Fill the first matching input from a list of selectors
 */
export async function fillFirstMatch(
  page: Page,
  selectors: string[],
  value: string,
  options: SelectorOptions = {}
): Promise<boolean> {
  const locator = await findFirstMatch(page, selectors, options);

  if (locator) {
    await locator.fill(value);
    return true;
  }

  return false;
}

/**
 * Wait for any of the given selectors to appear
 */
export async function waitForAny(
  page: Page,
  selectors: string[],
  options: SelectorOptions = {}
): Promise<string | null> {
  const { timeout = Timeouts.SHORT, state = 'visible' } = options;

  // Try each selector and return the first one that succeeds
  for (const selector of selectors) {
    try {
      await page
        .locator(selector)
        .first()
        .waitFor({ state, timeout: Math.min(timeout / selectors.length, 2000) });
      return selector;
    } catch {
      // Continue to next selector
    }
  }

  return null;
}

/**
 * Build a dynamic text selector
 */
export function textSelector(text: string, exact: boolean = false): string {
  return exact ? `text="${text}"` : `text=${text}`;
}

/**
 * Build a role selector with optional name
 */
export function roleSelector(role: string, name?: string): string {
  if (name) {
    return `role=${role}[name="${name}"]`;
  }
  return `role=${role}`;
}

/**
 * Build a test ID selector
 */
export function testIdSelector(testId: string): string {
  return `[data-testid="${testId}"]`;
}

/**
 * Build a data attribute selector
 */
export function dataAttributeSelector(attribute: string, value: string): string {
  return `[data-${attribute}="${value}"]`;
}

/**
 * Build an ARIA selector
 */
export function ariaSelector(role: string, label?: string): string {
  if (label) {
    return `[role="${role}"][aria-label="${label}"]`;
  }
  return `[role="${role}"]`;
}
