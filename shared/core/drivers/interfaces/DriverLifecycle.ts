/**
 * Driver Lifecycle Management Interface
 *
 * Defines standardized lifecycle operations for all driver types.
 * Ensures proper initialization, health monitoring, and cleanup.
 *
 * @module drivers/interfaces/DriverLifecycle
 */

/**
 * Driver health status information
 */
export interface DriverHealthStatus {
  /** Whether the session is active */
  isActive: boolean;
  /** Whether the driver is connected */
  isConnected: boolean;
  /** Session identifier */
  sessionId: string | null;
  /** Last successful operation timestamp */
  lastActivity: Date | null;
  /** Last heartbeat/health check timestamp */
  lastHeartbeat: Date | null;
  /** Error count since last successful operation */
  errorCount: number;
  /** Number of recovery attempts */
  recoveryAttempts: number;
  /** Last recovery attempt timestamp */
  lastRecoveryTime: Date | null;
  /** Current health state */
  state: 'healthy' | 'degraded' | 'unhealthy' | 'disconnected';
}

/**
 * Session configuration options
 */
export interface SessionConfig {
  /** Maximum retries for session creation */
  maxRetries: number;
  /** Delay between retries in ms */
  retryDelayMs: number;
  /** Session idle timeout in ms */
  idleTimeoutMs: number;
  /** Health check interval in ms */
  healthCheckIntervalMs: number;
  /** Whether to automatically recover from failures */
  autoRecover: boolean;
  /** Maximum recovery attempts before giving up */
  maxRecoveryAttempts: number;
  /** Delay between recovery attempts in ms */
  recoveryDelayMs: number;
}

/**
 * Default session configuration values
 */
export const DEFAULT_SESSION_CONFIG: SessionConfig = {
  maxRetries: 5,
  retryDelayMs: 2000,
  idleTimeoutMs: 300000, // 5 minutes
  healthCheckIntervalMs: 30000, // 30 seconds
  autoRecover: true,
  maxRecoveryAttempts: 3,
  recoveryDelayMs: 2000,
};

/**
 * Driver Lifecycle Interface
 *
 * All drivers must implement this interface for consistent lifecycle management.
 */
export interface DriverLifecycle {
  /**
   * Initialize the driver session
   * @throws {DriverError} If initialization fails
   */
  initialize(): Promise<void>;

  /**
   * Close the driver session gracefully
   */
  close(): Promise<void>;

  /**
   * Check if driver is connected and ready
   */
  isConnected(): boolean;

  /**
   * Get detailed health status
   */
  getHealthStatus(): DriverHealthStatus;

  /**
   * Attempt to recover from a failed state
   * @returns true if recovery was successful
   */
  recover(): Promise<boolean>;
}

/**
 * Create a health status object with default values
 */
export function createHealthStatus(
  overrides: Partial<DriverHealthStatus> = {}
): DriverHealthStatus {
  return {
    isActive: false,
    isConnected: false,
    sessionId: null,
    lastActivity: null,
    lastHeartbeat: null,
    errorCount: 0,
    recoveryAttempts: 0,
    lastRecoveryTime: null,
    state: 'disconnected',
    ...overrides,
  };
}

/**
 * Determine health state based on status object
 */
export function calculateHealthState(
  status: DriverHealthStatus
): DriverHealthStatus['state'] {
  if (!status.isConnected) return 'disconnected';
  if (status.errorCount > 5) return 'unhealthy';
  if (status.errorCount > 0) return 'degraded';
  return 'healthy';
}
