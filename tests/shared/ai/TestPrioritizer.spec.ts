import { test, expect } from '@playwright/test';

test.describe('TestPrioritizer', () => {
  test.describe('classifyFile', () => {
    test('classifies page object files', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('apps/web-app/pages/LoginPage.ts');
      expect(result.classification).toBe('page');
      expect(result.app).toBe('web-app');
    });

    test('classifies step definition files', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('apps/demo-app/steps/login.steps.ts');
      expect(result.classification).toBe('step');
      expect(result.app).toBe('demo-app');
    });

    test('classifies feature files', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('apps/other-app/features/customer-search.feature');
      expect(result.classification).toBe('feature');
      expect(result.app).toBe('other-app');
    });

    test('classifies app config files', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('apps/web-app/config/environment.ts');
      expect(result.classification).toBe('config');
      expect(result.app).toBe('web-app');
    });

    test('classifies support/hooks files', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('apps/demo-app/support/hooks.ts');
      expect(result.classification).toBe('support');
      expect(result.app).toBe('demo-app');
    });

    test('classifies shared core as infrastructure', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('shared/core/drivers/desktop/DesktopDriverAdapter.ts');
      expect(result.classification).toBe('core');
      expect(result.app).toBeNull();
      expect(result.impactsAllApps).toBe(true);
    });

    test('classifies shared services', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('shared/services/database/DatabaseService.ts');
      expect(result.classification).toBe('services');
      expect(result.impactsAllApps).toBe(true);
    });

    test('classifies shared utils as infrastructure', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('shared/utils/wait.ts');
      expect(result.classification).toBe('utils');
      expect(result.impactsAllApps).toBe(true);
    });

    test('classifies shared constants as infrastructure', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('shared/constants/timeouts.ts');
      expect(result.classification).toBe('constants');
      expect(result.impactsAllApps).toBe(true);
    });

    test('classifies package.json as dependencies', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('package.json');
      expect(result.classification).toBe('dependencies');
      expect(result.impactsAllApps).toBe(true);
    });

    test('classifies flow files as step', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('apps/web-app/flows/AuthFlow.ts');
      expect(result.classification).toBe('step');
      expect(result.app).toBe('web-app');
    });

    test('classifies unknown files', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const result = prioritizer.classifyFile('docs/README.md');
      expect(result.classification).toBe('unknown');
    });
  });

  test.describe('buildImpactSummary', () => {
    test('groups classified files by app and classification', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const files = [
        'apps/web-app/pages/LoginPage.ts',
        'apps/web-app/steps/login.steps.ts',
        'apps/demo-app/pages/ActionPage.ts',
        'shared/core/drivers/desktop/DesktopDriverAdapter.ts',
      ];

      const summary = prioritizer.buildImpactSummary(files);

      expect(summary.affectedApps).toContain('web-app');
      expect(summary.affectedApps).toContain('demo-app');
      expect(summary.impactsAllApps).toBe(true);
      expect(summary.classifications.length).toBe(4);
    });

    test('handles empty file list', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const summary = prioritizer.buildImpactSummary([]);

      expect(summary.affectedApps).toEqual([]);
      expect(summary.impactsAllApps).toBe(false);
      expect(summary.classifications.length).toBe(0);
    });
  });

  test.describe('getChangedFiles', () => {
    test('returns empty array when git diff fails', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const files = prioritizer.getChangedFiles('non-existent-branch-xyz-999');
      expect(files).toEqual([]);
    });
  });

  test.describe('buildHeuristicResult', () => {
    test('returns smoke tests when shared code changed', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const summary = prioritizer.buildImpactSummary([
        'shared/core/drivers/desktop/DesktopDriverAdapter.ts',
      ]);
      const result = prioritizer.buildHeuristicResult(summary, 'develop');

      expect(result.usedAi).toBe(false);
      expect(result.provider).toBe('heuristic (no AI)');
      expect(result.prioritizedTests.some((t: { tags: string[] }) => t.tags.includes('@smoke'))).toBe(true);
    });

    test('returns app-specific tests when app files changed', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const summary = prioritizer.buildImpactSummary([
        'apps/web-app/config/environment.ts',
      ]);
      const result = prioritizer.buildHeuristicResult(summary, 'develop');

      expect(result.prioritizedTests.some((t: { tags: string[] }) => t.tags.includes('@web-app'))).toBe(true);
      expect(result.prioritizedTests[0].priority).toBe('critical');
    });

    test('returns empty tests and skipReason for unknown-only files', () => {
      const { TestPrioritizer } = require('../../../shared/services/ai/TestPrioritizer');
      const prioritizer = new TestPrioritizer();

      const summary = prioritizer.buildImpactSummary([
        'docs/README.md',
      ]);
      const result = prioritizer.buildHeuristicResult(summary, 'develop');

      expect(result.prioritizedTests.length).toBe(0);
      expect(result.skipReason).toBe('No test-related files changed.');
    });
  });
});
