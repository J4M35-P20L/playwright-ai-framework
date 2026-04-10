/**
 * UI Tree Dumper
 *
 * Dumps and parses the UI Automation tree from a desktop application session.
 * Creates structured element data, correlates labels to fields, and recommends
 * stable locators based on actual element attributes and positions.
 *
 * Workflow:
 *   1. Call `dumpScreen()` with a live driver session — captures page source XML + screenshot
 *   2. XML is parsed into `UIElement[]` sorted by visual position (Y→X)
 *   3. Text/Label elements are correlated to adjacent Edit fields by Y-position
 *   4. Results are saved to `{outputDir}/{screenName}/` as elements.json, page-source.xml, screenshot.png
 *   5. Subsequent runs check `dumpExists()` and load cached data via `loadDump()`
 *
 * @module shared/utils/ui-tree-dumper
 */

import * as fs from 'fs';
import * as path from 'path';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export interface UIElementPosition {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface UIElement {
  /** Control type (e.g. "Edit", "Button", "Text") */
  type: string;
  /** AutomationId attribute */
  automationId: string;
  /** Name attribute */
  name: string;
  /** ClassName attribute */
  className: string;
  /** Bounding rectangle parsed from the XML */
  position: UIElementPosition;
  /** True if the element is a password field (IsPassword="True") */
  isPassword: boolean;
  /** True if the element is enabled */
  isEnabled: boolean;
  /** Nearest label element (matched by Y-position proximity) */
  nearestLabel: string;
  /** Best locator recommendation based on attribute stability */
  recommendedLocator: string;
  /** Original XPath index among siblings of the same type (1-based) */
  xpathIndex: number;
}

export interface DumpSummary {
  editFields: number;
  buttons: number;
  labels: number;
  total: number;
}

export interface DumpResult {
  screen: string;
  app: string;
  dumpedAt: string;
  windowTitle: string;
  elements: UIElement[];
  summary: DumpSummary;
}

/**
 * Minimal driver interface required for dumping.
 * Avoids tight coupling to DesktopDriverAdapter.
 */
export interface DumpableDriver {
  /** Get the page source XML (UI Automation tree) */
  getSource(): Promise<string>;
  /** Take a screenshot */
  screenshot(options?: { path?: string }): Promise<Buffer>;
  /** Get the current window title */
  getTitle(): Promise<string>;
}

// ─────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────

/** Y-position tolerance (px) for matching labels to fields on the same row */
const LABEL_FIELD_Y_TOLERANCE = 15;

/** AutomationIds that look like runtime-generated numeric IDs */
const RUNTIME_ID_PATTERN = /^\d+$/;

/** Element types considered interactive */
const INTERACTIVE_TYPES = new Set([
  'Edit', 'Button', 'CheckBox', 'ComboBox', 'RadioButton',
  'Slider', 'Spinner', 'TabItem', 'ListItem', 'TreeItem',
  'Hyperlink', 'MenuItem', 'DataItem',
]);

/** Element types considered labels */
const LABEL_TYPES = new Set(['Text', 'TextBlock']);

// ─────────────────────────────────────────────
// XML Parsing
// ─────────────────────────────────────────────

/**
 * Extract an XML attribute value from a tag string.
 * Uses word boundary to avoid matching substrings (e.g. "y" inside "AccessKey").
 */
function getAttr(tag: string, attr: string): string {
  // Use a space or start-of-string anchor before the attribute name to prevent
  // substring matches (e.g. searching for 'y=' inside 'AccessKey=""')
  const regex = new RegExp(`(?:^|\\s)${attr}="([^"]*)"`, 'i');
  const match = tag.match(regex);
  return match ? match[1] : '';
}

/**
 * Parse position from either:
 *   - Individual attributes: x="273" y="199" width="247" height="22" (Appium/WinAppDriver)
 *   - Combined attribute: BoundingRectangle="273,199,247,22" (legacy WinAppDriver)
 */
function parsePosition(attrs: string): UIElementPosition {
  // Try combined BoundingRectangle first
  const boundingRect = getAttr(attrs, 'BoundingRectangle');
  if (boundingRect) {
    const parts = boundingRect.split(',').map(s => parseInt(s.trim(), 10));
    return {
      x: parts[0] || 0,
      y: parts[1] || 0,
      width: parts[2] || 0,
      height: parts[3] || 0,
    };
  }

  // Fall back to individual x/y/width/height attributes
  return {
    x: parseInt(getAttr(attrs, 'x'), 10) || 0,
    y: parseInt(getAttr(attrs, 'y'), 10) || 0,
    width: parseInt(getAttr(attrs, 'width'), 10) || 0,
    height: parseInt(getAttr(attrs, 'height'), 10) || 0,
  };
}

/**
 * Parse the page source XML into an array of UIElement objects.
 *
 * The UI Automation XML from WinAppDriver/Appium uses individual x/y/width/height
 * attributes on each element tag. Each element is either self-closing (`<Edit ... />`)
 * or has children (`<Group ...>...</Group>`).
 */
export function parsePageSource(xml: string): UIElement[] {
  const elements: UIElement[] = [];
  const typeCounts = new Map<string, number>();

  // Match both self-closing tags and opening tags
  // Pattern: <TypeName attr1="val1" attr2="val2" ... /> or <TypeName attr1="val1" ...>
  const tagRegex = /<(\w+)\s+([^>]*?)(?:\/>|>)/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(xml)) !== null) {
    const type = match[1];
    const attrs = match[2];

    // Skip XML declaration and tags without locatable attributes
    if (type === '?xml') continue;
    if (!attrs.includes('Name=') && !attrs.includes('AutomationId=')) {
      continue;
    }

    const automationId = getAttr(attrs, 'AutomationId');
    const name = getAttr(attrs, 'Name');
    const className = getAttr(attrs, 'ClassName');
    const isPassword = getAttr(attrs, 'IsPassword').toLowerCase() === 'true';
    const isEnabled = getAttr(attrs, 'IsEnabled') !== 'false'; // Default true

    // Track XPath index per type
    const count = (typeCounts.get(type) || 0) + 1;
    typeCounts.set(type, count);

    const position = parsePosition(attrs);

    elements.push({
      type,
      automationId,
      name,
      className,
      position,
      isPassword,
      isEnabled,
      nearestLabel: '',
      recommendedLocator: '',
      xpathIndex: count,
    });
  }

  // Sort by Y position (top to bottom), then X (left to right) for visual reading order
  elements.sort((a, b) => {
    const yDiff = a.position.y - b.position.y;
    if (Math.abs(yDiff) > 5) return yDiff;
    return a.position.x - b.position.x;
  });

  return elements;
}

