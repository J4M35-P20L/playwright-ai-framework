import { test, expect } from '@playwright/test';

// ─── Sample Data ─────────────────────────────────────────

const SAMPLE_FLAKY_SCORE = {
  scenarioId: 'f::Login timeout',
  scenarioName: 'Login timeout',
  app: 'demo-app',
  tags: ['@demo-app', '@smoke'],
  totalRuns: 20,
  passCount: 11,
  failCount: 9,
  skipCount: 0,
  failRate: 0.45,
  isFlaky: true,
  flakinessScore: 0.99,
  pattern: 'sporadic' as const,
  distinctErrors: ['TimeoutError'],
  lastSeen: '2026-03-27T12:00:00.000Z',
  trend: 'worsening' as const,
  hasFlakeTag: false,
};

const SAMPLE_RECORDS = new Map([
  ['f::Login timeout', [
    {
      runId: 'run-1', timestamp: '2026-03-27T12:00:00.000Z', app: 'demo-app',
      scenarioId: 'f::Login timeout', scenarioName: 'Login timeout',
      featureFile: 'f', tags: ['@demo-app'], status: 'failed' as const,
      duration: 10000, errorMessage: 'TimeoutError: element not found',
      errorType: 'TimeoutError', retryAttempt: 0, environment: 'local',
    },
    {
      runId: 'run-2', timestamp: '2026-03-26T12:00:00.000Z', app: 'demo-app',
      scenarioId: 'f::Login timeout', scenarioName: 'Login timeout',
      featureFile: 'f', tags: ['@demo-app'], status: 'passed' as const,
      duration: 5000, retryAttempt: 0, environment: 'local',
    },
  ]],
]);

test.describe('FlakeAnalyzer', () => {
  test('heuristic fallback categorizes TimeoutError as timing', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    // Force heuristic by ensuring no AI is available
    const result = await analyzer.analyzeHeuristic([SAMPLE_FLAKY_SCORE], SAMPLE_RECORDS);

    expect(result.usedAi).toBe(false);
    expect(result.analyzed).toHaveLength(1);
    expect(result.analyzed[0].category).toBe('timing');
    expect(result.analyzed[0].fixConfidence).toBe('low');
  });

  test('heuristic categorizes AssertionError as test-data', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const score = { ...SAMPLE_FLAKY_SCORE, distinctErrors: ['AssertionError'] };
    const result = await analyzer.analyzeHeuristic([score], SAMPLE_RECORDS);

    expect(result.analyzed[0].category).toBe('test-data');
  });

  test('heuristic categorizes ElementNotFound as element-load', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const score = { ...SAMPLE_FLAKY_SCORE, distinctErrors: ['ElementNotFound'] };
    const result = await analyzer.analyzeHeuristic([score], SAMPLE_RECORDS);

    expect(result.analyzed[0].category).toBe('element-load');
  });

  test('heuristic categorizes ECONNREFUSED as environment', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const score = { ...SAMPLE_FLAKY_SCORE, distinctErrors: ['ECONNREFUSED'] };
    const result = await analyzer.analyzeHeuristic([score], SAMPLE_RECORDS);

    expect(result.analyzed[0].category).toBe('environment');
  });

  test('heuristic categorizes StaleElementReference as race-condition', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const score = { ...SAMPLE_FLAKY_SCORE, distinctErrors: ['StaleElementReference'] };
    const result = await analyzer.analyzeHeuristic([score], SAMPLE_RECORDS);

    expect(result.analyzed[0].category).toBe('race-condition');
  });

  test('heuristic categorizes SessionNotCreated as infrastructure', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const score = { ...SAMPLE_FLAKY_SCORE, distinctErrors: ['SessionNotCreated'] };
    const result = await analyzer.analyzeHeuristic([score], SAMPLE_RECORDS);

    expect(result.analyzed[0].category).toBe('infrastructure');
  });

  test('heuristic categorizes unknown errors as unknown', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const score = { ...SAMPLE_FLAKY_SCORE, distinctErrors: ['WeirdError'] };
    const result = await analyzer.analyzeHeuristic([score], SAMPLE_RECORDS);

    expect(result.analyzed[0].category).toBe('unknown');
  });

  test('buildPrompt includes scenario details and error patterns', () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const prompt = analyzer.buildPrompt([SAMPLE_FLAKY_SCORE], SAMPLE_RECORDS);

    expect(prompt).toContain('Login timeout');
    expect(prompt).toContain('demo-app');
    expect(prompt).toContain('45%');
    expect(prompt).toContain('sporadic');
    expect(prompt).toContain('TimeoutError');
  });

  test('analyze returns heuristic result when AI is unavailable', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const result = await analyzer.analyze([SAMPLE_FLAKY_SCORE], SAMPLE_RECORDS);

    // Should fall back to heuristic (no AI keys in test env)
    expect(result.usedAi).toBe(false);
    expect(result.analyzed).toHaveLength(1);
    expect(result.summary).toBeTruthy();
  });

  test('empty input returns empty result', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const result = await analyzer.analyze([], new Map());

    expect(result.analyzed).toEqual([]);
    expect(result.summary).toContain('No flaky');
  });

  test('groups related scenarios by error type', async () => {
    const { FlakeAnalyzer } = require('../../../shared/services/ai/FlakeAnalyzer');
    const analyzer = new FlakeAnalyzer();

    const score2 = {
      ...SAMPLE_FLAKY_SCORE,
      scenarioId: 'f::Login slow',
      scenarioName: 'Login slow',
      distinctErrors: ['TimeoutError'],
    };

    const result = await analyzer.analyzeHeuristic(
      [SAMPLE_FLAKY_SCORE, score2],
      SAMPLE_RECORDS
    );

    // Both have TimeoutError, should be related
    expect(result.analyzed[0].relatedScenarios).toContain('Login slow');
    expect(result.analyzed[1].relatedScenarios).toContain('Login timeout');
  });
});
