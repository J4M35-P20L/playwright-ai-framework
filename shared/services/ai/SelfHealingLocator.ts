/**
 * Self-Healing Locator Middleware
 *
 * Wraps selector resolution with fallback chain + AI healing.
 * Two flavors: WebHealingLocator (Playwright) and DesktopHealingLocator (Appium).
 *
 * @module shared/services/ai/SelfHealingLocator
 */

import type { Page, Locator } from '@playwright/test';
import { createLogger } from '../../utils/logger';
import { AiSelectorHealer, type DesktopLocatorConfig } from './AiSelectorHealer';
import { HealingRecord, type HealEvent } from './HealingRecord';
import { SelectorPatcher } from './SelectorPatcher';
import type { DesktopDriverAdapter } from '../../core/drivers/desktop/DesktopDriverAdapter';

const logger = createLogger('SelfHealing');

// ─── Config Helpers ─────────────────────────────────────

export type HealingMode = 'immediate' | 'batch';

export function isHealingEnabled(): boolean {
  return process.env.SELF_HEALING === 'true';
}

export function detectHealingMode(): HealingMode {
  const explicit = process.env.SELF_HEALING_MODE;
  if (explicit === 'immediate' || explicit === 'batch') return explicit;

  // Auto-detect from worker count
  const pwWorkers = parseInt(process.env.PLAYWRIGHT_WORKERS || '1', 10);
  const cucWorkers = parseInt(process.env.CUCUMBER_WORKERS || '1', 10);

  if (pwWorkers > 1 || cucWorkers > 1) return 'batch';
  return 'immediate';
}

export function getMaxHeals(): number {
  return parseInt(process.env.SELF_HEALING_MAX || '5', 10);
}

export function getConfidenceThreshold(): number {
  return parseInt(process.env.SELF_HEALING_CONFIDENCE || '70', 10);
}

// ─── Web Healing Locator ────────────────────────────────

export interface WebHealingLocatorOptions {
  selectorSource: string;
  perSelectorTimeout?: number;
  app?: string;
}

export interface ResolveOptions {
  healable?: boolean;
  state?: 'visible' | 'attached';
}

export class WebHealingLocator {
  private page: Page;
  private selectorSource: string;
  private perSelectorTimeout: number;
  private app: string;
  private healer: AiSelectorHealer;
  private patcher: SelectorPatcher;

  constructor(page: Page, options: WebHealingLocatorOptions) {
    this.page = page;
    this.selectorSource = options.selectorSource;
    this.perSelectorTimeout = options.perSelectorTimeout || 2000;
    this.app = options.app || 'unknown';
    this.healer = new AiSelectorHealer();
    this.patcher = new SelectorPatcher();
  }

  async resolve(
    name: string,
    selectors: readonly string[],
    options?: ResolveOptions
  ): Promise<Locator> {
    const state = options?.state || 'visible';
    const healable = options?.healable !== false;

    // Try each selector in order
    for (const selector of selectors) {
      try {
        const locator = this.page.locator(selector).first();
        if (state === 'visible') {
          await locator.waitFor({ state: 'visible', timeout: this.perSelectorTimeout });
        } else {
          await locator.waitFor({ state: 'attached', timeout: this.perSelectorTimeout });
        }
        return locator;
      } catch {
        // Try next selector
      }
    }

    // All selectors failed — attempt healing
    if (!healable || !isHealingEnabled()) {
      throw new Error(`All ${selectors.length} selectors failed for "${name}" and healing is disabled`);
    }

    const record = HealingRecord.getInstance();
    if (record.getCount() >= getMaxHeals()) {
      logger.warn(`Self-healing limit reached (${getMaxHeals()}). Skipping heal for "${name}".`);
      throw new Error(`All ${selectors.length} selectors failed for "${name}" (heal limit reached)`);
    }

    let result;
    try {
      result = await this.healer.healWeb(this.page, name, selectors, getConfidenceThreshold());
    } catch (healError) {
      logger.warn(`AI heal failed for "${name}": ${healError instanceof Error ? healError.message : healError}`);
      throw new Error(`All ${selectors.length} selectors failed for "${name}" and AI heal failed`);
    }
    if (!result) {
      throw new Error(`All ${selectors.length} selectors failed for "${name}" and AI heal failed`);
    }

    // Validate the healed selector
    try {
      const locator = this.page.locator(result.selector).first();
      if (state === 'visible') {
        await locator.waitFor({ state: 'visible', timeout: this.perSelectorTimeout });
      } else {
        await locator.waitFor({ state: 'attached', timeout: this.perSelectorTimeout });
      }

      // Record and optionally patch
      const mode = detectHealingMode();
      const patched = mode === 'immediate'
        ? this.patcher.patchWebSelector(this.selectorSource, name, result.selector)
        : false;

      const event: HealEvent = {
        timestamp: new Date().toISOString(),
        selectorName: name,
        sourceFile: this.selectorSource,
        failedSelectors: [...selectors],
        healedSelector: result.selector,
        confidence: result.confidence,
        reasoning: result.reasoning,
        platform: 'web',
        app: this.app,
        patched,
      };
      record.record(event);

      return locator;
    } catch {
      throw new Error(`AI suggested selector "${result.selector}" for "${name}" but validation failed`);
    }
  }
}

