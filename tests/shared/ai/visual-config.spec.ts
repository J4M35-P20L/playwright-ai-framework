import { test, expect } from '@playwright/test';

test.describe('visual-config', () => {
  test('getScreenConfig returns per-screen config when defined', () => {
    const { getScreenConfig } = require('../../../shared/services/ai/visual-config');

    const config = {
      defaultThreshold: 0.1,
      screens: {
        'login-page': {
          threshold: 0.05,
          masks: [{ x: 10, y: 450, width: 200, height: 20 }],
        },
      },
    };

    const result = getScreenConfig(config, 'login-page');
    expect(result.threshold).toBe(0.05);
    expect(result.masks).toHaveLength(1);
    expect(result.masks[0].x).toBe(10);
  });

  test('getScreenConfig returns default threshold for unknown screen', () => {
    const { getScreenConfig } = require('../../../shared/services/ai/visual-config');

    const config = {
      defaultThreshold: 0.1,
      screens: {},
    };

    const result = getScreenConfig(config, 'unknown-screen');
    expect(result.threshold).toBe(0.1);
    expect(result.masks).toEqual([]);
  });

  test('loadVisualConfig returns empty config when file does not exist', () => {
    const { loadVisualConfig } = require('../../../shared/services/ai/visual-config');

    const result = loadVisualConfig('/nonexistent/path');
    expect(result.defaultThreshold).toBe(0.1);
    expect(result.screens).toEqual({});
  });

  test('DEFAULT_VISUAL_CONFIG has correct defaults', () => {
    const { DEFAULT_VISUAL_CONFIG } = require('../../../shared/services/ai/visual-config');

    expect(DEFAULT_VISUAL_CONFIG.defaultThreshold).toBe(0.1);
    expect(DEFAULT_VISUAL_CONFIG.screens).toEqual({});
  });
});
