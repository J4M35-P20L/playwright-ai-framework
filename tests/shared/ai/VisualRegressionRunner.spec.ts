import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const FIXTURES = path.join(__dirname, 'fixtures', 'visual');

function makeTempBaseDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'visual-test-'));
}

function setupBaselines(baseDir: string, app: string, screens: Record<string, Buffer>): void {
  const appDir = path.join(baseDir, app);
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(
    path.join(appDir, 'visual.config.json'),
    JSON.stringify({ defaultThreshold: 0.1, screens: {} })
  );
  for (const [name, buf] of Object.entries(screens)) {
    fs.writeFileSync(path.join(appDir, `${name}.png`), buf);
  }
}

function mockAiClient(mockClient: Record<string, unknown>): () => void {
  const factoryModule = require('../../../shared/services/ai/AiClientFactory');
  const original = factoryModule.getAiClient;
  factoryModule.getAiClient = () => mockClient;
  return () => { factoryModule.getAiClient = original; };
}

test.describe('VisualRegressionRunner', () => {
  test('compare returns passed=true when screenshot matches baseline', async () => {
    const { VisualRegressionRunner } = require('../../../shared/services/ai/VisualRegressionRunner');
    const baseDir = makeTempBaseDir();
    const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    setupBaselines(baseDir, 'web-app', { 'login-page': img });

    const runner = new VisualRegressionRunner({ baselineDir: baseDir });
    const mockPage = { screenshot: async () => img };
    const result = await runner.compareWeb(mockPage, 'login-page', 'web-app');

    expect(result.passed).toBe(true);
    expect(result.diffPercent).toBe(0);
    expect(result.aiAnalysis).toBeUndefined();

    fs.rmSync(baseDir, { recursive: true, force: true });
  });

  test('compare returns passed=false when screenshot differs and AI says regression', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'model',
      completeWithImages: async () => JSON.stringify({
        verdict: 'regression',
        confidence: 0.95,
        reasoning: 'Color changed from red to blue.',
        categories: ['color-change'],
      }),
    });

    try {
      const { VisualRegressionRunner } = require('../../../shared/services/ai/VisualRegressionRunner');
      const baseDir = makeTempBaseDir();
      const baseline = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const actual = fs.readFileSync(path.join(FIXTURES, 'solid-blue-10x10.png'));
      setupBaselines(baseDir, 'web-app', { 'login-page': baseline });

      const runner = new VisualRegressionRunner({ baselineDir: baseDir });
      const mockPage = { screenshot: async () => actual };
      const result = await runner.compareWeb(mockPage, 'login-page', 'web-app');

      expect(result.passed).toBe(false);
      expect(result.diffPercent).toBe(100);
      expect(result.aiAnalysis).toBeDefined();
      expect(result.aiAnalysis!.verdict).toBe('regression');

      fs.rmSync(baseDir, { recursive: true, force: true });
    } finally { restore(); }
  });

  test('compare returns passed=true when AI classifies diff as noise', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'model',
      completeWithImages: async () => JSON.stringify({
        verdict: 'noise',
        confidence: 0.88,
        reasoning: 'Anti-aliasing variation.',
        categories: ['anti-aliasing'],
      }),
    });

    try {
      const { VisualRegressionRunner } = require('../../../shared/services/ai/VisualRegressionRunner');
      const baseDir = makeTempBaseDir();
      const baseline = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const actual = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10-1px-diff.png'));
      setupBaselines(baseDir, 'web-app', { 'dashboard': baseline });

      const runner = new VisualRegressionRunner({ baselineDir: baseDir });
      const mockPage = { screenshot: async () => actual };
      const result = await runner.compareWeb(mockPage, 'dashboard', 'web-app');

      expect(result.passed).toBe(true);
      expect(result.aiAnalysis).toBeDefined();
      expect(result.aiAnalysis!.verdict).toBe('noise');

      fs.rmSync(baseDir, { recursive: true, force: true });
    } finally { restore(); }
  });

  test('compare throws when baseline does not exist', async () => {
    const { VisualRegressionRunner } = require('../../../shared/services/ai/VisualRegressionRunner');
    const baseDir = makeTempBaseDir();
    fs.mkdirSync(path.join(baseDir, 'web-app'), { recursive: true });

    const runner = new VisualRegressionRunner({ baselineDir: baseDir });
    const mockPage = { screenshot: async () => fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png')) };

    await expect(runner.compareWeb(mockPage, 'missing-screen', 'web-app'))
      .rejects.toThrow(/baseline/i);

    fs.rmSync(baseDir, { recursive: true, force: true });
  });

  test('updateBaseline saves screenshot to baseline directory', async () => {
    const { VisualRegressionRunner } = require('../../../shared/services/ai/VisualRegressionRunner');
    const baseDir = makeTempBaseDir();
    fs.mkdirSync(path.join(baseDir, 'web-app'), { recursive: true });

    const runner = new VisualRegressionRunner({ baselineDir: baseDir });
    const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const mockPage = { screenshot: async () => img };

    await runner.updateBaselineWeb(mockPage, 'new-screen', 'web-app');

    const saved = fs.readFileSync(path.join(baseDir, 'web-app', 'new-screen.png'));
    expect(Buffer.isBuffer(saved)).toBe(true);

    fs.rmSync(baseDir, { recursive: true, force: true });
  });

  test('getStatus lists screens with baseline status', async () => {
    const { VisualRegressionRunner } = require('../../../shared/services/ai/VisualRegressionRunner');
    const baseDir = makeTempBaseDir();
    const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    setupBaselines(baseDir, 'web-app', { 'login-page': img, 'dashboard': img });

    const runner = new VisualRegressionRunner({ baselineDir: baseDir });
    const status = runner.getStatus('web-app');

    expect(status).toContainEqual({ screen: 'login-page', hasBaseline: true });
    expect(status).toContainEqual({ screen: 'dashboard', hasBaseline: true });

    fs.rmSync(baseDir, { recursive: true, force: true });
  });
});
