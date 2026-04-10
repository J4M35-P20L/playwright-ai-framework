/**
 * Shared Driver Types
 * Common type definitions for automation drivers
 */

export type DriverType = 'web' | 'desktop';

export type LocatorStrategy =
  | 'css'
  | 'xpath'
  | 'testId'
  | 'role'
  | 'label'
  | 'placeholder'
  | 'AutomationId'
  | 'Name'
  | 'ClassName'
  | 'AccessibilityId';

export interface ElementLocator {
  strategy: LocatorStrategy | string;
  value: string;
  timeout?: number;
}

export interface ClickOptions {
  offset?: { x: number; y: number };
  clickCount?: number;
  button?: 'left' | 'right' | 'middle';
  force?: boolean;
}

export interface FillOptions {
  clear?: boolean;
  delay?: number;
}

export interface WaitOptions {
  timeout?: number;
  state?: 'visible' | 'hidden' | 'enabled' | 'disabled' | 'attached';
  interval?: number;
}

export interface ElementInfo {
  tagName: string;
  text: string;
  value: string;
  isVisible: boolean;
  isEnabled: boolean;
  boundingBox: { x: number; y: number; width: number; height: number } | null;
  attributes: Record<string, string>;
}

export interface ScreenshotOptions {
  path?: string;
  fullPage?: boolean;
}
