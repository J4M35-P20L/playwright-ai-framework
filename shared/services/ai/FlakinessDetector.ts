/**
 * Flakiness Detector
 *
 * Statistical engine that scores scenario flakiness from historical run data.
 * Pure analysis — no AI dependency. Deterministic and fast.
 *
 * @module shared/services/ai/FlakinessDetector
 */

import { TestRunStore, type ScenarioRunRecord } from './TestRunStore';

// ─── Types ──────────────────────────────────────────────

export type FlakinessPattern = 'alternating' | 'clustered' | 'sporadic' | 'stable-fail' | 'stable-pass';
export type FlakinessTrend = 'improving' | 'worsening' | 'stable';

export interface FlakinessScore {
  scenarioId: string;
  scenarioName: string;
  app: string;
  tags: string[];
  totalRuns: number;
  passCount: number;
  failCount: number;
  skipCount: number;
  failRate: number;
  isFlaky: boolean;
  flakinessScore: number;
  pattern: FlakinessPattern;
  distinctErrors: string[];
  lastSeen: string;
  trend: FlakinessTrend;
  hasFlakeTag: boolean;
}

export interface DetectionOptions {
  app?: string;
  historyDepth?: number;
  threshold?: number;
  minRuns?: number;
}

export interface DetectionResult {
  scores: FlakinessScore[];
  flaky: FlakinessScore[];
  stabilized: FlakinessScore[];
  totalScenarios: number;
  totalRecords: number;
}

// ─── Constants ──────────────────────────────────────────

const DEFAULT_HISTORY_DEPTH = 20;
const DEFAULT_THRESHOLD = 0.1;
const DEFAULT_MIN_RUNS = 3;
const RECENT_WINDOW = 5;
const TREND_DELTA = 0.1;
const ALTERNATING_THRESHOLD = 0.6;
const CLUSTER_STREAK_MIN = 4;
const STABLE_FAIL_THRESHOLD = 0.95;
const STABILIZED_MIN_RUNS = 5;

// ─── Implementation ─────────────────────────────────────

export class FlakinessDetector {
  private readonly store?: TestRunStore;

  constructor(store?: TestRunStore) {
    this.store = store;
  }

  /** Run flakiness detection across all tracked scenarios */
  detect(options?: DetectionOptions): DetectionResult {
    if (!this.store) {
      return { scores: [], flaky: [], stabilized: [], totalScenarios: 0, totalRecords: 0 };
    }

    const historyDepth = options?.historyDepth
      ?? parseInt(process.env.FLAKE_HISTORY_DEPTH || String(DEFAULT_HISTORY_DEPTH), 10);
    const threshold = options?.threshold
      ?? parseFloat(process.env.FLAKE_THRESHOLD || String(DEFAULT_THRESHOLD));
    const minRuns = options?.minRuns ?? DEFAULT_MIN_RUNS;

    const allRecords = this.store.queryAll({ app: options?.app });
    const scenarioIds = [...new Set(allRecords.map((r) => r.scenarioId))];

    const scores: FlakinessScore[] = [];
    let totalRecords = 0;

    for (const scenarioId of scenarioIds) {
      const records = allRecords
        .filter((r) => r.scenarioId === scenarioId)
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
        .slice(-historyDepth);

      totalRecords += records.length;

      if (records.length < minRuns) continue;

      scores.push(this.scoreScenario(records, threshold));
    }

    // Sort by flakinessScore descending
    scores.sort((a, b) => b.flakinessScore - a.flakinessScore);

    const flaky = scores.filter((s) => s.isFlaky);
    const stabilized = scores.filter(
      (s) => s.hasFlakeTag && s.failRate === 0 && s.totalRuns >= STABILIZED_MIN_RUNS
    );

    return {
      scores,
      flaky,
      stabilized,
      totalScenarios: scores.length,
      totalRecords,
    };
  }

