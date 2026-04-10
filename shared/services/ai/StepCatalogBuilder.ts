/**
 * Step Catalog Builder
 *
 * Scans step definition files at build-time, extracts Cucumber expressions
 * with metadata, and writes per-app JSON catalog files.
 *
 * @module shared/services/ai/StepCatalogBuilder
 */

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { createLogger } from '../../utils/logger';
import type { AppName } from '../../types/config.types';

const logger = createLogger('StepCatalogBuilder');

// ─── Types ──────────────────────────────────────────────

export interface CatalogParameter {
  name: string;
  type: string;
}

export interface CatalogEntry {
  keyword: 'Given' | 'When' | 'Then';
  pattern: string;
  parameters: CatalogParameter[];
  description: string;
  source: string;
}

export interface StepCatalog {
  app: string;
  catalogVersion: string;
  generatedAt: string;
  steps: CatalogEntry[];
}

// ─── Constants ──────────────────────────────────────────

// Discover apps dynamically from the apps/ directory
function discoverApps(): AppName[] {
  const fs = require('fs');
  const appsDir = path.join(process.cwd(), 'apps');
  if (!fs.existsSync(appsDir)) return [];
  return fs.readdirSync(appsDir).filter((d: string) => {
    const stepsDir = path.join(appsDir, d, 'steps');
    return fs.existsSync(stepsDir);
  });
}
const APPS: AppName[] = discoverApps();
const STEP_REGEX = /(?:\/\*\*\s*([\s\S]*?)\s*\*\/\s*)?(Given|When|Then)\(\s*['"`](.*?)['"`]\s*,/g;
const PARAM_REGEX = /\{(string|int|float|word)\}/g;

// ─── Builder ────────────────────────────────────────────

export class StepCatalogBuilder {
  private readonly catalogDir: string;
  private readonly rootDir: string;

  constructor(options?: { catalogDir?: string; rootDir?: string }) {
    this.catalogDir = options?.catalogDir || path.resolve(process.cwd(), process.env.NL_CATALOG_DIR || '.step-catalog');
    this.rootDir = options?.rootDir || process.cwd();
  }

  buildForApp(app: AppName): StepCatalog {
    const stepsDir = path.join(this.rootDir, 'apps', app, 'steps');
    const steps: CatalogEntry[] = [];

    if (!fs.existsSync(stepsDir)) {
      logger.warn(`Steps directory not found: ${stepsDir}`);
      return this.createCatalog(app, steps);
    }

    const files = fs.readdirSync(stepsDir).filter(f => f.endsWith('.steps.ts') || f.endsWith('.steps.js'));

    for (const file of files) {
      const filePath = path.join(stepsDir, file);
      const content = fs.readFileSync(filePath, 'utf-8');
      const relativePath = `apps/${app}/steps/${file}`;
      const extracted = this.extractSteps(content, relativePath);
      steps.push(...extracted);
    }

    logger.info(`[${app}] Extracted ${steps.length} steps from ${files.length} file(s)`);
    return this.createCatalog(app, steps);
  }

  buildAll(): Map<AppName, StepCatalog> {
    const catalogs = new Map<AppName, StepCatalog>();
    for (const app of APPS) {
      catalogs.set(app, this.buildForApp(app));
    }
    return catalogs;
  }

  writeCatalog(catalog: StepCatalog): void {
    fs.mkdirSync(this.catalogDir, { recursive: true });
    const filePath = path.join(this.catalogDir, `${catalog.app}.json`);
    fs.writeFileSync(filePath, JSON.stringify(catalog, null, 2), 'utf-8');
    logger.info(`Catalog written: ${filePath} (${catalog.steps.length} steps)`);
  }

  readCatalog(app: AppName): StepCatalog | null {
    const filePath = path.join(this.catalogDir, `${app}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as StepCatalog;
  }

  computeVersion(catalog: StepCatalog): string {
    const content = JSON.stringify(catalog.steps);
    return crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
  }

  private extractSteps(content: string, relativePath: string): CatalogEntry[] {
    const entries: CatalogEntry[] = [];
    STEP_REGEX.lastIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = STEP_REGEX.exec(content)) !== null) {
      const jsDocComment = match[1]?.trim().replace(/\s*\*\s*/g, ' ').trim() || '';
      const keyword = match[2] as 'Given' | 'When' | 'Then';
      const pattern = match[3];

      const beforeMatch = content.slice(0, match.index);
      const lineNumber = beforeMatch.split('\n').length;

      const parameters: CatalogParameter[] = [];
      let paramMatch: RegExpExecArray | null;
      let paramIndex = 0;
      PARAM_REGEX.lastIndex = 0;
      while ((paramMatch = PARAM_REGEX.exec(pattern)) !== null) {
        parameters.push({ name: `param${paramIndex}`, type: paramMatch[1] });
        paramIndex++;
      }

      entries.push({
        keyword,
        pattern,
        parameters,
        description: jsDocComment,
        source: `${relativePath}:${lineNumber}`,
      });
    }

    return entries;
  }

  private createCatalog(app: string, steps: CatalogEntry[]): StepCatalog {
    const catalog: StepCatalog = {
      app,
      catalogVersion: '',
      generatedAt: new Date().toISOString(),
      steps,
    };
    catalog.catalogVersion = this.computeVersion(catalog);
    return catalog;
  }
}
