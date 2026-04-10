/**
 * Healing Record
 *
 * In-memory store of heal events per worker process.
 * Supports cross-process communication via temp files for parallel runs.
 *
 * @module shared/services/ai/HealingRecord
 */

import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from '../../utils/logger';

const logger = createLogger('SelfHealing');

// ─── Types ──────────────────────────────────────────────

export interface HealEvent {
  timestamp: string;
  selectorName: string;
  sourceFile: string;
  failedSelectors: string[];
  healedSelector: string;
  confidence: number;
  reasoning: string;
  platform: 'web' | 'desktop';
  app: string;
  patched: boolean;
}

// ─── Implementation ─────────────────────────────────────

export class HealingRecord {
  private static instance: HealingRecord | null = null;
  private events: HealEvent[] = [];

  private constructor() {}

  static getInstance(): HealingRecord {
    if (!HealingRecord.instance) {
      HealingRecord.instance = new HealingRecord();
    }
    return HealingRecord.instance;
  }

  /** Record a heal event */
  record(event: HealEvent): void {
    this.events.push(event);
    logger.info(
      `Healed selector "${event.selectorName}": ${event.failedSelectors[0] || 'unknown'} → ${event.healedSelector} (confidence: ${event.confidence}%, patched: ${event.patched})`
    );
  }

  /** Get all recorded events */
  getAll(): HealEvent[] {
    return [...this.events];
  }

  /** Get events for a specific source file */
  getBySourceFile(filePath: string): HealEvent[] {
    return this.events.filter((e) => e.sourceFile === filePath);
  }

  /** Get count of recorded events */
  getCount(): number {
    return this.events.length;
  }

  /** Write healing report JSON */
  writeReport(outputDir?: string): string {
    const dir = outputDir || path.resolve(process.cwd(), 'reports');
    fs.mkdirSync(dir, { recursive: true });

    const reportPath = path.join(dir, 'healing-report.json');
    const report = {
      timestamp: new Date().toISOString(),
      totalHeals: this.events.length,
      events: this.events,
    };

    try {
      fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
      logger.info(`Healing report written to ${reportPath}`);
    } catch (error) {
      logger.warn(`Failed to write healing report: ${error instanceof Error ? error.message : error}`);
    }
    return reportPath;
  }

  /** Flush events to a worker temp file (for parallel runs) */
  flush(tempDir?: string): void {
    if (this.events.length === 0) return;

    const dir = tempDir || path.resolve(process.cwd(), '.healing-temp');
    fs.mkdirSync(dir, { recursive: true });

    const filePath = path.join(dir, `worker-${process.pid}.json`);
    fs.writeFileSync(filePath, JSON.stringify(this.events, null, 2));
  }

  /** Merge all worker temp files into a single event list */
  static mergeWorkerFiles(tempDir?: string): HealEvent[] {
    const dir = tempDir || path.resolve(process.cwd(), '.healing-temp');

    if (!fs.existsSync(dir)) return [];

    const files = fs.readdirSync(dir).filter((f) => f.startsWith('worker-') && f.endsWith('.json'));
    const all: HealEvent[] = [];

    for (const file of files) {
      const filePath = path.join(dir, file);
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        if (!Array.isArray(parsed)) {
          logger.warn(`Worker file ${file} does not contain an array, skipping`);
          fs.unlinkSync(filePath);
          continue;
        }
        const data: HealEvent[] = parsed;
        all.push(...data);
        fs.unlinkSync(filePath);
      } catch (error) {
        logger.warn(`Failed to read worker file ${file}: ${error instanceof Error ? error.message : error}`);
      }
    }

    // Deduplicate by timestamp + selectorName + sourceFile
    const seen = new Set<string>();
    const merged: HealEvent[] = [];
    for (const event of all) {
      const key = `${event.timestamp}|${event.selectorName}|${event.sourceFile}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(event);
      }
    }

    return merged;
  }

  /** Reset for next run */
  reset(): void {
    this.events = [];
    HealingRecord.instance = null;
  }
}
