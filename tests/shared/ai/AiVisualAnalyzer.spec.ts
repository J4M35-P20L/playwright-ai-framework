import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const FIXTURES = path.join(__dirname, 'fixtures', 'visual');

function mockAiClient(mockClient: Record<string, unknown>): () => void {
  const factoryModule = require('../../../shared/services/ai/AiClientFactory');
  const original = factoryModule.getAiClient;
  factoryModule.getAiClient = () => mockClient;
  return () => { factoryModule.getAiClient = original; };
}

test.describe('AiVisualAnalyzer', () => {
  test('classifies diff as regression when AI returns regression verdict', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      completeWithImages: async () => JSON.stringify({
        verdict: 'regression',
        confidence: 0.92,
        reasoning: 'Layout shift detected in header — button moved 20px left.',
        categories: ['layout-shift'],
      }),
    });
    try {
      const { AiVisualAnalyzer } = require('../../../shared/services/ai/AiVisualAnalyzer');
      const analyzer = new AiVisualAnalyzer();
      const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const result = await analyzer.classify(img, img, img, {
        app: 'web-app' as const, screenName: 'login-page', diffPercent: 2.5,
      });
      expect(result.verdict).toBe('regression');
      expect(result.confidence).toBe(0.92);
      expect(result.reasoning).toContain('Layout shift');
      expect(result.categories).toContain('layout-shift');
    } finally { restore(); }
  });

  test('classifies diff as noise when AI returns noise verdict', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'anthropic.claude-sonnet-4-20250514-v1:0',
      completeWithImages: async () => JSON.stringify({
        verdict: 'noise',
        confidence: 0.88,
        reasoning: 'Anti-aliasing variation in font rendering.',
        categories: ['anti-aliasing', 'font-rendering'],
      }),
    });
    try {
      const { AiVisualAnalyzer } = require('../../../shared/services/ai/AiVisualAnalyzer');
      const analyzer = new AiVisualAnalyzer();
      const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const result = await analyzer.classify(img, img, img, {
        app: 'demo-app' as const, screenName: 'main-window', diffPercent: 0.3,
      });
      expect(result.verdict).toBe('noise');
      expect(result.categories).toContain('anti-aliasing');
    } finally { restore(); }
  });

  test('falls back to complete() when provider lacks completeWithImages', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'openai',
      getDefaultModel: () => 'gpt-4o',
      complete: async () => JSON.stringify({
        verdict: 'uncertain',
        confidence: 0.5,
        reasoning: 'Cannot determine from text-only analysis.',
        categories: ['unknown'],
      }),
    });
    try {
      const { AiVisualAnalyzer } = require('../../../shared/services/ai/AiVisualAnalyzer');
      const analyzer = new AiVisualAnalyzer();
      const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const result = await analyzer.classify(img, img, img, {
        app: 'web-app' as const, screenName: 'dashboard', diffPercent: 1.2,
      });
      expect(result.verdict).toBe('uncertain');
      expect(result.confidence).toBe(0.5);
    } finally { restore(); }
  });

  test('returns regression verdict when AI provider is unavailable', async () => {
    const restore = mockAiClient({
      isAvailable: () => false,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'model',
    });
    try {
      const { AiVisualAnalyzer } = require('../../../shared/services/ai/AiVisualAnalyzer');
      const analyzer = new AiVisualAnalyzer();
      const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const result = await analyzer.classify(img, img, img, {
        app: 'web-app' as const, screenName: 'login-page', diffPercent: 5.0,
      });
      expect(result.verdict).toBe('regression');
      expect(result.confidence).toBe(0);
      expect(result.reasoning).toContain('AI provider unavailable');
    } finally { restore(); }
  });

  test('handles malformed AI JSON response gracefully', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'model',
      completeWithImages: async () => 'not valid json at all',
    });
    try {
      const { AiVisualAnalyzer } = require('../../../shared/services/ai/AiVisualAnalyzer');
      const analyzer = new AiVisualAnalyzer();
      const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const result = await analyzer.classify(img, img, img, {
        app: 'web-app' as const, screenName: 'login-page', diffPercent: 3.0,
      });
      expect(result.verdict).toBe('uncertain');
      expect(result.confidence).toBe(0);
      expect(result.reasoning).toContain('parse');
    } finally { restore(); }
  });

  test('extracts JSON from markdown code block in AI response', async () => {
    const restore = mockAiClient({
      isAvailable: () => true,
      getProviderName: () => 'claude-bedrock',
      getDefaultModel: () => 'model',
      completeWithImages: async () => '```json\n{"verdict":"noise","confidence":0.9,"reasoning":"Font AA","categories":["anti-aliasing"]}\n```',
    });
    try {
      const { AiVisualAnalyzer } = require('../../../shared/services/ai/AiVisualAnalyzer');
      const analyzer = new AiVisualAnalyzer();
      const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
      const result = await analyzer.classify(img, img, img, {
        app: 'web-app' as const, screenName: 'login-page', diffPercent: 0.5,
      });
      expect(result.verdict).toBe('noise');
      expect(result.confidence).toBe(0.9);
    } finally { restore(); }
  });
});
