/**
 * WinAppDriver Session
 *
 * Manages WinAppDriver session lifecycle with health monitoring and recovery.
 * Implements the DriverLifecycle interface for consistent lifecycle management.
 *
 * @module drivers/desktop/session/WinAppDriverSession
 */

import {
  DriverLifecycle,
  DriverHealthStatus,
  SessionConfig,
  DEFAULT_SESSION_CONFIG,
  createHealthStatus,
  calculateHealthState,
} from '../../interfaces/DriverLifecycle';
import { DriverError, DriverErrorCode } from '../../interfaces/DriverError';
import {
  WinAppDriverClient,
  createWinAppDriverSession,
  type WinAppDriverCapabilities,
} from '../client/WinAppDriverClient';
import type { DesktopElement } from '../client/WinAppDriverElement';

/**
 * Desktop app configuration
 */
export interface DesktopAppConfig {
  /** Path to the application executable */
  appPath?: string;
  /** Application arguments */
  appArguments?: string;
  /** Window handle to attach to (for attaching to running app) */
  appTopLevelWindow?: string;
  /** WinAppDriver server URL */
  serverUrl?: string;
  /** Session timeout in ms */
  timeout?: number;
  /** Device name (required by WinAppDriver) */
  deviceName?: string;
  /** Platform name */
  platformName?: string;
  /** Working directory for the app */
  appWorkingDir?: string;
}

/**
 * Default server URL
 */
const DEFAULT_SERVER_URL = 'http://127.0.0.1:4723';

/**
 * WinAppDriver Session
 *
 * Manages a WinAppDriver session with full lifecycle support.
 * Provides health monitoring, automatic recovery, and proper cleanup.
 */
export class WinAppDriverSession implements DriverLifecycle {
  private client: WinAppDriverClient | null = null;
  private readonly config: DesktopAppConfig;
  private readonly sessionConfig: SessionConfig;
  private healthStatus: DriverHealthStatus;
  private initializeTime: Date | null = null;
  private lastActivityTime: Date | null = null;
  private operationCount = 0;
  private errorCount = 0;

  /**
   * Create a new WinAppDriver session
   *
   * @param config - Desktop app configuration
   * @param sessionConfig - Session lifecycle configuration
   */
  constructor(config: DesktopAppConfig, sessionConfig: Partial<SessionConfig> = {}) {
    this.config = {
      serverUrl: DEFAULT_SERVER_URL,
      deviceName: 'WindowsPC',
      platformName: 'Windows',
      timeout: 30000,
      ...config,
    };

    this.sessionConfig = {
      ...DEFAULT_SESSION_CONFIG,
      ...sessionConfig,
    };

    this.healthStatus = createHealthStatus();
  }

