/**
 * NL Step Executor
 *
 * Takes resolved steps, validates them against a Cucumber step registry,
 * and executes them in sequence with per-step timing and Allure logging.
 *
 * @module shared/services/ai/NlStepExecutor
 */

import { createLogger } from '../../utils/logger';
import type { NlResolveResult, ResolvedStep } from './NlStepResolver';

const logger = createLogger('NlStepExecutor');

// ─── Types ──────────────────────────────────────────────

export interface StepExecutionDetail {
  pattern: string;
  parameters: string[];
  status: 'passed' | 'failed' | 'skipped';
  duration: number;
  error?: string;
}

export interface ExecutionResult {
  originalText: string;
  keyword: string;
  stepsExecuted: number;
  stepResults: StepExecutionDetail[];
  totalDuration: number;
}

interface StepDefinition {
  pattern: { source: string };
  code: (...args: any[]) => Promise<void>;
}

interface StepRegistry {
  stepDefinitions: StepDefinition[];
}

// ─── Executor ───────────────────────────────────────────

export class NlStepExecutor {
  private readonly registry: StepRegistry | null;

  constructor(options?: { registry?: StepRegistry }) {
    this.registry = options?.registry || null;
  }

  /** Execute resolved steps against the current World */
  async execute(
    result: NlResolveResult,
    world: any,
  ): Promise<ExecutionResult> {
    const registry = this.getRegistry();
    const stepResults: StepExecutionDetail[] = [];
    let totalDuration = 0;
    let stepsExecuted = 0;
    let failed = false;

    // Validate all patterns exist before executing any
    for (const step of result.steps) {
      const def = this.findStepDef(registry, step.pattern);
      if (!def) {
        throw new Error(
          `Step not found in registry: '${step.pattern}'. Run 'npm run ai:catalog' to rebuild the catalog.`
        );
      }
    }

    for (let i = 0; i < result.steps.length; i++) {
      const step = result.steps[i];

      if (failed) {
        stepResults.push({
          pattern: step.pattern,
          parameters: step.parameters,
          status: 'skipped',
          duration: 0,
        });
        continue;
      }

      const def = this.findStepDef(registry, step.pattern)!;
      const stepLabel = `NL: "${result.originalText}" → Step ${i + 1}/${result.steps.length}: ${step.keyword} ${step.pattern}`;
      logger.info(stepLabel);

      const startTime = Date.now();

      try {
        await this.executeWithAllure(stepLabel, async () => {
          await def.code.apply(world, step.parameters);
        });

        const duration = Date.now() - startTime;
        totalDuration += duration;
        stepsExecuted++;

        stepResults.push({
          pattern: step.pattern,
          parameters: step.parameters,
          status: 'passed',
          duration,
        });
      } catch (err) {
        const duration = Date.now() - startTime;
        totalDuration += duration;
        stepsExecuted++;
        failed = true;

        const errorMessage = err instanceof Error ? err.message : String(err);
        logger.error(`Step ${i + 1} failed: ${errorMessage}`);

        stepResults.push({
          pattern: step.pattern,
          parameters: step.parameters,
          status: 'failed',
          duration,
          error: errorMessage,
        });
      }
    }

    return {
      originalText: result.originalText,
      keyword: result.steps[0]?.keyword || 'When',
      stepsExecuted,
      stepResults,
      totalDuration,
    };
  }

  // ─── Private ────────────────────────────────────────────

  private getRegistry(): StepRegistry {
    if (this.registry) return this.registry;

    try {
      const { supportCodeLibrary } = require('@cucumber/cucumber');
      return supportCodeLibrary;
    } catch {
      throw new Error('Cucumber supportCodeLibrary not available. Are you running inside a Cucumber context?');
    }
  }

  private findStepDef(registry: StepRegistry, pattern: string): StepDefinition | undefined {
    return registry.stepDefinitions.find(def => def.pattern.source === pattern);
  }

  private async executeWithAllure(label: string, fn: () => Promise<void>): Promise<void> {
    try {
      const allure = require('allure-js-commons');
      if (allure?.step) {
        await allure.step(label, fn);
        return;
      }
    } catch {
      // allure not available — execute directly
    }
    await fn();
  }
}
