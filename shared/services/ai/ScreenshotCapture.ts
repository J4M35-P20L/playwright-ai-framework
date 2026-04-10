/**
 * Screenshot Capture
 *
 * Unified screenshot capture for web (Playwright Page) and desktop
 * (DesktopDriverAdapter). Applies mask regions (black-fill rectangles)
 * before returning the buffer.
 *
 * @module shared/services/ai/ScreenshotCapture
 */

import { PNG } from 'pngjs';
import { createLogger } from '../../utils/logger';
import type { AppName } from '../../types/config.types';
import type { CaptureResult, MaskRegion } from './visual-config';

const logger = createLogger('ScreenshotCapture');

export class ScreenshotCapture {
  /**
   * Capture from a Playwright Page.
   * Takes a full-page screenshot, applies masks, returns CaptureResult.
   */
  async captureWeb(
    page: { screenshot: (opts?: { fullPage?: boolean }) => Promise<Buffer> },
    screenName: string,
    app: AppName,
    masks: MaskRegion[] = []
  ): Promise<CaptureResult> {
    logger.info(`Capturing web screenshot: ${app}/${screenName}`);
    const raw = await page.screenshot({ fullPage: false });
    const masked = masks.length > 0 ? this.applyMasks(raw, masks) : raw;
    return this.buildCaptureResult(masked, screenName, app);
  }

  /**
   * Capture from a desktop driver (Appium/WinAppDriver).
   * Takes a screenshot via driver.screenshot(), applies masks, returns CaptureResult.
   */
  async captureDesktop(
    driver: { screenshot: (opts?: { path?: string }) => Promise<Buffer> },
    screenName: string,
    app: AppName,
    masks: MaskRegion[] = []
  ): Promise<CaptureResult> {
    logger.info(`Capturing desktop screenshot: ${app}/${screenName}`);
    const raw = await driver.screenshot();
    const masked = masks.length > 0 ? this.applyMasks(raw, masks) : raw;
    return this.buildCaptureResult(masked, screenName, app);
  }

  /**
   * Apply mask regions to a PNG buffer.
   * Black-fills each rectangle. Clips masks that extend beyond image bounds.
   */
  applyMasks(buffer: Buffer, masks: MaskRegion[]): Buffer {
    const png = PNG.sync.read(buffer);

    for (const mask of masks) {
      const startX = Math.max(0, mask.x);
      const startY = Math.max(0, mask.y);
      const endX = Math.min(png.width, mask.x + mask.width);
      const endY = Math.min(png.height, mask.y + mask.height);

      for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
          const idx = (y * png.width + x) * 4;
          png.data[idx] = 0;       // R
          png.data[idx + 1] = 0;   // G
          png.data[idx + 2] = 0;   // B
          png.data[idx + 3] = 255; // A
        }
      }
    }

    return PNG.sync.write(png);
  }

  /**
   * Build a CaptureResult from a PNG buffer.
   * Reads dimensions from PNG header.
   */
  buildCaptureResult(buffer: Buffer, screenName: string, app: AppName): CaptureResult {
    const png = PNG.sync.read(buffer);
    return {
      buffer: PNG.sync.write(png),
      width: png.width,
      height: png.height,
      screenName,
      app,
    };
  }
}
