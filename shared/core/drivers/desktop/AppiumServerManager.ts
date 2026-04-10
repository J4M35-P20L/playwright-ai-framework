/**
 * Appium Server Manager
 *
 * Manages the Appium server lifecycle (start, stop, health check).
 * Replaces the brittle WinAppDriver spawn logic in DesktopSessionManager.
 *
 * @module drivers/desktop/AppiumServerManager
 */

import { spawn, ChildProcess, execSync } from 'child_process';
import * as path from 'path';

/**
 * Appium server configuration
 */
export interface AppiumServerConfig {
  /** Port for the Appium server (default: 4723) */
  port?: number;
  /** Host to bind (default: 127.0.0.1) */
  host?: string;
  /** Path to the appium binary (default: resolved via npx) */
  appiumPath?: string;
  /** Auto-start server if not running */
  autoStart?: boolean;
  /** Auto-stop server on close */
  autoStop?: boolean;
  /** Startup timeout in ms (default: 30000) */
  startupTimeout?: number;
  /** Additional CLI arguments for appium */
  extraArgs?: string[];
}

const DEFAULT_PORT = 4723;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_STARTUP_TIMEOUT = 30000;

/**
 * Appium Server Manager
 *
 * Manages starting, stopping, and health-checking the Appium server process.
 */
export class AppiumServerManager {
  private static instance: AppiumServerManager;

  private serverProcess: ChildProcess | null = null;
  private config: AppiumServerConfig;
  private _isRunning = false;

  private constructor(config: AppiumServerConfig = {}) {
    this.config = {
      port: config.port || DEFAULT_PORT,
      host: config.host || DEFAULT_HOST,
      appiumPath: config.appiumPath,
      autoStart: config.autoStart ?? true,
      autoStop: config.autoStop ?? true,
      startupTimeout: config.startupTimeout || DEFAULT_STARTUP_TIMEOUT,
      extraArgs: config.extraArgs || [],
    };
  }

  /**
   * Get singleton instance
   */
  static getInstance(config?: AppiumServerConfig): AppiumServerManager {
    if (!AppiumServerManager.instance) {
      AppiumServerManager.instance = new AppiumServerManager(config);
    }
    return AppiumServerManager.instance;
  }

  /**
   * Reset singleton (for testing)
   */
  static resetInstance(): void {
    if (AppiumServerManager.instance) {
      AppiumServerManager.instance.stop().catch(console.error);
    }
    AppiumServerManager.instance = undefined as unknown as AppiumServerManager;
  }

  /**
   * Get the Appium server base URL
   */
  get serverUrl(): string {
    return `http://${this.config.host}:${this.config.port}`;
  }

  /**
   * Whether the server is believed to be running
   */
  get isRunning(): boolean {
    return this._isRunning;
  }

