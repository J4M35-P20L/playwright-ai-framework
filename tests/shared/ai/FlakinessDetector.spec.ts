import { test, expect } from '@playwright/test';

// ─── Helper: Build run records ───────────────────────────

function buildRecords(
  scenarioId: string,
  statuses: ('passed' | 'failed')[],
  options?: { tags?: string[]; errorType?: string; app?: string }
) {
  return statuses.map((status, i) => ({
    runId: `run-${i}`,
    timestamp: new Date(Date.now() - (statuses.length - i) * 86400000).toISOString(),
    app: options?.app || 'demo-app',
    scenarioId,
    scenarioName: scenarioId.split('::')[1] || scenarioId,
    featureFile: scenarioId.split('::')[0] || 'test.feature',
    tags: options?.tags || ['@demo-app', '@smoke'],
    status,
    duration: 5000,
    errorMessage: status === 'failed' ? `${options?.errorType || 'TimeoutError'}: something went wrong` : undefined,
    errorType: status === 'failed' ? (options?.errorType || 'TimeoutError') : undefined,
    retryAttempt: 0,
    environment: 'local',
  }));
}

test.describe('FlakinessDetector', () => {
  test.describe('scoreScenario', () => {
    test('all-pass scenario is not flaky with stable-pass pattern', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      const records = buildRecords('f::AllPass', Array(10).fill('passed'));

      const score = detector.scoreScenario(records);

      expect(score.isFlaky).toBe(false);
      expect(score.pattern).toBe('stable-pass');
      expect(score.flakinessScore).toBe(0);
      expect(score.failRate).toBe(0);
    });

    test('all-fail scenario is not flaky with stable-fail pattern', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      const records = buildRecords('f::AllFail', Array(10).fill('failed'));

      const score = detector.scoreScenario(records);

      expect(score.isFlaky).toBe(false);
      expect(score.pattern).toBe('stable-fail');
      expect(score.failRate).toBe(1.0);
    });

    test('50% fail rate produces flakinessScore near 1.0', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      const statuses: ('passed' | 'failed')[] = [];
      for (let i = 0; i < 20; i++) {
        statuses.push(i % 2 === 0 ? 'passed' : 'failed');
      }
      const records = buildRecords('f::FiftyFifty', statuses);

      const score = detector.scoreScenario(records);

      expect(score.isFlaky).toBe(true);
      expect(score.flakinessScore).toBeGreaterThanOrEqual(0.9);
      expect(score.failRate).toBeCloseTo(0.5, 1);
    });

    test('10% fail rate at threshold boundary is flaky', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      // 2 failures in 20 runs = 10%
      const statuses: ('passed' | 'failed')[] = Array(18).fill('passed');
      statuses.push('failed', 'failed');
      const records = buildRecords('f::TenPercent', statuses);

      const score = detector.scoreScenario(records);

      expect(score.isFlaky).toBe(true);
      expect(score.failRate).toBeCloseTo(0.1, 1);
    });

    test('alternating pattern detected correctly', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      const statuses: ('passed' | 'failed')[] = [];
      for (let i = 0; i < 10; i++) {
        statuses.push(i % 2 === 0 ? 'passed' : 'failed');
      }
      const records = buildRecords('f::Alternating', statuses);

      const score = detector.scoreScenario(records);

      expect(score.pattern).toBe('alternating');
    });

    test('clustered pattern detected correctly', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      // PPPPPPFFFFP — 4 consecutive failures
      const statuses: ('passed' | 'failed')[] = [
        'passed', 'passed', 'passed', 'passed', 'passed', 'passed',
        'failed', 'failed', 'failed', 'failed',
        'passed',
      ];
      const records = buildRecords('f::Clustered', statuses);

      const score = detector.scoreScenario(records);

      expect(score.pattern).toBe('clustered');
    });

    test('sporadic pattern detected when neither alternating nor clustered', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      // Random-ish: PPFPPFPFPP — no long streaks, transitions < 60%
      const statuses: ('passed' | 'failed')[] = [
        'passed', 'passed', 'failed', 'passed', 'passed',
        'failed', 'passed', 'passed', 'passed', 'passed',
      ];
      const records = buildRecords('f::Sporadic', statuses);

      const score = detector.scoreScenario(records);

      expect(score.pattern).toBe('sporadic');
    });

    test('improving trend when recent runs pass more than overall', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      // Old: mostly fail. Recent (last 5): all pass
      const statuses: ('passed' | 'failed')[] = [
        'failed', 'failed', 'failed', 'failed', 'failed',
        'failed', 'failed', 'failed', 'failed', 'failed',
        'failed', 'failed', 'failed', 'failed', 'failed',
        'passed', 'passed', 'passed', 'passed', 'passed',
      ];
      const records = buildRecords('f::Improving', statuses);

      const score = detector.scoreScenario(records);

      expect(score.trend).toBe('improving');
    });

    test('worsening trend when recent runs fail more than overall', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      // Old: mostly pass. Recent (last 5): all fail
      const statuses: ('passed' | 'failed')[] = [
        'passed', 'passed', 'passed', 'passed', 'passed',
        'passed', 'passed', 'passed', 'passed', 'passed',
        'passed', 'passed', 'passed', 'passed', 'passed',
        'failed', 'failed', 'failed', 'failed', 'failed',
      ];
      const records = buildRecords('f::Worsening', statuses);

      const score = detector.scoreScenario(records);

      expect(score.trend).toBe('worsening');
    });

    test('stable trend when fail rate is consistent', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      // Consistent ~30% failure throughout
      const statuses: ('passed' | 'failed')[] = [
        'passed', 'passed', 'failed', 'passed', 'passed',
        'passed', 'failed', 'passed', 'passed', 'passed',
        'passed', 'passed', 'failed', 'passed', 'passed',
        'passed', 'failed', 'passed', 'passed', 'passed',
      ];
      const records = buildRecords('f::Stable', statuses);

      const score = detector.scoreScenario(records);

      expect(score.trend).toBe('stable');
    });

    test('hasFlakeTag detects @flaky in tags', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      const records = buildRecords('f::Tagged', ['passed', 'failed', 'passed'], { tags: ['@demo-app', '@flaky'] });

      const score = detector.scoreScenario(records);

      expect(score.hasFlakeTag).toBe(true);
    });

    test('distinctErrors collects unique error types', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const detector = new FlakinessDetector();
      const records = [
        ...buildRecords('f::MultiError', ['failed'], { errorType: 'TimeoutError' }),
        ...buildRecords('f::MultiError', ['failed'], { errorType: 'AssertionError' }),
        ...buildRecords('f::MultiError', ['failed'], { errorType: 'TimeoutError' }),
        ...buildRecords('f::MultiError', ['passed']),
      ];

      const score = detector.scoreScenario(records);

      expect(score.distinctErrors).toContain('TimeoutError');
      expect(score.distinctErrors).toContain('AssertionError');
      expect(score.distinctErrors).toHaveLength(2);
    });
  });

  test.describe('detect', () => {
    test('stabilized list includes @flaky scenarios with 100% pass rate', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');

      const fs = require('fs');
      const path = require('path');
      const tmpDir = path.join(process.cwd(), `test-tmp-detect-${Date.now()}`);
      fs.mkdirSync(tmpDir, { recursive: true });

      try {
        const store = new TestRunStore(tmpDir);
        // 10 all-pass runs with @flaky tag
        store.append(buildRecords('f::Stabilized', Array(10).fill('passed'), { tags: ['@demo-app', '@flaky'] }));

        const detector = new FlakinessDetector(store);
        const result = detector.detect();

        expect(result.stabilized).toHaveLength(1);
        expect(result.stabilized[0].scenarioId).toBe('f::Stabilized');
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    test('scenarios with fewer than minRuns are excluded', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');

      const fs = require('fs');
      const path = require('path');
      const tmpDir = path.join(process.cwd(), `test-tmp-minruns-${Date.now()}`);
      fs.mkdirSync(tmpDir, { recursive: true });

      try {
        const store = new TestRunStore(tmpDir);
        // Only 2 runs (below default minRuns of 3)
        store.append(buildRecords('f::TooFew', ['passed', 'failed']));

        const detector = new FlakinessDetector(store);
        const result = detector.detect();

        expect(result.flaky).toHaveLength(0);
        expect(result.totalScenarios).toBe(0);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    test('empty history returns empty results', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');

      const fs = require('fs');
      const path = require('path');
      const tmpDir = path.join(process.cwd(), `test-tmp-empty-${Date.now()}`);
      fs.mkdirSync(tmpDir, { recursive: true });

      try {
        const store = new TestRunStore(tmpDir);
        const detector = new FlakinessDetector(store);
        const result = detector.detect();

        expect(result.scores).toEqual([]);
        expect(result.flaky).toEqual([]);
        expect(result.stabilized).toEqual([]);
        expect(result.totalScenarios).toBe(0);
        expect(result.totalRecords).toBe(0);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    test('filters by app when option provided', () => {
      const { FlakinessDetector } = require('../../../shared/services/ai/FlakinessDetector');
      const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');

      const fs = require('fs');
      const path = require('path');
      const tmpDir = path.join(process.cwd(), `test-tmp-appfilter-${Date.now()}`);
      fs.mkdirSync(tmpDir, { recursive: true });

      try {
        const store = new TestRunStore(tmpDir);
        store.append(buildRecords('f::SL', ['passed', 'failed', 'passed', 'failed', 'passed'], { app: 'demo-app' }));
        store.append(buildRecords('f::MH', ['passed', 'failed', 'passed', 'failed', 'passed'], { app: 'web-app' }));

        const detector = new FlakinessDetector(store);
        const result = detector.detect({ app: 'demo-app' });

        expect(result.scores.every((s: any) => s.app === 'demo-app')).toBe(true);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});
