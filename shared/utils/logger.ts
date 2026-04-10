/**
 * Logger Utility
 *
 * Centralized logging for the automation framework.
 * Supports multiple log levels and configurable output.
 *
 * @module shared/utils/logger
 */

/**
 * Log levels
 */
export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  NONE = 4,
}

/**
 * Log entry
 */
export interface LogEntry {
  timestamp: Date;
  level: LogLevel;
  category: string;
  message: string;
  data?: unknown;
}

/**
 * Logger configuration
 */
export interface LoggerConfig {
  level: LogLevel;
  prefix?: string;
  includeTimestamp?: boolean;
  outputToConsole?: boolean;
}

/**
 * Default logger configuration
 */
const DEFAULT_CONFIG: LoggerConfig = {
  level: LogLevel.INFO,
  prefix: '',
  includeTimestamp: true,
  outputToConsole: true,
};

/**
 * Logger class
 */
export class Logger {
  private config: LoggerConfig;
  private category: string;
  private logs: LogEntry[] = [];

  constructor(category: string, config: Partial<LoggerConfig> = {}) {
    this.category = category;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Log a debug message
   */
  debug(message: string, data?: unknown): void {
    this.log(LogLevel.DEBUG, message, data);
  }

  /**
   * Log an info message
   */
  info(message: string, data?: unknown): void {
    this.log(LogLevel.INFO, message, data);
  }

  /**
   * Log a warning message
   */
  warn(message: string, data?: unknown): void {
    this.log(LogLevel.WARN, message, data);
  }

  /**
   * Log an error message
   */
  error(message: string, data?: unknown): void {
    this.log(LogLevel.ERROR, message, data);
  }

  /**
   * Log a step in the test execution
   */
  step(stepName: string, data?: unknown): void {
    this.info(`STEP: ${stepName}`, data);
  }

  /**
   * Log an action (click, fill, etc.)
   */
  action(actionName: string, target: string, data?: unknown): void {
    this.debug(`ACTION: ${actionName} -> ${target}`, data);
  }

  /**
   * Log an assertion
   */
  assertion(description: string, passed: boolean, data?: unknown): void {
    if (passed) {
      this.debug(`ASSERT PASS: ${description}`, data);
    } else {
      this.error(`ASSERT FAIL: ${description}`, data);
    }
  }

  /**
   * Log with specific level
   */
  private log(level: LogLevel, message: string, data?: unknown): void {
    if (level < this.config.level) {
      return;
    }

    const entry: LogEntry = {
      timestamp: new Date(),
      level,
      category: this.category,
      message,
      data,
    };

    this.logs.push(entry);

    if (this.config.outputToConsole) {
      this.outputToConsole(entry);
    }
  }

  /**
   * Output log entry to console
   */
  private outputToConsole(entry: LogEntry): void {
    const prefix = this.config.prefix ? `[${this.config.prefix}] ` : '';
    const timestamp = this.config.includeTimestamp
      ? `[${entry.timestamp.toISOString()}] `
      : '';
    const levelStr = LogLevel[entry.level].padEnd(5);
    const message = `${timestamp}${prefix}[${entry.category}] ${levelStr} ${entry.message}`;

    switch (entry.level) {
      case LogLevel.DEBUG:
        console.debug(message, entry.data || '');
        break;
      case LogLevel.INFO:
        console.info(message, entry.data || '');
        break;
      case LogLevel.WARN:
        console.warn(message, entry.data || '');
        break;
      case LogLevel.ERROR:
        console.error(message, entry.data || '');
        break;
    }
  }

  /**
   * Get all log entries
   */
  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  /**
   * Get logs filtered by level
   */
  getLogsByLevel(level: LogLevel): LogEntry[] {
    return this.logs.filter(entry => entry.level === level);
  }

  /**
   * Clear all logs
   */
  clearLogs(): void {
    this.logs = [];
  }

  /**
   * Set the log level
   */
  setLevel(level: LogLevel): void {
    this.config.level = level;
  }
}

/**
 * Logger factory
 */
let globalLogLevel = LogLevel.INFO;

/**
 * Set global log level for all new loggers
 */
export function setGlobalLogLevel(level: LogLevel): void {
  globalLogLevel = level;
}

/**
 * Create a logger for a category
 */
export function createLogger(category: string, config?: Partial<LoggerConfig>): Logger {
  return new Logger(category, { level: globalLogLevel, ...config });
}

/**
 * Default shared logger instance
 */
export const logger = createLogger('Framework');
