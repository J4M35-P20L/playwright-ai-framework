import { test, expect } from '@playwright/test';

// ─── Fixture: catalog ──────────────────────────────────

const MOCK_CATALOG = {
  app: 'demo-app',
  catalogVersion: 'abc123',
  generatedAt: '2026-03-30T12:00:00Z',
  steps: [
    {
      keyword: 'When',
      pattern: 'I click {string} on the products page',
      parameters: [{ name: 'param0', type: 'string' }],
      description: 'Click a button on the products page',
      source: 'apps/demo-app/steps/action.steps.ts:20',
    },
    {
      keyword: 'Then',
      pattern: 'I search and select the API-created customer',
      parameters: [],
      description: 'Search for and select customer',
      source: 'apps/demo-app/steps/action.steps.ts:50',
    },
    {
      keyword: 'Given',
      pattern: 'the {string} screen is visible',
      parameters: [{ name: 'param0', type: 'string' }],
      description: 'Wait for a screen to be visible',
      source: 'apps/demo-app/steps/action.steps.ts:60',
    },
    {
      keyword: 'When',
      pattern: 'I select the {string} billing frequency',
      parameters: [{ name: 'param0', type: 'string' }],
      description: 'Select billing frequency',
      source: 'apps/demo-app/steps/action.steps.ts:100',
    },
  ],
};

/** Helper: mock getAiClient in the AiClientFactory module */
function mockAiClient(mockClient: Record<string, unknown>): () => void {
  const factoryModule = require('../../../shared/services/ai/AiClientFactory');
  const original = factoryModule.getAiClient;
  factoryModule.getAiClient = () => mockClient;
  return () => { factoryModule.getAiClient = original; };
}

test.describe('NlStepResolver', () => {
  test('resolves a single NL string to one step', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      complete: async () => JSON.stringify([
        { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['Add to Cart'], confidence: 0.95 },
      ]),
    });

    try {
      const { NlStepResolver } = require('../../../shared/services/ai/NlStepResolver');
      const resolver = new NlStepResolver();

      const result = await resolver.resolve(
        { text: 'click Add to Cart on the products page', keyword: 'When', app: 'demo-app' },
        MOCK_CATALOG
      );

      expect(result.steps).toHaveLength(1);
      expect(result.steps[0].pattern).toBe('I click {string} on the products page');
      expect(result.steps[0].parameters).toEqual(['Add to Cart']);
      expect(result.steps[0].confidence).toBe(0.95);
      expect(result.originalText).toBe('click Add to Cart on the products page');
      expect(result.usedCache).toBe(false);
    } finally {
      restore();
    }
  });

  test('resolves multi-step NL string to multiple steps', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      complete: async () => JSON.stringify([
        { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['Add to Cart'], confidence: 0.93 },
        { pattern: 'I search and select the API-created customer', keyword: 'Then', parameters: [], confidence: 0.88 },
      ]),
    });

    try {
      const { NlStepResolver } = require('../../../shared/services/ai/NlStepResolver');
      const resolver = new NlStepResolver();

      const result = await resolver.resolve(
        { text: 'click Add to Cart and search for the customer', keyword: 'When', app: 'demo-app' },
        MOCK_CATALOG
      );

      expect(result.steps).toHaveLength(2);
      expect(result.steps[0].pattern).toBe('I click {string} on the products page');
      expect(result.steps[1].pattern).toBe('I search and select the API-created customer');
    } finally {
      restore();
    }
  });

  test('fails when confidence is below threshold', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      complete: async () => JSON.stringify([
        { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['???'], confidence: 0.12 },
      ]),
    });

    try {
      const { NlStepResolver } = require('../../../shared/services/ai/NlStepResolver');
      const resolver = new NlStepResolver({ confidenceThreshold: 0.7 });

      await expect(
        resolver.resolve(
          { text: 'wiggle the flarbinator', keyword: 'When', app: 'demo-app' },
          MOCK_CATALOG
        )
      ).rejects.toThrow(/confidence/i);
    } finally {
      restore();
    }
  });

  test('error message includes top suggestions on low confidence', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      complete: async () => JSON.stringify([
        { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['???'], confidence: 0.12 },
        { pattern: 'I select the {string} billing frequency', keyword: 'When', parameters: ['???'], confidence: 0.10 },
      ]),
    });

    try {
      const { NlStepResolver } = require('../../../shared/services/ai/NlStepResolver');
      const resolver = new NlStepResolver({ confidenceThreshold: 0.7 });

      try {
        await resolver.resolve(
          { text: 'wiggle the flarbinator', keyword: 'When', app: 'demo-app' },
          MOCK_CATALOG
        );
        expect(true).toBe(false); // Should not reach
      } catch (err: any) {
        expect(err.message).toContain('Did you mean');
        expect(err.message).toContain('I click {string} on the products page');
      }
    } finally {
      restore();
    }
  });

  test('throws AiServiceUnavailableError when no provider configured', async () => {
    const { AiServiceUnavailableError } = require('../../../shared/services/ai/types');
    const factoryModule = require('../../../shared/services/ai/AiClientFactory');
    const original = factoryModule.getAiClient;
    factoryModule.getAiClient = () => { throw new AiServiceUnavailableError(); };

    try {
      const { NlStepResolver } = require('../../../shared/services/ai/NlStepResolver');
      const resolver = new NlStepResolver();

      await expect(
        resolver.resolve(
          { text: 'click Add to Cart', keyword: 'When', app: 'demo-app' },
          MOCK_CATALOG
        )
      ).rejects.toThrow(/AI provider|unavailable/i);
    } finally {
      factoryModule.getAiClient = original;
    }
  });

  test('confidence threshold is configurable', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      complete: async () => JSON.stringify([
        { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['Add to Cart'], confidence: 0.55 },
      ]),
    });

    try {
      const { NlStepResolver } = require('../../../shared/services/ai/NlStepResolver');
      const resolver = new NlStepResolver({ confidenceThreshold: 0.5 });
      const result = await resolver.resolve(
        { text: 'click Add to Cart', keyword: 'When', app: 'demo-app' },
        MOCK_CATALOG
      );
      expect(result.steps).toHaveLength(1);
    } finally {
      restore();
    }
  });

  test('validates AI response is an array', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      complete: async () => '{"not": "an array"}',
    });

    try {
      const { NlStepResolver } = require('../../../shared/services/ai/NlStepResolver');
      const resolver = new NlStepResolver();

      await expect(
        resolver.resolve(
          { text: 'click Add to Cart', keyword: 'When', app: 'demo-app' },
          MOCK_CATALOG
        )
      ).rejects.toThrow(/invalid|parse|array/i);
    } finally {
      restore();
    }
  });
});
