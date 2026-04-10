/**
 * Selector Patcher
 *
 * Writes healed selectors back to source config files.
 * Supports both web (array-based) and desktop (DesktopLocator) formats.
 *
 * @module shared/services/ai/SelectorPatcher
 */

import * as fs from 'fs';
import { createLogger } from '../../utils/logger';
import type { HealEvent } from './HealingRecord';

const logger = createLogger('SelfHealing');

// ─── Types ──────────────────────────────────────────────

export interface PatchResult {
  selectorName: string;
  sourceFile: string;
  success: boolean;
  reason?: string;
}

// ─── Implementation ─────────────────────────────────────

export class SelectorPatcher {
  /**
   * Patch a web selector file — prepend healed selector to the array.
   *
   * Finds the line containing `selectorName:` followed by an array,
   * and inserts the new selector at the beginning.
   */
  patchWebSelector(filePath: string, selectorName: string, healedSelector: string): boolean {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');

      // Find pattern: selectorName: ['existing', ...]
      const pattern = new RegExp(
        `(${this.escapeRegex(selectorName)}\\s*:\\s*\\[)`,
        'm'
      );

      const match = content.match(pattern);
      if (!match || match.index === undefined) {
        logger.warn(`Could not find selector "${selectorName}" in ${filePath}`);
        return false;
      }

      // Insert the healed selector right after the opening bracket
      const escapedSelector = healedSelector.replace(/'/g, "\\'");
      const insertion = `${match[1]}'${escapedSelector}', `;
      const patched = content.substring(0, match.index) + insertion + content.substring(match.index + match[1].length);

      fs.writeFileSync(filePath, patched);
      logger.info(`Patched ${filePath}: ${selectorName} updated`);
      return true;
    } catch (error) {
      logger.warn(`Could not patch ${filePath}: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }

  /**
   * Patch a desktop locator file — swap primary, move old to fallbacks.
   *
   * Finds the line containing `selectorName: loc('oldPrimary', ...)` and
   * replaces the primary with the healed locator, prepending old primary to fallbacks.
   */
  patchDesktopLocator(filePath: string, selectorName: string, healedLocator: string): boolean {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');

      // Find pattern: selectorName: loc('primary', ['fallback1', ...], 'description')
      const pattern = new RegExp(
        `(${this.escapeRegex(selectorName)}\\s*:\\s*loc\\()` +
        `'([^']*)'` +        // old primary (capture group 2)
        `(\\s*,\\s*\\[)` +   // comma + opening bracket of fallbacks (capture group 3)
        `([^\\]]*)` +        // existing fallbacks content (capture group 4)
        `(\\])`,             // closing bracket (capture group 5)
        'm'
      );

      const match = content.match(pattern);
      if (!match || match.index === undefined) {
        logger.warn(`Could not find locator "${selectorName}" in ${filePath}`);
        return false;
      }

      const oldPrimary = match[2];
      const existingFallbacks = match[4].trim();

      // Build new fallbacks: old primary + existing fallbacks
      const escapedOldPrimary = oldPrimary.replace(/'/g, "\\'");
      const escapedHealed = healedLocator.replace(/'/g, "\\'");
      const newFallbacks = existingFallbacks
        ? `'${escapedOldPrimary}', ${existingFallbacks}`
        : `'${escapedOldPrimary}'`;

      const replacement = `${match[1]}'${escapedHealed}'${match[3]}${newFallbacks}${match[5]}`;
      const patched = content.substring(0, match.index) + replacement + content.substring(match.index + match[0].length);

      fs.writeFileSync(filePath, patched);
      logger.info(`Patched ${filePath}: ${selectorName} updated`);
      return true;
    } catch (error) {
      logger.warn(`Could not patch ${filePath}: ${error instanceof Error ? error.message : error}`);
      return false;
    }
  }

  /**
   * Apply a batch of heals to their respective source files.
   */
  applyBatch(events: HealEvent[]): PatchResult[] {
    const results: PatchResult[] = [];

    for (const event of events) {
      let success: boolean;
      if (event.platform === 'web') {
        success = this.patchWebSelector(event.sourceFile, event.selectorName, event.healedSelector);
      } else {
        success = this.patchDesktopLocator(event.sourceFile, event.selectorName, event.healedSelector);
      }

      results.push({
        selectorName: event.selectorName,
        sourceFile: event.sourceFile,
        success,
        reason: success ? undefined : 'Selector not found or file format unexpected',
      });
    }

    return results;
  }

  /** Escape special regex characters in a string */
  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