/**
 * Correlate Text/Label elements to adjacent Edit/input fields by Y-position.
 *
 * For each Edit field, find the closest Text element on the same row (within
 * LABEL_FIELD_Y_TOLERANCE pixels) that is to the LEFT of the field. This is
 * the standard Windows Forms layout pattern.
 */
export function correlateLabelsToFields(elements: UIElement[]): UIElement[] {
  const labels = elements.filter(e => LABEL_TYPES.has(e.type) && e.name);
  const fields = elements.filter(e => INTERACTIVE_TYPES.has(e.type));

  for (const field of fields) {
    let bestLabel = '';
    let bestDistance = Infinity;

    for (const label of labels) {
      const yDist = Math.abs(field.position.y - label.position.y);
      if (yDist > LABEL_FIELD_Y_TOLERANCE) continue;

      // Label should be to the left of (or overlapping) the field
      if (label.position.x > field.position.x + field.position.width) continue;

      // Prefer closest label by Y distance, then by X proximity
      const distance = yDist * 10 + Math.abs(field.position.x - label.position.x);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestLabel = label.name;
      }
    }

    field.nearestLabel = bestLabel;
  }

  return elements;
}

/**
 * Get the recommended locator for an element.
 *
 * Priority:
 *   1. AutomationId (if not purely numeric / runtime-generated)
 *   2. Name (if unique-looking and not empty or generic like "")
 *   3. XPath positional (fallback)
 */
export function getRecommendedLocator(element: UIElement): string {
  // Prefer stable AutomationId
  if (element.automationId && !RUNTIME_ID_PATTERN.test(element.automationId)) {
    return `AutomationId=${element.automationId}`;
  }

  // Use Name if non-empty and meaningful
  if (element.name && element.name !== 'null' && element.name.trim().length > 0) {
    return `Name=${element.name}`;
  }

  // Fall back to XPath positional
  return `XPath=(//${element.type})[${element.xpathIndex}]`;
}

/**
 * Build recommended locators for all elements.
 */
function assignRecommendedLocators(elements: UIElement[]): UIElement[] {
  for (const el of elements) {
    el.recommendedLocator = getRecommendedLocator(el);
  }
  return elements;
}

// ─────────────────────────────────────────────
// File I/O
// ─────────────────────────────────────────────

/**
 * Ensure a directory exists, creating it recursively if needed.
 */
function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Build a summary from parsed elements.
 */
