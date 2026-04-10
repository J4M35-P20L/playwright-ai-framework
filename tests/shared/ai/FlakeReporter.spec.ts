import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const SAMPLE_ANALYSIS_RESULT = {
  analyzed: [
    {
      scenarioId: 'f::Login timeout',
      scenarioName: 'Login timeout',
      app: 'demo-app',
      flakinessScore: 0.99,
      failRate: 0.45,
      rootCause: 'Race condition in login flow',
      category: 'race-condition' as const,
      suggestedFix: 'Add explicit wait for window handle',
      fixConfidence: 'high' as const,
      relatedScenarios: ['Login slow'],
    },
    {
      scenarioId: 'f::Dashboard load',
      scenarioName: 'Dashboard load',
      app: 'web-app',
      flakinessScore: 0.5,
      failRate: 0.15,
      rootCause: 'API latency spikes',
      category: 'environment' as const,
      suggestedFix: 'Mock dashboard API',
      fixConfidence: 'medium' as const,
      relatedScenarios: [],
    },
  ],
  crossAppInsights: 'Both apps show timing issues.',
  summary: '2 flaky scenarios detected.',
  provider: 'heuristic (no AI)',
  usedAi: false,
};

const SAMPLE_DETECTION_RESULT = {
  scores: [
    {
      scenarioId: 'f::Login timeout', scenarioName: 'Login timeout', app: 'demo-app',
      tags: ['@demo-app'], totalRuns: 20, passCount: 11, failCount: 9, skipCount: 0,
      failRate: 0.45, isFlaky: true, flakinessScore: 0.99, pattern: 'sporadic' as const,
      distinctErrors: ['TimeoutError'], lastSeen: '2026-03-27T12:00:00.000Z',
      trend: 'worsening' as const, hasFlakeTag: false,
    },
    {
      scenarioId: 'f::Dashboard load', scenarioName: 'Dashboard load', app: 'web-app',
      tags: ['@web-app', '@flaky'], totalRuns: 20, passCount: 17, failCount: 3, skipCount: 0,
      failRate: 0.15, isFlaky: true, flakinessScore: 0.5, pattern: 'sporadic' as const,
      distinctErrors: ['TimeoutError'], lastSeen: '2026-03-27T12:00:00.000Z',
      trend: 'stable' as const, hasFlakeTag: true,
    },
  ],
  flaky: [],
  stabilized: [
    {
      scenarioId: 'f::Stable test', scenarioName: 'Stable test', app: 'demo-app',
      tags: ['@demo-app', '@flaky'], totalRuns: 20, passCount: 20, failCount: 0, skipCount: 0,
      failRate: 0, isFlaky: false, flakinessScore: 0, pattern: 'stable-pass' as const,
      distinctErrors: [], lastSeen: '2026-03-27T12:00:00.000Z',
      trend: 'stable' as const, hasFlakeTag: true,
    },
  ],
  totalScenarios: 3,
  totalRecords: 60,
};

test.describe('FlakeReporter', () => {
  test('formatReport includes high and moderate flakiness sections', () => {
    const { FlakeReporter } = require('../../../shared/services/ai/FlakeReporter');
    const reporter = new FlakeReporter();

    const output = reporter.formatReport(SAMPLE_ANALYSIS_RESULT, SAMPLE_DETECTION_RESULT);

    expect(output).toContain('HIGH FLAKINESS');
    expect(output).toContain('Login timeout');
    expect(output).toContain('45%');
    expect(output).toContain('MODERATE FLAKINESS');
    expect(output).toContain('Dashboard load');
  });

  test('formatReport includes stabilized section', () => {
    const { FlakeReporter } = require('../../../shared/services/ai/FlakeReporter');
    const reporter = new FlakeReporter();

    const output = reporter.formatReport(SAMPLE_ANALYSIS_RESULT, SAMPLE_DETECTION_RESULT);

    expect(output).toContain('STABILIZED');
    expect(output).toContain('Stable test');
    expect(output).toContain('remove @flaky');
  });

  test('formatReport includes tag recommendations', () => {
    const { FlakeReporter } = require('../../../shared/services/ai/FlakeReporter');
    const reporter = new FlakeReporter();

    const output = reporter.formatReport(SAMPLE_ANALYSIS_RESULT, SAMPLE_DETECTION_RESULT);

    expect(output).toContain('Tag Recommendations');
    expect(output).toContain('ADD @flaky');
    expect(output).toContain('REMOVE @flaky');
  });

  test('formatReport includes cross-app insights', () => {
    const { FlakeReporter } = require('../../../shared/services/ai/FlakeReporter');
    const reporter = new FlakeReporter();

    const output = reporter.formatReport(SAMPLE_ANALYSIS_RESULT, SAMPLE_DETECTION_RESULT);

    expect(output).toContain('Cross-App Insights');
    expect(output).toContain('Both apps show timing issues');
  });

  test('writeJson writes valid JSON to file', () => {
    const { FlakeReporter } = require('../../../shared/services/ai/FlakeReporter');
    const reporter = new FlakeReporter();

    const tmpDir = path.join(process.cwd(), `test-tmp-reporter-${Date.now()}`);
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      const outputPath = path.join(tmpDir, 'flake-report.json');
      reporter.writeJson(SAMPLE_ANALYSIS_RESULT, SAMPLE_DETECTION_RESULT, outputPath);

      expect(fs.existsSync(outputPath)).toBe(true);
      const json = JSON.parse(fs.readFileSync(outputPath, 'utf-8'));
      expect(json.analysis).toBeDefined();
      expect(json.detection).toBeDefined();
      expect(json.generatedAt).toBeDefined();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('empty results produce "No flaky tests" message', () => {
    const { FlakeReporter } = require('../../../shared/services/ai/FlakeReporter');
    const reporter = new FlakeReporter();

    const emptyAnalysis = { analyzed: [], crossAppInsights: 'none', summary: 'No flaky scenarios.', provider: 'n/a', usedAi: false };
    const emptyDetection = { scores: [], flaky: [], stabilized: [], totalScenarios: 0, totalRecords: 0 };

    const output = reporter.formatReport(emptyAnalysis, emptyDetection);

    expect(output).toContain('No flaky tests detected');
  });

  test('scenarios are sorted by flakiness score within groups', () => {
    const { FlakeReporter } = require('../../../shared/services/ai/FlakeReporter');
    const reporter = new FlakeReporter();

    const output = reporter.formatReport(SAMPLE_ANALYSIS_RESULT, SAMPLE_DETECTION_RESULT);

    // Login timeout (0.99) should appear before Dashboard load (0.5)
    const loginIdx = output.indexOf('Login timeout');
    const dashIdx = output.indexOf('Dashboard load');
    expect(loginIdx).toBeLessThan(dashIdx);
  });
});
