import { test, expect } from '@playwright/test';

// ─── Mock helpers ───────────────────────────────────────

/** Creates a mock Playwright Page with configurable locator behavior */
function createMockPage(locatorResults: Record<string, { visible: boolean; attached?: boolean }>) {
  return {
    content: async () => '<html><body><button>Mock</button></body></html>',
    locator: (selector: string) => ({
      first: () => ({
        waitFor: async (opts: { state: string; timeout: number }) => {
          const entry = locatorResults[selector];
          if (!entry) throw new Error(`Element not found: ${selector}`);
          if (opts.state === 'visible' && !entry.visible) throw new Error(`Not visible: ${selector}`);
          if (opts.state === 'attached' && !entry.attached && !entry.visible) throw new Error(`Not attached: ${selector}`);
        },
      }),
    }),
  };
}

/** Creates a mock AiSelectorHealer */
function createMockHealer(result: { selector: string; confidence: number; reasoning: string } | null) {
  return {
    healWeb: async () => result,
    cleanDom: (html: string) => html,
    buildWebPrompt: () => '',
    buildDesktopPrompt: () => '',
    parseHealResponse: () => result,
  };
}

test.describe('SelfHealingLocator', () => {
  const originalEnv = { ...process.env };

  test.afterEach(() => {
    process.env = { ...originalEnv };
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    HealingRecord.getInstance().reset();
  });

  test.describe('config helpers', () => {
    test('detectHealingMode returns immediate when no worker env vars set', () => {
      const { detectHealingMode } = require('../../../shared/services/ai/SelfHealingLocator');
      delete process.env.PLAYWRIGHT_WORKERS;
      delete process.env.CUCUMBER_WORKERS;
      delete process.env.SELF_HEALING_MODE;

      expect(detectHealingMode()).toBe('immediate');
    });

    test('detectHealingMode returns batch when PLAYWRIGHT_WORKERS > 1', () => {
      const { detectHealingMode } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.PLAYWRIGHT_WORKERS = '4';
      delete process.env.SELF_HEALING_MODE;

      expect(detectHealingMode()).toBe('batch');
    });

    test('detectHealingMode returns batch when CUCUMBER_WORKERS > 1', () => {
      const { detectHealingMode } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.CUCUMBER_WORKERS = '2';
      delete process.env.SELF_HEALING_MODE;

      expect(detectHealingMode()).toBe('batch');
    });

    test('detectHealingMode respects explicit SELF_HEALING_MODE override', () => {
      const { detectHealingMode } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING_MODE = 'batch';

      expect(detectHealingMode()).toBe('batch');
    });

    test('isHealingEnabled returns false when SELF_HEALING is not set', () => {
      const { isHealingEnabled } = require('../../../shared/services/ai/SelfHealingLocator');
      delete process.env.SELF_HEALING;

      expect(isHealingEnabled()).toBe(false);
    });

    test('isHealingEnabled returns true when SELF_HEALING=true', () => {
      const { isHealingEnabled } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING = 'true';

      expect(isHealingEnabled()).toBe(true);
    });

    test('getMaxHeals returns 5 by default', () => {
      const { getMaxHeals } = require('../../../shared/services/ai/SelfHealingLocator');
      delete process.env.SELF_HEALING_MAX;

      expect(getMaxHeals()).toBe(5);
    });

    test('getMaxHeals reads from SELF_HEALING_MAX env var', () => {
      const { getMaxHeals } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING_MAX = '10';

      expect(getMaxHeals()).toBe(10);
    });

    test('getConfidenceThreshold returns 70 by default', () => {
      const { getConfidenceThreshold } = require('../../../shared/services/ai/SelfHealingLocator');
      delete process.env.SELF_HEALING_CONFIDENCE;

      expect(getConfidenceThreshold()).toBe(70);
    });

    test('getConfidenceThreshold reads from SELF_HEALING_CONFIDENCE env var', () => {
      const { getConfidenceThreshold } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING_CONFIDENCE = '90';

      expect(getConfidenceThreshold()).toBe(90);
    });
  });

  test.describe('WebHealingLocator.resolve', () => {
    test('returns locator on primary selector success (no healing triggered)', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');

      const page = createMockPage({ 'text=SIGN IN': { visible: true } });
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      const result = await locator.resolve('signIn', ['text=SIGN IN', 'button.alt']);
      expect(result).toBeDefined();
    });

    test('returns locator on fallback selector success (no healing triggered)', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');

      const page = createMockPage({
        'button.primary': { visible: false },
        'button.fallback': { visible: true },
      });
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      // Primary fails, fallback succeeds
      const result = await locator.resolve('btn', ['button.primary', 'button.fallback']);
      expect(result).toBeDefined();
    });

    test('throws when all selectors fail and healing is disabled', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');
      delete process.env.SELF_HEALING;

      const page = createMockPage({});
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      await expect(locator.resolve('btn', ['button.gone'])).rejects.toThrow('healing is disabled');
    });

    test('throws when healable is false even if healing is enabled', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING = 'true';

      const page = createMockPage({});
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      await expect(
        locator.resolve('btn', ['button.gone'], { healable: false })
      ).rejects.toThrow('healing is disabled');
    });

    test('heals and returns element when all selectors fail and AI succeeds', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING = 'true';

      // Page: original selector fails, healed selector works
      const page = createMockPage({ '[data-testid="healed"]': { visible: true } });
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      // Replace internal healer with mock
      (locator as any).healer = createMockHealer({
        selector: '[data-testid="healed"]',
        confidence: 90,
        reasoning: 'Found it',
      });

      const result = await locator.resolve('btn', ['button.gone']);
      expect(result).toBeDefined();
    });

    test('throws when AI heal returns null (low confidence)', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING = 'true';

      const page = createMockPage({});
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      (locator as any).healer = createMockHealer(null);

      await expect(locator.resolve('btn', ['button.gone'])).rejects.toThrow('AI heal failed');
    });

    test('throws when AI service is unavailable', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');
      process.env.SELF_HEALING = 'true';

      const page = createMockPage({});
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      (locator as any).healer = {
        healWeb: async () => { throw new Error('AiServiceUnavailableError: No API key'); },
      };

      await expect(locator.resolve('btn', ['button.gone'])).rejects.toThrow('AI heal failed');
    });

    test('enforces max heals across multiple resolve calls', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');
      const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
      process.env.SELF_HEALING = 'true';
      process.env.SELF_HEALING_MAX = '1';

      const record = HealingRecord.getInstance();

      // First heal succeeds and fills the limit
      const page1 = createMockPage({ '[data-testid="healed"]': { visible: true } });
      const locator1 = new WebHealingLocator(page1 as any, { selectorSource: 'test.ts', app: 'web-app' });
      (locator1 as any).healer = createMockHealer({
        selector: '[data-testid="healed"]',
        confidence: 90,
        reasoning: 'Found it',
      });

      await locator1.resolve('btn1', ['button.gone1']);
      expect(record.getCount()).toBe(1);

      // Second heal should be blocked by limit
      const page2 = createMockPage({});
      const locator2 = new WebHealingLocator(page2 as any, { selectorSource: 'test.ts', app: 'web-app' });
      (locator2 as any).healer = createMockHealer({
        selector: '[data-testid="healed2"]',
        confidence: 90,
        reasoning: 'Found it',
      });

      await expect(locator2.resolve('btn2', ['button.gone2'])).rejects.toThrow('heal limit reached');
    });

    test('state: attached works for hidden elements', async () => {
      const { WebHealingLocator } = require('../../../shared/services/ai/SelfHealingLocator');

      // Element is attached but not visible
      const page = createMockPage({ 'input[type="hidden"]': { visible: false, attached: true } });
      const locator = new WebHealingLocator(page as any, { selectorSource: 'test.ts' });

      const result = await locator.resolve(
        'hiddenInput',
        ['input[type="hidden"]'],
        { state: 'attached' }
      );
      expect(result).toBeDefined();
    });
  });
});
