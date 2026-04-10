/**
 * Desktop Locator Parser
 *
 * Parses locator strings into WinAppDriver-compatible format.
 * Supports all required strategies: AutomationId, Name, XPath, AccessibilityId, ClassName
 *
 * @module drivers/desktop/locators/LocatorParser
 */

import { DriverError, DriverErrorCode } from '../../interfaces/DriverError';

/**
 * Supported desktop locator strategies
 */
export type LocatorStrategy =
  | 'AutomationId'
  | 'Name'
  | 'ClassName'
  | 'AccessibilityId'
  | 'XPath'
  | 'TagName'
  | 'Id';

/**
 * Parsed locator ready for WinAppDriver
 */
export interface ParsedLocator {
  /** WinAppDriver locator strategy */
  using: string;
  /** Locator value */
  value: string;
}

/**
 * WinAppDriver locator strategy mapping
 * Maps user-friendly names to WinAppDriver protocol values
 */
const STRATEGY_MAP: Record<string, string> = {
  automationid: 'accessibility id',
  accessibilityid: 'accessibility id',
  id: 'accessibility id',
  name: 'name',
  classname: 'class name',
  class: 'class name',
  xpath: 'xpath',
  tagname: 'tag name',
};

/**
 * Desktop Locator Parser
 *
 * Converts various locator formats into WinAppDriver-compatible format.
 */
export class LocatorParser {
  /**
   * Parse a locator string into WinAppDriver format
   *
   * Supported formats:
   * - `AutomationId=btnLogin` → { using: 'accessibility id', value: 'btnLogin' }
   * - `Name=Login` → { using: 'name', value: 'Login' }
   * - `ClassName=Button` → { using: 'class name', value: 'Button' }
   * - `//Button[@Name="Login"]` → { using: 'xpath', value: '//Button[@Name="Login"]' }
   * - `~btnLogin` → { using: 'accessibility id', value: 'btnLogin' }
   * - `[name="Login"]` → { using: 'name', value: 'Login' }
   *
   * @param locator - Locator string to parse
   * @returns Parsed locator for WinAppDriver
   * @throws {DriverError} If locator strategy is unsupported
   */
  parse(locator: string): ParsedLocator {
    // Handle empty locator
    if (!locator || locator.trim() === '') {
      throw new DriverError(
        'Locator cannot be empty',
        DriverErrorCode.INVALID_LOCATOR,
        'desktop',
        false
      );
    }

    const trimmedLocator = locator.trim();

    // Handle tilde prefix (WebDriverIO accessibility ID shorthand)
    if (trimmedLocator.startsWith('~')) {
      return { using: 'accessibility id', value: trimmedLocator.slice(1) };
    }

    // Handle attribute selector format: [name="value"]
    if (trimmedLocator.startsWith('[name="')) {
      const match = trimmedLocator.match(/\[name="(.+)"\]/);
      if (match) {
        return { using: 'name', value: match[1] };
      }
    }

    // Handle class name attribute format: [class name="value"]
    if (trimmedLocator.startsWith('[class name="')) {
      const match = trimmedLocator.match(/\[class name="(.+)"\]/);
      if (match) {
        return { using: 'class name', value: match[1] };
      }
    }

    // Handle XPath (starts with // or (//)
    if (trimmedLocator.startsWith('//') || trimmedLocator.startsWith('(//')) {
      return { using: 'xpath', value: trimmedLocator };
    }

    // Handle strategy=value format
    const separatorIndex = trimmedLocator.indexOf('=');
    if (separatorIndex !== -1) {
      const strategy = trimmedLocator.substring(0, separatorIndex).trim().toLowerCase();
      const value = trimmedLocator.substring(separatorIndex + 1).trim();

      const mappedStrategy = STRATEGY_MAP[strategy];
      if (!mappedStrategy) {
        throw new DriverError(
          `Unsupported locator strategy: ${strategy}. Supported: ${this.getSupportedStrategies().join(', ')}`,
          DriverErrorCode.UNSUPPORTED_LOCATOR_STRATEGY,
          'desktop',
          false
        );
      }

      return { using: mappedStrategy, value };
    }

    // Default: assume AutomationId
    return { using: 'accessibility id', value: trimmedLocator };
  }

  /**
   * Convert strategy and value to a selector string
   *
   * @param strategy - Locator strategy
   * @param value - Locator value
   * @returns Selector string for WinAppDriver
   */
  toSelectorString(strategy: string, value: string): string {
    const normalizedStrategy = strategy.toLowerCase();

    switch (normalizedStrategy) {
      case 'automationid':
      case 'accessibilityid':
      case 'id':
      case 'accessibility id':
        return `~${value}`;

      case 'name':
        return `[name="${value}"]`;

      case 'classname':
      case 'class':
      case 'class name':
        return `[class name="${value}"]`;

      case 'xpath':
        return value;

      case 'tagname':
      case 'tag name':
        return `<${value}>`;

      default:
        // Default to accessibility id
        return `~${value}`;
    }
  }

  /**
   * Validate that a locator strategy is supported
   *
   * @param strategy - Strategy to validate
   * @returns true if supported
   */
  validateStrategy(strategy: string): boolean {
    return Object.keys(STRATEGY_MAP).includes(strategy.toLowerCase());
  }

  /**
   * Get all supported strategies (user-friendly names)
   */
  getSupportedStrategies(): string[] {
    return ['AutomationId', 'Name', 'ClassName', 'AccessibilityId', 'XPath', 'TagName', 'Id'];
  }

  /**
   * Get the WinAppDriver protocol name for a strategy
   *
   * @param strategy - User-friendly strategy name
   * @returns WinAppDriver protocol strategy name
   */
  getProtocolStrategy(strategy: string): string | undefined {
    return STRATEGY_MAP[strategy.toLowerCase()];
  }
}

/**
 * Singleton instance for convenience
 */
let parserInstance: LocatorParser | null = null;

/**
 * Get the singleton LocatorParser instance
 */
export function getLocatorParser(): LocatorParser {
  if (!parserInstance) {
    parserInstance = new LocatorParser();
  }
  return parserInstance;
}

/**
 * Parse a locator using the singleton parser
 */
export function parseDesktopLocator(locator: string): ParsedLocator {
  return getLocatorParser().parse(locator);
}
