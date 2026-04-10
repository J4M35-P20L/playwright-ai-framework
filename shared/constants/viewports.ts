/**
 * Viewport Constants
 * Standard viewport dimensions for responsive testing
 */

export const Viewports = {
  DESKTOP: { width: 1920, height: 1080 },
  LAPTOP: { width: 1366, height: 768 },
  TABLET: { width: 768, height: 1024 },
  TABLET_LANDSCAPE: { width: 1024, height: 768 },
  MOBILE: { width: 375, height: 667 },
  MOBILE_LARGE: { width: 414, height: 896 },
  IPAD_PRO: { width: 1024, height: 1366 },
  GALAXY_TAB: { width: 800, height: 1280 },
} as const;

export type ViewportKey = keyof typeof Viewports;
export type ViewportSize = (typeof Viewports)[ViewportKey];
