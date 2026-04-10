/**
 * Execution Mode Resolver
 *
 * Resolves and validates execution mode based on:
 * 1. CLI arguments (highest priority)
 * 2. Environment variables
 * 3. Feature file tags
 * 4. Default (lowest priority)
 *
 * @module config/execution/ExecutionModeResolver
 */

import {
  AppName,
  ExecutionModeConfig,
  EXECUTION_MODES,
  getExecutionMode,
  validateEnvVars,
  getDefaultApp,
  isValidApp,
} from './ExecutionMode';

/**
 * Resolution source tracking
 */
export type ResolutionSource = 'cli' | 'env' | 'tag' | 'default';

/**
 * Resolved execution information
 */
export interface ResolvedExecution {
  /** Resolved execution mode configuration */
  mode: ExecutionModeConfig;
  /** How the mode was determined */
  source: ResolutionSource;
  /** Warning messages */
  warnings: string[];
  /** Error messages */
  errors: string[];
}

/**
 * Resolution options
 */
export interface ResolutionOptions {
  /** App specified via CLI */
  cliApp?: string;
  /** App specified via environment */
  envApp?: string;
  /** Feature tags for detection */
  featureTags?: string[];
}

/**
 * Execution Mode Resolver
 *
 * Provides methods to resolve execution mode from various sources
 * with proper priority handling and validation.
 */
export class ExecutionModeResolver {
  private defaultApp: AppName;

  constructor(defaultApp?: AppName) {
    this.defaultApp = defaultApp || getDefaultApp();
  }

  /**
   * Resolve execution mode from all sources
   * @param options - Resolution options
   * @returns Resolved execution information
   */
  resolve(options: ResolutionOptions = {}): ResolvedExecution {
    const warnings: string[] = [];
    const errors: string[] = [];
    let mode: ExecutionModeConfig;
    let source: ResolutionSource = 'default';

    // Priority 1: CLI argument
    if (options.cliApp) {
      const app = options.cliApp.toLowerCase();
      if (isValidApp(app)) {
        mode = getExecutionMode(app);
        source = 'cli';
      } else {
        errors.push(`Invalid CLI app: ${options.cliApp}. Valid apps: ${Object.keys(EXECUTION_MODES).join(', ')}`);
        mode = getExecutionMode(this.defaultApp);
      }
    }
    // Priority 2: Environment variable
    else if (options.envApp || process.env.TARGET_APP) {
      const app = (options.envApp || process.env.TARGET_APP)?.toLowerCase();
      if (app && isValidApp(app)) {
        mode = getExecutionMode(app);
        source = 'env';
      } else {
        warnings.push(`Invalid TARGET_APP env var: ${app}, using default (${this.defaultApp})`);
        mode = getExecutionMode(this.defaultApp);
      }
    }
    // Priority 3: Feature tags
    else if (options.featureTags?.length) {
      const detectedApp = this.detectAppFromTags(options.featureTags);
      if (detectedApp) {
        mode = getExecutionMode(detectedApp);
        source = 'tag';
      } else {
        mode = getExecutionMode(this.defaultApp);
      }
    }
    // Default fallback
    else {
      mode = getExecutionMode(this.defaultApp);
    }

    // Validate environment variables
    const envValidation = validateEnvVars(mode);
    if (!envValidation.valid) {
      warnings.push(
        `Missing env vars for ${mode.app}: ${envValidation.missing.join(', ')}`
      );
    }

    // Platform validation for desktop
    if (mode.context === 'desktop' && process.platform !== 'win32') {
      errors.push(
        `Desktop mode (${mode.app}) requires Windows platform. Current: ${process.platform}`
      );
    }

    return { mode, source, warnings, errors };
  }

  /**
   * Detect app from feature tags
   * @param tags - Feature tags to check
   * @returns Detected app name or null
   */
  private detectAppFromTags(tags: string[]): AppName | null {
    const normalizedTags = tags.map((t) => t.toLowerCase().replace('@', ''));

    for (const [app, config] of Object.entries(EXECUTION_MODES)) {
      const appTags = config.includeTags.map((t) =>
        t.toLowerCase().replace('@', '')
      );
      if (normalizedTags.some((t) => appTags.includes(t))) {
        return app as AppName;
      }
    }

    return null;
  }

  /**
   * Get a formatted execution summary for logging
   * @param resolved - Resolved execution information
   * @returns Formatted summary string
   */
  getExecutionSummary(resolved: ResolvedExecution): string {
    const { mode, source, warnings, errors } = resolved;
    const lines = [
      '',
      '╔══════════════════════════════════════════════════════════╗',
      '║              EXECUTION MODE CONFIGURATION                ║',
      '╠══════════════════════════════════════════════════════════╣',
      `║  App:          ${mode.app.padEnd(40)}║`,
      `║  Context:      ${mode.context.padEnd(40)}║`,
      `║  Framework:    ${mode.framework.padEnd(40)}║`,
      `║  Source:       ${source.padEnd(40)}║`,
      `║  Max Workers:  ${String(mode.maxWorkers).padEnd(40)}║`,
      `║  Timeout:      ${(mode.defaultTimeout + 'ms').padEnd(40)}║`,
      '╚══════════════════════════════════════════════════════════╝',
    ];

    if (warnings.length > 0) {
      lines.push('');
      lines.push('⚠️  Warnings:');
      warnings.forEach((w) => lines.push(`    - ${w}`));
    }

    if (errors.length > 0) {
      lines.push('');
      lines.push('❌ Errors:');
      errors.forEach((e) => lines.push(`    - ${e}`));
    }

    lines.push('');
    return lines.join('\n');
  }

  /**
   * Check if resolution has critical errors
   * @param resolved - Resolved execution information
   * @returns true if there are errors
   */
  hasErrors(resolved: ResolvedExecution): boolean {
    return resolved.errors.length > 0;
  }

  /**
   * Get the current execution context from environment
   */
  static getCurrentContext(): 'web' | 'desktop' | 'hybrid' {
    const mode = process.env.AUTOMATION_MODE?.toLowerCase();
    if (mode === 'desktop') return 'desktop';
    if (mode === 'hybrid') return 'hybrid';
    return 'web';
  }

  /**
   * Get the current target app from environment
   */
  static getCurrentApp(): AppName {
    const app = process.env.TARGET_APP?.toLowerCase();
    if (app && isValidApp(app)) {
      return app;
    }
    return getDefaultApp();
  }
}

/**
 * Singleton resolver instance
 */
let resolverInstance: ExecutionModeResolver | null = null;

/**
 * Get the singleton resolver instance
 */
export function getResolver(): ExecutionModeResolver {
  if (!resolverInstance) {
    resolverInstance = new ExecutionModeResolver();
  }
  return resolverInstance;
}

/**
 * Resolve execution mode using default resolver
 */
export function resolveExecution(
  options?: ResolutionOptions
): ResolvedExecution {
  return getResolver().resolve(options);
}
