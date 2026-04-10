/**
 * Desktop Session Manager
 *
 * Manages Appium server lifecycle and desktop application sessions.
 * Handles launching, attaching to, and closing desktop applications.
 *
 * Uses AppiumServerManager for server lifecycle instead of spawning WinAppDriver directly.
 */

import { execSync, spawn } from 'child_process';
import { DesktopDriverAdapter, type DesktopAppConfig } from './DesktopDriverAdapter';
import { AppiumServerManager, type AppiumServerConfig } from './AppiumServerManager';

/**
 * Desktop server configuration.
 * Accepts either Appium-style or legacy WinAppDriver-style config keys.
 */
export interface DesktopServerConfig {
  /** Server port (default: 4723) */
  port?: number;
  /** Server host (default: 127.0.0.1) */
  host?: string;
  /** Auto-start server if not running */
  autoStart?: boolean;
  /** Auto-stop server on close */
  autoStop?: boolean;
  /** Startup timeout in ms */
  startupTimeout?: number;
  /** Path to appium binary (optional) */
  appiumPath?: string;
  /** @deprecated Use appiumPath instead. Ignored. */
  winAppDriverPath?: string;
}

/**
 * @deprecated Use DesktopServerConfig instead.
 */
export type WinAppDriverConfig = DesktopServerConfig;

/**
 * Session information
 */
export interface SessionInfo {
  id: string;
  appPath?: string;
  windowHandle?: string;
  startTime: Date;
  driver: DesktopDriverAdapter;
}

export class DesktopSessionManager {
  private static instance: DesktopSessionManager;

  private appiumServer: AppiumServerManager;
  private sessions: Map<string, SessionInfo> = new Map();
  private serverConfig: DesktopServerConfig;

  private constructor(config: DesktopServerConfig = {}) {
    this.serverConfig = {
      port: config.port || 4723,
      host: config.host || '127.0.0.1',
      autoStart: config.autoStart ?? true,
      autoStop: config.autoStop ?? true,
      startupTimeout: config.startupTimeout || 30000,
      appiumPath: config.appiumPath,
    };

    this.appiumServer = AppiumServerManager.getInstance({
      port: this.serverConfig.port,
      host: this.serverConfig.host,
      autoStart: this.serverConfig.autoStart,
      autoStop: this.serverConfig.autoStop,
      startupTimeout: this.serverConfig.startupTimeout,
      appiumPath: this.serverConfig.appiumPath,
    });
  }

  /**
   * Get singleton instance
   */
  static getInstance(config?: DesktopServerConfig): DesktopSessionManager {
    if (!DesktopSessionManager.instance) {
      DesktopSessionManager.instance = new DesktopSessionManager(config);
    }
    return DesktopSessionManager.instance;
  }

  /**
   * Reset singleton (for testing)
   */
  static resetInstance(): void {
    if (DesktopSessionManager.instance) {
      DesktopSessionManager.instance.closeAll().catch(console.error);
    }
    DesktopSessionManager.instance = undefined as unknown as DesktopSessionManager;
  }

  /**
   * Get server URL
   */
  get serverUrl(): string {
    return this.appiumServer.serverUrl;
  }

  /**
   * Check if server is running
   */
  async isServerAvailable(): Promise<boolean> {
    return this.appiumServer.isServerAvailable();
  }

  /**
   * Start the Appium server
   */
  async startServer(): Promise<void> {
    await this.appiumServer.start();
  }

  /**
   * Stop the Appium server
   */
  async stopServer(): Promise<void> {
    await this.appiumServer.stop();
  }

