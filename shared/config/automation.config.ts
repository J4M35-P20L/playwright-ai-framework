/**
 * Automation Configuration
 *
 * Configuration for automation execution modes (web, desktop, hybrid).
 */

export type ExecutionMode = 'web' | 'desktop' | 'hybrid';

export interface AutomationConfig {
  /** Execution mode */
  mode: ExecutionMode;

  /** Web automation settings */
  web: {
    /** Base URL for web tests */
    baseUrl?: string;
    /** Browser to use */
    browser?: 'chromium' | 'firefox' | 'webkit';
    /** Headless mode */
    headless?: boolean;
    /** Default timeout */
    timeout?: number;
  };

  /** Desktop automation settings */
  desktop: {
    /** WinAppDriver server URL */
    serverUrl?: string;
    /** Path to WinAppDriver executable */
    winAppDriverPath?: string;
    /** Auto-start server */
    autoStartServer?: boolean;
    /** Default timeout */
    timeout?: number;
    /** Default application path */
    defaultAppPath?: string;
  };

  /** Reporting settings */
  reporting: {
    /** Enable screenshots on failure */
    screenshotOnFailure?: boolean;
    /** Screenshot directory */
    screenshotDir?: string;
    /** Enable Allure reporting */
    allureEnabled?: boolean;
  };
}

/**
 * Default configuration
 */
const defaultConfig: AutomationConfig = {
  mode: 'web',
  web: {
    browser: 'chromium',
    headless: true,
    timeout: 30000,
  },
  desktop: {
    serverUrl: 'http://127.0.0.1:4723',
    winAppDriverPath: 'C:\\Program Files (x86)\\Windows Application Driver\\WinAppDriver.exe',
    autoStartServer: true,
    timeout: 30000,
  },
  reporting: {
    screenshotOnFailure: true,
    screenshotDir: 'test-results/screenshots',
    allureEnabled: true,
  },
};

/**
 * Get automation configuration
 * Merges environment variables with defaults
 */
export function getAutomationConfig(): AutomationConfig {
  const envMode = process.env.AUTOMATION_MODE as ExecutionMode | undefined;

  return {
    mode: envMode || defaultConfig.mode,
    web: {
      baseUrl: process.env.WEB_BASE_URL || defaultConfig.web.baseUrl,
      browser:
        (process.env.BROWSER as AutomationConfig['web']['browser']) ||
        defaultConfig.web.browser,
      headless: process.env.HEADLESS !== 'false',
      timeout: parseInt(process.env.WEB_TIMEOUT || '') || defaultConfig.web.timeout,
    },
    desktop: {
      serverUrl: process.env.WINAPPDRIVER_URL || defaultConfig.desktop.serverUrl,
      winAppDriverPath:
        process.env.WINAPPDRIVER_PATH || defaultConfig.desktop.winAppDriverPath,
      autoStartServer: process.env.AUTO_START_WINAPPDRIVER !== 'false',
      timeout: parseInt(process.env.DESKTOP_TIMEOUT || '') || defaultConfig.desktop.timeout,
      defaultAppPath: process.env.DESKTOP_APP_PATH,
    },
    reporting: {
      screenshotOnFailure: process.env.SCREENSHOT_ON_FAILURE !== 'false',
      screenshotDir: process.env.SCREENSHOT_DIR || defaultConfig.reporting.screenshotDir,
      allureEnabled: process.env.ALLURE_ENABLED !== 'false',
    },
  };
}

/**
 * Check if running in desktop mode
 */
export function isDesktopMode(): boolean {
  const mode = process.env.AUTOMATION_MODE;
  return mode === 'desktop' || mode === 'hybrid';
}

/**
 * Check if running in web mode
 */
export function isWebMode(): boolean {
  const mode = process.env.AUTOMATION_MODE;
  return mode === 'web' || mode === 'hybrid' || !mode;
}

/**
 * Check if running in hybrid mode
 */
export function isHybridMode(): boolean {
  return process.env.AUTOMATION_MODE === 'hybrid';
}

export { defaultConfig };
