/**
 * Logger Infrastructure
 *
 * Centralized logging system with structured output,
 * log levels, and correlation IDs for test tracing.
 *
 * @module shared/infrastructure/logging/Logger
 */

import * as fs from 'fs';
import * as path from 'path';

/**
 * Log levels
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

/**
 * Log level values for comparison
 */
const LOG_LEVEL_VALUES: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  fatal: 4,
};

/**
 * Log entry structure
 */
export interface LogEntry {
  /** Timestamp */
  timestamp: string;
  /** Log level */
  level: LogLevel;
  /** Logger name/category */
  logger: string;
  /** Log message */
  message: string;
  /** Correlation ID for tracing */
  correlationId?: string;
  /** Additional context */
  context?: Record<string, unknown>;
  /** Error details if applicable */
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
  /** Duration for performance logs */
  duration?: number;
  /** Tags for filtering */
  tags?: string[];
}

/**
 * Log output format
 */
export type LogFormat = 'json' | 'pretty' | 'compact';

/**
 * Log output destination
 */
export type LogDestination = 'console' | 'file' | 'both' | 'none';

/**
 * Logger configuration
 */
export interface LoggerConfig {
  /** Minimum log level */
  level: LogLevel;
  /** Output format */
  format: LogFormat;
  /** Output destination */
  destination: LogDestination;
  /** Log file path (if file destination) */
  filePath?: string;
  /** Include timestamps */
  timestamps?: boolean;
  /** Include correlation IDs */
  correlationIds?: boolean;
  /** Max file size in bytes before rotation */
  maxFileSize?: number;
  /** Max number of backup files */
  maxBackups?: number;
  /** Color output (console only) */
  colors?: boolean;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: LoggerConfig = {
  level: 'info',
  format: process.env.CI === 'true' ? 'json' : 'pretty',
  destination: 'console',
  timestamps: true,
  correlationIds: true,
  maxFileSize: 10 * 1024 * 1024, // 10MB
  maxBackups: 5,
  colors: process.stdout.isTTY ?? false,
};

/**
 * ANSI color codes
 */
const COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
};

/**
 * Level colors
 */
const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: COLORS.gray,
  info: COLORS.green,
  warn: COLORS.yellow,
  error: COLORS.red,
  fatal: COLORS.red + COLORS.bold,
};

/**
 * Level icons
 */
const LEVEL_ICONS: Record<LogLevel, string> = {
  debug: '🔍',
  info: 'ℹ️ ',
  warn: '⚠️ ',
  error: '❌',
  fatal: '💀',
};

/**
 * Logger class
 */
export class Logger {
  private readonly name: string;
  private readonly config: LoggerConfig;
  private correlationId?: string;
  private context: Record<string, unknown> = {};
  private fileStream?: fs.WriteStream;
  private currentFileSize = 0;

  constructor(name: string, config: Partial<LoggerConfig> = {}) {
    this.name = name;
    this.config = { ...DEFAULT_CONFIG, ...config };

    // Override from environment
    if (process.env.LOG_LEVEL) {
      this.config.level = process.env.LOG_LEVEL as LogLevel;
    }
    if (process.env.LOG_FORMAT) {
      this.config.format = process.env.LOG_FORMAT as LogFormat;
    }

    this.initFileStream();
  }

  /**
   * Initialize file stream if needed
   */
  private initFileStream(): void {
    if (
      (this.config.destination === 'file' || this.config.destination === 'both') &&
      this.config.filePath
    ) {
      const dir = path.dirname(this.config.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      this.fileStream = fs.createWriteStream(this.config.filePath, { flags: 'a' });

      if (fs.existsSync(this.config.filePath)) {
        this.currentFileSize = fs.statSync(this.config.filePath).size;
      }
    }
  }

  /**
   * Set correlation ID for tracing
   */
  setCorrelationId(id: string): void {
    this.correlationId = id;
  }

  /**
   * Clear correlation ID
   */
  clearCorrelationId(): void {
    this.correlationId = undefined;
  }

  /**
   * Set context that will be included in all logs
   */
  setContext(context: Record<string, unknown>): void {
    this.context = { ...this.context, ...context };
  }

  /**
   * Clear context
   */
  clearContext(): void {
    this.context = {};
  }

  /**
   * Create child logger with additional context
   */
  child(name: string, context?: Record<string, unknown>): Logger {
    const childLogger = new Logger(`${this.name}:${name}`, this.config);
    childLogger.correlationId = this.correlationId;
    childLogger.context = { ...this.context, ...context };
    return childLogger;
  }

  /**
   * Check if level should be logged
   */
  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVEL_VALUES[level] >= LOG_LEVEL_VALUES[this.config.level];
  }

  /**
   * Log at debug level
   */
  debug(message: string, context?: Record<string, unknown>): void {
    this.log('debug', message, context);
  }

  /**
   * Log at info level
   */
  info(message: string, context?: Record<string, unknown>): void {
    this.log('info', message, context);
  }

