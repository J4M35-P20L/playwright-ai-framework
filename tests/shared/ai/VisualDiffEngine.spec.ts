import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const FIXTURES = path.join(__dirname, 'fixtures', 'visual');

test.describe('VisualDiffEngine', () => {
  test('identical images return match=true with 0% diff', () => {
    const { VisualDiffEngine } = require('../../../shared/services/ai/VisualDiffEngine');
    const engine = new VisualDiffEngine();
    const img = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const result = engine.compare(img, img);
    expect(result.match).toBe(true);
    expect(result.diffPercent).toBe(0);
    expect(result.diffPixelCount).toBe(0);
    expect(result.totalPixels).toBe(100);
    expect(result.diffBuffer).toBeNull();
  });

  test('different images return match=false with non-zero diff', () => {
    const { VisualDiffEngine } = require('../../../shared/services/ai/VisualDiffEngine');
    const engine = new VisualDiffEngine();
    const baseline = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const actual = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10-1px-diff.png'));
    const result = engine.compare(actual, baseline, 0);
    expect(result.match).toBe(false);
    expect(result.diffPercent).toBeGreaterThan(0);
    expect(result.diffPixelCount).toBeGreaterThan(0);
    expect(Buffer.isBuffer(result.diffBuffer)).toBe(true);
  });

  test('respects custom threshold — small diff under threshold passes', () => {
    const { VisualDiffEngine } = require('../../../shared/services/ai/VisualDiffEngine');
    const engine = new VisualDiffEngine();
    const baseline = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const actual = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10-1px-diff.png'));
    const result = engine.compare(actual, baseline, 5);
    expect(result.match).toBe(true);
    expect(result.diffPercent).toBeGreaterThan(0);
    expect(result.diffBuffer).toBeNull();
  });

  test('uses default threshold of 0.1 when none provided', () => {
    const { VisualDiffEngine } = require('../../../shared/services/ai/VisualDiffEngine');
    const engine = new VisualDiffEngine();
    const baseline = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const actual = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10-1px-diff.png'));
    const result = engine.compare(actual, baseline);
    expect(result.threshold).toBe(0.1);
    expect(result.match).toBe(false);
  });

  test('normalizes dimension mismatch by padding smaller image', () => {
    const { VisualDiffEngine } = require('../../../shared/services/ai/VisualDiffEngine');
    const engine = new VisualDiffEngine();
    const small = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const large = fs.readFileSync(path.join(FIXTURES, 'solid-red-12x12.png'));
    const result = engine.compare(small, large, 100);
    expect(result.totalPixels).toBe(144);
    expect(result.diffPercent).toBeGreaterThanOrEqual(0);
  });

  test('compare with completely different images returns high diff', () => {
    const { VisualDiffEngine } = require('../../../shared/services/ai/VisualDiffEngine');
    const engine = new VisualDiffEngine();
    const red = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const blue = fs.readFileSync(path.join(FIXTURES, 'solid-blue-10x10.png'));
    const result = engine.compare(red, blue, 0);
    expect(result.match).toBe(false);
    expect(result.diffPercent).toBe(100);
    expect(result.diffPixelCount).toBe(100);
  });
});
