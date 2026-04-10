/**
 * Test Data Provider (Facade)
 *
 * Single entry point for context-aware test data. Injected into Cucumber World
 * classes. Combines DataPoolLoader + ScenarioDataMatcher with static fallback.
 *
 * @module shared/services/ai/TestDataProvider
 */

import { createLogger } from '../../utils/logger';
import { DataPoolLoader, type PoolItem } from './DataPoolLoader';
import { ScenarioDataMatcher, type ScenarioContext } from './ScenarioDataMatcher';
import type { AppName } from '../../types/config.types';

const logger = createLogger('TestData');

// ─── Types ──────────────────────────────────────────────

export interface TestDataProviderOptions<TData> {
  app: AppName;
  staticData: TData;
  fixtureDir?: string;
  poolsEnabled?: boolean;
}

// ─── Implementation ─────────────────────────────────────

export class TestDataProvider<TData = Record<string, unknown>> {
  private readonly loader: DataPoolLoader;
  private readonly matcher: ScenarioDataMatcher;
  private readonly staticData: TData;
  private readonly poolsEnabled: boolean;
  private context: ScenarioContext | null = null;

  constructor(options: TestDataProviderOptions<TData>) {
    this.loader = new DataPoolLoader(options.app, options.fixtureDir);
    this.matcher = new ScenarioDataMatcher();
    this.staticData = options.staticData;

    // Check env var; constructor option overrides
    if (options.poolsEnabled !== undefined) {
      this.poolsEnabled = options.poolsEnabled;
    } else {
      this.poolsEnabled = process.env.TEST_DATA_POOLS !== 'false';
    }
  }

  /** Set scenario context (called in Before hook). */
  setScenarioContext(context: ScenarioContext): void {
    this.context = context;
    logger.info(`Scenario context set: "${context.scenarioName}" [${context.tags.join(', ')}]`);
  }

  /**
   * Get a context-appropriate entity from the pool.
   * Falls back to static data if pools disabled, no pool file, or no context.
   */
  get<T extends PoolItem>(entity: string, traits?: Partial<Record<string, boolean>>): T {
    // Fallback: pools disabled
    if (!this.poolsEnabled) {
      return this.getStaticEntity(entity) as T;
    }

    // Fallback: no scenario context set
    if (!this.context) {
      logger.info(`No scenario context — falling back to static data for "${entity}"`);
      return this.getStaticEntity(entity) as T;
    }

    // Try loading pool
    const pool = this.loader.loadPool(entity);
    if (!pool || pool.items.length === 0) {
      logger.info(`No pool for "${entity}" — falling back to static data`);
      return this.getStaticEntity(entity) as T;
    }

    // Filter by explicit traits if provided
    let items = pool.items as T[];
    if (traits) {
      const requiredTraits = Object.entries(traits)
        .filter(([, v]) => v)
        .map(([k]) => k.toLowerCase());

      if (requiredTraits.length > 0) {
        const filtered = items.filter(item =>
          requiredTraits.some(rt => item.traits.some(t => t.toLowerCase().includes(rt)))
        );
        if (filtered.length > 0) {
          items = filtered;
        }
      }
    }

    const result = this.matcher.match<T>(this.context, items);
    return result.item;
  }

  /** Get N diverse entities. */
  getMany<T extends PoolItem>(entity: string, count: number): T[] {
    if (!this.poolsEnabled || !this.context) {
      const staticItem = this.getStaticEntity(entity);
      return staticItem ? [staticItem as T] : [];
    }

    const pool = this.loader.loadPool(entity);
    if (!pool || pool.items.length === 0) {
      const staticItem = this.getStaticEntity(entity);
      return staticItem ? [staticItem as T] : [];
    }

    const results = this.matcher.matchN<T>(this.context, pool.items as T[], count);
    return results.map(r => r.item);
  }

  /** Get static data (bypass pools entirely — escape hatch). */
  getStatic(): TData {
    return this.staticData;
  }

  /** Check if AI-generated pools are available. */
  hasPoolData(): boolean {
    return this.loader.hasFixtures();
  }

  /**
   * Get first entry from static data for the given entity category.
   * Maps entity name → staticData[entity][firstKey].
   */
  private getStaticEntity(entity: string): unknown {
    const data = this.staticData as Record<string, unknown>;
    const category = data[entity];

    if (category && typeof category === 'object' && category !== null) {
      const keys = Object.keys(category);
      if (keys.length > 0) {
        return (category as Record<string, unknown>)[keys[0]];
      }
    }

    logger.info(`No static data found for entity "${entity}"`);
    return {};
  }
}