  /**
   * Log at warn level
   */
  warn(message: string, context?: Record<string, unknown>): void {
    this.log('warn', message, context);
  }

  /**
   * Log at error level
   */
  error(message: string, error?: Error | unknown, context?: Record<string, unknown>): void {
    const errorDetails = this.extractErrorDetails(error);
    this.log('error', message, { ...context, ...errorDetails });
  }

  /**
   * Log at fatal level
   */
  fatal(message: string, error?: Error | unknown, context?: Record<string, unknown>): void {
    const errorDetails = this.extractErrorDetails(error);
    this.log('fatal', message, { ...context, ...errorDetails });
  }

  /**
   * Log performance metric
   */
  perf(operation: string, duration: number, context?: Record<string, unknown>): void {
    this.log('info', `${operation} completed`, { ...context, duration, tags: ['performance'] });
  }

  /**
   * Start a timer and return a function to log the duration
   */
  startTimer(operation: string): () => void {
    const startTime = Date.now();
    return () => {
      const duration = Date.now() - startTime;
      this.perf(operation, duration);
    };
  }

  /**
   * Core log method
   */
  private log(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    if (!this.shouldLog(level)) {
      return;
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      logger: this.name,
      message,
      correlationId: this.correlationId,
      context: { ...this.context, ...context },
    };

    // Extract error if present in context
    if (context?.error) {
      entry.error = context.error as LogEntry['error'];
      delete entry.context?.error;
    }

    // Extract duration if present
    if (context?.duration !== undefined) {
      entry.duration = context.duration as number;
      delete entry.context?.duration;
    }

    // Extract tags if present
    if (context?.tags) {
      entry.tags = context.tags as string[];
      delete entry.context?.tags;
    }

    // Clean up empty context
    if (entry.context && Object.keys(entry.context).length === 0) {
      delete entry.context;
    }

    this.output(entry);
  }

  /**
   * Extract error details
   */
  private extractErrorDetails(error: unknown): { error?: LogEntry['error'] } {
    if (!error) {
      return {};
    }

    if (error instanceof Error) {
      return {
        error: {
          name: error.name,
          message: error.message,
          stack: error.stack,
        },
      };
    }

    return {
      error: {
        name: 'UnknownError',
        message: String(error),
      },
    };
  }

  /**
   * Output log entry
   */
  private output(entry: LogEntry): void {
    const formatted = this.format(entry);

    if (this.config.destination === 'console' || this.config.destination === 'both') {
      this.outputToConsole(entry, formatted);
    }

    if (
      (this.config.destination === 'file' || this.config.destination === 'both') &&
      this.fileStream
    ) {
      this.outputToFile(entry);
    }
  }

  /**
   * Output to console
   */
  private outputToConsole(entry: LogEntry, formatted: string): void {
    const method = entry.level === 'error' || entry.level === 'fatal' ? 'error' : 'log';
    console[method](formatted);
  }

  /**
   * Output to file
   */
  private outputToFile(entry: LogEntry): void {
    if (!this.fileStream) {
      return;
    }

    const jsonLine = JSON.stringify(entry) + '\n';

    // Check for rotation
    if (
      this.config.maxFileSize &&
      this.currentFileSize + jsonLine.length > this.config.maxFileSize
    ) {
      this.rotateFile();
    }

    this.fileStream.write(jsonLine);
    this.currentFileSize += jsonLine.length;
  }

  /**
   * Rotate log file
   */
  private rotateFile(): void {
    if (!this.config.filePath || !this.fileStream) {
      return;
    }

    this.fileStream.end();

    // Rotate existing backups
    for (let i = (this.config.maxBackups || 5) - 1; i >= 0; i--) {
      const src = i === 0 ? this.config.filePath : `${this.config.filePath}.${i}`;
      const dest = `${this.config.filePath}.${i + 1}`;

      if (fs.existsSync(src)) {
        if (i === (this.config.maxBackups || 5) - 1) {
          fs.unlinkSync(src);
        } else {
          fs.renameSync(src, dest);
        }
      }
    }

    // Create new file stream
    this.fileStream = fs.createWriteStream(this.config.filePath, { flags: 'w' });
    this.currentFileSize = 0;
  }

  /**
   * Format log entry
   */
  private format(entry: LogEntry): string {
    switch (this.config.format) {
      case 'json':
        return JSON.stringify(entry);

      case 'compact':
        return this.formatCompact(entry);

      case 'pretty':
      default:
        return this.formatPretty(entry);
    }
  }

  /**
   * Format as compact single line
   */
  private formatCompact(entry: LogEntry): string {
    const parts = [
      entry.timestamp.split('T')[1].replace('Z', ''),
      entry.level.toUpperCase().padEnd(5),
      `[${entry.logger}]`,
      entry.message,
    ];

    if (entry.correlationId) {
      parts.push(`(${entry.correlationId})`);
    }

    if (entry.duration !== undefined) {
      parts.push(`${entry.duration}ms`);
    }

    return parts.join(' ');
  }