  /**
   * Initialize the session
   * Creates a WinAppDriver session and verifies connectivity
   */
  async initialize(): Promise<void> {
    if (this.client) {
      throw new DriverError(
        'Session already initialized',
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    }

    try {
      const capabilities = this.buildCapabilities();

      this.client = await createWinAppDriverSession(
        this.config.serverUrl!,
        capabilities
      );

      this.initializeTime = new Date();
      this.lastActivityTime = new Date();
      this.updateHealthStatus('connected');

      console.log(`WinAppDriverSession: Connected with session ${this.client.getSessionId()}`);
    } catch (error) {
      this.updateHealthStatus('error');
      throw error instanceof DriverError
        ? error
        : new DriverError(
            `Failed to initialize session: ${error instanceof Error ? error.message : String(error)}`,
            DriverErrorCode.SESSION_CREATION_FAILED,
            'desktop',
            false
          );
    }
  }

  /**
   * Close the session and application window
   */
  async close(): Promise<void> {
    if (this.client) {
      try {
        // First try to close the application window gracefully
        try {
          await this.client.closeWindow();
          console.log('WinAppDriverSession: Application window closed');
        } catch (e) {
          // Window may already be closed or not closeable
          console.log('WinAppDriverSession: Could not close window gracefully');
        }

        // Delete the WinAppDriver session
        await this.client.deleteSession();
        console.log('WinAppDriverSession: Session deleted');
      } catch (error) {
        console.warn('WinAppDriverSession: Error during close:', error);
      } finally {
        this.client = null;
        this.updateHealthStatus('disconnected');
      }
    }
  }

  /**
   * Check if the session is connected
   */
  isConnected(): boolean {
    return this.client !== null;
  }

  /**
   * Get the current health status
   */
  getHealthStatus(): DriverHealthStatus {
    return { ...this.healthStatus };
  }

  /**
   * Attempt to recover the session
   *
   * @returns true if recovery succeeded
   */
  async recover(): Promise<boolean> {
    if (!this.sessionConfig.autoRecover) {
      return false;
    }

    const currentAttempts = this.healthStatus.recoveryAttempts;
    if (currentAttempts >= this.sessionConfig.maxRecoveryAttempts) {
      console.warn('WinAppDriverSession: Max recovery attempts reached');
      return false;
    }

    this.healthStatus.recoveryAttempts = currentAttempts + 1;
    this.updateHealthStatus('recovering');

    try {
      // Close existing session
      await this.close();

      // Wait before retry
      await this.pause(this.sessionConfig.recoveryDelayMs);

      // Reinitialize
      await this.initialize();

      this.healthStatus.lastRecoveryTime = new Date();
      console.log('WinAppDriverSession: Recovery successful');
      return true;
    } catch (error) {
      console.error('WinAppDriverSession: Recovery failed:', error);
      this.updateHealthStatus('error');
      return false;
    }
  }

  /**
   * Get the underlying WinAppDriver client
   *
   * @throws {DriverError} If session not initialized
   */
  getClient(): WinAppDriverClient {
    if (!this.client) {
      throw new DriverError(
        'Session not initialized',
        DriverErrorCode.SESSION_NOT_INITIALIZED,
        'desktop',
        false
      );
    }
    return this.client;
  }

  /**
   * Get session ID
   */
  getSessionId(): string | null {
    return this.client?.getSessionId() ?? null;
  }

  /**
   * Find a single element
   */
  async $(selector: string): Promise<DesktopElement> {
    return this.withOperation(() => this.getClient().$(selector));
  }

  /**
   * Find multiple elements
   */
  async $$(selector: string): Promise<DesktopElement[]> {
    return this.withOperation(() => this.getClient().$$(selector));
  }

  /**
   * Wait for element to exist
   */
  async waitForElement(selector: string, timeout?: number): Promise<DesktopElement> {
    return this.withOperation(() =>
      this.getClient().waitForElement(selector, timeout ?? this.config.timeout)
    );
  }

  /**
   * Send keys
   */
  async keys(value: string | string[]): Promise<void> {
    return this.withOperation(() => this.getClient().keys(value));
  }

  /**
   * Take a screenshot
   */
  async screenshot(path?: string): Promise<Buffer> {
    return this.withOperation(() => this.getClient().saveScreenshot(path));
  }

  /**
   * Get window title
   */
  async getTitle(): Promise<string> {
    return this.withOperation(() => this.getClient().getTitle());
  }

  /**
   * Get the page source (UI Automation tree)
   */
  async getSource(): Promise<string> {
    return this.withOperation(() => this.getClient().getSource());
  }

  /**
   * Get session uptime in milliseconds
   */
  getUptime(): number {
    if (!this.initializeTime) return 0;
    return Date.now() - this.initializeTime.getTime();
  }

  /**
   * Get time since last activity in milliseconds
   */
  getIdleTime(): number {
    if (!this.lastActivityTime) return 0;
    return Date.now() - this.lastActivityTime.getTime();
  }

  /**
   * Get operation statistics
   */
  getStats(): { operations: number; errors: number; errorRate: number } {
    return {
      operations: this.operationCount,
      errors: this.errorCount,
      errorRate: this.operationCount > 0 ? this.errorCount / this.operationCount : 0,
    };
  }

  /**
   * Check session health with validation
   *
   * @returns true if session is healthy
   */
  async checkHealth(): Promise<boolean> {
    try {
      // Verify session is still active
      const isActive = await this.client?.isSessionActive();
      if (!isActive) {
        this.updateHealthStatus('error');
        return false;
      }

      // Check idle timeout
      const idleTime = this.getIdleTime();
      if (this.sessionConfig.idleTimeoutMs > 0 && idleTime > this.sessionConfig.idleTimeoutMs) {
        console.warn(`WinAppDriverSession: Session idle for ${idleTime}ms`);
        this.updateHealthStatus('degraded');
        return false;
      }

      this.updateHealthStatus('connected');
      return true;
    } catch {
      this.updateHealthStatus('error');
      return false;
    }
  }

  /**
   * Build WinAppDriver capabilities from config
   */
  private buildCapabilities(): WinAppDriverCapabilities {
    const capabilities: WinAppDriverCapabilities = {
      platformName: this.config.platformName,
      deviceName: this.config.deviceName,
    };

    if (this.config.appPath) {
      capabilities.app = this.config.appPath;
      if (this.config.appArguments) {
        capabilities.appArguments = this.config.appArguments;
      }
      if (this.config.appWorkingDir) {
        capabilities.appWorkingDir = this.config.appWorkingDir;
      }
    } else if (this.config.appTopLevelWindow) {
      capabilities.appTopLevelWindow = this.config.appTopLevelWindow;
    }

    return capabilities;
  }

  /**
   * Update health status
   */
  private updateHealthStatus(
    state: 'connected' | 'disconnected' | 'degraded' | 'recovering' | 'error'
  ): void {
    this.healthStatus.isConnected = state === 'connected';
    this.healthStatus.lastHeartbeat = new Date();
    this.healthStatus.state = calculateHealthState(this.healthStatus);
  }

  /**
   * Wrap an operation with activity tracking and error handling
   */
  private async withOperation<T>(operation: () => Promise<T>): Promise<T> {
    this.operationCount++;
    this.lastActivityTime = new Date();

    try {
      const result = await operation();
      return result;
    } catch (error) {
      this.errorCount++;

      // Check if session needs recovery
      if (
        error instanceof DriverError &&
        error.code === DriverErrorCode.SESSION_EXPIRED &&
        this.sessionConfig.autoRecover
      ) {
        const recovered = await this.recover();
        if (recovered) {
          // Retry the operation
          return operation();
        }
      }

      throw error;
    }
  }

  /**
   * Pause execution
   */
  private async pause(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Create and initialize a WinAppDriver session
 *
 * @param config - Desktop app configuration
 * @param sessionConfig - Session lifecycle configuration
 * @returns Initialized session
 */
export async function createSession(
  config: DesktopAppConfig,
  sessionConfig?: Partial<SessionConfig>
): Promise<WinAppDriverSession> {
  const session = new WinAppDriverSession(config, sessionConfig);
  await session.initialize();
  return session;
}

/**
 * Launch an app and create a session
 *
 * @param appPath - Path to the application
 * @param args - Optional app arguments
 * @param serverUrl - WinAppDriver server URL
 * @returns Initialized session
 */
export async function launchApp(
  appPath: string,
  args?: string,
  serverUrl = DEFAULT_SERVER_URL
): Promise<WinAppDriverSession> {
  return createSession({
    appPath,
    appArguments: args,
    serverUrl,
  });
}

/**
 * Attach to a running app window
 *
 * @param windowHandle - Window handle (hex string)
 * @param serverUrl - WinAppDriver server URL
 * @returns Initialized session
 */
export async function attachToWindow(
  windowHandle: string,
  serverUrl = DEFAULT_SERVER_URL
): Promise<WinAppDriverSession> {
  return createSession({
    appTopLevelWindow: windowHandle,
    serverUrl,
  });
}
