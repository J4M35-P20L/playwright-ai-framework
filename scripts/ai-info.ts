#!/usr/bin/env ts-node
/**
 * AI Provider Configuration Diagnostic
 *
 * Shows which AI providers are configured, which is active,
 * and which credentials are missing.
 *
 * Usage: npm run ai:info
 *
 * @module scripts/ai-info
 */

import { AiClientFactory } from '../shared/services/ai/AiClientFactory';
import type { AiProvider, AiProviderName } from '../shared/services/ai/types';

// ─── Provider credential descriptions ───────────

const CREDENTIAL_HINTS: Record<AiProviderName, string> = {
  'claude-bedrock': 'AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY',
  'claude-direct': 'ANTHROPIC_API_KEY',
  'openai': 'OPENAI_API_KEY',
  'gemini': 'GEMINI_API_KEY',
  'github-models': 'GITHUB_TOKEN + AI_PROVIDER=github-models',
};

const ALL_PROVIDERS: AiProviderName[] = [
  'claude-bedrock',
  'claude-direct',
  'openai',
  'gemini',
  'github-models',
];

// ─── Main ───────────────────────────────────────

function main(): void {
  console.log('\nAI Provider Configuration');
  console.log('\u2500'.repeat(25));

  const available = AiClientFactory.detectAvailable();
  const override = process.env.AI_PROVIDER || 'not set';

  let active: AiProvider | null = null;
  try {
    active = AiClientFactory.create();
  } catch {
    // No provider available
  }

  if (active) {
    console.log(`Active provider:  ${active.getProviderName()}`);
    console.log(`Default model:    ${active.getDefaultModel()}`);
  } else {
    console.log('Active provider:  none');
  }
  console.log(`Override (AI_PROVIDER): ${override}`);

  console.log('\nAvailable providers:');
  for (const name of ALL_PROVIDERS) {
    const isAvail = available.includes(name);
    const icon = isAvail ? '\u2714' : '\u2718';
    const hint = CREDENTIAL_HINTS[name];
    const status = isAvail ? `(${hint})` : `(${hint} not set)`;
    console.log(`  ${icon} ${name.padEnd(18)} ${status}`);
  }

  console.log('');
}

main();
