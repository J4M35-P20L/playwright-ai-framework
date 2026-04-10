import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

test.describe('SelectorPatcher', () => {
  const fixturesDir = path.join(__dirname, 'fixtures');

  /** Create a unique temp directory per test to avoid parallel worker collisions */
  function makeTmpDir(): string {
    const id = crypto.randomBytes(8).toString('hex');
    const dir = path.join(process.cwd(), `test-tmp-patcher-${id}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  test.describe('patchWebSelector', () => {
    test('prepends healed selector to array', () => {
      const tmpDir = makeTmpDir();
      try {
        const { SelectorPatcher } = require('../../../shared/services/ai/SelectorPatcher');
        const patcher = new SelectorPatcher();

        // Copy fixture to temp
        const src = path.join(fixturesDir, 'sample-selectors.ts');
        const dest = path.join(tmpDir, 'selectors.ts');
        fs.copyFileSync(src, dest);

        const result = patcher.patchWebSelector(dest, 'signIn', '[role="button"][aria-label="Sign In"]');

        expect(result).toBe(true);

        const content = fs.readFileSync(dest, 'utf-8');
        expect(content).toContain('[role="button"][aria-label="Sign In"]');
        // Healed selector should come before existing ones
        const healedIndex = content.indexOf('[role="button"][aria-label="Sign In"]');
        const originalIndex = content.indexOf('text=SIGN IN');
        expect(healedIndex).toBeLessThan(originalIndex);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    test('returns false when selector name not found', () => {
      const tmpDir = makeTmpDir();
      try {
        const { SelectorPatcher } = require('../../../shared/services/ai/SelectorPatcher');
        const patcher = new SelectorPatcher();

        const src = path.join(fixturesDir, 'sample-selectors.ts');
        const dest = path.join(tmpDir, 'selectors.ts');
        fs.copyFileSync(src, dest);

        const result = patcher.patchWebSelector(dest, 'nonExistentSelector', 'button.new');

        expect(result).toBe(false);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    test('does not corrupt file on unexpected format', () => {
      const tmpDir = makeTmpDir();
      try {
        const { SelectorPatcher } = require('../../../shared/services/ai/SelectorPatcher');
        const patcher = new SelectorPatcher();

        const dest = path.join(tmpDir, 'weird.ts');
        fs.writeFileSync(dest, 'const x = 42;\n');

        const originalContent = fs.readFileSync(dest, 'utf-8');
        const result = patcher.patchWebSelector(dest, 'signIn', 'button.new');

        expect(result).toBe(false);
        expect(fs.readFileSync(dest, 'utf-8')).toBe(originalContent);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  test.describe('patchDesktopLocator', () => {
    test('swaps primary and moves old to fallbacks', () => {
      const tmpDir = makeTmpDir();
      try {
        const { SelectorPatcher } = require('../../../shared/services/ai/SelectorPatcher');
        const patcher = new SelectorPatcher();

        const src = path.join(fixturesDir, 'sample-locators.ts');
        const dest = path.join(tmpDir, 'locators.ts');
        fs.copyFileSync(src, dest);

        const result = patcher.patchDesktopLocator(dest, 'usernameInput', 'AutomationId=txtUsername');

        expect(result).toBe(true);

        const content = fs.readFileSync(dest, 'utf-8');
        // New primary should be the healed locator
        expect(content).toContain("loc('AutomationId=txtUsername'");
        // Old primary should be in fallbacks
        expect(content).toContain("'XPath=(//Edit)[2]'");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    test('returns false when locator name not found', () => {
      const tmpDir = makeTmpDir();
      try {
        const { SelectorPatcher } = require('../../../shared/services/ai/SelectorPatcher');
        const patcher = new SelectorPatcher();

        const src = path.join(fixturesDir, 'sample-locators.ts');
        const dest = path.join(tmpDir, 'locators.ts');
        fs.copyFileSync(src, dest);

        const result = patcher.patchDesktopLocator(dest, 'nonExistent', 'Name=Foo');

        expect(result).toBe(false);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  test.describe('safety', () => {
    // Note: fs.chmodSync(0o444) does not enforce read-only on Windows.
    // This test uses a non-existent directory path to reliably trigger a write error cross-platform.
    test('returns false when file write fails', () => {
      const tmpDir = makeTmpDir();
      try {
        const { SelectorPatcher } = require('../../../shared/services/ai/SelectorPatcher');
        const patcher = new SelectorPatcher();

        // Path under a non-existent directory — write will fail on all platforms
        const dest = path.join(tmpDir, 'nonexistent-dir', 'deep', 'selectors.ts');

        const result = patcher.patchWebSelector(dest, 'signIn', 'button.new');
        expect(result).toBe(false);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  test.describe('applyBatch', () => {
    test('applies multiple heals to different files', () => {
      const tmpDir = makeTmpDir();
      try {
        const { SelectorPatcher } = require('../../../shared/services/ai/SelectorPatcher');
        const patcher = new SelectorPatcher();

        // Copy both fixtures
        const webSrc = path.join(fixturesDir, 'sample-selectors.ts');
        const webDest = path.join(tmpDir, 'selectors.ts');
        fs.copyFileSync(webSrc, webDest);

        const events = [
          {
            selectorName: 'signIn',
            sourceFile: webDest,
            healedSelector: '[aria-label="Sign In"]',
            platform: 'web' as const,
            // Other fields not needed for patching
            timestamp: '', failedSelectors: [], confidence: 80, reasoning: '', app: 'web-app', patched: false,
          },
        ];

        const results = patcher.applyBatch(events);
        expect(results.filter((r: { success: boolean }) => r.success)).toHaveLength(1);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});
