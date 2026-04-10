/**
 * Driver Factory
 *
 * Factory for creating automation drivers based on context (web or desktop).
 * Supports app-based driver resolution from execution mode configuration.
 *
 * @module shared/core/drivers/DriverFactory
 */

import { Page } from '@playwright/test';
import { AutomationDriver } from './interfaces/AutomationDriver';
import { DriverError, DriverErrorCode } from './interfaces/DriverError';
import { WebDriverAdapter } from './web/WebDriverAdapter';
import { DesktopDriverAdapter, type DesktopAppConfig } from './desktop/DesktopDriverAdapter';
import { DesktopSessionManager } from './desktop/DesktopSessionManager';
import type { AppName, ExecutionModeConfig } from '../../types/config.types';

/**
 * Automation context type
 */
export type AutomationContext = 'web' | 'desktop' | 'hybrid';

/**
 * Driver configuration
 */
export interface DriverConfig {
  /** Automation context */
  context: AutomationContext;
  /** Default timeout in ms */
  timeout?: number;
  /** Playwright page (for web) */
  page?: Page;
  /** Desktop app configuration (for desktop) */
  desktopApp?: DesktopAppConfig;
}

/**
 * App-based driver configuration
 */
export interface AppDriverConfig {
  /** Application name */
  app: AppName;
  /** Playwright page (for web apps) */
  page?: Page;
  /** Override timeout */
  timeout?: number;
  /** Override app path (for desktop) */
  appPath?: string;
  /** App arguments (for desktop) */
  appArguments?: string;
}

/**
 * Driver registry entry
 */
interface DriverEntry {
  id: string;
  driver: AutomationDriver;
  app?: AppName;
  context: AutomationContext;
  createdAt: Date;
}

/**
 * Execution mode resolver function type
 */
type ExecutionModeResolver = {
  getExecutionMode: (app: AppName) => ExecutionModeConfig;
  resolveExecutionModeFromEnv: () => ExecutionModeConfig | null;
  isValidApp: (app: string) => app is AppName;
  getSupportedApps: () => AppName[];
};

/**
 * Driver Factory for creating context-aware automation drivers
 *
 * Supports both direct configuration and app-based resolution.
 */
export class DriverFactory {
  private static webDrivers: Map<string, DriverEntry> = new Map();
  private static desktopDrivers: Map<string, DriverEntry> = new Map();
  private static currentApp: AppName | null = null;
  private static executionModeResolver: ExecutionModeResolver | null = null;

  /**
   * Set the execution mode resolver (for app-based driver creation)
   */
  static setExecutionModeResolver(resolver: ExecutionModeResolver): void {
    this.executionModeResolver = resolver;
  }

  /**
   * Create a web driver
   */
  static createWebDriver(page: Page, options?: { timeout?: number; app?: AppName }): WebDriverAdapter {
    const driver = new WebDriverAdapter(page, options);
    const id = `web-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    this.webDrivers.set(id, {
      id,
      driver,
      app: options?.app,
      context: 'web',
      createdAt: new Date(),
    });

    return driver;
  }

  /**
   * Create a desktop driver
   */
  static async createDesktopDriver(
    config: DesktopAppConfig,
    app?: AppName
  ): Promise<DesktopDriverAdapter> {
    const sessionManager = DesktopSessionManager.getInstance();
    const driver = await sessionManager.createSession(config);
    const id = `desktop-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    this.desktopDrivers.set(id, {
      id,
      driver,
      app,
      context: 'desktop',
      createdAt: new Date(),
    });

    return driver;
  }

  /**
   * Create driver based on configuration
   */
  static async createDriver(config: DriverConfig): Promise<AutomationDriver> {
    switch (config.context) {
      case 'web':
        if (!config.page) {
          throw new DriverError(
            'Page is required for web context',
            DriverErrorCode.SESSION_CREATION_FAILED,
            'web',
            false
          );
        }
        return this.createWebDriver(config.page, { timeout: config.timeout });

      case 'desktop':
        if (!config.desktopApp) {
          throw new DriverError(
            'Desktop app config is required for desktop context',
            DriverErrorCode.SESSION_CREATION_FAILED,
            'desktop',
            false
          );
        }
        return await this.createDesktopDriver(config.desktopApp);

      case 'hybrid':
        throw new DriverError(
          'Hybrid context requires separate web and desktop drivers. Use createForApp() or createHybridManager()',
          DriverErrorCode.INVALID_LOCATOR,
          'desktop',
          false
        );

      default:
        throw new DriverError(
          `Unknown context "${config.context}"`,
          DriverErrorCode.ACTION_FAILED,
          'desktop',
          false
        );
    }
  }

