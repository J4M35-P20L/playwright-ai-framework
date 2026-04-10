/**
 * Visual Regression Configuration Types
 *
 * Types and helpers for per-screen visual regression config.
 * Config files live at .visual-baselines/{app}/visual.config.json.
 *
 * @module shared/services/ai/visual-config
 */

import * as fs from 'fs';
import * as path from 'path';
import type { AppName } from '../../types/config.types';

// ─── Types ──────────────────────────────────────────────

export interface MaskRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  reason?: string;
}

export interface ScreenConfig {
  threshold: number;
  masks: MaskRegion[];
}

export interface VisualConfig {
  defaultThreshold: number;
  screens: Record<string, { threshold?: number; masks?: MaskRegion[] }>;
}

export interface CaptureResult {
  buffer: Buffer;
  width: number;
  height: number;
  screenName: string;
  app: AppName;
}

export interface DiffResult {
  match: boolean;
  diffPercent: number;
  diffPixelCount: number;
  totalPixels: number;
  diffBuffer: Buffer | null;
  threshold: number;
}

export type VisualVerdict = 'regression' | 'noise' | 'uncertain';

export interface VisualAnalysis {
  verdict: VisualVerdict;
  confidence: number;
  reasoning: string;
  categories: string[];
}

export interface VisualTestResult {
  screenName: string;
  app: AppName;
  passed: boolean;
  diffPercent: number;
  threshold: number;
  aiAnalysis?: VisualAnalysis;
  artifacts: {
    baseline: string;
    actual: string;
    diff?: string;
    analysisJson?: string;
  };
}

// ─── Defaults ───────────────────────────────────────────

export const DEFAULT_VISUAL_CONFIG: VisualConfig = {
  defaultThreshold: 0.1,
  screens: {},
};

// ─── Helpers ────────────────────────────────────────────

/** Get resolved threshold + masks for a screen name */
export function getScreenConfig(config: VisualConfig, screenName: string): ScreenConfig {
  const entry = config.screens[screenName];
  return {
    threshold: entry?.threshold ?? config.defaultThreshold,
    masks: entry?.masks ?? [],
  };
}

/** Load visual.config.json from disk; returns defaults if missing */
export function loadVisualConfig(configPath: string): VisualConfig {
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<VisualConfig>;
    return {
      defaultThreshold: parsed.defaultThreshold ?? DEFAULT_VISUAL_CONFIG.defaultThreshold,
      screens: parsed.screens ?? {},
    };
  } catch {
    return { ...DEFAULT_VISUAL_CONFIG };
  }
}

/** Resolve the baseline directory for an app */
export function getBaselineDir(app: AppName, baseDir?: string): string {
  const root = baseDir || process.env.VISUAL_BASELINE_DIR || '.visual-baselines';
  return path.join(root, app);
}

/** Resolve the config file path for an app */
export function getConfigPath(app: AppName, baseDir?: string): string {
  return path.join(getBaselineDir(app, baseDir), 'visual.config.json');
}

/** Resolve the artifact output directory for a test run */
export function getArtifactDir(app: AppName, screenName: string): string {
  return path.join('test-results', 'visual', app, screenName);
}
