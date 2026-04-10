/**
 * Unified Automation Driver Interface
 *
 * Provides a common API for both Web (Playwright) and Desktop (WinAppDriver) automation.
 * All driver implementations must implement this interface.
 */

export interface ElementLocator {
  /** The locator strategy (css, xpath, AutomationId, Name, etc.) */
  strategy: string;
  /** The locator value */
  value: string;
  /** Optional timeout override */
  timeout?: number;
}

export interface ClickOptions {
  /** Click position offset from element center */
  offset?: { x: number; y: number };
  /** Number of clicks (1 = single, 2 = double) */
  clickCount?: number;
  /** Mouse button (left, right, middle) */
  button?: 'left' | 'right' | 'middle';
  /** Force click even if element is covered */
  force?: boolean;
}

export interface FillOptions {
  /** Clear existing text before filling */
  clear?: boolean;
  /** Delay between keystrokes in ms */
  delay?: number;
}

export interface WaitOptions {
  /** Maximum wait time in ms */
  timeout?: number;
  /** Expected state */
  state?: 'visible' | 'hidden' | 'enabled' | 'disabled' | 'attached';
  /** Polling interval in ms */
  interval?: number;
}

export interface ElementInfo {
  /** Element tag/control type */
  tagName: string;
  /** Element text content */
  text: string;
  /** Element value (for inputs) */
  value: string;
  /** Whether element is visible */
  isVisible: boolean;
  /** Whether element is enabled */
  isEnabled: boolean;
  /** Element bounding box */
  boundingBox: { x: number; y: number; width: number; height: number } | null;
  /** Element attributes */
  attributes: Record<string, string>;
}

/**
 * Unified Automation Driver Interface
 * Both Web and Desktop drivers must implement this interface
 */
export interface AutomationDriver {
  /** Driver type identifier */
  readonly driverType: 'web' | 'desktop';

  /** Driver name for logging */
  readonly driverName: string;

  // ─────────────────────────────────────────────
  // Element Actions
  // ─────────────────────────────────────────────

  /**
   * Click an element
   */
  click(locator: ElementLocator | string, options?: ClickOptions): Promise<void>;

  /**
   * Double-click an element
   */
  doubleClick(locator: ElementLocator | string): Promise<void>;

  /**
   * Right-click an element
   */
  rightClick(locator: ElementLocator | string): Promise<void>;

  /**
   * Fill text into an input element
   */
  fill(locator: ElementLocator | string, value: string, options?: FillOptions): Promise<void>;

  /**
   * Clear an input element
   */
  clear(locator: ElementLocator | string): Promise<void>;

  /**
   * Type text (keystroke by keystroke)
   */
  type(locator: ElementLocator | string, text: string, options?: FillOptions): Promise<void>;

  /**
   * Press a key or key combination
   */
  press(key: string): Promise<void>;

  /**
   * Hover over an element
   */
  hover(locator: ElementLocator | string): Promise<void>;

  /**
   * Select option from dropdown
   */
  select(locator: ElementLocator | string, value: string | { label?: string; index?: number }): Promise<void>;

  /**
   * Check a checkbox or radio button
   */
  check(locator: ElementLocator | string): Promise<void>;

  /**
   * Uncheck a checkbox
   */
  uncheck(locator: ElementLocator | string): Promise<void>;

  // ─────────────────────────────────────────────
  // Element Queries
  // ─────────────────────────────────────────────

  /**
   * Get text content of an element
   */
  getText(locator: ElementLocator | string): Promise<string>;

  /**
   * Get value of an input element
   */
  getValue(locator: ElementLocator | string): Promise<string>;

  /**
   * Get attribute value
   */
  getAttribute(locator: ElementLocator | string, attribute: string): Promise<string | null>;

  /**
   * Check if element is visible
   */
  isVisible(locator: ElementLocator | string): Promise<boolean>;

  /**
   * Check if element is enabled
   */
  isEnabled(locator: ElementLocator | string): Promise<boolean>;

  /**
   * Check if element exists in DOM/UI tree
   */
  exists(locator: ElementLocator | string): Promise<boolean>;

  /**
   * Get detailed element info
   */
  getElementInfo(locator: ElementLocator | string): Promise<ElementInfo>;

  /**
   * Count matching elements
   */
  count(locator: ElementLocator | string): Promise<number>;

  // ─────────────────────────────────────────────
  // Waiting
  // ─────────────────────────────────────────────

  /**
   * Wait for element to be in expected state
   */
  waitFor(locator: ElementLocator | string, options?: WaitOptions): Promise<void>;

  /**
   * Wait for element to be visible
   */
  waitForVisible(locator: ElementLocator | string, timeout?: number): Promise<void>;

  /**
   * Wait for element to be hidden
   */
  waitForHidden(locator: ElementLocator | string, timeout?: number): Promise<void>;

  /**
   * Wait for element to be enabled
   */
  waitForEnabled(locator: ElementLocator | string, timeout?: number): Promise<void>;

  /**
   * Wait for custom condition
   */
  waitForCondition(condition: () => Promise<boolean>, options?: WaitOptions): Promise<void>;

  // ─────────────────────────────────────────────
  // Screenshots
  // ─────────────────────────────────────────────

  /**
   * Take screenshot
   */
  screenshot(options?: { path?: string; fullPage?: boolean }): Promise<Buffer>;

  /**
   * Take element screenshot
   */
  screenshotElement(locator: ElementLocator | string, options?: { path?: string }): Promise<Buffer>;

  // ─────────────────────────────────────────────
  // Lifecycle
  // ─────────────────────────────────────────────

  /**
   * Initialize/connect the driver
   */
  initialize(): Promise<void>;

  /**
   * Close/disconnect the driver
   */
  close(): Promise<void>;

  /**
   * Check if driver is connected
   */
  isConnected(): boolean;
}

/**
 * Parse locator string into ElementLocator object
 * @example "AutomationId=btnLogin" → { strategy: 'AutomationId', value: 'btnLogin' }
 * @example "css=.my-class" → { strategy: 'css', value: '.my-class' }
 */
export function parseLocator(locatorString: string): ElementLocator {
  const separatorIndex = locatorString.indexOf('=');

  if (separatorIndex === -1) {
    // No strategy specified - assume CSS for web, AutomationId for desktop
    return {
      strategy: 'auto',
      value: locatorString,
    };
  }

  const strategy = locatorString.substring(0, separatorIndex).trim();
  const value = locatorString.substring(separatorIndex + 1).trim();

  return { strategy, value };
}

/**
 * Convert ElementLocator to string
 */
export function locatorToString(locator: ElementLocator | string): string {
  if (typeof locator === 'string') {
    return locator;
  }
  return `${locator.strategy}=${locator.value}`;
}