  /**
   * Create driver for a specific application
   *
   * Resolves configuration from execution mode and creates appropriate driver.
   * Requires setExecutionModeResolver() to be called first.
   *
   * @param config - App-based driver configuration
   * @returns Created driver
   */
  static async createForApp(config: AppDriverConfig): Promise<AutomationDriver> {
    if (!this.executionModeResolver) {
      throw new DriverError(
        'Execution mode resolver not set. Call DriverFactory.setExecutionModeResolver() first.',
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    }

    const { getExecutionMode, isValidApp, getSupportedApps } = this.executionModeResolver;

    if (!isValidApp(config.app)) {
      throw new DriverError(
        `Unknown app: ${config.app}. Valid apps: ${getSupportedApps().join(', ')}`,
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    }

    const mode = getExecutionMode(config.app);
    this.currentApp = config.app;

    if (mode.context === 'web') {
      if (!config.page) {
        throw new DriverError(
          `Page is required for web app: ${config.app}`,
          DriverErrorCode.SESSION_CREATION_FAILED,
          'web',
          false
        );
      }
      return this.createWebDriver(config.page, {
        timeout: config.timeout || mode.defaultTimeout,
        app: config.app,
      });
    }

    if (mode.context === 'desktop') {
      const appPath = config.appPath || mode.appPath;
      if (!appPath) {
        throw new DriverError(
          `App path is required for desktop app: ${config.app}. Set ${config.app.toUpperCase()}_APP_PATH env var.`,
          DriverErrorCode.SESSION_CREATION_FAILED,
          'desktop',
          false
        );
      }

      return await this.createDesktopDriver(
        {
          appPath,
          appArguments: config.appArguments,
          timeout: config.timeout || mode.defaultTimeout,
        },
        config.app
      );
    }

    throw new DriverError(
      `Unsupported context for app: ${config.app}`,
      DriverErrorCode.SESSION_CREATION_FAILED,
      'desktop',
      false
    );
  }

  /**
   * Create driver from environment configuration
   *
   * Uses TARGET_APP env var to determine which app to create driver for.
   * Requires setExecutionModeResolver() to be called first.
   */
  static async createFromEnv(options?: { page?: Page }): Promise<AutomationDriver> {
    if (!this.executionModeResolver) {
      throw new DriverError(
        'Execution mode resolver not set. Call DriverFactory.setExecutionModeResolver() first.',
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    }

    const { resolveExecutionModeFromEnv, getSupportedApps } = this.executionModeResolver;
    const mode = resolveExecutionModeFromEnv();

    if (!mode) {
      throw new DriverError(
        'TARGET_APP environment variable not set or invalid. ' +
          `Valid apps: ${getSupportedApps().join(', ')}`,
        DriverErrorCode.SESSION_CREATION_FAILED,
        'desktop',
        false
      );
    }

    return this.createForApp({
      app: mode.app,
      page: options?.page,
    });
  }

  /**
   * Get current app name
   */
  static getCurrentApp(): AppName | null {
    return this.currentApp;
  }

  /**
   * Get execution mode for current or specified app
   */
  static getMode(app?: AppName): ExecutionModeConfig {
    if (!this.executionModeResolver) {
      throw new DriverError(
        'Execution mode resolver not set',
        DriverErrorCode.SESSION_NOT_INITIALIZED,
        'desktop',
        false
      );
    }

    const targetApp = app || this.currentApp;
    if (!targetApp) {
      throw new DriverError(
        'No app specified and no current app set',
        DriverErrorCode.SESSION_NOT_INITIALIZED,
        'desktop',
        false
      );
    }
    return this.executionModeResolver.getExecutionMode(targetApp);
  }

  /**
   * Get driver by type
   */
  static getDriver(type: 'web' | 'desktop', id?: string): AutomationDriver | undefined {
    const registry = type === 'web' ? this.webDrivers : this.desktopDrivers;

    if (id) {
      return registry.get(id)?.driver;
    }

    // Return most recent driver
    const entries = Array.from(registry.values());
    return entries[entries.length - 1]?.driver;
  }

  /**
   * Get driver by app name
   */
  static getDriverByApp(app: AppName): AutomationDriver | undefined {
    // Check web drivers
    for (const entry of this.webDrivers.values()) {
      if (entry.app === app) {
        return entry.driver;
      }
    }

    // Check desktop drivers
    for (const entry of this.desktopDrivers.values()) {
      if (entry.app === app) {
        return entry.driver;
      }
    }

    return undefined;
  }

  /**
   * Get all drivers of a type
   */
  static getAllDrivers(type: 'web' | 'desktop'): DriverEntry[] {
    const registry = type === 'web' ? this.webDrivers : this.desktopDrivers;
    return Array.from(registry.values());
  }

  /**
   * Close a specific driver by ID
   */
  static async closeDriver(id: string): Promise<void> {
    // Try web drivers
    let entry = this.webDrivers.get(id);
    if (entry) {
      await entry.driver.close();
      this.webDrivers.delete(id);
      return;
    }

    // Try desktop drivers
    entry = this.desktopDrivers.get(id);
    if (entry) {
      await entry.driver.close();
      this.desktopDrivers.delete(id);
    }
  }

  /**
   * Close all drivers
   */
  static async closeAll(): Promise<void> {
    // Close web drivers
    for (const entry of this.webDrivers.values()) {
      try {
        await entry.driver.close();
      } catch (error) {
        console.warn(`DriverFactory: Error closing web driver ${entry.id}:`, error);
      }
    }
    this.webDrivers.clear();

    // Close desktop drivers (handled by session manager)
    try {
      await DesktopSessionManager.getInstance().closeAll();
    } catch (error) {
      console.warn('DriverFactory: Error closing desktop session manager:', error);
    }
    this.desktopDrivers.clear();

    this.currentApp = null;
  }

  /**
   * Close drivers by type
   */
  static async closeByType(type: 'web' | 'desktop'): Promise<void> {
    if (type === 'web') {
      for (const entry of this.webDrivers.values()) {
        try {
          await entry.driver.close();
        } catch (error) {
          console.warn(`DriverFactory: Error closing web driver ${entry.id}:`, error);
        }
      }
      this.webDrivers.clear();
    } else {
      try {
        await DesktopSessionManager.getInstance().closeAll();
      } catch (error) {
        console.warn('DriverFactory: Error closing desktop session manager:', error);
      }
      this.desktopDrivers.clear();
    }
  }

  /**
   * Close drivers for a specific app
   */
  static async closeByApp(app: AppName): Promise<void> {
    // Close matching web drivers
    for (const [id, entry] of this.webDrivers.entries()) {
      if (entry.app === app) {
        try {
          await entry.driver.close();
        } catch (error) {
          console.warn(`DriverFactory: Error closing web driver ${id}:`, error);
        }
        this.webDrivers.delete(id);
      }
    }

    // Close matching desktop drivers
    for (const [id, entry] of this.desktopDrivers.entries()) {
      if (entry.app === app) {
        try {
          await entry.driver.close();
        } catch (error) {
          console.warn(`DriverFactory: Error closing desktop driver ${id}:`, error);
        }
        this.desktopDrivers.delete(id);
      }
    }

    if (this.currentApp === app) {
      this.currentApp = null;
    }
  }

  /**
   * Get driver statistics
   */
  static getStats(): {
    web: number;
    desktop: number;
    currentApp: AppName | null;
    apps: AppName[];
  } {
    const apps = new Set<AppName>();

    for (const entry of this.webDrivers.values()) {
      if (entry.app) apps.add(entry.app);
    }
    for (const entry of this.desktopDrivers.values()) {
      if (entry.app) apps.add(entry.app);
    }

    return {
      web: this.webDrivers.size,
      desktop: this.desktopDrivers.size,
      currentApp: this.currentApp,
      apps: Array.from(apps),
    };
  }

  /**
   * Reset factory state (for testing)
   */
  static reset(): void {
    this.webDrivers.clear();
    this.desktopDrivers.clear();
    this.currentApp = null;
    this.executionModeResolver = null;
    DesktopSessionManager.resetInstance();
  }
}

/**
 * Hybrid Driver Manager
 *
 * Manages both web and desktop drivers for hybrid test scenarios.
 */
export class HybridDriverManager {
  private webDriver: WebDriverAdapter | null = null;
  private desktopDriver: DesktopDriverAdapter | null = null;
  private currentContext: 'web' | 'desktop' = 'web';

  /**
   * Set web driver
   */
  setWebDriver(driver: WebDriverAdapter): void {
    this.webDriver = driver;
  }

  /**
   * Set desktop driver
   */
  setDesktopDriver(driver: DesktopDriverAdapter): void {
    this.desktopDriver = driver;
  }

  /**
   * Get web driver
   */
  getWebDriver(): WebDriverAdapter {
    if (!this.webDriver) {
      throw new DriverError(
        'Web driver not initialized',
        DriverErrorCode.SESSION_NOT_INITIALIZED,
        'web',
        false
      );
    }
    return this.webDriver;
  }

  /**
   * Get desktop driver
   */
  getDesktopDriver(): DesktopDriverAdapter {
    if (!this.desktopDriver) {
      throw new DriverError(
        'Desktop driver not initialized',
        DriverErrorCode.SESSION_NOT_INITIALIZED,
        'desktop',
        false
      );
    }
    return this.desktopDriver;
  }

  /**
   * Get current active driver
   */
  getCurrentDriver(): AutomationDriver {
    return this.currentContext === 'web' ? this.getWebDriver() : this.getDesktopDriver();
  }

  /**
   * Switch context
   */
  switchContext(context: 'web' | 'desktop'): void {
    this.currentContext = context;
  }

  /**
   * Get current context
   */
  getContext(): 'web' | 'desktop' {
    return this.currentContext;
  }

  /**
   * Execute action on web driver
   */
  async onWeb<T>(action: (driver: WebDriverAdapter) => Promise<T>): Promise<T> {
    return await action(this.getWebDriver());
  }

  /**
   * Execute action on desktop driver
   */
  async onDesktop<T>(action: (driver: DesktopDriverAdapter) => Promise<T>): Promise<T> {
    return await action(this.getDesktopDriver());
  }

  /**
   * Execute action on current context driver
   */
  async execute<T>(action: (driver: AutomationDriver) => Promise<T>): Promise<T> {
    return await action(this.getCurrentDriver());
  }

  /**
   * Check if both drivers are initialized
   */
  isFullyInitialized(): boolean {
    return this.webDriver !== null && this.desktopDriver !== null;
  }

  /**
   * Get initialization status
   */
  getStatus(): { web: boolean; desktop: boolean; currentContext: 'web' | 'desktop' } {
    return {
      web: this.webDriver !== null,
      desktop: this.desktopDriver !== null,
      currentContext: this.currentContext,
    };
  }

  /**
   * Close all drivers
   */
  async close(): Promise<void> {
    if (this.webDriver) {
      try {
        await this.webDriver.close();
      } catch (error) {
        console.warn('HybridDriverManager: Error closing web driver:', error);
      }
      this.webDriver = null;
    }

    if (this.desktopDriver) {
      try {
        await this.desktopDriver.close();
      } catch (error) {
        console.warn('HybridDriverManager: Error closing desktop driver:', error);
      }
      this.desktopDriver = null;
    }
  }
}

/**
 * Create a hybrid driver manager with pre-initialized drivers
 */
export async function createHybridManager(config: {
  page: Page;
  desktopApp: DesktopAppConfig;
  initialContext?: 'web' | 'desktop';
}): Promise<HybridDriverManager> {
  const manager = new HybridDriverManager();

  const webDriver = DriverFactory.createWebDriver(config.page);
  manager.setWebDriver(webDriver);

  const desktopDriver = await DriverFactory.createDesktopDriver(config.desktopApp);
  manager.setDesktopDriver(desktopDriver);

  if (config.initialContext) {
    manager.switchContext(config.initialContext);
  }

  return manager;
}
