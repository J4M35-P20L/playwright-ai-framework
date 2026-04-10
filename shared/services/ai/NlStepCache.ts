/**
 * NL Step Cache
 *
 * Persistent file-based cache for NL-to-step resolutions.
 * Eliminates AI calls for previously resolved strings.
 * Cache key = SHA256(nlText + keyword + app + catalogVersion).
 *
 * @module shared/services/ai/NlStepCache
 */

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { createLogger } from '../../utils/logger';
import type { AppName } from '../../types/config.types';
import type { NlResolveRequest, NlResolveResult, ResolvedStep } from './NlStepResolver';
import type { StepCatalog } from './StepCatalogBuilder';

const logger = createLogger('NlStepCache');

// ─── Types ──────────────────────────────────────────────

export interface CacheStats {
  totalEntries: number;
  hits: number;
  misses: number;
  hitRate: number;
}

interface CacheEntry {
  text: string;
  keyword: string;
  steps: ResolvedStep[];
  provider: string;
  resolvedAt: string;
}

interface CacheFile {
  app: string;
  catalogVersion: string;
  entries: Record<string, CacheEntry>;
}

/** Interface for the resolver dependency (for testability) */
interface Resolver {
  resolve(request: NlResolveRequest, catalog: StepCatalog): Promise<NlResolveResult>;
}

// ─── Cache ──────────────────────────────────────────────

export class NlStepCache {
  private readonly cacheDir: string;
  private readonly catalogDir: string;
  private readonly resolver: Resolver;
  private readonly memory: Map<string, CacheFile> = new Map();
  private readonly statsMap: Map<string, { hits: number; misses: number }> = new Map();

  constructor(options?: {
    cacheDir?: string;
    catalogDir?: string;
    resolver?: Resolver;
  }) {
    this.cacheDir = options?.cacheDir || path.resolve(process.cwd(), process.env.NL_CACHE_DIR || '.nl-cache');
    this.catalogDir = options?.catalogDir || path.resolve(process.cwd(), process.env.NL_CATALOG_DIR || '.step-catalog');

    if (options?.resolver) {
      this.resolver = options.resolver;
    } else {
      const { NlStepResolver } = require('./NlStepResolver');
      this.resolver = new NlStepResolver();
    }
  }

  /** Resolve with caching — cache hit or delegate to resolver */
  async resolve(request: NlResolveRequest): Promise<NlResolveResult> {
    const catalog = this.readCatalog(request.app);
    if (!catalog) {
      throw new Error(`Step catalog not found for "${request.app}". Run 'npm run ai:catalog' first.`);
    }

    const cacheFile = this.loadCacheFile(request.app, catalog.catalogVersion);
    const key = this.computeKey(request.text, request.keyword, request.app, catalog.catalogVersion);

    // Cache hit
    if (cacheFile.entries[key]) {
      this.trackHit(request.app);
      logger.info(`Cache hit for "${request.text}" [${request.app}]`);

      const entry = cacheFile.entries[key];
      return {
        steps: entry.steps,
        originalText: entry.text,
        app: request.app,
        provider: entry.provider,
        usedCache: true,
      };
    }

    // Cache miss — delegate to resolver
    this.trackMiss(request.app);
    logger.info(`Cache miss for "${request.text}" [${request.app}], resolving...`);

    const result = await this.resolver.resolve(request, catalog);

    // Store in cache
    cacheFile.entries[key] = {
      text: request.text,
      keyword: request.keyword,
      steps: result.steps,
      provider: result.provider,
      resolvedAt: new Date().toISOString(),
    };

    this.saveCacheFile(request.app, cacheFile);

    return result;
  }

  /** Check if a resolution is cached */
  has(request: NlResolveRequest): boolean {
    const catalog = this.readCatalog(request.app);
    if (!catalog) return false;

    const cacheFile = this.loadCacheFile(request.app, catalog.catalogVersion);
    const key = this.computeKey(request.text, request.keyword, request.app, catalog.catalogVersion);
    return key in cacheFile.entries;
  }

  /** Get cache stats */
  stats(app: AppName): CacheStats {
    const catalog = this.readCatalog(app);
    const cacheFile = catalog ? this.loadCacheFile(app, catalog.catalogVersion) : null;
    const s = this.statsMap.get(app) || { hits: 0, misses: 0 };
    const total = s.hits + s.misses;

    return {
      totalEntries: cacheFile ? Object.keys(cacheFile.entries).length : 0,
      hits: s.hits,
      misses: s.misses,
      hitRate: total > 0 ? s.hits / total : 0,
    };
  }

  /** Clear cache for an app */
  clear(app: AppName): void {
    this.memory.delete(app);
    const filePath = path.join(this.cacheDir, `${app}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    logger.info(`Cache cleared for ${app}`);
  }

  // ─── Private ────────────────────────────────────────────

  private computeKey(text: string, keyword: string, app: string, catalogVersion: string): string {
    const raw = `${text}|${keyword}|${app}|${catalogVersion}`;
    return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
  }

  private readCatalog(app: string): StepCatalog | null {
    const filePath = path.join(this.catalogDir, `${app}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as StepCatalog;
  }

  private loadCacheFile(app: string, currentCatalogVersion: string): CacheFile {
    // Check in-memory first
    const inMemory = this.memory.get(app);
    if (inMemory && inMemory.catalogVersion === currentCatalogVersion) {
      return inMemory;
    }

    // Try disk
    const filePath = path.join(this.cacheDir, `${app}.json`);
    if (fs.existsSync(filePath)) {
      try {
        const diskCache = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as CacheFile;
        if (diskCache.catalogVersion === currentCatalogVersion) {
          this.memory.set(app, diskCache);
          return diskCache;
        }
        logger.info(`Cache invalidated for ${app}: catalog version changed (${diskCache.catalogVersion} → ${currentCatalogVersion})`);
      } catch {
        logger.warn(`Corrupt cache file for ${app}, creating new`);
      }
    }

    // New empty cache
    const fresh: CacheFile = { app, catalogVersion: currentCatalogVersion, entries: {} };
    this.memory.set(app, fresh);
    return fresh;
  }

  private saveCacheFile(app: string, cacheFile: CacheFile): void {
    fs.mkdirSync(this.cacheDir, { recursive: true });
    const filePath = path.join(this.cacheDir, `${app}.json`);
    fs.writeFileSync(filePath, JSON.stringify(cacheFile, null, 2), 'utf-8');
    this.memory.set(app, cacheFile);
  }

  private trackHit(app: string): void {
    const s = this.statsMap.get(app) || { hits: 0, misses: 0 };
    s.hits++;
    this.statsMap.set(app, s);
  }

  private trackMiss(app: string): void {
    const s = this.statsMap.get(app) || { hits: 0, misses: 0 };
    s.misses++;
    this.statsMap.set(app, s);
  }
}