function buildSummary(elements: UIElement[]): DumpSummary {
  return {
    editFields: elements.filter(e => e.type === 'Edit').length,
    buttons: elements.filter(e => e.type === 'Button').length,
    labels: elements.filter(e => LABEL_TYPES.has(e.type)).length,
    total: elements.length,
  };
}

// ─────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────

/**
 * Dump the current screen's UI tree.
 *
 * Captures page source XML, takes a screenshot, parses elements, correlates
 * labels, assigns locators, and writes everything to disk.
 *
 * @param driver - A driver that implements DumpableDriver (e.g. DesktopDriverAdapter with getSource())
 * @param screenName - Slug for the screen (e.g. "login-credentials")
 * @param outputDir - Base directory for dumps (e.g. "apps/myapp/ui-dumps")
 * @param app - Application name for metadata (e.g. "myapp")
 * @returns DumpResult with parsed elements and metadata
 */
export async function dumpScreen(
  driver: DumpableDriver,
  screenName: string,
  outputDir: string,
  app: string = 'unknown',
): Promise<DumpResult> {
  const screenDir = path.join(outputDir, screenName);
  ensureDir(screenDir);

  console.log(`[UITreeDumper] Dumping screen "${screenName}" to ${screenDir}`);

  // 1. Get page source XML
  const pageSource = await driver.getSource();
  const xmlPath = path.join(screenDir, 'page-source.xml');
  fs.writeFileSync(xmlPath, pageSource, 'utf-8');
  console.log(`[UITreeDumper] Saved page source XML (${pageSource.length} chars)`);

  // 2. Take screenshot
  const screenshotPath = path.join(screenDir, 'screenshot.png');
  await driver.screenshot({ path: screenshotPath });
  console.log(`[UITreeDumper] Saved screenshot`);

  // 3. Get window title
  let windowTitle = '';
  try {
    windowTitle = await driver.getTitle();
  } catch {
    windowTitle = 'unknown';
  }

  // 4. Parse elements
  let elements = parsePageSource(pageSource);
  elements = correlateLabelsToFields(elements);
  elements = assignRecommendedLocators(elements);

  // 5. Build result
  const summary = buildSummary(elements);
  const result: DumpResult = {
    screen: screenName,
    app,
    dumpedAt: new Date().toISOString(),
    windowTitle,
    elements,
    summary,
  };

  // 6. Save elements.json
  const jsonPath = path.join(screenDir, 'elements.json');
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2), 'utf-8');
  console.log(`[UITreeDumper] Saved elements.json (${elements.length} elements: ${summary.editFields} edits, ${summary.buttons} buttons, ${summary.labels} labels)`);

  return result;
}

/**
 * Check if a screen dump already exists.
 */
export function dumpExists(screenName: string, baseDir: string): boolean {
  const screenDir = path.join(baseDir, screenName);
  const jsonPath = path.join(screenDir, 'elements.json');
  const xmlPath = path.join(screenDir, 'page-source.xml');
  return fs.existsSync(jsonPath) && fs.existsSync(xmlPath);
}

/**
 * Load an existing screen dump from disk.
 *
 * @returns DumpResult or null if files don't exist
 */
export function loadDump(screenName: string, baseDir: string): DumpResult | null {
  const screenDir = path.join(baseDir, screenName);
  const jsonPath = path.join(screenDir, 'elements.json');

  if (!fs.existsSync(jsonPath)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(jsonPath, 'utf-8');
    return JSON.parse(raw) as DumpResult;
  } catch (error) {
    console.warn(`[UITreeDumper] Failed to load dump for "${screenName}": ${error}`);
    return null;
  }
}

/**
 * Get only the interactive elements from a dump (Edit, Button, CheckBox, etc.)
 */
export function getInteractiveElements(dump: DumpResult): UIElement[] {
  return dump.elements.filter(e => INTERACTIVE_TYPES.has(e.type));
}

/**
 * Get only the Edit fields from a dump, sorted by visual position.
 */
export function getEditFields(dump: DumpResult): UIElement[] {
  return dump.elements.filter(e => e.type === 'Edit');
}

/**
 * Find an element in the dump by its nearest label.
 */
export function findByLabel(dump: DumpResult, label: string): UIElement | undefined {
  const normalized = label.toLowerCase();
  return dump.elements.find(e =>
    e.nearestLabel.toLowerCase() === normalized ||
    e.name.toLowerCase() === normalized
  );
}

/**
 * Find an element by AutomationId.
 */
export function findByAutomationId(dump: DumpResult, automationId: string): UIElement | undefined {
  return dump.elements.find(e => e.automationId === automationId);
}
