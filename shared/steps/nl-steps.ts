/**
 * NL Step Definitions
 *
 * Three Cucumber step definitions that wire the NL Step Interpreter pipeline
 * into feature files. Shared across all registered apps.
 *
 * Usage in feature files:
 *   Given I need "the Products page is visible"
 *
 * @module shared/steps/nl-steps
 */

import { Given, When, Then } from '@cucumber/cucumber';
import { NlStepCache } from '../services/ai/NlStepCache';
import { NlStepExecutor } from '../services/ai/NlStepExecutor';
import type { AppName } from '../types/config.types';

// ─── Singleton instances (created once per Cucumber run) ─

let cache: NlStepCache | null = null;
let executor: NlStepExecutor | null = null;

function getCache(): NlStepCache {
  if (!cache) cache = new NlStepCache();
  return cache;
}

function getExecutor(): NlStepExecutor {
  if (!executor) executor = new NlStepExecutor();
  return executor;
}

// ─── App Detection ─────────────────────────────────────

function detectApp(world: any): AppName {
  const app = world?.parameters?.app || process.env.TARGET_APP;
  if (!app) {
    throw new Error(
      `Cannot detect target app for NL Step Interpreter. Set world.parameters.app or TARGET_APP env var.`
    );
  }
  return app as AppName;
}

// ─── Enable/Disable Gate ───────────────────────────────

function assertEnabled(): void {
  if (process.env.NL_STEPS === 'false') {
    throw new Error('NL Step Interpreter is disabled. Set NL_STEPS=true to enable.');
  }
}

// ─── NL Pipeline ───────────────────────────────────────

async function resolveAndExecute(world: any, nlText: string, keyword: 'Given' | 'When' | 'Then'): Promise<void> {
  assertEnabled();
  const app = detectApp(world);

  const result = await getCache().resolve({ text: nlText, keyword, app });
  const execution = await getExecutor().execute(result, world);

  // If any step failed, throw so Cucumber marks the scenario as failed
  const failedStep = execution.stepResults.find(s => s.status === 'failed');
  if (failedStep) {
    throw new Error(
      `NL step failed: "${nlText}" → ${failedStep.pattern}\n${failedStep.error}`
    );
  }
}

// ─── Step Definitions ──────────────────────────────────

Given('I need {string}', async function (this: any, nlText: string) {
  await resolveAndExecute(this, nlText, 'Given');
});

When('I do {string}', async function (this: any, nlText: string) {
  await resolveAndExecute(this, nlText, 'When');
});

Then('I expect {string}', async function (this: any, nlText: string) {
  await resolveAndExecute(this, nlText, 'Then');
});
