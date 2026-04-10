import { test, expect } from '@playwright/test';
import * as path from 'path';

test.describe('TestDataProvider', () => {
  const fixturesDir = path.join(__dirname, 'fixtures');

  const staticData = {
    customers: {
      primary: { firstName: 'Static', lastName: 'Customer', email: 'static@example.com', traits: [] },
    },
    users: {
      admin: { username: 'admin', password: 'pass', traits: [] },
    },
  };

  function createProvider(opts?: { poolsEnabled?: boolean; fixtureDir?: string }) {
    const { TestDataProvider } = require('../../../shared/services/ai/TestDataProvider');
    return new TestDataProvider({
      app: 'demo-app' as any,
      staticData,
      fixtureDir: opts?.fixtureDir ?? fixturesDir,
      poolsEnabled: opts?.poolsEnabled,
    });
  }

  // ─── Resolution chain ─────────────────────────────────

  test('get returns pool item when pool exists and context is set', () => {
    const provider = createProvider();
    provider.setScenarioContext({
      scenarioName: 'Test with Special Characters',
      featureName: 'Test Feature',
      tags: [],
    });

    // Uses the sample-pool.json fixture (entity name = 'sample-pool')
    const item = provider.get('sample-pool');
    expect(item).toBeDefined();
    expect(item.traits).toBeDefined();
  });

  test('get falls back to static data when pool does not exist', () => {
    const provider = createProvider();
    provider.setScenarioContext({
      scenarioName: 'Test',
      featureName: 'Test',
      tags: [],
    });

    const item = provider.get('customers');
    expect(item.firstName).toBe('Static');
    expect(item.lastName).toBe('Customer');
  });

  test('get falls back to static data when pools are disabled', () => {
    const provider = createProvider({ poolsEnabled: false });
    provider.setScenarioContext({
      scenarioName: 'Test',
      featureName: 'Test',
      tags: [],
    });

    const item = provider.get('customers');
    expect(item.firstName).toBe('Static');
  });

  test('get with explicit traits filters pool before matching', () => {
    const provider = createProvider();
    provider.setScenarioContext({
      scenarioName: 'Some Scenario',
      featureName: 'Test',
      tags: [],
    });

    const item = provider.get('sample-pool', { discount: true });
    expect(item.traits).toContain('discount');
  });

  // ─── getMany ──────────────────────────────────────────

  test('getMany returns multiple diverse items from pool', () => {
    const provider = createProvider();
    provider.setScenarioContext({
      scenarioName: 'Test',
      featureName: 'Test',
      tags: [],
    });

    const items = provider.getMany('sample-pool', 2);
    expect(items).toHaveLength(2);
    expect(items[0]).not.toBe(items[1]);
  });

  // ─── getStatic ────────────────────────────────────────

  test('getStatic returns the original static data object', () => {
    const provider = createProvider();
    const data = provider.getStatic();
    expect(data).toBe(staticData);
  });

  // ─── hasPoolData ──────────────────────────────────────

  test('hasPoolData returns true when fixture directory has files', () => {
    const provider = createProvider();
    expect(provider.hasPoolData()).toBe(true);
  });

  test('hasPoolData returns false when fixture directory is empty', () => {
    const provider = createProvider({ fixtureDir: '/nonexistent/path' });
    expect(provider.hasPoolData()).toBe(false);
  });

  // ─── setScenarioContext ───────────────────────────────

  test('setScenarioContext updates context for subsequent get calls', () => {
    const provider = createProvider();

    provider.setScenarioContext({
      scenarioName: 'Discount Test',
      featureName: 'Test',
      tags: ['@discount'],
    });

    const item = provider.get('sample-pool');
    // Should prefer discount-traited item due to context
    expect(item.traits).toContain('discount');
  });

  test('get without setScenarioContext falls back to static data', () => {
    const provider = createProvider();

    // No context set — should fall back
    const item = provider.get('customers');
    expect(item.firstName).toBe('Static');
  });
});
