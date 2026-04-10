import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

// ─── Sample Data ─────────────────────────────────────────

const SAMPLE_RECORD = {
  runId: 'run-1711540800',
  timestamp: '2026-03-27T12:00:00.000Z',
  app: 'demo-app',
  scenarioId: 'apps/demo-app/features/login.feature::Successful login',
  scenarioName: 'Successful login',
  featureFile: 'apps/demo-app/features/login.feature',
  tags: ['@demo-app', '@smoke'],
  status: 'passed' as const,
  duration: 8500,
  retryAttempt: 0,
  environment: 'local',
};

const SAMPLE_FAILED_RECORD = {
  ...SAMPLE_RECORD,
  runId: 'run-1711540801',
  timestamp: '2026-03-27T12:05:00.000Z',
  scenarioId: 'apps/demo-app/features/login.feature::Login with invalid password',
  scenarioName: 'Login with invalid password',
  status: 'failed' as const,
  duration: 10000,
  errorMessage: 'TimeoutError: element not found',
  errorType: 'TimeoutError',
};

const SAMPLE_CUCUMBER_JSON = [
  {
    id: 'demo-login',
    name: 'DemoApp Login',
    uri: 'apps/demo-app/features/login.feature',
    elements: [
      {
        id: 'scenario-1',
        name: 'Successful login',
        tags: [{ name: '@demo-app' }, { name: '@smoke' }],
        type: 'scenario',
        steps: [
          { name: 'the DemoApp application is launched', result: { status: 'passed', duration: 5000000000 } },
          { name: 'I enter valid credentials', result: { status: 'passed', duration: 2000000000 } },
          { name: 'I should see the main window', result: { status: 'passed', duration: 1000000000 } },
        ],
      },
      {
        id: 'scenario-2',
        name: 'Login with invalid password',
        tags: [{ name: '@demo-app' }, { name: '@regression' }],
        type: 'scenario',
        steps: [
          { name: 'the DemoApp application is launched', result: { status: 'passed', duration: 5000000000 } },
          { name: 'I enter invalid credentials', result: { status: 'passed', duration: 2000000000 } },
          {
            name: 'I should see an error message',
            result: {
              status: 'failed',
              duration: 10000000000,
              error_message: 'TimeoutError: element not found\n    at LoginPage.ts:30',
            },
          },
        ],
      },
      {
        id: 'scenario-3',
        name: 'Skip scenario',
        tags: [{ name: '@demo-app' }, { name: '@skip' }],
        type: 'scenario',
        steps: [
          { name: 'some step', result: { status: 'skipped' } },
        ],
      },
    ],
  },
];

// ─── Tests ───────────────────────────────────────────────

