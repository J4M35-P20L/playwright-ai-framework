/**
 * Wait Utilities
 *
 * Cross-platform wait and retry utilities for automation.
 *
 * @module shared/utils/wait
 */

import { Timeouts } from '../constants';

/**
 * Wait options
 */
export interface WaitForOptions {
  /** Timeout in milliseconds */
  timeout?: number;
  /** Polling interval in milliseconds */
  interval?: number;
  /** Error message on timeout */
  message?: string;
}

/**
 * Retry options
 */
export interface RetryOptions {
  /** Maximum number of retries */
  maxRetries?: number;
  /** Delay between retries in milliseconds */
  delay?: number;
  /** Whether to use exponential backoff */
  exponentialBackoff?: boolean;
  /** Maximum delay when using exponential backoff */
  maxDelay?: number;
}

/**
 * Wait for a condition to be true
 */
export async function waitFor(
  condition: () => Promise<boolean> | boolean,
  options: WaitForOptions = {}
): Promise<void> {
  const {
    timeout = Timeouts.DEFAULT,
    interval = 100,
    message = 'Condition not met within timeout',
  } = options;

  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    const result = await condition();
    if (result) {
      return;
    }
    await sleep(interval);
  }

  throw new Error(`Timeout: ${message}`);
}

/**
 * Wait for a value to be returned (non-null/undefined)
 */
export async function waitForValue<T>(
  getter: () => Promise<T | null | undefined> | T | null | undefined,
  options: WaitForOptions = {}
): Promise<T> {
  const {
    timeout = Timeouts.DEFAULT,
    interval = 100,
    message = 'Value not available within timeout',
  } = options;

  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    const value = await getter();
    if (value !== null && value !== undefined) {
      return value;
    }
    await sleep(interval);
  }

  throw new Error(`Timeout: ${message}`);
}

/**
 * Retry an operation until it succeeds or max retries reached
 */
export async function retry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    maxRetries = 3,
    delay = 1000,
    exponentialBackoff = false,
    maxDelay = 30000,
  } = options;

  let lastError: Error | null = null;
  let currentDelay = delay;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt < maxRetries) {
        await sleep(currentDelay);

        if (exponentialBackoff) {
          currentDelay = Math.min(currentDelay * 2, maxDelay);
        }
      }
    }
  }

  throw lastError || new Error('Retry failed');
}

/**
 * Retry an operation with a custom condition
 */
export async function retryWhile<T>(
  operation: () => Promise<T>,
  shouldRetry: (error: Error, attempt: number) => boolean,
  options: RetryOptions = {}
): Promise<T> {
  const { maxRetries = 3, delay = 1000 } = options;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (!shouldRetry(lastError, attempt) || attempt >= maxRetries) {
        throw lastError;
      }

      await sleep(delay);
    }
  }

  throw lastError || new Error('Retry failed');
}

/**
 * Sleep for a specified duration
 */
export async function sleep(ms: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Pause alias for sleep
 */
export const pause = sleep;

/**
 * Run with timeout - wraps an async operation with a timeout
 */
export async function withTimeout<T>(
  operation: () => Promise<T>,
  timeout: number,
  message = 'Operation timed out'
): Promise<T> {
  let timeoutId: NodeJS.Timeout;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Timeout: ${message}`));
    }, timeout);
  });

  try {
    const result = await Promise.race([operation(), timeoutPromise]);
    clearTimeout(timeoutId!);
    return result;
  } catch (error) {
    clearTimeout(timeoutId!);
    throw error;
  }
}

/**
 * Debounce a function
 */
export function debounce<T extends (...args: unknown[]) => void>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: NodeJS.Timeout | null = null;

  return (...args: Parameters<T>) => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      fn(...args);
      timeoutId = null;
    }, delay);
  };
}

/**
 * Throttle a function
 */
export function throttle<T extends (...args: unknown[]) => void>(
  fn: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;

  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => {
        inThrottle = false;
      }, limit);
    }
  };
}