  /**
   * Format as pretty multi-line
   */
  private formatPretty(entry: LogEntry): string {
    const useColors = this.config.colors;
    const levelColor = useColors ? LEVEL_COLORS[entry.level] : '';
    const reset = useColors ? COLORS.reset : '';
    const dim = useColors ? COLORS.dim : '';
    const cyan = useColors ? COLORS.cyan : '';

    let output = '';

    // Timestamp
    if (this.config.timestamps) {
      const time = entry.timestamp.split('T')[1].replace('Z', '');
      output += `${dim}${time}${reset} `;
    }

    // Level
    const icon = LEVEL_ICONS[entry.level];
    output += `${levelColor}${icon} ${entry.level.toUpperCase().padEnd(5)}${reset} `;

    // Logger name
    output += `${cyan}[${entry.logger}]${reset} `;

    // Correlation ID
    if (entry.correlationId && this.config.correlationIds) {
      output += `${dim}(${entry.correlationId})${reset} `;
    }

    // Message
    output += entry.message;

    // Duration
    if (entry.duration !== undefined) {
      output += ` ${dim}(${entry.duration}ms)${reset}`;
    }

    // Context
    if (entry.context && Object.keys(entry.context).length > 0) {
      output += `\n  ${dim}Context:${reset} ${JSON.stringify(entry.context)}`;
    }

    // Error
    if (entry.error) {
      output += `\n  ${levelColor}Error: ${entry.error.name}: ${entry.error.message}${reset}`;
      if (entry.error.stack) {
        const stackLines = entry.error.stack.split('\n').slice(1, 4);
        output += `\n  ${dim}${stackLines.join('\n  ')}${reset}`;
      }
    }

    return output;
  }

  /**
   * Flush and close file stream
   */
  close(): void {
    if (this.fileStream) {
      this.fileStream.end();
      this.fileStream = undefined;
    }
  }
}

/**
 * Logger factory
 */
export class LoggerFactory {
  private static config: Partial<LoggerConfig> = {};
  private static loggers: Map<string, Logger> = new Map();

  /**
   * Configure default settings
   */
  static configure(config: Partial<LoggerConfig>): void {
    LoggerFactory.config = config;
  }

  /**
   * Get or create logger
   */
  static getLogger(name: string): Logger {
    if (!LoggerFactory.loggers.has(name)) {
      LoggerFactory.loggers.set(name, new Logger(name, LoggerFactory.config));
    }
    return LoggerFactory.loggers.get(name)!;
  }

  /**
   * Set global correlation ID
   */
  static setGlobalCorrelationId(id: string): void {
    for (const logger of LoggerFactory.loggers.values()) {
      logger.setCorrelationId(id);
    }
  }

  /**
   * Clear global correlation ID
   */
  static clearGlobalCorrelationId(): void {
    for (const logger of LoggerFactory.loggers.values()) {
      logger.clearCorrelationId();
    }
  }

  /**
   * Close all loggers
   */
  static closeAll(): void {
    for (const logger of LoggerFactory.loggers.values()) {
      logger.close();
    }
    LoggerFactory.loggers.clear();
  }
}

/**
 * Default logs directory
 */
export const DEFAULT_LOGS_DIR = path.resolve(process.cwd(), 'logs');

/**
 * Get default log file path
 */
export function getDefaultLogFilePath(name?: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
  const filename = name ? `${name}-${timestamp}.log` : `app-${timestamp}.log`;
  return path.join(DEFAULT_LOGS_DIR, filename);
}

/**
 * Create logger from environment
 */
export function createLoggerFromEnv(name: string): Logger {
  const config: Partial<LoggerConfig> = {};

  if (process.env.LOG_LEVEL) {
    config.level = process.env.LOG_LEVEL as LogLevel;
  }

  if (process.env.LOG_FORMAT) {
    config.format = process.env.LOG_FORMAT as LogFormat;
  }

  // Default to logs directory, can be overridden by LOG_FILE env var
  const logFile = process.env.LOG_FILE || getDefaultLogFilePath(name);
  const logDir = process.env.LOG_DIR || DEFAULT_LOGS_DIR;

  // Enable file logging if LOG_TO_FILE is set or LOG_FILE is specified
  if (process.env.LOG_TO_FILE === 'true' || process.env.LOG_FILE) {
    config.destination = 'both';
    config.filePath = process.env.LOG_FILE || path.join(logDir, `${name}.log`);
  }

  if (process.env.CI === 'true') {
    config.format = 'json';
    config.colors = false;
    // Always log to file in CI
    config.destination = 'both';
    config.filePath = path.join(logDir, `ci-${name}.log`);
  }

  return new Logger(name, config);
}

/**
 * Default logger instance
 */
export const defaultLogger = createLoggerFromEnv('app');

/**
 * Convenience function to get logger
 */
export function getLogger(name: string): Logger {
  return LoggerFactory.getLogger(name);
}