  /** Score a single scenario from its run history */
  scoreScenario(records: ScenarioRunRecord[], threshold?: number): FlakinessScore {
    const effectiveThreshold = threshold ?? parseFloat(process.env.FLAKE_THRESHOLD || String(DEFAULT_THRESHOLD));

    // Sort chronologically (oldest first)
    const sorted = [...records].sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    const passCount = sorted.filter((r) => r.status === 'passed').length;
    const failCount = sorted.filter((r) => r.status === 'failed').length;
    const skipCount = sorted.filter((r) => r.status === 'skipped').length;
    const totalRuns = sorted.length;
    const nonSkipCount = passCount + failCount;

    const failRate = nonSkipCount > 0 ? failCount / nonSkipCount : 0;

    // Flakiness score: peaks at 50% fail rate
    const rawScore = failRate * (1 - failRate) * 4;

    // Recency boost: if recent failures are higher than overall, boost the score
    const recentRuns = sorted.slice(-RECENT_WINDOW).filter((r) => r.status !== 'skipped');
    const recentFailRate = recentRuns.length > 0
      ? recentRuns.filter((r) => r.status === 'failed').length / recentRuns.length
      : 0;
    const recencyBoost = recentFailRate > failRate ? 1.2 : 1.0;
    const flakinessScore = Math.min(1.0, rawScore * recencyBoost);

    // Pattern detection (excluding skips)
    const sequence = sorted
      .filter((r) => r.status !== 'skipped')
      .map((r) => r.status === 'passed' ? 'P' : 'F');
    const pattern = this.detectPattern(sequence, failRate);

    // Trend
    const trend = this.detectTrend(failRate, recentFailRate);

    // Tags from most recent run
    const mostRecent = sorted[sorted.length - 1];
    const tags = mostRecent?.tags || [];
    const hasFlakeTag = tags.some((t) => t === '@flaky');

    // Distinct error types
    const distinctErrors = [...new Set(
      sorted.filter((r) => r.errorType).map((r) => r.errorType!)
    )];

    // Flaky classification
    const isFlaky = totalRuns >= DEFAULT_MIN_RUNS
      && failRate >= effectiveThreshold
      && failRate < STABLE_FAIL_THRESHOLD;

    return {
      scenarioId: mostRecent?.scenarioId || '',
      scenarioName: mostRecent?.scenarioName || '',
      app: mostRecent?.app || '',
      tags,
      totalRuns,
      passCount,
      failCount,
      skipCount,
      failRate,
      isFlaky,
      flakinessScore,
      pattern,
      distinctErrors,
      lastSeen: mostRecent?.timestamp || '',
      trend,
      hasFlakeTag,
    };
  }

  /** Detect pass/fail sequence pattern */
  private detectPattern(sequence: string[], failRate: number): FlakinessPattern {
    if (failRate === 0) return 'stable-pass';
    if (failRate >= STABLE_FAIL_THRESHOLD) return 'stable-fail';
    if (sequence.length < 3) return 'sporadic';

    // Count transitions (P→F or F→P)
    let transitions = 0;
    for (let i = 1; i < sequence.length; i++) {
      if (sequence[i] !== sequence[i - 1]) transitions++;
    }
    const transitionRate = transitions / (sequence.length - 1);

    if (transitionRate >= ALTERNATING_THRESHOLD) return 'alternating';

    // Check for clustered failures (longest failure streak)
    let maxStreak = 0;
    let currentStreak = 0;
    for (const s of sequence) {
      if (s === 'F') {
        currentStreak++;
        maxStreak = Math.max(maxStreak, currentStreak);
      } else {
        currentStreak = 0;
      }
    }

    if (maxStreak >= CLUSTER_STREAK_MIN) return 'clustered';

    return 'sporadic';
  }

  /** Detect trend from recent vs overall fail rate */
  private detectTrend(overallFailRate: number, recentFailRate: number): FlakinessTrend {
    if (recentFailRate < overallFailRate - TREND_DELTA) return 'improving';
    if (recentFailRate > overallFailRate + TREND_DELTA) return 'worsening';
    return 'stable';
  }
}
