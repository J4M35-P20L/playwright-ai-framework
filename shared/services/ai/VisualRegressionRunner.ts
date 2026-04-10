/**
 * Visual Regression Runner
 *
 * Orchestrator facade. Wires the pipeline: capture → load baseline → diff →
 * (optional) AI filter → generate artifacts. Manages baseline directory structure.
 *
 * @module shared/services/ai/VisualRegressionRunner
 */

import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from '../../utils/logger';
import { ScreenshotCapture } from './ScreenshotCapture';
import { VisualDiffEngine } from './VisualDiffEngine';
import { AiVisualAnalyzer } from './AiVisualAnalyzer';
import {
  loadVisualConfig,
  getScreenConfig,
  getBaselineDir,
  getConfigPath,
  getArtifactDir,
  type VisualTestResult,
  type VisualAnalysis,
} from './visual-config';
import type { AppName } from '../../types/config.types';

const logger = createLogger('VisualRegressionRunner');

interface RunnerOptions {
  baselineDir?: string;
  aiFilter?: boolean;
}

export class VisualRegressionRunner {
  private capture = new ScreenshotCapture();
  private diffEngine = new VisualDiffEngine();
  private aiAnalyzer = new AiVisualAnalyzer();
  private baselineDir: string;
  private aiFilter: boolean;

  constructor(options: RunnerOptions = {}) {
    this.baselineDir = options.baselineDir || process.env.VISUAL_BASELINE_DIR || '.visual-baselines';
    this.aiFilter = options.aiFilter ?? (process.env.VISUAL_AI_FILTER !== 'false');
  }

  async compareWeb(
    page: { screenshot: (opts?: { fullPage?: boolean }) => Promise<Buffer> },
    screenName: string,
    app: AppName
  ): Promise<VisualTestResult> {
    const configPath = getConfigPath(app, this.baselineDir);
    const config = loadVisualConfig(configPath);
    const screenConfig = getScreenConfig(config, screenName);
    const captureResult = await this.capture.captureWeb(page, screenName, app, screenConfig.masks);
    return this.runComparison(captureResult.buffer, screenName, app, screenConfig.threshold);
  }

  async compareDesktop(
    driver: { screenshot: (opts?: { path?: string }) => Promise<Buffer> },
    screenName: string,
    app: AppName
  ): Promise<VisualTestResult> {
    const configPath = getConfigPath(app, this.baselineDir);
    const config = loadVisualConfig(configPath);
    const screenConfig = getScreenConfig(config, screenName);
    const captureResult = await this.capture.captureDesktop(driver, screenName, app, screenConfig.masks);
    return this.runComparison(captureResult.buffer, screenName, app, screenConfig.threshold);
  }

  async updateBaselineWeb(
    page: { screenshot: (opts?: { fullPage?: boolean }) => Promise<Buffer> },
    screenName: string,
    app: AppName
  ): Promise<void> {
    const configPath = getConfigPath(app, this.baselineDir);
    const config = loadVisualConfig(configPath);
    const screenConfig = getScreenConfig(config, screenName);
    const captureResult = await this.capture.captureWeb(page, screenName, app, screenConfig.masks);
    this.saveBaseline(captureResult.buffer, screenName, app);
  }

  async updateBaselineDesktop(
    driver: { screenshot: (opts?: { path?: string }) => Promise<Buffer> },
    screenName: string,
    app: AppName
  ): Promise<void> {
    const configPath = getConfigPath(app, this.baselineDir);
    const config = loadVisualConfig(configPath);
    const screenConfig = getScreenConfig(config, screenName);
    const captureResult = await this.capture.captureDesktop(driver, screenName, app, screenConfig.masks);
    this.saveBaseline(captureResult.buffer, screenName, app);
  }

  getStatus(app: AppName): Array<{ screen: string; hasBaseline: boolean }> {
    const appDir = getBaselineDir(app, this.baselineDir);
    if (!fs.existsSync(appDir)) return [];
    const files = fs.readdirSync(appDir);
    return files
      .filter((f) => f.endsWith('.png'))
      .map((f) => ({
        screen: f.replace('.png', ''),
        hasBaseline: true,
      }));
  }

  private async runComparison(
    actualBuffer: Buffer,
    screenName: string,
    app: AppName,
    threshold: number
  ): Promise<VisualTestResult> {
    const baselinePath = path.join(getBaselineDir(app, this.baselineDir), `${screenName}.png`);

    if (!fs.existsSync(baselinePath)) {
      throw new Error(
        `No baseline found for ${app}/${screenName}. ` +
        `Run 'npm run visual:update -- --app=${app} --screen=${screenName}' to create one.`
      );
    }

    const baselineBuffer = fs.readFileSync(baselinePath);
    const diffResult = this.diffEngine.compare(actualBuffer, baselineBuffer, threshold);

    const artifacts = {
      baseline: baselinePath,
      actual: '',
      diff: undefined as string | undefined,
      analysisJson: undefined as string | undefined,
    };

    if (diffResult.match) {
      logger.info(`${app}/${screenName}: PASS (${diffResult.diffPercent.toFixed(4)}% <= ${threshold}%)`);
      return {
        screenName,
        app,
        passed: true,
        diffPercent: diffResult.diffPercent,
        threshold,
        artifacts,
      };
    }

    let aiAnalysis: VisualAnalysis | undefined;
    let passed = false;

    if (this.aiFilter) {
      logger.info(`${app}/${screenName}: diff ${diffResult.diffPercent.toFixed(4)}% > ${threshold}% — invoking AI`);
      aiAnalysis = await this.aiAnalyzer.classify(
        baselineBuffer,
        actualBuffer,
        diffResult.diffBuffer!,
        { app, screenName, diffPercent: diffResult.diffPercent }
      );
      passed = aiAnalysis.verdict === 'noise';
      logger.info(`AI verdict: ${aiAnalysis.verdict} (confidence: ${aiAnalysis.confidence})`);
    }

    const artifactDir = getArtifactDir(app, screenName);
    fs.mkdirSync(artifactDir, { recursive: true });
    const actualPath = path.join(artifactDir, 'actual.png');
    fs.writeFileSync(actualPath, actualBuffer);
    artifacts.actual = actualPath;

    if (diffResult.diffBuffer) {
      const diffPath = path.join(artifactDir, 'diff.png');
      fs.writeFileSync(diffPath, diffResult.diffBuffer);
      artifacts.diff = diffPath;
    }

    if (aiAnalysis) {
      const analysisPath = path.join(artifactDir, 'ai-analysis.json');
      fs.writeFileSync(analysisPath, JSON.stringify(aiAnalysis, null, 2));
      artifacts.analysisJson = analysisPath;
    }

    return {
      screenName,
      app,
      passed,
      diffPercent: diffResult.diffPercent,
      threshold,
      aiAnalysis,
      artifacts,
    };
  }

  private saveBaseline(buffer: Buffer, screenName: string, app: AppName): void {
    const appDir = getBaselineDir(app, this.baselineDir);
    fs.mkdirSync(appDir, { recursive: true });
    const baselinePath = path.join(appDir, `${screenName}.png`);
    fs.writeFileSync(baselinePath, buffer);
    logger.info(`Baseline saved: ${baselinePath}`);
  }
}
