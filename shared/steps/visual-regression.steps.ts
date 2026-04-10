/**
 * Shared Visual Regression Step Definitions
 *
 * Wired into all Cucumber configs via the shared/steps require glob.
 * Works for both web and desktop contexts.
 */

import { Then, When } from '@cucumber/cucumber';
import { VisualRegressionRunner } from '../services/ai/VisualRegressionRunner';
import type { AppName } from '../types/config.types';

const runner = new VisualRegressionRunner();

Then(
  'the {string} screen should match the visual baseline',
  async function (this: { page?: unknown; desktopDriver?: unknown; parameters?: { app?: string } }, screenName: string) {
    const app = (this.parameters?.app || process.env.TARGET_APP || 'app') as AppName;

    let result;
    if (this.page) {
      result = await runner.compareWeb(
        this.page as { screenshot: (opts?: { fullPage?: boolean }) => Promise<Buffer> },
        screenName,
        app
      );
    } else if (this.desktopDriver) {
      result = await runner.compareDesktop(
        this.desktopDriver as { screenshot: (opts?: { path?: string }) => Promise<Buffer> },
        screenName,
        app
      );
    } else {
      throw new Error('No page or desktopDriver found in World context');
    }

    // Attach artifacts if AI was invoked
    if (result.aiAnalysis && typeof (this as any).attach === 'function') {
      (this as any).attach(JSON.stringify(result.aiAnalysis, null, 2), 'application/json');
    }

    if (!result.passed) {
      throw new Error(
        `Visual regression detected on ${app}/${screenName}: ` +
        `${result.diffPercent.toFixed(2)}% diff (threshold: ${result.threshold}%)` +
        (result.aiAnalysis ? ` — AI: ${result.aiAnalysis.verdict}` : '')
      );
    }
  }
);

Then(
  'the {string} screen should match the visual baseline with threshold {float}',
  async function (this: { page?: unknown; desktopDriver?: unknown; parameters?: { app?: string } }, screenName: string, _threshold: number) {
    const app = (this.parameters?.app || process.env.TARGET_APP || 'app') as AppName;

    let result;
    if (this.page) {
      result = await runner.compareWeb(
        this.page as { screenshot: (opts?: { fullPage?: boolean }) => Promise<Buffer> },
        screenName,
        app
      );
    } else if (this.desktopDriver) {
      result = await runner.compareDesktop(
        this.desktopDriver as { screenshot: (opts?: { path?: string }) => Promise<Buffer> },
        screenName,
        app
      );
    } else {
      throw new Error('No page or desktopDriver found in World context');
    }

    if (!result.passed) {
      throw new Error(
        `Visual regression detected on ${app}/${screenName}: ` +
        `${result.diffPercent.toFixed(2)}% diff (threshold: ${result.threshold}%)` +
        (result.aiAnalysis ? ` — AI: ${result.aiAnalysis.verdict}` : '')
      );
    }
  }
);

When(
  'I update the visual baseline for {string}',
  async function (this: { page?: unknown; desktopDriver?: unknown; parameters?: { app?: string } }, screenName: string) {
    const app = (this.parameters?.app || process.env.TARGET_APP || 'app') as AppName;

    if (this.page) {
      await runner.updateBaselineWeb(
        this.page as { screenshot: (opts?: { fullPage?: boolean }) => Promise<Buffer> },
        screenName,
        app
      );
    } else if (this.desktopDriver) {
      await runner.updateBaselineDesktop(
        this.desktopDriver as { screenshot: (opts?: { path?: string }) => Promise<Buffer> },
        screenName,
        app
      );
    } else {
      throw new Error('No page or desktopDriver found in World context');
    }
  }
);
