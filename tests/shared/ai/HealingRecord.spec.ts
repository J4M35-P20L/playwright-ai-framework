import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

test.describe('HealingRecord', () => {
  const sampleEvent = {
    timestamp: '2026-03-26T10:00:00.000Z',
    selectorName: 'signIn',
    sourceFile: 'apps/web-app/config/selectors.ts',
    failedSelectors: ['text=SIGN IN', '[data-testid="sign-in"]'],
    healedSelector: '[role="button"][aria-label="Sign In"]',
    confidence: 85,
    reasoning: 'Found button with aria-label matching intent',
    platform: 'web' as const,
    app: 'web-app',
    patched: false,
  };

  test.afterEach(() => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    HealingRecord.getInstance().reset();
  });

  test('records and retrieves heal events', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    const record = HealingRecord.getInstance();

    record.record(sampleEvent);

    expect(record.getAll()).toHaveLength(1);
    expect(record.getAll()[0].selectorName).toBe('signIn');
  });

  test('getCount returns number of recorded events', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    const record = HealingRecord.getInstance();

    record.record(sampleEvent);
    record.record({ ...sampleEvent, selectorName: 'loginButton' });

    expect(record.getCount()).toBe(2);
  });

  test('getBySourceFile filters events by file path', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    const record = HealingRecord.getInstance();

    record.record(sampleEvent);
    record.record({ ...sampleEvent, selectorName: 'username', sourceFile: 'apps/demo-app/config/locators.ts' });

    const webAppEvents = record.getBySourceFile('apps/web-app/config/selectors.ts');
    expect(webAppEvents).toHaveLength(1);
    expect(webAppEvents[0].selectorName).toBe('signIn');
  });

  test('reset clears all events', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    const record = HealingRecord.getInstance();

    record.record(sampleEvent);
    record.reset();

    expect(record.getAll()).toHaveLength(0);
  });

  test('writeReport creates healing-report.json', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    const record = HealingRecord.getInstance();

    record.record(sampleEvent);

    const tmpDir = path.join(process.cwd(), 'test-tmp-report');
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      const reportPath = record.writeReport(tmpDir);
      expect(fs.existsSync(reportPath)).toBe(true);

      const report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
      expect(report.events).toHaveLength(1);
      expect(report.events[0].selectorName).toBe('signIn');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('flush writes events to worker temp file', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    const record = HealingRecord.getInstance();

    record.record(sampleEvent);

    const tmpDir = path.join(process.cwd(), 'test-tmp-healing');
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      record.flush(tmpDir);

      const files = fs.readdirSync(tmpDir).filter(f => f.startsWith('worker-'));
      expect(files.length).toBe(1);

      const data = JSON.parse(fs.readFileSync(path.join(tmpDir, files[0]), 'utf-8'));
      expect(data).toHaveLength(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('mergeWorkerFiles combines multiple worker files', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');

    const tmpDir = path.join(process.cwd(), 'test-tmp-merge');
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      fs.writeFileSync(
        path.join(tmpDir, 'worker-1001.json'),
        JSON.stringify([sampleEvent])
      );
      fs.writeFileSync(
        path.join(tmpDir, 'worker-1002.json'),
        JSON.stringify([{ ...sampleEvent, selectorName: 'loginButton' }])
      );

      const merged = HealingRecord.mergeWorkerFiles(tmpDir);
      expect(merged).toHaveLength(2);

      const remaining = fs.readdirSync(tmpDir).filter(f => f.startsWith('worker-'));
      expect(remaining).toHaveLength(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('mergeWorkerFiles returns empty array when no temp files exist', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');

    const tmpDir = path.join(process.cwd(), 'test-tmp-empty');
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      const merged = HealingRecord.mergeWorkerFiles(tmpDir);
      expect(merged).toHaveLength(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('mergeWorkerFiles deduplicates events with same timestamp and selectorName', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');

    const tmpDir = path.join(process.cwd(), 'test-tmp-dedup');
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
      fs.writeFileSync(
        path.join(tmpDir, 'worker-2001.json'),
        JSON.stringify([sampleEvent])
      );
      fs.writeFileSync(
        path.join(tmpDir, 'worker-2002.json'),
        JSON.stringify([sampleEvent])
      );

      const merged = HealingRecord.mergeWorkerFiles(tmpDir);
      expect(merged).toHaveLength(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('getCount is used to enforce max heal limit', () => {
    const { HealingRecord } = require('../../../shared/services/ai/HealingRecord');
    const record = HealingRecord.getInstance();

    for (let i = 0; i < 5; i++) {
      record.record({ ...sampleEvent, selectorName: `selector${i}` });
    }

    expect(record.getCount()).toBe(5);
    expect(record.getCount() >= 5).toBe(true);
  });
});
