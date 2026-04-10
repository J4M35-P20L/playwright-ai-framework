/**
 * Scenario Data Matcher
 *
 * Rule-based matching engine. Takes scenario context + pool items,
 * returns best-fit data using keyword-to-trait matching. No AI calls.
 *
 * @module shared/services/ai/ScenarioDataMatcher
 */

import { createLogger } from '../../utils/logger';
import type { PoolItem } from './DataPoolLoader';

const logger = createLogger('TestData');

// ─── Types ──────────────────────────────────────────────

export interface ScenarioContext {
  scenarioName: string;
  featureName: string;
  tags: string[];
  stepKeywords?: string[];
}

export interface MatchResult<T = PoolItem> {
  item: T;
  score: number;
  matchedTraits: string[];
}

// ─── Constants ──────────────────────────────────────────

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
  'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'could', 'should', 'may', 'might', 'shall', 'can', 'i', 'me', 'my',
  'we', 'our', 'you', 'your', 'it', 'its', 'that', 'this', 'these',
  'those', 'then', 'than', 'so', 'if', 'not', 'no', 'as',
]);

const WEIGHT_TAG_DIRECT = 1.0;
const WEIGHT_NAME_SUBSTRING = 0.5;
const WEIGHT_FEATURE_CONTEXT = 0.25;

// ─── Implementation ─────────────────────────────────────

export class ScenarioDataMatcher {
  extractKeywords(context: ScenarioContext): string[] {
    const words = new Set<string>();

    const nameWords = context.scenarioName
      .split(/[\s\-_]+/)
      .map(w => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter(w => w.length > 1 && !STOP_WORDS.has(w));
    nameWords.forEach(w => words.add(w));

    for (const tag of context.tags) {
      const cleaned = tag.replace(/^@/, '');
      const parts = cleaned.split('_').map(p => p.toLowerCase());
      parts.filter(p => p.length > 1 && !STOP_WORDS.has(p)).forEach(p => words.add(p));
    }

    if (context.stepKeywords) {
      context.stepKeywords
        .map(k => k.toLowerCase())
        .filter(k => k.length > 1 && !STOP_WORDS.has(k))
        .forEach(k => words.add(k));
    }

    return Array.from(words);
  }

  match<T extends PoolItem>(context: ScenarioContext, pool: T[]): MatchResult<T> {
    if (pool.length === 0) {
      throw new Error('Pool is empty — cannot match against an empty pool');
    }

    const keywords = this.extractKeywords(context);
    const featureKeywords = context.featureName
      .split(/[\s\-_]+/)
      .map(w => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter(w => w.length > 1 && !STOP_WORDS.has(w));

    let bestScore = -1;
    let bestItem: T = pool[0];
    let bestTraits: string[] = [];
    const ties: T[] = [];

    for (const item of pool) {
      let score = 0;
      const matched: string[] = [];

      for (const trait of item.traits) {
        const traitLower = trait.toLowerCase();

        for (const kw of keywords) {
          if (traitLower === kw) {
            score += WEIGHT_TAG_DIRECT;
            if (!matched.includes(trait)) matched.push(trait);
          }
        }

        for (const kw of keywords) {
          if (traitLower !== kw && traitLower.includes(kw)) {
            score += WEIGHT_NAME_SUBSTRING;
            if (!matched.includes(trait)) matched.push(trait);
          }
        }

        for (const fkw of featureKeywords) {
          if (traitLower === fkw || traitLower.includes(fkw)) {
            score += WEIGHT_FEATURE_CONTEXT;
            if (!matched.includes(trait)) matched.push(trait);
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
        bestTraits = matched;
        ties.length = 0;
        ties.push(item);
      } else if (score === bestScore && score > 0) {
        ties.push(item);
      }
    }

    if (ties.length > 1) {
      const idx = Math.floor(Math.random() * ties.length);
      bestItem = ties[idx];
      bestTraits = this.getMatchedTraits(bestItem, keywords, featureKeywords);
    }

    if (bestScore <= 0) {
      const idx = Math.floor(Math.random() * pool.length);
      logger.info(`No trait match found — picking random item from pool`);
      return { item: pool[idx], score: 0, matchedTraits: [] };
    }

    const maxPossibleScore = keywords.length * WEIGHT_TAG_DIRECT
      + keywords.length * WEIGHT_NAME_SUBSTRING
      + featureKeywords.length * WEIGHT_FEATURE_CONTEXT;
    const normalizedScore = maxPossibleScore > 0 ? Math.min(bestScore / maxPossibleScore, 1) : 0;

    logger.info(`Matched item with traits [${bestTraits.join(', ')}] (score: ${normalizedScore.toFixed(2)})`);
    return { item: bestItem, score: normalizedScore, matchedTraits: bestTraits };
  }

  matchN<T extends PoolItem>(context: ScenarioContext, pool: T[], count: number): MatchResult<T>[] {
    if (pool.length === 0) {
      throw new Error('Pool is empty — cannot match against an empty pool');
    }

    const keywords = this.extractKeywords(context);
    const featureKeywords = context.featureName
      .split(/[\s\-_]+/)
      .map(w => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter(w => w.length > 1 && !STOP_WORDS.has(w));

    const scored: { item: T; score: number; matchedTraits: string[]; traitKey: string }[] = [];
    for (const item of pool) {
      const matched = this.getMatchedTraits(item, keywords, featureKeywords);
      const score = this.scoreItem(item, keywords, featureKeywords);
      const traitKey = JSON.stringify([...item.traits].sort());
      scored.push({ item, score, matchedTraits: matched, traitKey });
    }

    scored.sort((a, b) => b.score - a.score);

    const results: MatchResult<T>[] = [];
    const seenTraitKeys = new Set<string>();

    for (const entry of scored) {
      if (results.length >= count) break;
      if (seenTraitKeys.has(entry.traitKey)) continue;

      seenTraitKeys.add(entry.traitKey);

      const maxPossibleScore = keywords.length * WEIGHT_TAG_DIRECT
        + keywords.length * WEIGHT_NAME_SUBSTRING
        + featureKeywords.length * WEIGHT_FEATURE_CONTEXT;
      const normalizedScore = maxPossibleScore > 0 ? Math.min(entry.score / maxPossibleScore, 1) : 0;

      results.push({
        item: entry.item,
        score: normalizedScore,
        matchedTraits: entry.matchedTraits,
      });
    }

    return results;
  }

  private getMatchedTraits(item: PoolItem, keywords: string[], featureKeywords: string[]): string[] {
    const matched: string[] = [];
    for (const trait of item.traits) {
      const traitLower = trait.toLowerCase();
      const isMatch = keywords.some(kw => traitLower === kw || traitLower.includes(kw))
        || featureKeywords.some(fkw => traitLower === fkw || traitLower.includes(fkw));
      if (isMatch) matched.push(trait);
    }
    return matched;
  }

  private scoreItem(item: PoolItem, keywords: string[], featureKeywords: string[]): number {
    let score = 0;
    for (const trait of item.traits) {
      const traitLower = trait.toLowerCase();
      for (const kw of keywords) {
        if (traitLower === kw) score += WEIGHT_TAG_DIRECT;
        else if (traitLower.includes(kw)) score += WEIGHT_NAME_SUBSTRING;
      }
      for (const fkw of featureKeywords) {
        if (traitLower === fkw || traitLower.includes(fkw)) score += WEIGHT_FEATURE_CONTEXT;
      }
    }
    return score;
  }
}
