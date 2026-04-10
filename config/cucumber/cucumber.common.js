/**
 * Shared Cucumber Configuration
 *
 * Common settings used by all app-specific Cucumber configs.
 * @module config/cucumber/cucumber.common
 */

// Load .env file before anything reads process.env
require('dotenv').config();

module.exports = {
  // TypeScript support
  requireModule: ['ts-node/register'],

  // Format options
  formatOptions: {
    snippetInterface: 'async-await',
  },

  // Publishing
  publishQuiet: true,

  // Retry configuration
  retry: parseInt(process.env.CUCUMBER_RETRY || '2', 10),
  retryTagFilter: parseInt(process.env.CUCUMBER_RETRY || '2', 10) > 0 ? '@flaky' : undefined,

  // Strict mode (fail on pending/undefined steps)
  strict: process.env.CUCUMBER_STRICT !== 'false',

  // Dry run mode
  dryRun: process.env.DRY_RUN === 'true',

  // Default timeout
  timeout: parseInt(process.env.CUCUMBER_TIMEOUT || '60000', 10),

  // Shared support files
  sharedRequire: [],

  // Shared infrastructure (loaded by all apps)
  infrastructureRequire: [
    'shared/core/**/*.ts',
    'shared/utils/**/*.ts',
    'shared/services/**/*.ts',
    'shared/infrastructure/**/*.ts',
  ],
};