test.describe('TestRunStore', () => {
  let tmpDir: string;

  test.beforeEach(() => {
    tmpDir = path.join(process.cwd(), `test-tmp-store-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
  });

  test.afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('append writes a single record as one JSONL line', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    store.append([SAMPLE_RECORD]);

    const content = fs.readFileSync(path.join(tmpDir, 'runs.jsonl'), 'utf-8');
    const lines = content.trim().split('\n');
    expect(lines).toHaveLength(1);

    const parsed = JSON.parse(lines[0]);
    expect(parsed.scenarioName).toBe('Successful login');
    expect(parsed.status).toBe('passed');
  });

  test('append preserves order for multiple records', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    store.append([SAMPLE_RECORD, SAMPLE_FAILED_RECORD]);

    const content = fs.readFileSync(path.join(tmpDir, 'runs.jsonl'), 'utf-8');
    const lines = content.trim().split('\n');
    expect(lines).toHaveLength(2);

    expect(JSON.parse(lines[0]).scenarioName).toBe('Successful login');
    expect(JSON.parse(lines[1]).scenarioName).toBe('Login with invalid password');
  });

  test('append creates directory if it does not exist', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const nestedDir = path.join(tmpDir, 'nested', 'deep');
    const store = new TestRunStore(nestedDir);

    store.append([SAMPLE_RECORD]);

    expect(fs.existsSync(path.join(nestedDir, 'runs.jsonl'))).toBe(true);
  });

  test('appendFromCucumberJson parses all scenarios from Cucumber JSON', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const reportPath = path.join(tmpDir, 'cucumber-report.json');
    fs.writeFileSync(reportPath, JSON.stringify(SAMPLE_CUCUMBER_JSON));

    const count = store.appendFromCucumberJson(reportPath, 'demo-app');

    expect(count).toBe(3);

    const records = store.queryAll();
    expect(records).toHaveLength(3);

    const passed = records.find((r: any) => r.scenarioName === 'Successful login');
    expect(passed?.status).toBe('passed');
    expect(passed?.app).toBe('demo-app');
    expect(passed?.tags).toContain('@demo-app');

    const failed = records.find((r: any) => r.scenarioName === 'Login with invalid password');
    expect(failed?.status).toBe('failed');
    expect(failed?.errorMessage).toBe('TimeoutError: element not found');
    expect(failed?.errorType).toBe('TimeoutError');

    const skipped = records.find((r: any) => r.scenarioName === 'Skip scenario');
    expect(skipped?.status).toBe('skipped');
  });

  test('appendFromCucumberJson returns 0 for missing report file', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const count = store.appendFromCucumberJson('/nonexistent/report.json', 'demo-app');
    expect(count).toBe(0);
  });

  test('query returns records for a specific scenarioId (most recent first)', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const older = { ...SAMPLE_RECORD, timestamp: '2026-03-26T10:00:00.000Z' };
    const newer = { ...SAMPLE_RECORD, timestamp: '2026-03-27T10:00:00.000Z' };

    store.append([older, SAMPLE_FAILED_RECORD, newer]);

    const results = store.query(SAMPLE_RECORD.scenarioId);
    expect(results).toHaveLength(2);
    expect(results[0].timestamp).toBe('2026-03-27T10:00:00.000Z');
  });

  test('query respects limit parameter', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const records = Array.from({ length: 10 }, (_, i) => ({
      ...SAMPLE_RECORD,
      timestamp: `2026-03-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
    }));
    store.append(records);

    const results = store.query(SAMPLE_RECORD.scenarioId, 3);
    expect(results).toHaveLength(3);
  });

  test('queryAll filters by app', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const webAppRecord = { ...SAMPLE_RECORD, app: 'web-app', scenarioId: 'apps/web-app/features/login.feature::Login' };
    store.append([SAMPLE_RECORD, webAppRecord]);

    const results = store.queryAll({ app: 'demo-app' });
    expect(results).toHaveLength(1);
    expect(results[0].app).toBe('demo-app');
  });

  test('queryAll filters by since timestamp', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const old = { ...SAMPLE_RECORD, timestamp: '2026-01-01T00:00:00.000Z' };
    const recent = { ...SAMPLE_RECORD, timestamp: '2026-03-27T00:00:00.000Z' };
    store.append([old, recent]);

    const results = store.queryAll({ since: '2026-03-01T00:00:00.000Z' });
    expect(results).toHaveLength(1);
    expect(results[0].timestamp).toBe('2026-03-27T00:00:00.000Z');
  });

  test('queryAll respects limit', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const records = Array.from({ length: 10 }, (_, i) => ({
      ...SAMPLE_RECORD,
      timestamp: `2026-03-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
    }));
    store.append(records);

    const results = store.queryAll({ limit: 5 });
    expect(results).toHaveLength(5);
  });

  test('getDistinctScenarios returns unique scenario IDs', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    store.append([SAMPLE_RECORD, SAMPLE_RECORD, SAMPLE_FAILED_RECORD]);

    const distinct = store.getDistinctScenarios();
    expect(distinct).toHaveLength(2);
    expect(distinct).toContain(SAMPLE_RECORD.scenarioId);
    expect(distinct).toContain(SAMPLE_FAILED_RECORD.scenarioId);
  });

  test('prune removes records older than maxAgeDays', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    const oldRecord = { ...SAMPLE_RECORD, timestamp: '2020-01-01T00:00:00.000Z' };
    const recentRecord = { ...SAMPLE_RECORD, timestamp: new Date().toISOString() };
    store.append([oldRecord, recentRecord]);

    const pruned = store.prune(90);
    expect(pruned).toBe(1);
    expect(store.count()).toBe(1);
  });

  test('count returns total number of records', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    store.append([SAMPLE_RECORD, SAMPLE_FAILED_RECORD]);
    expect(store.count()).toBe(2);
  });

  test('handles missing history file gracefully', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');
    const store = new TestRunStore(tmpDir);

    expect(store.queryAll()).toEqual([]);
    expect(store.count()).toBe(0);
    expect(store.getDistinctScenarios()).toEqual([]);
  });

  test('handles corrupted JSONL lines by skipping them', () => {
    const { TestRunStore } = require('../../../shared/services/ai/TestRunStore');

    const jsonlPath = path.join(tmpDir, 'runs.jsonl');
    const goodLine = JSON.stringify(SAMPLE_RECORD);
    fs.writeFileSync(jsonlPath, `${goodLine}\n{corrupted json!!!\n`);

    const store = new TestRunStore(tmpDir);
    const results = store.queryAll();
    expect(results).toHaveLength(1);
    expect(results[0].scenarioName).toBe('Successful login');
  });
});
