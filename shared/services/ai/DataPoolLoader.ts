/**
 * Data Pool Loader
 *
 * Reads and caches AI-generated fixture JSON files at runtime.
 * Returns null for missing files (graceful degradation signal).
 *
 * @module shared/services/ai/DataPoolLoader
 */

import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from '../../utils/logger';
import type { AppName } from '../../types/config.types';

const logger = createLogger('TestData');

// ─── Types ──────────────────────────────────────────────

export interface PoolItem {
  traits: string[];
  [key: string]: unknown;
}

export interface PoolMeta {
  generatedAt: string;
  app: string;
  entity: string;
  count: number;
  model: string;
}

export interface PoolFile {
  meta: PoolMeta;
  items: PoolItem[];
}

// ─── Implementation ─────────────────────────────────────

export class DataPoolLoader {
  private readonly fixtureDir: string;
  private cache = new Map<string, PoolFile>();

  constructor(app: AppName, fixtureDirOverride?: string) {
    this.fixtureDir = fixtureDirOverride
      || path.resolve(process.cwd(), 'apps', app, 'fixtures');
  }

  loadPool(entity: string): PoolFile | null {
    const cached = this.cache.get(entity);
    if (cached) return cached;

    const filePath = path.join(this.fixtureDir, `${entity}.json`);

    if (!fs.existsSync(filePath)) {
      logger.info(`No fixture file found: ${filePath}`);
      return null;
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const pool: PoolFile = JSON.parse(content);
    this.cache.set(entity, pool);
    logger.info(`Loaded pool "${entity}" (${pool.items.length} items) from ${filePath}`);
    return pool;
  }

  loadAllPools(): Map<string, PoolFile> {
    if (!this.hasFixtures()) return new Map();

    const files = fs.readdirSync(this.fixtureDir)
      .filter(f => f.endsWith('.json'));

    for (const file of files) {
      const entity = path.basename(file, '.json');
      if (!this.cache.has(entity)) {
        this.loadPool(entity);
      }
    }

    return new Map(this.cache);
  }

  hasFixtures(): boolean {
    try {
      if (!fs.existsSync(this.fixtureDir)) return false;
      const files = fs.readdirSync(this.fixtureDir);
      return files.some(f => f.endsWith('.json'));
    } catch {
      return false;
    }
  }

  clearCache(): void {
    this.cache.clear();
  }
}
