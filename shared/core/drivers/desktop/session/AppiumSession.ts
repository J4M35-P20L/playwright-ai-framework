/**
 * Appium Session
 *
 * Manages an Appium session lifecycle with health monitoring and recovery.
 * Implements the DriverLifecycle interface. Drop-in replacement for WinAppDriverSession.
 *
 * @module drivers/desktop/session/AppiumSession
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
  AppiumClient,
  createAppiumSession,
  type AppiumCapabilities,
} from '../client/AppiumClient';
import type { DesktopElement } from '../client/WinAppDriverElement';

// Re-export DesktopAppConfig for backward compatibility — same shape as WinAppDriverSession
export { type DesktopAppConfig } from './WinAppDriverSession';

/**
 * Desktop app configuration (same interface used by WinAppDriverSession)
 */
export interface AppiumAppConfig {
  /** Path to the application executable */
  appPath?: string;
  /** Application arguments */
  appArguments?: string;
  /** Window handle to attach to (for attaching to running app) */
  appTopLevelWindow?: string;
  /** Appium server URL */
  serverUrl?: string;
  /** Session timeout in ms */
  timeout?: number;
  /** Platform name */
  platformName?: string;
  /** Automation name */
  automationName?: string;
  /** Working directory for the app */
  appWorkingDir?: string;
}

/**
 * Default server URL
 */
const DEFAULT_SERVER_URL = 'http://127.0.0.1:4723';

/**
 * Appium Session
 *
 * Manages an Appium session with full lifecycle support.
 * Provides health monitoring, automatic recovery, and proper cleanup.
 */
export class AppiumSession implements DriverLifecycle {
  private client: AppiumClient | null = null;
  private readonly config: AppiumAppConfig;
  private readonly sessionConfig: SessionConfig;
  private healthStatus: DriverHealthStatus;
  private initializeTime: Date | null = null;
  private lastActivityTime: Date | null = null;
  private operationCount = 0;
  private errorCount = 0;

  constructor(config: AppiumAppConfig, sessionConfig: Partial<SessionConfig> = {}) {
    this.config = {
      serverUrl: DEFAULT_SERVER_URL,
      platformName: 'Windows',
      automationName: 'Windows',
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
   * Initialize the session.
   * Creates an Appium session via WebdriverIO and verifies connectivity.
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

      this.client = await createAppiumSession(
        this.config.serverUrl!,
        capabilities
      );

      this.initializeTime = new Date();
      this.lastActivityTime = new Date();
      this.updateHealthStatus('connected');

      console.log(`AppiumSession: Connected with session ${this.client.getSessionId()}`);
    } catch (error) {
      this.updateHealthStatus('error');
      throw error instanceof DriverError
        ? error
        : new DriverError(
            `Failed to initialize Appium session: ${error instanceof Error ? error.message : String(error)}`,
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
        try {
          await this.client.closeWindow();
          console.log('AppiumSession: Application window closed');
        } catch {
          console.log('AppiumSession: Could not close window gracefully');
        }

        await this.client.deleteSession();
        console.log('AppiumSession: Session deleted');
      } catch (error) {
        console.warn('AppiumSession: Error during close:', error);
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
   */
  async recover(): Promise<boolean> {
    if (!this.sessionConfig.autoRecover) {
      return false;
    }

    const currentAttempts = this.healthStatus.recoveryAttempts;
    if (currentAttempts >= this.sessionConfig.maxRecoveryAttempts) {
      console.warn('AppiumSession: Max recovery attempts reached');
      return false;
    }

    this.healthStatus.recoveryAttempts = currentAttempts + 1;
    this.updateHealthStatus('recovering');

    try {
      await this.close();
      await this.pause(this.sessionConfig.recoveryDelayMs);
      await this.initialize();

      this.healthStatus.lastRecoveryTime = new Date();
      console.log('AppiumSession: Recovery successful');
      return true;
    } catch (error) {
      console.error('AppiumSession: Recovery failed:', error);
      this.updateHealthStatus('error');
      return false;
    }
  }

  /**
   * Get the underlying AppiumClient
   */
  getClient(): AppiumClient {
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
   */
  async checkHealth(): Promise<boolean> {
    try {
      const isActive = await this.client?.isSessionActive();
      if (!isActive) {
        this.updateHealthStatus('error');
        return false;
      }

      const idleTime = this.getIdleTime();
      if (this.sessionConfig.idleTimeoutMs > 0 && idleTime > this.sessionConfig.idleTimeoutMs) {
        console.warn(`AppiumSession: Session idle for ${idleTime}ms`);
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
   * Build Appium W3C capabilities from config
   */
  private buildCapabilities(): AppiumCapabilities {
    const capabilities: AppiumCapabilities = {
      platformName: this.config.platformName || 'Windows',
      'appium:automationName': this.config.automationName || 'Windows',
    };

    if (this.config.appPath) {
      capabilities['appium:app'] = this.config.appPath;
      if (this.config.appArguments) {
        capabilities['appium:appArguments'] = this.config.appArguments;
      }
      if (this.config.appWorkingDir) {
        capabilities['appium:appWorkingDir'] = this.config.appWorkingDir;
      }
    } else if (this.config.appTopLevelWindow) {
      capabilities['appium:appTopLevelWindow'] = this.config.appTopLevelWindow;
    }

    if (this.config.timeout) {
      capabilities['appium:newCommandTimeout'] = Math.floor(this.config.timeout / 1000);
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

      if (
        error instanceof DriverError &&
        error.code === DriverErrorCode.SESSION_EXPIRED &&
        this.sessionConfig.autoRecover
      ) {
        const recovered = await this.recover();
        if (recovered) {
          return operation();
        }
      }

      throw error;
    }
  }

  private async pause(ms: number): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Create and initialize an Appium session
 */
export async function createAppiumAppSession(
  config: AppiumAppConfig,
  sessionConfig?: Partial<SessionConfig>
): Promise<AppiumSession> {
  const session = new AppiumSession(config, sessionConfig);
  await session.initialize();
  return session;
}

/**
 * Launch an app and create an Appium session
 */
export async function launchAppViaAppium(
  appPath: string,
  args?: string,
  serverUrl = DEFAULT_SERVER_URL
): Promise<AppiumSession> {
  return createAppiumAppSession({
    appPath,
    appArguments: args,
    serverUrl,
  });
}

/**
 * Attach to a running app window via Appium
 */
export async function attachToWindowViaAppium(
  windowHandle: string,
  serverUrl = DEFAULT_SERVER_URL
): Promise<AppiumSession> {
  return createAppiumAppSession({
    appTopLevelWindow: windowHandle,
    serverUrl,
  });
}
