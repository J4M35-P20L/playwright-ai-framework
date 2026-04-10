/**
 * AI Data Pool Generator
 *
 * CLI-facing module. Calls AI to generate varied test data pools
 * per app entity, writes JSON fixtures to apps/{app}/fixtures/.
 *
 * Entity schemas are registered per-app via registerEntitySchema().
 * This keeps the generator app-agnostic.
 *
 * @module shared/services/ai/AiDataPoolGenerator
 */

import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from '../../utils/logger';
import type { AiProvider } from './types';
import type { PoolFile } from './DataPoolLoader';

const logger = createLogger('TestData');

// ─── Types ──────────────────────────────────────────────

export interface PoolGeneratorOptions {
  app: string;
  entities?: string[];
  count?: number;
  outputDir?: string;
}

export interface GeneratedPool {
  entity: string;
  count: number;
  filePath: string;
}

export type EntityFieldSchema = Record<string, string>;
export type EntitySchemaMap = Record<string, EntityFieldSchema>;

// ─── Entity Schema Registry ────────────────────────────
// Apps register their own schemas. No hardcoded app-specific data.

const ENTITY_SCHEMAS: Record<string, EntitySchemaMap> = {};

/**
 * Register entity schemas for an app.
 * Call from each app's config or setup module.
 *
 * @example
 * registerEntitySchema('todomvc', {
 *   todos: {
 *     text: 'string — the todo item text',
 *     completed: 'boolean (optional) — whether the item is completed',
 *   },
 * });
 */
export function registerEntitySchema(app: string, schemas: EntitySchemaMap): void {
  ENTITY_SCHEMAS[app] = { ...ENTITY_SCHEMAS[app], ...schemas };
}

// Entities that should NOT get pool generation (non-data categories)
const EXCLUDED_ENTITIES = new Set(['messages']);

// ─── Constants ──────────────────────────────────────────

const DEFAULT_COUNT = 20;

const SYSTEM_PROMPT = `You are a test data generator. Generate varied, realistic test data items as a JSON array.

Rules:
- Return ONLY a JSON array of objects. No markdown, no explanation.
- Each object must include a "traits" array of lowercase, hyphenated strings describing what makes the item interesting for testing.
- Include edge cases: special characters (accents, apostrophes, hyphens), long strings, boundary values.
- Make data realistic and diverse.
- Trait examples: "special-characters", "long-string", "boundary-value", "empty-field", "unicode", "standard"
- Every item should have at least 1 trait. Most should have 2-3.`;

// ─── Implementation ─────────────────────────────────────

export class AiDataPoolGenerator {
  private readonly client: AiProvider;

  constructor(client: AiProvider) {
    this.client = client;
  }

  /** Discover entity types for an app (excludes non-data entities). */
  discoverEntities(app: string): string[] {
    const schema = ENTITY_SCHEMAS[app];
    if (!schema) return [];
    return Object.keys(schema).filter(e => !EXCLUDED_ENTITIES.has(e));
  }

  /** Build the user prompt for a specific entity. */
  buildPrompt(app: string, entity: string, count: number): string {
    const schema = ENTITY_SCHEMAS[app]?.[entity];
    if (!schema) {
      throw new Error(`No schema found for app="${app}" entity="${entity}". Did you call registerEntitySchema()?`);
    }

    const fields = Object.entries(schema)
      .map(([field, desc]) => `  - ${field}: ${desc}`)
      .join('\n');

    return `Generate ${count} varied test data items for the "${entity}" entity in the "${app}" application.

Each item must have these fields:
${fields}
  - traits: string[] — lowercase, hyphenated tags describing what makes this item an interesting edge case for testing

Include diverse edge cases: special characters, boundary values, different statuses, long strings, unusual formats.

Return ONLY a valid JSON array. No markdown fences, no explanation.`;
  }

  /** Generate pools for an app. */
  async generate(options: PoolGeneratorOptions): Promise<GeneratedPool[]> {
    if (!this.client.isAvailable()) {
      throw new Error('AI provider not configured. Set AWS credentials or ANTHROPIC_API_KEY.');
    }

    const app = options.app;
    const entities = options.entities || this.discoverEntities(app);
    const count = options.count
      || (process.env.TEST_DATA_POOL_COUNT ? parseInt(process.env.TEST_DATA_POOL_COUNT, 10) : DEFAULT_COUNT);
    const outputDir = options.outputDir
      || path.resolve(process.cwd(), 'apps', app, 'fixtures');

    // Ensure output directory exists
    fs.mkdirSync(outputDir, { recursive: true });

    const results: GeneratedPool[] = [];

    for (const entity of entities) {
      logger.info(`Generating pool for ${app}/${entity} (${count} items)...`);

      const prompt = this.buildPrompt(app, entity, count);
      const response = await this.client.complete(SYSTEM_PROMPT, prompt);

      // Parse JSON response — strip markdown fences if present
      const cleaned = response.replace(/^```json?\s*/m, '').replace(/\s*```$/m, '').trim();
      const items = JSON.parse(cleaned);

      if (!Array.isArray(items)) {
        throw new Error(`Expected JSON array from AI for ${entity}, got ${typeof items}`);
      }

      // Build pool file
      const poolFile: PoolFile = {
        meta: {
          generatedAt: new Date().toISOString(),
          app,
          entity,
          count: items.length,
          model: this.client.getDefaultModel(),
        },
        items,
      };

      const filePath = path.join(outputDir, `${entity}.json`);
      fs.writeFileSync(filePath, JSON.stringify(poolFile, null, 2), 'utf-8');

      logger.info(`Wrote ${items.length} items to ${filePath}`);
      results.push({ entity, count: items.length, filePath });
    }

    return results;
  }
}