// ─── Desktop Healing Locator ────────────────────────────

export interface DesktopHealingLocatorOptions {
  locatorSource: string;
  perSelectorTimeout?: number;
  app?: string;
}

export class DesktopHealingLocator {
  private driver: DesktopDriverAdapter;
  private locatorSource: string;
  private perSelectorTimeout: number;
  private app: string;
  private healer: AiSelectorHealer;
  private patcher: SelectorPatcher;

  constructor(driver: DesktopDriverAdapter, options: DesktopHealingLocatorOptions) {
    this.driver = driver;
    this.locatorSource = options.locatorSource;
    this.perSelectorTimeout = options.perSelectorTimeout || 2000;
    this.app = options.app || 'unknown';
    this.healer = new AiSelectorHealer();
    this.patcher = new SelectorPatcher();
  }

  async resolve(
    name: string,
    locator: DesktopLocatorConfig,
    options?: { healable?: boolean }
  ): Promise<string> {
    const healable = options?.healable !== false;
    const allLocators = [locator.primary, ...(locator.fallbacks || [])];

    // Try each locator in order
    for (const loc of allLocators) {
      try {
        const visible = await this.driver.isVisible(loc);
        if (visible) return loc;
      } catch {
        // Try next locator
      }
    }

    // All locators failed — attempt healing
    if (!healable || !isHealingEnabled()) {
      throw new Error(`All ${allLocators.length} locators failed for "${name}" and healing is disabled`);
    }

    const record = HealingRecord.getInstance();
    if (record.getCount() >= getMaxHeals()) {
      logger.warn(`Self-healing limit reached (${getMaxHeals()}). Skipping heal for "${name}".`);
      throw new Error(`All ${allLocators.length} locators failed for "${name}" (heal limit reached)`);
    }

    let result;
    try {
      result = await this.healer.healDesktop(this.driver, name, locator, getConfidenceThreshold());
    } catch (healError) {
      logger.warn(`AI heal failed for "${name}": ${healError instanceof Error ? healError.message : healError}`);
      throw new Error(`All ${allLocators.length} locators failed for "${name}" and AI heal failed`);
    }
    if (!result) {
      throw new Error(`All ${allLocators.length} locators failed for "${name}" and AI heal failed`);
    }

    // Validate the healed locator
    const valid = await this.driver.isVisible(result.selector);
    if (!valid) {
      throw new Error(`AI suggested locator "${result.selector}" for "${name}" but validation failed`);
    }

    // Record and optionally patch
    const mode = detectHealingMode();
    const patched = mode === 'immediate'
      ? this.patcher.patchDesktopLocator(this.locatorSource, name, result.selector)
      : false;

    const event: HealEvent = {
      timestamp: new Date().toISOString(),
      selectorName: name,
      sourceFile: this.locatorSource,
      failedSelectors: allLocators,
      healedSelector: result.selector,
      confidence: result.confidence,
      reasoning: result.reasoning,
      platform: 'desktop',
      app: this.app,
      patched,
    };
    record.record(event);

    return result.selector;
  }
}
