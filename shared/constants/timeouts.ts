/**
 * Timeout Constants
 * Centralized timeout values to avoid magic numbers
 */

export const Timeouts = {
  /** Short timeout for quick element checks (3s) */
  SHORT: 3000,
  /** Default timeout for most operations (5s) */
  DEFAULT: 5000,
  /** Medium timeout for page transitions (10s) */
  MEDIUM: 10000,
  /** Long timeout for page loads and navigation (15s) */
  LONG: 15000,
  /** Page load timeout (30s) */
  PAGE_LOAD: 30000,
  /** Extended timeout for login and authentication (30s) */
  AUTH: 30000,
  /** Maximum timeout for complex operations (60s) */
  MAX: 60000,
  /** Extra long timeout for desktop app launch (90s) */
  DESKTOP_LAUNCH: 90000,
  /** Brief pause for UI animations (500ms) */
  ANIMATION: 500,
  /** Pause for form input processing (200ms) */
  INPUT_DELAY: 200,
  /** Polling interval for waits (100ms) */
  POLL_INTERVAL: 100,
} as const;

export type TimeoutKey = keyof typeof Timeouts;
export type TimeoutValue = (typeof Timeouts)[TimeoutKey];
