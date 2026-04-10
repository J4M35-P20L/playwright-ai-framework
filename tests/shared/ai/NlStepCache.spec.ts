import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

// ─── Fixtures ──────────────────────────────────────────

const MOCK_CATALOG = {
  app: 'demo-app',
  catalogVersion: 'v1-abc',
  generatedAt: '2026-03-30T12:00:00Z',
  steps: [
    { keyword: 'When', pattern: 'I click {string} on the products page', parameters: [{ name: 'param0', type: 'string' }], description: '', source: 'test:1' },
  ],
};

const MOCK_RESOLVE_RESULT = {
  steps: [
    { pattern: 'I click {string} on the products page', keyword: 'When', parameters: ['Add to Cart'], confidence: 0.95 },
  ],
  originalText: 'click Add to Cart',
  app: 'demo-app',
  provider: 'bedrock',
  usedCache: false,
};

test.describe('NlStepCache', () => {
  let tmpDir: string;
  let cacheDir: string;
  let catalogDir: string;

  test.beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nlcache-test-'));
    cacheDir = path.join(tmpDir, '.nl-cache');
    catalogDir = path.join(tmpDir, '.step-catalog');

    // Write a mock catalog file
    fs.mkdirSync(catalogDir, { recursive: true });
    fs.writeFileSync(path.join(catalogDir, 'demo-app.json'), JSON.stringify(MOCK_CATALOG));
  });

  test.afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('cache miss delegates to resolver and stores result', async () => {
    const { NlStepCache } = require('../../../shared/services/ai/NlStepCache');

    let resolverCalled = false;
    const mockResolver = {
      resolve: async () => {
        resolverCalled = true;
        return MOCK_RESOLVE_RESULT;
      },
    };

    const cache = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver });
    const result = await cache.resolve({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' });

    expect(resolverCalled).toBe(true);
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0].pattern).toBe('I click {string} on the products page');
    expect(result.usedCache).toBe(false);
  });

  test('cache hit returns stored result without calling resolver', async () => {
    const { NlStepCache } = require('../../../shared/services/ai/NlStepCache');

    let resolveCount = 0;
    const mockResolver = {
      resolve: async () => {
        resolveCount++;
        return MOCK_RESOLVE_RESULT;
      },
    };

    const cache = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver });
    const request = { text: 'click Add to Cart', keyword: 'When' as const, app: 'demo-app' as const };

    // First call — miss
    await cache.resolve(request);
    expect(resolveCount).toBe(1);

    // Second call — hit
    const result = await cache.resolve(request);
    expect(resolveCount).toBe(1); // resolver NOT called again
    expect(result.usedCache).toBe(true);
    expect(result.steps).toHaveLength(1);
  });

  test('has() returns true for cached entries', async () => {
    const { NlStepCache } = require('../../../shared/services/ai/NlStepCache');

    const mockResolver = { resolve: async () => MOCK_RESOLVE_RESULT };
    const cache = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver });
    const request = { text: 'click Add to Cart', keyword: 'When' as const, app: 'demo-app' as const };

    expect(cache.has(request)).toBe(false);
    await cache.resolve(request);
    expect(cache.has(request)).toBe(true);
  });

  test('cache persists to disk and survives new instance', async () => {
    const { NlStepCache } = require('../../../shared/services/ai/NlStepCache');

    const mockResolver = { resolve: async () => MOCK_RESOLVE_RESULT };

    // Instance 1: populate
    const cache1 = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver });
    await cache1.resolve({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' });

    // Instance 2: should read from disk
    let instance2Called = false;
    const mockResolver2 = {
      resolve: async () => { instance2Called = true; return MOCK_RESOLVE_RESULT; },
    };
    const cache2 = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver2 });
    const result = await cache2.resolve({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' });

    expect(instance2Called).toBe(false); // Read from disk, not resolver
    expect(result.usedCache).toBe(true);
  });

  test('catalog version change invalidates cache', async () => {
    const { NlStepCache } = require('../../../shared/services/ai/NlStepCache');

    const mockResolver = { resolve: async () => MOCK_RESOLVE_RESULT };
    const cache = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver });
    await cache.resolve({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' });

    // Change catalog version
    const updatedCatalog = { ...MOCK_CATALOG, catalogVersion: 'v2-new' };
    fs.writeFileSync(path.join(catalogDir, 'demo-app.json'), JSON.stringify(updatedCatalog));

    // New instance should see version mismatch
    let resolverCalled = false;
    const mockResolver2 = {
      resolve: async () => { resolverCalled = true; return MOCK_RESOLVE_RESULT; },
    };
    const cache2 = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver2 });
    await cache2.resolve({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' });

    expect(resolverCalled).toBe(true); // Cache invalidated, had to re-resolve
  });

  test('clear() removes all entries for an app', async () => {
    const { NlStepCache } = require('../../../shared/services/ai/NlStepCache');

    const mockResolver = { resolve: async () => MOCK_RESOLVE_RESULT };
    const cache = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver });
    await cache.resolve({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' });
    expect(cache.has({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' })).toBe(true);

    cache.clear('demo-app');
    expect(cache.has({ text: 'click Add to Cart', keyword: 'When', app: 'demo-app' })).toBe(false);
  });

  test('stats() tracks hits and misses', async () => {
    const { NlStepCache } = require('../../../shared/services/ai/NlStepCache');

    const mockResolver = { resolve: async () => MOCK_RESOLVE_RESULT };
    const cache = new NlStepCache({ cacheDir, catalogDir, resolver: mockResolver });
    const request = { text: 'click Add to Cart', keyword: 'When' as const, app: 'demo-app' as const };

    await cache.resolve(request); // miss
    await cache.resolve(request); // hit
    await cache.resolve(request); // hit

    const stats = cache.stats('demo-app');
    expect(stats.totalEntries).toBe(1);
    expect(stats.misses).toBe(1);
    expect(stats.hits).toBe(2);
    expect(stats.hitRate).toBeCloseTo(2 / 3);
  });
});
