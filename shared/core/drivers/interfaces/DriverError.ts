/**
 * Standardized Driver Error Types
 *
 * Provides consistent error handling across web and desktop drivers.
 * All driver errors should use these types for proper categorization.
 *
 * @module drivers/interfaces/DriverError
 */

/**
 * Error codes for driver operations
 */
export enum DriverErrorCode {
  // Session errors
  SESSION_NOT_INITIALIZED = 'SESSION_NOT_INITIALIZED',
  SESSION_CREATION_FAILED = 'SESSION_CREATION_FAILED',
  SESSION_EXPIRED = 'SESSION_EXPIRED',
  SESSION_DISCONNECTED = 'SESSION_DISCONNECTED',

  // Element errors
  ELEMENT_NOT_FOUND = 'ELEMENT_NOT_FOUND',
  ELEMENT_NOT_VISIBLE = 'ELEMENT_NOT_VISIBLE',
  ELEMENT_NOT_ENABLED = 'ELEMENT_NOT_ENABLED',
  ELEMENT_STALE = 'ELEMENT_STALE',
  ELEMENT_NOT_INTERACTABLE = 'ELEMENT_NOT_INTERACTABLE',

  // Action errors
  ACTION_TIMEOUT = 'ACTION_TIMEOUT',
  ACTION_FAILED = 'ACTION_FAILED',
  ACTION_INTERCEPTED = 'ACTION_INTERCEPTED',

  // Locator errors
  INVALID_LOCATOR = 'INVALID_LOCATOR',
  UNSUPPORTED_LOCATOR_STRATEGY = 'UNSUPPORTED_LOCATOR_STRATEGY',

  // Connection errors
  CONNECTION_FAILED = 'CONNECTION_FAILED',
  CONNECTION_TIMEOUT = 'CONNECTION_TIMEOUT',

  // Server errors
  SERVER_UNAVAILABLE = 'SERVER_UNAVAILABLE',
  SERVER_ERROR = 'SERVER_ERROR',

  // Configuration errors
  INVALID_CONFIGURATION = 'INVALID_CONFIGURATION',
  MISSING_REQUIRED_CONFIG = 'MISSING_REQUIRED_CONFIG',

  // Platform errors
  PLATFORM_NOT_SUPPORTED = 'PLATFORM_NOT_SUPPORTED',
}

/**
 * Custom error class for driver operations
 */
export class DriverError extends Error {
  /**
   * Create a new DriverError
   * @param message - Human-readable error message
   * @param code - Error code for categorization
   * @param driverType - Type of driver that threw the error
   * @param recoverable - Whether the error can be recovered from
   * @param cause - Original error that caused this error
   */
  constructor(
    message: string,
    public readonly code: DriverErrorCode,
    public readonly driverType: 'web' | 'desktop',
    public readonly recoverable: boolean = false,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'DriverError';

    // Maintain proper stack trace in V8 environments
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, DriverError);
    }
  }

  /**
   * Create a string representation of the error
   */
  toString(): string {
    return `[${this.code}] ${this.message} (driver: ${this.driverType}, recoverable: ${this.recoverable})`;
  }

  /**
   * Convert to a plain object for logging/serialization
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      driverType: this.driverType,
      recoverable: this.recoverable,
      stack: this.stack,
      cause: this.cause?.message,
    };
  }
}

/**
 * Check if an error is recoverable
 */
export function isRecoverableError(error: DriverError): boolean {
  const recoverableCodes: DriverErrorCode[] = [
    DriverErrorCode.SESSION_EXPIRED,
    DriverErrorCode.SESSION_DISCONNECTED,
    DriverErrorCode.ELEMENT_STALE,
    DriverErrorCode.ACTION_TIMEOUT,
    DriverErrorCode.SERVER_UNAVAILABLE,
  ];
  return error.recoverable || recoverableCodes.includes(error.code);
}

/**
 * Check if an error is related to element state
 */
export function isElementError(error: DriverError): boolean {
  const elementCodes: DriverErrorCode[] = [
    DriverErrorCode.ELEMENT_NOT_FOUND,
    DriverErrorCode.ELEMENT_NOT_VISIBLE,
    DriverErrorCode.ELEMENT_NOT_ENABLED,
    DriverErrorCode.ELEMENT_STALE,
  ];
  return elementCodes.includes(error.code);
}

/**
 * Check if an error is related to session state
 */
export function isSessionError(error: DriverError): boolean {
  const sessionCodes: DriverErrorCode[] = [
    DriverErrorCode.SESSION_NOT_INITIALIZED,
    DriverErrorCode.SESSION_CREATION_FAILED,
    DriverErrorCode.SESSION_EXPIRED,
    DriverErrorCode.SESSION_DISCONNECTED,
  ];
  return sessionCodes.includes(error.code);
}

/**
 * Create a DriverError from an unknown error
 */
export function wrapError(
  error: unknown,
  driverType: 'web' | 'desktop',
  defaultCode: DriverErrorCode = DriverErrorCode.ACTION_FAILED
): DriverError {
  if (error instanceof DriverError) {
    return error;
  }

  const message = error instanceof Error ? error.message : String(error);
  const cause = error instanceof Error ? error : undefined;

  return new DriverError(message, defaultCode, driverType, false, cause);
}

/**
 * Type guard to check if an error is a DriverError
 */
export function isDriverError(error: unknown): error is DriverError {
  return error instanceof DriverError;
}
