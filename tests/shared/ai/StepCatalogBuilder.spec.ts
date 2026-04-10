// tests/shared/ai/StepCatalogBuilder.spec.ts
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

// ─── Fixture: step file content ────────────────────────

const FIXTURE_STEP_FILE = `
import { Given, When, Then } from '@cucumber/cucumber';

/** Navigate to the login page */
Given('I am on the login page', async function () {
  await this.page.goto('/login');
});

When('I enter {string} in the {string} field', async function (value: string, field: string) {
  await this.fill(field, value);
});

Then('I should see the dashboard', async function () {
  await this.page.waitForSelector('.dashboard');
});

Then('the page title should be {string}', async function (title: string) {
  expect(await this.page.title()).toBe(title);
});
`;

const FIXTURE_STEP_FILE_WITH_INT = `
import { Given, When, Then } from '@cucumber/cucumber';

When('I wait {int} seconds', async function (seconds: number) {
  await new Promise(r => setTimeout(r, seconds * 1000));
});

When('I click the {string} button {int} times', async function (name: string, count: number) {
  for (let i = 0; i < count; i++) await this.click(name);
});
`;

test.describe('StepCatalogBuilder', () => {
  let tmpDir: string;

  test.beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-test-'));
  });

  test.afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('extracts Given/When/Then patterns from a step file', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    // Write fixture file
    const stepsDir = path.join(tmpDir, 'apps', 'web-app', 'steps');
    fs.mkdirSync(stepsDir, { recursive: true });
    fs.writeFileSync(path.join(stepsDir, 'login.steps.ts'), FIXTURE_STEP_FILE);

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const catalog = builder.buildForApp('web-app');

    expect(catalog.app).toBe('web-app');
    expect(catalog.steps).toHaveLength(4);

    const given = catalog.steps.find((s: any) => s.pattern === 'I am on the login page');
    expect(given).toBeDefined();
    expect(given.keyword).toBe('Given');
    expect(given.parameters).toHaveLength(0);
    expect(given.description).toBe('Navigate to the login page');

    const when = catalog.steps.find((s: any) => s.pattern === 'I enter {string} in the {string} field');
    expect(when).toBeDefined();
    expect(when.keyword).toBe('When');
    expect(when.parameters).toHaveLength(2);
    expect(when.parameters[0].type).toBe('string');
    expect(when.parameters[1].type).toBe('string');
  });

  test('extracts {int} parameter types', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    const stepsDir = path.join(tmpDir, 'apps', 'demo-app', 'steps');
    fs.mkdirSync(stepsDir, { recursive: true });
    fs.writeFileSync(path.join(stepsDir, 'wait.steps.ts'), FIXTURE_STEP_FILE_WITH_INT);

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const catalog = builder.buildForApp('demo-app');

    expect(catalog.steps).toHaveLength(2);

    const waitStep = catalog.steps.find((s: any) => s.pattern === 'I wait {int} seconds');
    expect(waitStep).toBeDefined();
    expect(waitStep.parameters).toHaveLength(1);
    expect(waitStep.parameters[0].type).toBe('int');

    const clickStep = catalog.steps.find((s: any) => s.pattern === 'I click the {string} button {int} times');
    expect(clickStep).toBeDefined();
    expect(clickStep.parameters).toHaveLength(2);
    expect(clickStep.parameters[0].type).toBe('string');
    expect(clickStep.parameters[1].type).toBe('int');
  });

  test('includes source file and line number in catalog entries', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    const stepsDir = path.join(tmpDir, 'apps', 'web-app', 'steps');
    fs.mkdirSync(stepsDir, { recursive: true });
    fs.writeFileSync(path.join(stepsDir, 'login.steps.ts'), FIXTURE_STEP_FILE);

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const catalog = builder.buildForApp('web-app');

    for (const step of catalog.steps) {
      expect(step.source).toMatch(/apps\/web-app\/steps\/login\.steps\.ts:\d+/);
    }
  });

  test('returns empty steps array when no step files exist', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    const stepsDir = path.join(tmpDir, 'apps', 'other-app', 'steps');
    fs.mkdirSync(stepsDir, { recursive: true });

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const catalog = builder.buildForApp('other-app');

    expect(catalog.app).toBe('other-app');
    expect(catalog.steps).toHaveLength(0);
  });

  test('handles malformed step definitions gracefully (no crash)', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    const stepsDir = path.join(tmpDir, 'apps', 'web-app', 'steps');
    fs.mkdirSync(stepsDir, { recursive: true });
    fs.writeFileSync(path.join(stepsDir, 'bad.steps.ts'), `
      import { Given } from '@cucumber/cucumber';
      // Missing closing paren
      Given('I am broken', async function () {
      // No When/Then at all
      const x = 42;
    `);

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const catalog = builder.buildForApp('web-app');

    // Should extract the one valid step without crashing
    expect(catalog.steps.length).toBeGreaterThanOrEqual(1);
  });

  test('writeCatalog creates JSON file and readCatalog reads it back', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    const stepsDir = path.join(tmpDir, 'apps', 'web-app', 'steps');
    fs.mkdirSync(stepsDir, { recursive: true });
    fs.writeFileSync(path.join(stepsDir, 'login.steps.ts'), FIXTURE_STEP_FILE);

    const catalogDir = path.join(tmpDir, '.step-catalog');
    const builder = new StepCatalogBuilder({ catalogDir, rootDir: tmpDir });

    const catalog = builder.buildForApp('web-app');
    builder.writeCatalog(catalog);

    expect(fs.existsSync(path.join(catalogDir, 'web-app.json'))).toBe(true);

    const read = builder.readCatalog('web-app');
    expect(read).not.toBeNull();
    expect(read!.app).toBe('web-app');
    expect(read!.steps).toHaveLength(4);
    expect(read!.catalogVersion).toBe(catalog.catalogVersion);
  });

  test('readCatalog returns null for missing catalog', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const result = builder.readCatalog('other-app');
    expect(result).toBeNull();
  });

  test('computeVersion changes when steps change', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    const stepsDir = path.join(tmpDir, 'apps', 'web-app', 'steps');
    fs.mkdirSync(stepsDir, { recursive: true });
    fs.writeFileSync(path.join(stepsDir, 'login.steps.ts'), FIXTURE_STEP_FILE);

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const catalog1 = builder.buildForApp('web-app');

    fs.writeFileSync(path.join(stepsDir, 'extra.steps.ts'), `
      import { When } from '@cucumber/cucumber';
      When('I click the logout button', async function () {});
    `);

    const catalog2 = builder.buildForApp('web-app');

    expect(catalog1.catalogVersion).not.toBe(catalog2.catalogVersion);
  });

  test('buildAll returns catalogs for all three apps', () => {
    const { StepCatalogBuilder } = require('../../../shared/services/ai/StepCatalogBuilder');

    for (const app of ['web-app', 'demo-app', 'other-app']) {
      fs.mkdirSync(path.join(tmpDir, 'apps', app, 'steps'), { recursive: true });
    }
    fs.writeFileSync(
      path.join(tmpDir, 'apps', 'web-app', 'steps', 'login.steps.ts'),
      FIXTURE_STEP_FILE
    );

    const builder = new StepCatalogBuilder({ catalogDir: tmpDir, rootDir: tmpDir });
    const all = builder.buildAll();

    expect(all.size).toBe(3);
    expect(all.get('web-app')!.steps.length).toBeGreaterThan(0);
    expect(all.get('demo-app')!.steps).toHaveLength(0);
    expect(all.get('other-app')!.steps).toHaveLength(0);
  });
});
