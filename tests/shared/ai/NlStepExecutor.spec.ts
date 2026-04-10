import { test, expect } from '@playwright/test';

// ─── Fixtures ──────────────────────────────────────────

const MOCK_RESOLVE_RESULT = {
  steps: [
    { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['Add to Cart'], confidence: 0.95 },
    { pattern: 'I search and select the API-created customer', keyword: 'Then', parameters: [], confidence: 0.88 },
  ],
  originalText: 'click Add to Cart and search for customer',
  app: 'demo-app',
  provider: 'bedrock',
  usedCache: false,
};

const SINGLE_STEP_RESULT = {
  steps: [
    { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['Add to Cart'], confidence: 0.95 },
  ],
  originalText: 'click Add to Cart',
  app: 'demo-app',
  provider: 'bedrock',
  usedCache: false,
};

/** Creates a mock Cucumber supportCodeLibrary with registered patterns */
function createMockRegistry(patterns: Map<string, (...args: any[]) => Promise<void>>) {
  return {
    stepDefinitions: Array.from(patterns.entries()).map(([pattern, code]) => ({
      pattern: { source: pattern },
      code,
    })),
  };
}

/** Creates a mock World object */
function createMockWorld() {
  return {
    parameters: { app: 'demo-app' },
    desktopDriver: { click: async () => {} },
    scenarioContext: {},
  };
}

test.describe('NlStepExecutor', () => {
  test('executes a single resolved step successfully', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    const executedWith: any[] = [];
    const registry = createMockRegistry(new Map([
      ['I click {string} on the products page', async function (this: any, button: string) {
        executedWith.push(button);
      }],
    ]));

    const executor = new NlStepExecutor({ registry });
    const result = await executor.execute(SINGLE_STEP_RESULT, createMockWorld());

    expect(result.stepsExecuted).toBe(1);
    expect(result.stepResults).toHaveLength(1);
    expect(result.stepResults[0].status).toBe('passed');
    expect(result.stepResults[0].pattern).toBe('I click {string} on the products page');
    expect(result.stepResults[0].parameters).toEqual(['Add to Cart']);
    expect(executedWith).toEqual(['Add to Cart']);
  });

  test('executes multiple steps in sequence', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    const executionOrder: string[] = [];
    const registry = createMockRegistry(new Map([
      ['I click {string} on the products page', async function () { executionOrder.push('click'); }],
      ['I search and select the API-created customer', async function () { executionOrder.push('search'); }],
    ]));

    const executor = new NlStepExecutor({ registry });
    const result = await executor.execute(MOCK_RESOLVE_RESULT, createMockWorld());

    expect(result.stepsExecuted).toBe(2);
    expect(executionOrder).toEqual(['click', 'search']);
    expect(result.stepResults[0].status).toBe('passed');
    expect(result.stepResults[1].status).toBe('passed');
  });

  test('stops execution on first step failure and reports context', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    const registry = createMockRegistry(new Map([
      ['I click {string} on the products page', async function () { throw new Error('Element not found'); }],
      ['I search and select the API-created customer', async function () {}],
    ]));

    const executor = new NlStepExecutor({ registry });
    const result = await executor.execute(MOCK_RESOLVE_RESULT, createMockWorld());

    expect(result.stepsExecuted).toBe(1); // stopped at first failure
    expect(result.stepResults[0].status).toBe('failed');
    expect(result.stepResults[0].error).toContain('Element not found');
    expect(result.stepResults[1].status).toBe('skipped');
  });

  test('throws when a pattern is not found in the registry', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    // Registry has NO step definitions
    const registry = createMockRegistry(new Map());

    const executor = new NlStepExecutor({ registry });

    await expect(
      executor.execute(SINGLE_STEP_RESULT, createMockWorld())
    ).rejects.toThrow(/not found in registry/i);
  });

  test('error includes suggestion to rebuild catalog', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    const registry = createMockRegistry(new Map());
    const executor = new NlStepExecutor({ registry });

    try {
      await executor.execute(SINGLE_STEP_RESULT, createMockWorld());
      expect(true).toBe(false);
    } catch (err: any) {
      expect(err.message).toContain('ai:catalog');
    }
  });

  test('passes World context (this) to step functions', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    let capturedThis: any = null;
    const registry = createMockRegistry(new Map([
      ['I click {string} on the products page', async function (this: any) { capturedThis = this; }],
    ]));

    const world = createMockWorld();
    const executor = new NlStepExecutor({ registry });
    await executor.execute(SINGLE_STEP_RESULT, world);

    expect(capturedThis).toBe(world);
  });

  test('tracks duration per step', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    const registry = createMockRegistry(new Map([
      ['I click {string} on the products page', async function () {
        await new Promise(r => setTimeout(r, 50));
      }],
    ]));

    const executor = new NlStepExecutor({ registry });
    const result = await executor.execute(SINGLE_STEP_RESULT, createMockWorld());

    expect(result.stepResults[0].duration).toBeGreaterThanOrEqual(40);
    expect(result.totalDuration).toBeGreaterThanOrEqual(40);
  });

  test('ExecutionResult includes originalText and keyword', async () => {
    const { NlStepExecutor } = require('../../../shared/services/ai/NlStepExecutor');

    const registry = createMockRegistry(new Map([
      ['I click {string} on the products page', async function () {}],
    ]));

    const executor = new NlStepExecutor({ registry });
    const result = await executor.execute(SINGLE_STEP_RESULT, createMockWorld());

    expect(result.originalText).toBe('click Add to Cart');
    expect(result.keyword).toBe('When');
  });
});
