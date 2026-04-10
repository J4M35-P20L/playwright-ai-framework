/**
 * Limit Constants
 * Test data constraints and limits
 */

export const Limits = {
  /** Maximum allowed note length */
  MAX_NOTE_LENGTH: 500,
  /** Length that exceeds max (for negative tests) */
  EXCEEDING_NOTE_LENGTH: 1000,
  /** Default retry count */
  DEFAULT_RETRIES: 3,
  /** Max retry count */
  MAX_RETRIES: 5,
  /** Max file upload size in bytes (10MB) */
  MAX_FILE_SIZE: 10 * 1024 * 1024,
  /** Max items per page */
  PAGE_SIZE: 50,
} as const;

export type LimitKey = keyof typeof Limits;
export type LimitValue = (typeof Limits)[LimitKey];
