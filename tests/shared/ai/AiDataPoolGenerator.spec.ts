import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { registerEntitySchema } from '../../../shared/services/ai/AiDataPoolGenerator';

// Register test schemas for the demo apps used in these tests
registerEntitySchema('demo-app', {
  users: { username: 'string', password: 'string' },
  stores: { name: 'string', code: 'string' },
  products: { sku: 'string', size: 'string' },
  customers: { firstName: 'string', lastName: 'string', email: 'string (optional)', phone: 'string (optional)' },
});
registerEntitySchema('web-app', {
  users: { username: 'string', password: 'string' },
  companies: { name: 'string' },
  teams: { name: 'string', fullName: 'string' },
  projects: { name: 'string' },
});
registerEntitySchema('other-app', {
  users: { username: 'string', password: 'string' },
  customers: { firstName: 'string', lastName: 'string' },
  accounts: { accountNumber: 'string', status: 'string' },
  transactions: { type: 'string', amount: 'number' },
});

test.describe('AiDataPoolGenerator', () => {
  function makeTmpDir(): string {
    const id = crypto.randomBytes(8).toString('hex');
    const dir = path.join(process.cwd(), `test-tmp-generator-${id}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function createMockClient(responseJson: object) {
    return {
      isAvailable: () => true,
      getMode: () => 'direct',
      getDefaultModel: () => 'claude-sonnet-4-20250514',
      complete: async () => JSON.stringify(responseJson),
    };
  }

  const sampleAiResponse = [
    {
      firstName: 'María',
      lastName: "O'Brien",
      email: 'maria@example.com',
      phone: '555-111-2222',
      traits: ['special-characters'],
    },
    {
      firstName: 'Test',
      lastName: 'User',
      email: 'test@example.com',
      phone: '555-333-4444',
      traits: ['standard'],
    },
  ];

  // ─── Entity Discovery ─────────────────────────────────

  test('discoverEntities returns correct entities for demo-app', () => {
    const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
    const gen = new AiDataPoolGenerator(createMockClient([]));

    const entities = gen.discoverEntities('demo-app');
    expect(entities).toContain('users');
    expect(entities).toContain('stores');
    expect(entities).toContain('products');
    expect(entities).toContain('customers');
    expect(entities).not.toContain('messages');
  });

  test('discoverEntities returns correct entities for web-app', () => {
    const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
    const gen = new AiDataPoolGenerator(createMockClient([]));

    const entities = gen.discoverEntities('web-app');
    expect(entities).toContain('users');
    expect(entities).toContain('companies');
    expect(entities).toContain('teams');
    expect(entities).toContain('projects');
    expect(entities).not.toContain('messages');
  });

  test('discoverEntities returns correct entities for other-app', () => {
    const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
    const gen = new AiDataPoolGenerator(createMockClient([]));

    const entities = gen.discoverEntities('other-app');
    expect(entities).toContain('users');
    expect(entities).toContain('customers');
    expect(entities).toContain('accounts');
    expect(entities).toContain('transactions');
    expect(entities).not.toContain('messages');
  });

  // ─── Prompt Building ──────────────────────────────────

  test('buildPrompt includes entity name, count, and interface shape', () => {
    const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
    const gen = new AiDataPoolGenerator(createMockClient([]));

    const prompt = gen.buildPrompt('demo-app', 'customers', 5);
    expect(prompt).toContain('customers');
    expect(prompt).toContain('5');
    expect(prompt).toContain('firstName');
    expect(prompt).toContain('lastName');
    expect(prompt).toContain('traits');
  });

  test('buildPrompt requests traits array in output', () => {
    const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
    const gen = new AiDataPoolGenerator(createMockClient([]));

    const prompt = gen.buildPrompt('demo-app', 'customers', 5);
    expect(prompt).toContain('traits');
    expect(prompt).toContain('edge case');
  });

  // ─── Generation ───────────────────────────────────────

  test('generate writes fixture files to output directory', async () => {
    const tmpDir = makeTmpDir();
    try {
      const mockClient = createMockClient(sampleAiResponse);
      const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
      const gen = new AiDataPoolGenerator(mockClient);

      const results = await gen.generate({
        app: 'demo-app' as any,
        entities: ['customers'],
        count: 2,
        outputDir: tmpDir,
      });

      expect(results).toHaveLength(1);
      expect(results[0].entity).toBe('customers');
      expect(results[0].count).toBe(2);

      // Verify file was written
      const filePath = path.join(tmpDir, 'customers.json');
      expect(fs.existsSync(filePath)).toBe(true);

      const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      expect(content.meta.app).toBe('demo-app');
      expect(content.meta.entity).toBe('customers');
      expect(content.items).toHaveLength(2);
      expect(content.items[0].firstName).toBe('María');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('generate discovers all entities when none specified', async () => {
    const tmpDir = makeTmpDir();
    try {
      const mockClient = createMockClient(sampleAiResponse);
      const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
      const gen = new AiDataPoolGenerator(mockClient);

      const results = await gen.generate({
        app: 'demo-app' as any,
        count: 2,
        outputDir: tmpDir,
      });

      // DemoApp has 4 entities: users, stores, products, customers
      expect(results).toHaveLength(4);
      expect(results.map((r: { entity: string }) => r.entity).sort()).toEqual(['customers', 'products', 'stores', 'users']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('generate uses default count of 20 when not specified', async () => {
    const tmpDir = makeTmpDir();
    try {
      // Mock returns 2 items regardless, but check that the prompt asked for 20
      let capturedPrompt = '';
      const mockClient = {
        ...createMockClient(sampleAiResponse),
        complete: async (_sys: string, user: string) => {
          capturedPrompt = user;
          return JSON.stringify(sampleAiResponse);
        },
      };
      const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
      const gen = new AiDataPoolGenerator(mockClient);

      await gen.generate({
        app: 'demo-app' as any,
        entities: ['customers'],
        outputDir: tmpDir,
      });

      expect(capturedPrompt).toContain('20');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('generate respects TEST_DATA_POOL_COUNT env var', async () => {
    const tmpDir = makeTmpDir();
    const original = process.env.TEST_DATA_POOL_COUNT;
    try {
      process.env.TEST_DATA_POOL_COUNT = '15';
      let capturedPrompt = '';
      const mockClient = {
        ...createMockClient(sampleAiResponse),
        complete: async (_sys: string, user: string) => {
          capturedPrompt = user;
          return JSON.stringify(sampleAiResponse);
        },
      };
      const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
      const gen = new AiDataPoolGenerator(mockClient);

      await gen.generate({
        app: 'demo-app' as any,
        entities: ['customers'],
        outputDir: tmpDir,
      });

      expect(capturedPrompt).toContain('15');
    } finally {
      process.env.TEST_DATA_POOL_COUNT = original;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  // ─── Error Handling ───────────────────────────────────

  test('generate throws when AI is unavailable', async () => {
    const mockClient = {
      isAvailable: () => false,
      getMode: () => 'none',
      getDefaultModel: () => '',
      complete: async () => '',
    };
    const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
    const gen = new AiDataPoolGenerator(mockClient);

    await expect(gen.generate({ app: 'demo-app' as any })).rejects.toThrow('AI provider not configured');
  });

  test('generate handles malformed AI response gracefully', async () => {
    const tmpDir = makeTmpDir();
    try {
      const mockClient = {
        ...createMockClient([]),
        complete: async () => 'this is not valid json [[[',
      };
      const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
      const gen = new AiDataPoolGenerator(mockClient);

      await expect(
        gen.generate({ app: 'demo-app' as any, entities: ['customers'], outputDir: tmpDir })
      ).rejects.toThrow();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('generate creates output directory if it does not exist', async () => {
    const tmpDir = path.join(process.cwd(), `test-tmp-gen-nested-${crypto.randomBytes(4).toString('hex')}`);
    const nestedDir = path.join(tmpDir, 'nested', 'fixtures');
    try {
      const mockClient = createMockClient(sampleAiResponse);
      const { AiDataPoolGenerator } = require('../../../shared/services/ai/AiDataPoolGenerator');
      const gen = new AiDataPoolGenerator(mockClient);

      await gen.generate({
        app: 'demo-app' as any,
        entities: ['customers'],
        count: 2,
        outputDir: nestedDir,
      });

      expect(fs.existsSync(path.join(nestedDir, 'customers.json'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
