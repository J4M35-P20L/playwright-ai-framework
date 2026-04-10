import { test, expect } from '@playwright/test';

test.describe('ScenarioDataMatcher', () => {
  function createMatcher() {
    const { ScenarioDataMatcher } = require('../../../shared/services/ai/ScenarioDataMatcher');
    return new ScenarioDataMatcher();
  }

  const discountPool = [
    { firstName: 'Normal', traits: ['standard'] },
    { firstName: 'Discounted', traits: ['discount', 'active-discount'] },
    { firstName: 'Expired', traits: ['discount', 'expired-discount'] },
    { firstName: 'Special', traits: ['special-characters', 'apartment'] },
    { firstName: 'Long', traits: ['long-string'] },
  ];

  // ─── extractKeywords ─────────────────────────────────

  test('extractKeywords extracts words from scenario name', () => {
    const { ScenarioDataMatcher } = require('../../../shared/services/ai/ScenarioDataMatcher');
    const matcher = new ScenarioDataMatcher();

    const context = {
      scenarioName: 'Checkout with Expiring Discount',
      featureName: 'DemoApp Checkout',
      tags: [],
    };

    const keywords = matcher.extractKeywords(context);
    expect(keywords).toContain('discount');
    expect(keywords).toContain('expiring');
  });

  test('extractKeywords splits tags on @ and _', () => {
    const { ScenarioDataMatcher } = require('../../../shared/services/ai/ScenarioDataMatcher');
    const matcher = new ScenarioDataMatcher();

    const context = {
      scenarioName: 'Test',
      featureName: 'Test',
      tags: ['@Checkout_Discount', '@regression'],
    };

    const keywords = matcher.extractKeywords(context);
    expect(keywords).toContain('checkout');
    expect(keywords).toContain('discount');
    expect(keywords).toContain('regression');
  });

  test('extractKeywords includes step keywords when provided', () => {
    const { ScenarioDataMatcher } = require('../../../shared/services/ai/ScenarioDataMatcher');
    const matcher = new ScenarioDataMatcher();

    const context = {
      scenarioName: 'Test',
      featureName: 'Test',
      tags: [],
      stepKeywords: ['rent', 'billing'],
    };

    const keywords = matcher.extractKeywords(context);
    expect(keywords).toContain('rent');
    expect(keywords).toContain('billing');
  });

  test('extractKeywords filters out common stop words', () => {
    const { ScenarioDataMatcher } = require('../../../shared/services/ai/ScenarioDataMatcher');
    const matcher = new ScenarioDataMatcher();

    const context = {
      scenarioName: 'Checkout with the Discount',
      featureName: 'Test',
      tags: [],
    };

    const keywords = matcher.extractKeywords(context);
    expect(keywords).not.toContain('with');
    expect(keywords).not.toContain('the');
    expect(keywords).toContain('discount');
  });

  // ─── match ────────────────────────────────────────────

  test('match returns highest-scoring item for discount scenario', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Checkout with Expiring Discount',
      featureName: 'DemoApp Checkout',
      tags: ['@Checkout_Discount'],
    };

    const result = matcher.match(context, discountPool);
    expect(result.item.firstName).toBe('Expired');
    expect(result.matchedTraits).toContain('expired-discount');
    expect(result.score).toBeGreaterThan(0);
  });

  test('match returns item with active-discount for active discount scenario', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Checkout with Active Discount',
      featureName: 'DemoApp Checkout',
      tags: ['@Checkout_Discount'],
    };

    const result = matcher.match(context, discountPool);
    expect(result.item.traits).toContain('active-discount');
  });

  test('match returns special-characters item for special characters scenario', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Customer with Special Characters',
      featureName: 'DemoApp Customers',
      tags: [],
    };

    const result = matcher.match(context, discountPool);
    expect(result.item.firstName).toBe('Special');
    expect(result.matchedTraits).toContain('special-characters');
  });

  test('match returns a random item when no traits match (score 0)', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Completely Unrelated Scenario',
      featureName: 'Unknown Feature',
      tags: ['@unrelated'],
    };

    const result = matcher.match(context, discountPool);
    expect(result.item).toBeDefined();
    expect(result.score).toBe(0);
    expect(result.matchedTraits).toHaveLength(0);
  });

  test('match normalizes score to 0-1 range', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Checkout with Discount',
      featureName: 'DemoApp Checkout',
      tags: ['@Checkout_Discount'],
    };

    const result = matcher.match(context, discountPool);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(1);
  });

  test('match handles empty pool gracefully', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Test',
      featureName: 'Test',
      tags: [],
    };

    expect(() => matcher.match(context, [])).toThrow('Pool is empty');
  });

  // ─── matchN ───────────────────────────────────────────

  test('matchN returns N diverse items', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Checkout with Discount',
      featureName: 'DemoApp Checkout',
      tags: ['@Checkout_Discount'],
    };

    const results = matcher.matchN(context, discountPool, 2);
    expect(results).toHaveLength(2);
    expect(results[0].item.firstName).not.toBe(results[1].item.firstName);
  });

  test('matchN enforces trait diversity — no identical trait sets', () => {
    const matcher = createMatcher();
    const poolWithDupes = [
      { firstName: 'A', traits: ['discount'] },
      { firstName: 'B', traits: ['discount'] },
      { firstName: 'C', traits: ['standard'] },
      { firstName: 'D', traits: ['special-characters'] },
    ];

    const context = {
      scenarioName: 'Test Discount',
      featureName: 'Test',
      tags: [],
    };

    const results = matcher.matchN(context, poolWithDupes, 3);
    expect(results).toHaveLength(3);

    const traitSets = results.map((r: { item: { traits: string[] } }) => JSON.stringify(r.item.traits.sort()));
    const uniqueSets = new Set(traitSets);
    expect(uniqueSets.size).toBe(results.length);
  });

  test('matchN returns fewer items if pool is smaller than N', () => {
    const matcher = createMatcher();

    const context = {
      scenarioName: 'Test',
      featureName: 'Test',
      tags: [],
    };

    const results = matcher.matchN(context, discountPool, 10);
    expect(results).toHaveLength(5);
  });

  test('matchN returns fewer items than N if diversity constraint limits results', () => {
    const matcher = createMatcher();
    const poolAllSame = [
      { firstName: 'A', traits: ['standard'] },
      { firstName: 'B', traits: ['standard'] },
      { firstName: 'C', traits: ['standard'] },
    ];

    const context = {
      scenarioName: 'Test',
      featureName: 'Test',
      tags: [],
    };

    const results = matcher.matchN(context, poolAllSame, 3);
    expect(results).toHaveLength(1);
  });
});
