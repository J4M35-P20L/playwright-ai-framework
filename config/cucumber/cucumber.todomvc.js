/**
 * Cucumber Configuration for TodoMVC (Web)
 *
 * Web-based tests using Playwright with Cucumber BDD.
 * @module config/cucumber/cucumber.todomvc
 */

const common = require('./cucumber.common');

module.exports = {
  default: {
    // Inherit common settings
    requireModule: common.requireModule,
    formatOptions: { ...common.formatOptions, resultsDir: 'allure-results/todomvc' },
    publishQuiet: common.publishQuiet,
    retry: common.retry,
    retryTagFilter: common.retryTagFilter,
    strict: common.strict,
    dryRun: common.dryRun,
    timeout: common.timeout,

    // Feature files location
    paths: [
      'apps/todomvc/features/**/*.feature',
    ],

    // Step definitions and support files
    require: [
      'apps/todomvc/steps/**/*.ts',
      'apps/todomvc/support/**/*.ts',
      'shared/steps/**/*.ts',
      ...common.sharedRequire,
    ],

    // World parameters
    worldParameters: {
      app: 'todomvc',
      context: 'web',
      baseUrl: process.env.TODOMVC_BASE_URL || 'https://todomvc.com/examples/react/dist/',
    },

    // Tags filter
    tags: process.env.CUCUMBER_TAGS || '@todomvc and not @skip',

    // Parallel execution
    parallel: parseInt(process.env.CUCUMBER_WORKERS || '1', 10),

    // Reporters
    format: [
      'progress-bar',
      'html:reports/todomvc/cucumber-report.html',
      'json:reports/todomvc/cucumber-report.json',
    ],
  },
};
