/**
 * Environment Configuration
 *
 * Provides strongly-typed access to environment-specific configuration.
 * Supports runtime environment switching via PLAYWRIGHT_ENV environment variable.
 *
 * Usage:
 *   const env = EnvironmentConfig.getInstance();
 *   await page.goto(env.baseUrl);
 *   const auth = env.getAuthConfig();
 */

export type EnvironmentName = string;

export interface AuthConfig {
  username: string;
  password: string;
}

export interface EnvironmentSettings {
  baseUrl: string;
  apiBaseUrl: string;
  defaultTimeout: number;
  authRequired: boolean;
}

interface EnvironmentMap {
  [key: string]: EnvironmentSettings;
}

const ENVIRONMENTS: EnvironmentMap = {
  local: {
    baseUrl: process.env.BASE_URL || 'http://localhost:3000',
    apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:3000/api',
    defaultTimeout: 30000,
    authRequired: false,
  },
  dev: {
    baseUrl: process.env.DEV_URL || '',
    apiBaseUrl: process.env.DEV_API_URL || '',
    defaultTimeout: 30000,
    authRequired: true,
  },
  staging: {
    baseUrl: process.env.STAGING_URL || '',
    apiBaseUrl: process.env.STAGING_API_URL || '',
    defaultTimeout: 30000,
    authRequired: true,
  },
  prod: {
    baseUrl: process.env.PROD_URL || '',
    apiBaseUrl: process.env.PROD_API_URL || '',
    defaultTimeout: 30000,
    authRequired: true,
  },
};

/**
 * Register a custom environment at runtime.
 * Useful for adding app-specific environments without modifying this file.
 */
export function registerEnvironment(name: string, settings: EnvironmentSettings): void {
  ENVIRONMENTS[name] = settings;
}

/**
 * Singleton class for environment configuration management
 */
export class EnvironmentConfig {
  private static instance: EnvironmentConfig;
  private currentEnvironment: string;
  private settings: EnvironmentSettings;

  private constructor() {
    const envName = process.env.PLAYWRIGHT_ENV || 'local';
    this.currentEnvironment = this.validateEnvironment(envName);
    this.settings = ENVIRONMENTS[this.currentEnvironment];
  }

  /**
   * Get singleton instance
   */
  static getInstance(): EnvironmentConfig {
    if (!EnvironmentConfig.instance) {
      EnvironmentConfig.instance = new EnvironmentConfig();
    }
    return EnvironmentConfig.instance;
  }

  /**
   * Reset instance (useful for testing)
   */
  static resetInstance(): void {
    EnvironmentConfig.instance = undefined as unknown as EnvironmentConfig;
  }

  /**
   * Validate environment name
   */
  private validateEnvironment(env: string): string {
    if (!ENVIRONMENTS[env]) {
      console.warn(`Unknown environment "${env}", falling back to "local"`);
      return 'local';
    }
    return env;
  }

  /**
   * Get current environment name
   */
  get environmentName(): string {
    return this.currentEnvironment;
  }

  /**
   * Get base URL for current environment
   */
  get baseUrl(): string {
    return this.settings.baseUrl;
  }

  /**
   * Get API base URL for current environment
   */
  get apiBaseUrl(): string {
    return this.settings.apiBaseUrl;
  }

  /**
   * Get default timeout for current environment
   */
  get defaultTimeout(): number {
    return this.settings.defaultTimeout;
  }

  /**
   * Check if authentication is required
   */
  get authRequired(): boolean {
    return this.settings.authRequired;
  }

  /**
   * Get authentication configuration from environment variables
   * Credentials should NOT be stored in code - use environment variables
   */
  getAuthConfig(): AuthConfig {
    const username = process.env.TEST_USERNAME;
    const password = process.env.TEST_PASSWORD;

    if (!username || !password) {
      console.warn(
        'Authentication credentials not found in environment variables. ' +
        'Set TEST_USERNAME and TEST_PASSWORD environment variables.'
      );
    }

    return {
      username: username || '',
      password: password || '',
    };
  }

  /**
   * Get full settings object
   */
  getSettings(): Readonly<EnvironmentSettings> {
    return Object.freeze({ ...this.settings });
  }

  /**
   * Check if running in CI environment
   */
  isCI(): boolean {
    return process.env.CI === 'true';
  }

  /**
   * Check if running in production environment
   */
  isProduction(): boolean {
    return this.currentEnvironment === 'prod';
  }

  /**
   * Build API URL
   */
  buildApiUrl(endpoint: string): string {
    return `${this.apiBaseUrl}${endpoint}`;
  }
}

// Export singleton instance for convenience
export const envConfig = EnvironmentConfig.getInstance();
