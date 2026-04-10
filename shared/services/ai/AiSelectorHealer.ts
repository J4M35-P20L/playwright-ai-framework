/**
 * AI Selector Healer
 *
 * Captures page context (DOM or UI tree), prompts Claude to find a replacement
 * selector, and validates the suggestion.
 *
 * @module shared/services/ai/AiSelectorHealer
 */

import { createLogger } from '../../utils/logger';
import { getAiClient } from './index';

const logger = createLogger('SelfHealing');

// ─── Types ──────────────────────────────────────────────

export interface HealResult {
  selector: string;
  confidence: number;
  reasoning: string;
}

export interface DesktopLocatorConfig {
  primary: string;
  fallbacks?: string[];
  description?: string;
}

// ─── Constants ──────────────────────────────────────────

const DEFAULT_WEB_MAX_DOM = 50_000;
const DEFAULT_DESKTOP_MAX_UI_TREE = 30_000;

const WEB_SYSTEM_PROMPT = `You are a Playwright selector repair engine. An element could not be found using the known selectors. Analyze the DOM and find the correct element.

Rules:
- Prefer data-testid, role-based, or text selectors over fragile CSS/XPath
- The element must be visible and interactive
- Return ONLY a JSON object: { "selector": "...", "confidence": 0-100, "reasoning": "..." }
- If you cannot confidently identify the element, set confidence to 0`;

const DESKTOP_SYSTEM_PROMPT = `You are a Windows desktop UI automation selector repair engine. An element could not be found using the known locators. Analyze the UI automation tree and find the correct element.

Rules:
- Prefer AutomationId > Name > AccessibilityId > XPath
- The element must exist in the current UI tree
- Return ONLY a JSON object: { "selector": "...", "confidence": 0-100, "reasoning": "..." }
- Use format: "Strategy=Value" (e.g., "AutomationId=btnLogin", "Name=Login")
- If you cannot confidently identify the element, set confidence to 0`;

// ─── Implementation ─────────────────────────────────────

export class AiSelectorHealer {
  /** Clean DOM by stripping script, style, and SVG tags, then truncate */
  cleanDom(html: string, maxLength: number = DEFAULT_WEB_MAX_DOM): string {
    let cleaned = html;
    // Strip <script>...</script>
    cleaned = cleaned.replace(/<script[\s\S]*?<\/script>/gi, '');
    // Strip <style>...</style>
    cleaned = cleaned.replace(/<style[\s\S]*?<\/style>/gi, '');
    // Strip <svg>...</svg>
    cleaned = cleaned.replace(/<svg[\s\S]*?<\/svg>/gi, '');

    if (cleaned.length > maxLength) {
      cleaned = cleaned.substring(0, maxLength);
    }
    return cleaned;
  }

  /** Build prompt for web selector healing */
  buildWebPrompt(name: string, failedSelectors: readonly string[], dom: string): string {
    const lines: string[] = [
      `Element name: "${name}"`,
      `Failed selectors:`,
      ...failedSelectors.map((s) => `  - ${s}`),
      '',
      'Current DOM (may be truncated):',
      dom,
    ];
    return lines.join('\n');
  }

  /** Build prompt for desktop locator healing */
  buildDesktopPrompt(
    name: string,
    locator: DesktopLocatorConfig,
    uiTree: string
  ): string {
    const allLocators = [locator.primary, ...(locator.fallbacks || [])];
    const lines: string[] = [
      `Element name: "${name}"`,
      locator.description ? `Description: ${locator.description}` : '',
      `Failed locators:`,
      ...allLocators.map((l) => `  - ${l}`),
      '',
      'Current UI Automation tree (may be truncated):',
      uiTree.substring(0, DEFAULT_DESKTOP_MAX_UI_TREE),
    ].filter(Boolean);
    return lines.join('\n');
  }

  /** Parse Claude's JSON response into a HealResult */
  parseHealResponse(response: string, confidenceThreshold: number = 70): HealResult | null {
    try {
      // Strip markdown code fences if present
      let json = response.trim();
      const fenceMatch = json.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
      if (fenceMatch) {
        json = fenceMatch[1].trim();
      }

      const parsed = JSON.parse(json);

      if (!parsed.selector || typeof parsed.selector !== 'string' || parsed.selector.trim() === '') {
        return null;
      }

      const confidence = typeof parsed.confidence === 'number' ? parsed.confidence : 0;
      if (confidence < confidenceThreshold) {
        logger.warn(`AI heal response below confidence threshold: ${confidence}% < ${confidenceThreshold}%`);
        return null;
      }

      return {
        selector: parsed.selector,
        confidence,
        reasoning: parsed.reasoning || '',
      };
    } catch {
      logger.warn('Failed to parse AI heal response as JSON');
      return null;
    }
  }

  /** Heal a web selector using Claude */
  async healWeb(
    page: { content(): Promise<string> },
    name: string,
    failedSelectors: readonly string[],
    confidenceThreshold?: number
  ): Promise<HealResult | null> {
    logger.info(`Selector "${name}" failed all ${failedSelectors.length} fallbacks, attempting AI heal...`);

    try {
      const rawDom = await page.content();
      const dom = this.cleanDom(rawDom);
      const prompt = this.buildWebPrompt(name, failedSelectors, dom);

      const client = getAiClient();
      const response = await client.complete(WEB_SYSTEM_PROMPT, prompt);

      return this.parseHealResponse(response, confidenceThreshold);
    } catch (error) {
      logger.warn(`AI heal failed for "${name}": ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }

  /** Heal a desktop locator using Claude */
  async healDesktop(
    driver: { getSource(): Promise<string> },
    name: string,
    locator: DesktopLocatorConfig,
    confidenceThreshold?: number
  ): Promise<HealResult | null> {
    const allLocators = [locator.primary, ...(locator.fallbacks || [])];
    logger.info(`Selector "${name}" failed all ${allLocators.length} fallbacks, attempting AI heal...`);

    try {
      const uiTree = await driver.getSource();
      const prompt = this.buildDesktopPrompt(name, locator, uiTree);

      const client = getAiClient();
      const response = await client.complete(DESKTOP_SYSTEM_PROMPT, prompt);

      return this.parseHealResponse(response, confidenceThreshold);
    } catch (error) {
      logger.warn(`AI heal failed for "${name}": ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }
}
