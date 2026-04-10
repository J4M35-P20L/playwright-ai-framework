/**
 * Visual Diff Engine
 *
 * Pixelmatch wrapper. Compares two PNG buffers and returns diff stats + diff image.
 * Handles dimension mismatches by padding the smaller image with transparent pixels.
 *
 * @module shared/services/ai/VisualDiffEngine
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const pixelmatch = require('pixelmatch');
import { PNG } from 'pngjs';
import { createLogger } from '../../utils/logger';
import type { DiffResult } from './visual-config';

const logger = createLogger('VisualDiffEngine');

const DEFAULT_THRESHOLD = 0.1;

/** PNG image data with width/height/data properties */
interface PngImage {
  width: number;
  height: number;
  data: Buffer;
}

export class VisualDiffEngine {
  compare(actual: Buffer, baseline: Buffer, threshold?: number): DiffResult {
    const appliedThreshold = threshold ?? DEFAULT_THRESHOLD;

    let actualPng: PngImage = PNG.sync.read(actual);
    let baselinePng: PngImage = PNG.sync.read(baseline);

    if (actualPng.width !== baselinePng.width || actualPng.height !== baselinePng.height) {
      logger.warn(
        `Dimension mismatch: actual=${actualPng.width}x${actualPng.height} ` +
        `baseline=${baselinePng.width}x${baselinePng.height}. Normalizing.`
      );
      [actualPng, baselinePng] = this.normalizeDimensions(actualPng, baselinePng);
    }

    const { width, height } = actualPng;
    const totalPixels = width * height;
    const diffPng = new PNG({ width, height });

    const diffPixelCount = pixelmatch(
      actualPng.data,
      baselinePng.data,
      diffPng.data,
      width,
      height,
      { threshold: 0.1 }
    ) as number;

    const diffPercent = totalPixels > 0
      ? (diffPixelCount / totalPixels) * 100
      : 0;

    const match = diffPercent <= appliedThreshold;

    logger.info(
      `Diff: ${diffPercent.toFixed(4)}% (${diffPixelCount}/${totalPixels} pixels) — ` +
      `threshold: ${appliedThreshold}% — ${match ? 'PASS' : 'FAIL'}`
    );

    return {
      match,
      diffPercent,
      diffPixelCount,
      totalPixels,
      diffBuffer: match ? null : PNG.sync.write(diffPng),
      threshold: appliedThreshold,
    };
  }

  normalizeDimensions(img1: PngImage, img2: PngImage): [PngImage, PngImage] {
    const maxW = Math.max(img1.width, img2.width);
    const maxH = Math.max(img1.height, img2.height);

    const pad = (src: PngImage): PngImage => {
      if (src.width === maxW && src.height === maxH) return src;
      const padded = new PNG({ width: maxW, height: maxH, fill: true });
      padded.data.fill(0);
      PNG.bitblt(src as PNG, padded, 0, 0, src.width, src.height, 0, 0);
      return padded;
    };

    return [pad(img1), pad(img2)];
  }
}