  /**
   * Create a new desktop session
   */
  async createSession(appConfig: DesktopAppConfig): Promise<DesktopDriverAdapter> {
    // Ensure server is running
    if (this.serverConfig.autoStart) {
      await this.startServer();
    }

    const sessionId = `desktop-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const driver = new DesktopDriverAdapter({
      ...appConfig,
      serverUrl: this.serverUrl,
    });

    await driver.initialize();

    const sessionInfo: SessionInfo = {
      id: sessionId,
      appPath: appConfig.appPath,
      windowHandle: appConfig.appTopLevelWindow,
      startTime: new Date(),
      driver,
    };

    this.sessions.set(sessionId, sessionInfo);
    console.log(`DesktopSessionManager: Created session ${sessionId}`);

    return driver;
  }

  /**
   * Launch a desktop application and create session.
   *
   * Spawns the process ourselves and attaches Appium via window handle,
   * instead of letting Appium launch it via `appium:app` capability.
   * This prevents Appium's Windows Driver from spawning a duplicate child process.
   */
  async launchApp(appPath: string, args?: string): Promise<DesktopDriverAdapter> {
    const exeName = appPath.split(/[/\\]/).pop() || '';

    console.log(`DesktopSessionManager: Preparing to launch ${exeName}`);

    // STEP 1: Kill any existing instances BEFORE doing anything else
    if (exeName) {
      await this.ensureAllInstancesTerminated(exeName);
    }

    // STEP 2: Double-check no processes exist
    const preCheckCount = await this.getProcessCount(exeName);
    if (preCheckCount > 0) {
      console.log(`DesktopSessionManager: Still found ${preCheckCount} instance(s), forcing cleanup...`);
      await this.forceKillAll(exeName);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }

    // STEP 3: Ensure Appium server is running
    if (this.serverConfig.autoStart) {
      await this.startServer();
    }

    // STEP 4: Launch the app ourselves (single process, no Appium duplication)
    console.log(`DesktopSessionManager: Spawning ${exeName} directly...`);
    const spawnArgs = args ? args.split(/\s+/) : [];
    const child = spawn(appPath, spawnArgs, {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();

    // Wait for the app window to appear
    const windowHandle = await this.waitForWindowHandle(exeName, 30000);
    console.log(`DesktopSessionManager: Found window handle: ${windowHandle}`);

    // STEP 5: Attach Appium session to the app's main window
    console.log(`DesktopSessionManager: Attaching Appium session to window...`);
    const driver = await this.createSession({
      appTopLevelWindow: windowHandle,
    });

    // STEP 6: Verify process count
    const postLaunchCount = await this.getProcessCount(exeName);
    console.log(`DesktopSessionManager: Post-launch process count: ${postLaunchCount}`);

    if (postLaunchCount > 1) {
      console.warn(`DesktopSessionManager: WARNING - Multiple instances detected (${postLaunchCount}), expected 1`);
    }

    return driver;
  }

  /**
   * Wait for a window to appear by process name using a Root desktop session.
   * Returns the hex window handle (e.g. "0x1A2B3C") for appTopLevelWindow.
   */
  private async waitForWindowHandle(exeName: string, timeout: number): Promise<string> {
    const pollInterval = 1000;
    const startTime = Date.now();
    const baseName = exeName.replace(/\.exe$/i, '');

    while (Date.now() - startTime < timeout) {
      try {
        // Use PowerShell to get the MainWindowHandle of the process
        const result = execSync(
          `powershell -Command "(Get-Process -Name '${baseName}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle"`,
          { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }
        ).trim();

        if (result && result !== '0' && result !== '') {
          // Convert decimal handle to hex format for Appium
          const decimalHandle = parseInt(result, 10);
          if (!isNaN(decimalHandle) && decimalHandle > 0) {
            const hexHandle = `0x${decimalHandle.toString(16).toUpperCase()}`;
            return hexHandle;
          }
        }
      } catch {
        // Process not ready yet
      }

      await new Promise(resolve => setTimeout(resolve, pollInterval));
    }

    throw new Error(`Timed out waiting for ${exeName} window to appear after ${timeout}ms`);
  }

  /**
   * Force kill all instances using multiple methods
   */
  private async forceKillAll(exeName: string): Promise<void> {
    // Kill by exact image name — safe and precise
    try {
      execSync(`taskkill /F /T /IM "${exeName}" 2>nul`, { stdio: 'ignore' });
    } catch {}

    // NOTE: Do NOT use `taskkill` with window title matching here.
    // Window-title filters are imprecise and can kill unrelated apps.

    // Fallback: WMIC by exact process name
    try {
      execSync(`wmic process where "name='${exeName}'" delete 2>nul`, { stdio: 'ignore' });
    } catch {}

    // Fallback: PowerShell by exact process name (without wildcard)
    try {
      const baseName = exeName.replace('.exe', '');
      execSync(`powershell -Command "Get-Process -Name '${baseName}' -ErrorAction SilentlyContinue | Stop-Process -Force" 2>nul`, { stdio: 'ignore' });
    } catch {}
  }

  /**
   * Ensure ALL instances of the process are terminated
   */
  private async ensureAllInstancesTerminated(exeName: string): Promise<void> {
    console.log(`DesktopSessionManager: Ensuring ALL instances of ${exeName} are terminated...`);

    let initialCount = await this.getProcessCount(exeName);
    console.log(`DesktopSessionManager: Found ${initialCount} instance(s) of ${exeName}`);

    if (initialCount === 0) {
      console.log(`DesktopSessionManager: No instances to terminate`);
      return;
    }

    const maxAttempts = 10;
    const timeoutMs = 10000;
    const startTime = Date.now();

    for (let attempt = 1; attempt <= maxAttempts && Date.now() - startTime < timeoutMs; attempt++) {
      try {
        execSync(`taskkill /F /T /IM "${exeName}" 2>nul`, { stdio: 'ignore' });
      } catch {
        // Process may not exist
      }

      await new Promise(resolve => setTimeout(resolve, 1000));

      const currentCount = await this.getProcessCount(exeName);
      console.log(`DesktopSessionManager: Attempt ${attempt} - ${currentCount} instance(s) remaining`);

      if (currentCount === 0) {
        console.log(`DesktopSessionManager: All instances of ${exeName} terminated successfully`);
        await new Promise(resolve => setTimeout(resolve, 1000));
        return;
      }

      // Additional kill attempt for stubborn processes — by exact image name only.
      // Do NOT use WINDOWTITLE filter: it can kill VS Code or other editors.
      try {
        execSync(`taskkill /F /T /IM "${exeName}" 2>nul`, { stdio: 'ignore' });
      } catch {
        // Ignore
      }
    }

    try {
      execSync(`wmic process where "name='${exeName}'" delete 2>nul`, { stdio: 'ignore' });
      await new Promise(resolve => setTimeout(resolve, 1000));
    } catch {
      // WMIC may not be available
    }

    const finalCount = await this.getProcessCount(exeName);
    if (finalCount > 0) {
      console.warn(`DesktopSessionManager: WARNING - ${finalCount} instance(s) of ${exeName} still running!`);
    } else {
      console.log(`DesktopSessionManager: All instances terminated after aggressive cleanup`);
    }
  }

  /**
   * Get count of running processes by name
   */
  private async getProcessCount(exeName: string): Promise<number> {
    try {
      const result = execSync(`tasklist /FI "IMAGENAME eq ${exeName}" /NH 2>nul`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      });

      if (result.toLowerCase().includes('no tasks')) {
        return 0;
      }

      const lines = result.split('\n').filter(line =>
        line.toLowerCase().includes(exeName.toLowerCase()) &&
        !line.toLowerCase().includes('info:')
      );

      return lines.length;
    } catch {
      return 0;
    }
  }

  /**
   * Attach to a running application window
   */
  async attachToWindow(windowHandle: string): Promise<DesktopDriverAdapter> {
    return this.createSession({
      appTopLevelWindow: windowHandle,
    });
  }

  /**
   * Attach to Root (Desktop) session for window discovery
   */
  async attachToDesktop(): Promise<DesktopDriverAdapter> {
    return this.createSession({
      appTopLevelWindow: '0x1', // Root window handle
    });
  }

  /**
   * Get session by ID
   */
  getSession(sessionId: string): SessionInfo | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Get all active sessions
   */
  getAllSessions(): SessionInfo[] {
    return Array.from(this.sessions.values());
  }

  /**
   * Close a specific session
   */
  async closeSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session) {
      await session.driver.close();
      this.sessions.delete(sessionId);
      console.log(`DesktopSessionManager: Closed session ${sessionId}`);
    }
  }

  /**
   * Close all sessions
   */
  async closeAll(): Promise<void> {
    const closePromises = Array.from(this.sessions.keys()).map((id) => this.closeSession(id));
    await Promise.all(closePromises);

    if (this.serverConfig.autoStop) {
      await this.stopServer();
    }
  }

  /**
   * Find window handle by window title
   */
  async findWindowByTitle(title: string): Promise<string | null> {
    const desktopSession = await this.attachToDesktop();

    try {
      const windowExists = await desktopSession.exists(`xpath=//Window[contains(@Name, "${title}")]`);

      if (windowExists) {
        const handle = await desktopSession.getAttribute(
          `xpath=//Window[contains(@Name, "${title}")]`,
          'NativeWindowHandle'
        );
        return handle;
      }

      return null;
    } finally {
      await desktopSession.close();
    }
  }

  /**
   * Get the Appium server manager instance
   */
  getAppiumServer(): AppiumServerManager {
    return this.appiumServer;
  }
}

/**
 * Convenience function to get default session manager
 */
export function getDesktopSessionManager(config?: DesktopServerConfig): DesktopSessionManager {
  return DesktopSessionManager.getInstance(config);
}
