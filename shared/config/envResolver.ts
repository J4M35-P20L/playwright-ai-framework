/**
 * Environment Resolver
 *
 * Loads per-app, per-environment .env files based on the TEST_ENV variable.
 * Mirrors the Java framework's Maven property-copy mechanism:
 *   Java:  mvn test -Dsystem.env=blue  → copies blue.properties → environment.properties
 *   Node:  TEST_ENV=blue               → loads apps/{app}/config/environments/blue.env
 *
 * Explicit environment variables (e.g., from CI secrets) are never overridden.
 *
 * @module shared/config/envResolver
 */

import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';
import type { AppName } from '../types';

/** All supported environment names matching the Java framework */
export type TestEnvironment =
  | 'staging'
  | 'blue'
  | 'dev'
  | 'hotfix'
  | 'indigo'
  | 'teal'
  | 'prod'
  | 'sandbox'
  | 'local';

const VALID_ENVIRONMENTS: TestEnvironment[] = [
  'staging', 'blue', 'dev', 'hotfix', 'indigo', 'teal', 'prod', 'sandbox', 'local',
];

const DEFAULT_ENVIRONMENT: TestEnvironment = 'staging';

/**
 * Resolve and load environment-specific .env file for a given app.
 *
 * @param app - The application name
 * @returns The parsed key-value pairs from the .env file
 *
 * @example
 *   // In apps/myapp/config/environment.ts (top of file):
 *   import { resolveEnvironment } from '../../../shared/config/envResolver';
 *   resolveEnvironment('myapp');
 */
export function resolveEnvironment(app: AppName): Record<string, string> {
  const envName = getTestEnvironment();

  // Resolve path relative to project root
  const projectRoot = path.resolve(__dirname, '..', '..');
  const envFile = path.join(projectRoot, 'apps', app, 'config', 'environments', `${envName}.env`);

  if (!fs.existsSync(envFile)) {
    console.warn(
      `[envResolver] Environment file not found: ${envFile}. ` +
      `Falling back to explicit env vars. Set TEST_ENV to one of: ${VALID_ENVIRONMENTS.join(', ')}`
    );
    return {};
  }

  // override: false ensures explicit env vars (CI secrets, .env at root) are never overwritten
  const result = dotenv.config({ path: envFile, override: false });

  if (result.error) {
    console.warn(`[envResolver] Error loading ${envFile}: ${result.error.message}`);
    return {};
  }

  return result.parsed ?? {};
}

/**
 * Get the current test environment from TEST_ENV, falling back to PLAYWRIGHT_ENV, then 'staging'.
 */
export function getTestEnvironment(): TestEnvironment {
  const raw = process.env.TEST_ENV || process.env.PLAYWRIGHT_ENV || DEFAULT_ENVIRONMENT;
  const normalized = raw.toLowerCase().trim();

  if (!VALID_ENVIRONMENTS.includes(normalized as TestEnvironment)) {
    console.warn(
      `[envResolver] Invalid TEST_ENV="${raw}". ` +
      `Valid values: ${VALID_ENVIRONMENTS.join(', ')}. Falling back to "${DEFAULT_ENVIRONMENT}".`
    );
    return DEFAULT_ENVIRONMENT;
  }

  return normalized as TestEnvironment;
}

/**
 * Check if an environment file exists for a given app and environment.
 */
export function hasEnvironmentFile(app: AppName, env?: TestEnvironment): boolean {
  const envName = env ?? getTestEnvironment();
  const projectRoot = path.resolve(__dirname, '..', '..');
  const envFile = path.join(projectRoot, 'apps', app, 'config', 'environments', `${envName}.env`);
  return fs.existsSync(envFile);
}
