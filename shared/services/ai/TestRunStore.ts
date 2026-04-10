/**
 * Test Run Store
 *
 * Append-only JSONL persistence for scenario run results.
 * Supports query, filter, prune, and Cucumber JSON ingestion.
 *
 * @module shared/services/ai/TestRunStore
 */

import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from '../../utils/logger';

const logger = createLogger('TestRunStore');

// ─── Types ──────────────────────────────────────────────

export interface ScenarioRunRecord {
  runId: string;
  timestamp: string;
  app: string;
  scenarioId: string;
  scenarioName: string;
  featureFile: string;
  tags: string[];
  status: 'passed' | 'failed' | 'skipped';
  duration: number;
  errorMessage?: string;
  errorType?: string;
  retryAttempt: number;
  environment: string;
}

export interface QueryOptions {
  app?: string;
  since?: string;
  limit?: number;
}

// ─── Cucumber JSON Types (minimal) ─────────────────────

interface CucumberTag { name: string; }
interface CucumberStepResult { status: string; duration?: number; error_message?: string; }
interface CucumberStep { name: string; result?: CucumberStepResult; }
interface CucumberElement { id?: string; name: string; tags?: CucumberTag[]; type: string; steps?: CucumberStep[]; }
interface CucumberFeature { id?: string; name: string; uri?: string; elements?: CucumberElement[]; }

// ─── Constants ──────────────────────────────────────────

const JSONL_FILENAME = 'runs.jsonl';
const DEFAULT_HISTORY_DIR = '.test-history';
const DEFAULT_MAX_AGE_DAYS = 90;

// ─── Implementation ─────────────────────────────────────

export class TestRunStore {
  private readonly historyDir: string;
  private readonly filePath: string;

  constructor(historyDir?: string) {
    this.historyDir = historyDir || path.resolve(
      process.cwd(),
      process.env.FLAKE_HISTORY_DIR || DEFAULT_HISTORY_DIR
    );
    this.filePath = path.join(this.historyDir, JSONL_FILENAME);
  }

  /** Append scenario results to the JSONL store */
  append(records: ScenarioRunRecord[]): void {
    if (records.length === 0) return;

    fs.mkdirSync(this.historyDir, { recursive: true });

    const lines = records.map((r) => JSON.stringify(r)).join('\n') + '\n';
    fs.appendFileSync(this.filePath, lines, 'utf-8');
  }

  /** Parse a Cucumber JSON report and append all scenario results */
  appendFromCucumberJson(reportPath: string, app: string): number {
    if (!fs.existsSync(reportPath)) {
      logger.warn(`Report not found: ${reportPath}`);
      return 0;
    }

    let cucumberJson: CucumberFeature[];
    try {
      cucumberJson = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
    } catch (error) {
      logger.warn(`Failed to parse report: ${error instanceof Error ? error.message : error}`);
      return 0;
    }

    const runId = `run-${Date.now()}`;
    const timestamp = new Date().toISOString();
    const environment = process.env.PLAYWRIGHT_ENV || 'local';
    const records: ScenarioRunRecord[] = [];

    for (const feature of cucumberJson) {
      for (const element of feature.elements || []) {
        if (element.type !== 'scenario') continue;

        const steps = element.steps || [];
        const failedStep = steps.find((s) => s.result?.status === 'failed');
        const hasSkipped = steps.some((s) => s.result?.status === 'skipped');

        let status: 'passed' | 'failed' | 'skipped';
        let errorMessage: string | undefined;
        let errorType: string | undefined;

        if (failedStep) {
          status = 'failed';
          const fullError = failedStep.result?.error_message || 'Unknown error';
          errorMessage = fullError.split('\n')[0];
          errorType = errorMessage.split(/[:\s]/)[0] || undefined;
        } else if (hasSkipped && !failedStep) {
          status = 'skipped';
        } else {
          status = 'passed';
        }

        // Sum step durations (Cucumber uses nanoseconds, convert to ms)
        const duration = steps.reduce((sum, s) => {
          const d = s.result?.duration || 0;
          return sum + (d > 1_000_000 ? Math.round(d / 1_000_000) : d);
        }, 0);

        const tags = (element.tags || []).map((t) => t.name);
        const featureUri = feature.uri || '';
        const scenarioId = `${featureUri}::${element.name}`;

        records.push({
          runId,
          timestamp,
          app,
          scenarioId,
          scenarioName: element.name,
          featureFile: featureUri,
          tags,
          status,
          duration,
          errorMessage,
          errorType,
          retryAttempt: 0,
          environment,
        });
      }
    }

    this.append(records);
    logger.info(`Appended ${records.length} scenario result(s) from ${reportPath}`);
    return records.length;
  }

  /** Query history for a specific scenario (most recent first) */
  query(scenarioId: string, limit?: number): ScenarioRunRecord[] {
    const all = this.readAll();
    const filtered = all
      .filter((r) => r.scenarioId === scenarioId)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    return limit ? filtered.slice(0, limit) : filtered;
  }

  /** Query all records with optional filters */
  queryAll(options?: QueryOptions): ScenarioRunRecord[] {
    let records = this.readAll();

    if (options?.app) {
      records = records.filter((r) => r.app === options.app);
    }
    if (options?.since) {
      records = records.filter((r) => r.timestamp >= options.since!);
    }

    // Most recent first
    records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    if (options?.limit) {
      records = records.slice(0, options.limit);
    }

    return records;
  }

  /** Get list of all distinct scenario IDs in the store */
  getDistinctScenarios(): string[] {
    const all = this.readAll();
    return [...new Set(all.map((r) => r.scenarioId))];
  }

  /** Remove records older than maxAgeDays */
  prune(maxAgeDays?: number): number {
    const days = maxAgeDays ?? parseInt(process.env.FLAKE_HISTORY_MAX_AGE || String(DEFAULT_MAX_AGE_DAYS), 10);
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const all = this.readAll();
    const kept = all.filter((r) => r.timestamp >= cutoff);
    const pruned = all.length - kept.length;

    if (pruned > 0) {
      // Rewrite file with kept records
      fs.mkdirSync(this.historyDir, { recursive: true });
      const lines = kept.map((r) => JSON.stringify(r)).join('\n') + (kept.length > 0 ? '\n' : '');
      fs.writeFileSync(this.filePath, lines, 'utf-8');
      logger.info(`Pruned ${pruned} record(s) older than ${days} days`);
    }

    return pruned;
  }

  /** Get total record count */
  count(): number {
    return this.readAll().length;
  }

  /** Read all records from JSONL file, skipping corrupted lines */
  private readAll(): ScenarioRunRecord[] {
    if (!fs.existsSync(this.filePath)) return [];

    const content = fs.readFileSync(this.filePath, 'utf-8');
    const lines = content.split('\n').filter((line) => line.trim() !== '');
    const records: ScenarioRunRecord[] = [];

    for (const line of lines) {
      try {
        records.push(JSON.parse(line));
      } catch {
        logger.warn(`Skipping corrupted JSONL line: ${line.substring(0, 80)}...`);
      }
    }

    return records;
  }
}
