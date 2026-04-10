import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const FIXTURES = path.join(__dirname, 'fixtures', 'visual');

test.describe('ScreenshotCapture', () => {
  test('applyMasks blacks out the specified rectangle', () => {
    const { ScreenshotCapture } = require('../../../shared/services/ai/ScreenshotCapture');
    const capture = new ScreenshotCapture();

    const original = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const masks = [{ x: 0, y: 0, width: 5, height: 5 }];

    const masked = capture.applyMasks(original, masks);
    expect(Buffer.isBuffer(masked)).toBe(true);

    const { PNG } = require('pngjs');
    const png = PNG.sync.read(masked);
    // pixel (0,0) should be black
    const idx = 0;
    expect(png.data[idx]).toBe(0);
    expect(png.data[idx + 1]).toBe(0);
    expect(png.data[idx + 2]).toBe(0);
    expect(png.data[idx + 3]).toBe(255);

    // pixel (6,6) should still be red (outside mask)
    const idx2 = (6 * 10 + 6) * 4;
    expect(png.data[idx2]).toBe(255);
    expect(png.data[idx2 + 1]).toBe(0);
    expect(png.data[idx2 + 2]).toBe(0);
  });

  test('applyMasks returns unchanged buffer when no masks', () => {
    const { ScreenshotCapture } = require('../../../shared/services/ai/ScreenshotCapture');
    const capture = new ScreenshotCapture();

    const original = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const result = capture.applyMasks(original, []);

    const { PNG } = require('pngjs');
    const png = PNG.sync.read(result);
    expect(png.data[0]).toBe(255);
    expect(png.data[1]).toBe(0);
    expect(png.data[2]).toBe(0);
  });

  test('applyMasks clips mask to image bounds', () => {
    const { ScreenshotCapture } = require('../../../shared/services/ai/ScreenshotCapture');
    const capture = new ScreenshotCapture();

    const original = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const masks = [{ x: 8, y: 8, width: 100, height: 100 }];

    const masked = capture.applyMasks(original, masks);
    expect(Buffer.isBuffer(masked)).toBe(true);

    const { PNG } = require('pngjs');
    const png = PNG.sync.read(masked);
    // pixel (9,9) should be black (clamped to bounds)
    const idx = (9 * 10 + 9) * 4;
    expect(png.data[idx]).toBe(0);
    expect(png.data[idx + 1]).toBe(0);
    expect(png.data[idx + 2]).toBe(0);
  });

  test('buildCaptureResult constructs correct CaptureResult', () => {
    const { ScreenshotCapture } = require('../../../shared/services/ai/ScreenshotCapture');
    const capture = new ScreenshotCapture();

    const buffer = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const result = capture.buildCaptureResult(buffer, 'login-page', 'web-app');

    expect(result.screenName).toBe('login-page');
    expect(result.app).toBe('web-app');
    expect(result.width).toBe(10);
    expect(result.height).toBe(10);
    expect(Buffer.isBuffer(result.buffer)).toBe(true);
  });

  test('applyMasks with multiple non-overlapping masks', () => {
    const { ScreenshotCapture } = require('../../../shared/services/ai/ScreenshotCapture');
    const capture = new ScreenshotCapture();

    const original = fs.readFileSync(path.join(FIXTURES, 'solid-red-10x10.png'));
    const masks = [
      { x: 0, y: 0, width: 3, height: 3 },
      { x: 7, y: 7, width: 3, height: 3 },
    ];

    const masked = capture.applyMasks(original, masks);
    const { PNG } = require('pngjs');
    const png = PNG.sync.read(masked);

    // (0,0) should be black
    expect(png.data[0]).toBe(0);
    // (9,9) should be black
    const idx = (9 * 10 + 9) * 4;
    expect(png.data[idx]).toBe(0);
    // (5,5) should still be red
    const mid = (5 * 10 + 5) * 4;
    expect(png.data[mid]).toBe(255);
  });
});