  /**
   * Check if the Appium server is available by hitting /status
   */
  async isServerAvailable(): Promise<boolean> {
    try {
      const response = await fetch(`${this.serverUrl}/status`);
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Start the Appium server
   */
  async start(): Promise<void> {
    if (this._isRunning || (await this.isServerAvailable())) {
      console.log('AppiumServerManager: Appium server already running');
      this._isRunning = true;
      return;
    }

    console.log(`AppiumServerManager: Starting Appium server on ${this.config.host}:${this.config.port}`);

    return new Promise((resolve, reject) => {
      let resolved = false;
      let pollTimer: ReturnType<typeof setInterval> | null = null;
      let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (timeoutTimer) { clearTimeout(timeoutTimer); timeoutTimer = null; }
      };

      const resolveOnce = () => {
        if (!resolved) {
          resolved = true;
          cleanup();
          this._isRunning = true;
          console.log('AppiumServerManager: Appium server started successfully');
          resolve();
        }
      };

      const rejectOnce = (error: Error) => {
        if (!resolved) {
          resolved = true;
          cleanup();
          reject(error);
        }
      };

      try {
        // Resolve appium binary/entry point
        const { command, prependArgs } = this.config.appiumPath
          ? { command: this.config.appiumPath, prependArgs: [] as string[] }
          : this.resolveAppium();

        const serverArgs = [
          ...prependArgs,
          '--address', this.config.host!,
          '--port', this.config.port!.toString(),
          '--log-level', 'warn',
          ...this.config.extraArgs!,
        ];

        console.log(`AppiumServerManager: Spawning: ${command} ${serverArgs.join(' ')}`);

        this.serverProcess = spawn(command, serverArgs, {
          detached: false,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        let startupOutput = '';

        this.serverProcess.stdout?.on('data', (data: Buffer) => {
          startupOutput += data.toString();
          // Appium outputs these messages when ready to accept connections
          const isReady =
            startupOutput.includes('Appium REST http interface listener started') ||
            (
              !startupOutput.includes('could not be started') &&
              startupOutput.includes(`listener started on ${this.config.host}:${this.config.port}`)
            );

          if (isReady) {
            resolveOnce();
          }
        });

        this.serverProcess.stderr?.on('data', (data: Buffer) => {
          const msg = data.toString();
          if (msg.includes('Error') || msg.includes('FATAL')) {
            console.error('AppiumServerManager stderr:', msg);
          }
        });

        this.serverProcess.on('error', (error) => {
          rejectOnce(new Error(`Failed to start Appium server: ${error.message}`));
        });

        this.serverProcess.on('exit', (code) => {
          this._isRunning = false;
          if (code !== 0 && code !== null) {
            console.warn(`AppiumServerManager: Appium server exited with code ${code}`);
            rejectOnce(new Error(`Appium server exited with code ${code}`));
          }
        });

        // Poll the /status endpoint as a fallback to detect readiness
        pollTimer = setInterval(async () => {
          if (resolved) return;
          try {
            if (await this.isServerAvailable()) {
              console.log('AppiumServerManager: Appium detected via HTTP polling');
              resolveOnce();
            }
          } catch {
            // Server not yet available
          }
        }, 500);

        // Startup timeout
        timeoutTimer = setTimeout(() => {
          rejectOnce(new Error(`Appium server startup timeout (${this.config.startupTimeout}ms)`));
        }, this.config.startupTimeout);
      } catch (error) {
        rejectOnce(error as Error);
      }
    });
  }

  /**
   * Stop the Appium server
   */
  async stop(): Promise<void> {
    if (this.serverProcess) {
      console.log('AppiumServerManager: Stopping Appium server');

      this.serverProcess.kill('SIGTERM');
      this.serverProcess = null;
      this._isRunning = false;

      // Force kill any orphaned appium/node processes on Windows
      try {
        execSync('taskkill /F /IM "appium.cmd" 2>nul', { stdio: 'ignore' });
      } catch {
        // Process may not exist
      }

      // Give it a moment to clean up
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  /**
   * Resolve the appium entry point.
   * On Windows, paths with spaces break spawn+shell, so we resolve the
   * actual JS entry point and run it via `node` (which is on PATH).
   *
   * Returns { command, prependArgs } where command is the executable and
   * prependArgs are args to insert before the server args (e.g., the JS file path).
   */
  private resolveAppium(): { command: string; prependArgs: string[] } {
    // Try local node_modules/appium/index.js (works regardless of path spaces)
    const localEntry = path.resolve(process.cwd(), 'node_modules', 'appium', 'index.js');
    try {
      const fs = require('fs');
      if (fs.existsSync(localEntry)) {
        return { command: 'node', prependArgs: [localEntry] };
      }
    } catch {
      // Fallback
    }

    // Try global appium on non-Windows, or npx as last resort
    if (process.platform !== 'win32') {
      return { command: 'appium', prependArgs: [] };
    }

    return { command: 'npx', prependArgs: ['appium'] };
  }
}

/**
 * Convenience function to get the default Appium server manager
 */
export function getAppiumServerManager(config?: AppiumServerConfig): AppiumServerManager {
  return AppiumServerManager.getInstance(config);
}
