import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

test.describe('DataPoolLoader', () => {
  const fixturesDir = path.join(__dirname, 'fixtures');

  function createLoader(app: string, fixtureDir?: string) {
    const { DataPoolLoader } = require('../../../shared/services/ai/DataPoolLoader');
    return new DataPoolLoader(app as any, fixtureDir);
  }

  test('loadPool reads and parses a fixture JSON file', () => {
    const loader = createLoader('demo-app', fixturesDir);
    const pool = loader.loadPool('sample-pool');

    expect(pool).not.toBeNull();
    expect(pool!.meta.app).toBe('demo-app');
    expect(pool!.meta.entity).toBe('customers');
    expect(pool!.items).toHaveLength(3);
    expect(pool!.items[0].traits).toContain('special-characters');
  });

  test('loadPool returns null for non-existent file', () => {
    const loader = createLoader('demo-app', fixturesDir);
    const pool = loader.loadPool('nonexistent');
    expect(pool).toBeNull();
  });

  test('loadPool caches results on second call', () => {
    const loader = createLoader('demo-app', fixturesDir);
    const pool1 = loader.loadPool('sample-pool');
    const pool2 = loader.loadPool('sample-pool');
    expect(pool1).toBe(pool2);
  });

  test('clearCache forces re-read on next loadPool call', () => {
    const loader = createLoader('demo-app', fixturesDir);
    const pool1 = loader.loadPool('sample-pool');
    loader.clearCache();
    const pool2 = loader.loadPool('sample-pool');
    expect(pool1).not.toBe(pool2);
    expect(pool2!.items).toHaveLength(3);
  });

  test('hasFixtures returns true when fixture directory has JSON files', () => {
    const loader = createLoader('demo-app', fixturesDir);
    expect(loader.hasFixtures()).toBe(true);
  });

  test('hasFixtures returns false for non-existent directory', () => {
    const loader = createLoader('demo-app', '/nonexistent/path');
    expect(loader.hasFixtures()).toBe(false);
  });

  test('loadAllPools loads all JSON files in fixture directory', () => {
    const loader = createLoader('demo-app', fixturesDir);
    const pools = loader.loadAllPools();
    expect(pools.size).toBeGreaterThanOrEqual(1);
    expect(pools.has('sample-pool')).toBe(true);
  });

  test('loadPool throws on malformed JSON', () => {
    const tmpDir = path.join(process.cwd(), `test-tmp-loader-${Date.now()}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      fs.writeFileSync(path.join(tmpDir, 'bad.json'), '{ broken json');
      const loader = createLoader('demo-app', tmpDir);
      expect(() => loader.loadPool('bad')).toThrow();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
