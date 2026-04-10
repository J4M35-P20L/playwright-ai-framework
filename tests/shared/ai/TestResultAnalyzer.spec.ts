import { test, expect } from '@playwright/test';

// Sample Cucumber JSON structure (minimal, matching actual output format)
const SAMPLE_CUCUMBER_JSON = [
  {
    id: 'demo-login',
    name: 'DemoApp Login',
    uri: 'apps/demo-app/features/demo-login.feature',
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
              error_message: 'TimeoutError: element not found\n    at CheckoutPage.ts:45\n    at async Step.ts:12',
            },
          },
        ],
      },
      {
        id: 'scenario-3',
        name: 'Login timeout on slow network',
        tags: [{ name: '@demo-app' }, { name: '@flaky' }],
        type: 'scenario',
        steps: [
          { name: 'the DemoApp application is launched', result: { status: 'passed', duration: 5000000000 } },
          {
            name: 'I enter valid credentials',
            result: {
              status: 'failed',
              duration: 15000000000,
              error_message: 'TimeoutError: connection timed out\n    at LoginPage.ts:30\n    at async Step.ts:8',
            },
          },
        ],
      },
      {
        id: 'scenario-4',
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

test.describe('TestResultAnalyzer', () => {
  test.describe('parseReport', () => {
    test('extracts scenario counts from Cucumber JSON', () => {
      const { TestResultAnalyzer } = require('../../../shared/services/ai/TestResultAnalyzer');
      const analyzer = new TestResultAnalyzer();

      const result = analyzer.parseReport(SAMPLE_CUCUMBER_JSON);

      expect(result.total).toBe(4);
      expect(result.passed).toBe(1);
      expect(result.failed).toBe(2);
      expect(result.skipped).toBe(1);
    });

    test('extracts failed scenario details', () => {
      const { TestResultAnalyzer } = require('../../../shared/services/ai/TestResultAnalyzer');
      const analyzer = new TestResultAnalyzer();

      const result = analyzer.parseReport(SAMPLE_CUCUMBER_JSON);

      expect(result.failures.length).toBe(2);
      expect(result.failures[0].scenarioName).toBe('Login with invalid password');
      expect(result.failures[0].failedStep).toBe('I should see an error message');
      expect(result.failures[0].errorMessage).toContain('TimeoutError');
      expect(result.failures[0].tags).toContain('@demo-app');
    });
  });

  test.describe('groupFailures', () => {
    test('groups failures by error type', () => {
      const { TestResultAnalyzer } = require('../../../shared/services/ai/TestResultAnalyzer');
      const analyzer = new TestResultAnalyzer();

      const report = analyzer.parseReport(SAMPLE_CUCUMBER_JSON);
      const groups = analyzer.groupFailures(report.failures);

      // Both are TimeoutError, should be in same group
      expect(groups.length).toBe(1);
      expect(groups[0].pattern).toContain('TimeoutError');
      expect(groups[0].scenarios.length).toBe(2);
    });

    test('creates separate groups for different error types', () => {
      const { TestResultAnalyzer } = require('../../../shared/services/ai/TestResultAnalyzer');
      const analyzer = new TestResultAnalyzer();

      const failures = [
        { scenarioName: 'A', failedStep: 'step1', errorMessage: 'TimeoutError: foo', tags: [], featureFile: 'a.feature', stackTrace: '' },
        { scenarioName: 'B', failedStep: 'step2', errorMessage: 'AssertionError: bar', tags: [], featureFile: 'b.feature', stackTrace: '' },
      ];

      const groups = analyzer.groupFailures(failures);
      expect(groups.length).toBe(2);
    });

    test('handles empty failure list', () => {
      const { TestResultAnalyzer } = require('../../../shared/services/ai/TestResultAnalyzer');
      const analyzer = new TestResultAnalyzer();

      const groups = analyzer.groupFailures([]);
      expect(groups.length).toBe(0);
    });
  });

  test.describe('truncateStackTrace', () => {
    test('truncates stack trace to 20 lines', () => {
      const { TestResultAnalyzer } = require('../../../shared/services/ai/TestResultAnalyzer');
      const analyzer = new TestResultAnalyzer();

      const longTrace = Array.from({ length: 30 }, (_, i) => `    at line${i}`).join('\n');
      const truncated = analyzer.truncateStackTrace(longTrace);

      expect(truncated.split('\n').length).toBeLessThanOrEqual(21); // 20 lines + truncation message
    });

    test('does not truncate short stack traces', () => {
      const { TestResultAnalyzer } = require('../../../shared/services/ai/TestResultAnalyzer');
      const analyzer = new TestResultAnalyzer();

      const shortTrace = 'Error: foo\n    at bar.ts:1\n    at baz.ts:2';
      const result = analyzer.truncateStackTrace(shortTrace);

      expect(result).toBe(shortTrace);
    });
  });
});
