/**
 * Reporting Adapter
 *
 * Unified test reporting with support for multiple formats,
 * artifact attachment, and metrics aggregation.
 *
 * @module shared/infrastructure/reporting/ReportingAdapter
 */

import * as fs from 'fs';
import * as path from 'path';
import { getLogger, type Logger } from '../logging';

/**
 * Test status
 */
export type TestStatus = 'passed' | 'failed' | 'skipped' | 'broken' | 'pending';

/**
 * Test severity
 */
export type TestSeverity = 'blocker' | 'critical' | 'normal' | 'minor' | 'trivial';

/**
 * Attachment type
 */
export type AttachmentType = 'screenshot' | 'video' | 'trace' | 'log' | 'json' | 'text' | 'html';

/**
 * Test attachment
 */
export interface TestAttachment {
  /** Attachment name */
  name: string;
  /** Attachment type */
  type: AttachmentType;
  /** File path or content */
  source: string;
  /** MIME type */
  mimeType?: string;
  /** Is base64 encoded */
  base64?: boolean;
}

/**
 * Test step
 */
export interface TestStep {
  /** Step name */
  name: string;
  /** Step status */
  status: TestStatus;
  /** Step duration in ms */
  duration: number;
  /** Step start time */
  startTime: Date;
  /** Step attachments */
  attachments?: TestAttachment[];
  /** Step parameters */
  parameters?: Record<string, string>;
  /** Nested steps */
  steps?: TestStep[];
  /** Error message if failed */
  error?: string;
}

/**
 * Test case result
 */
export interface TestCaseResult {
  /** Unique test ID */
  id: string;
  /** Test name */
  name: string;
  /** Full test path */
  fullName: string;
  /** Test status */
  status: TestStatus;
  /** Test severity */
  severity?: TestSeverity;
  /** Duration in ms */
  duration: number;
  /** Start time */
  startTime: Date;
  /** End time */
  endTime: Date;
  /** Test steps */
  steps: TestStep[];
  /** Attachments */
  attachments: TestAttachment[];
  /** Labels/tags */
  labels: Record<string, string>;
  /** Parameters */
  parameters: Record<string, string>;
  /** Links */
  links: Array<{ name: string; url: string; type?: string }>;
  /** Error details */
  error?: {
    message: string;
    trace?: string;
  };
  /** Retry count */
  retryCount: number;
  /** Parent suite */
  suite?: string;
  /** Feature name (for BDD) */
  feature?: string;
  /** Scenario name (for BDD) */
  scenario?: string;
}

/**
 * Test suite result
 */
export interface TestSuiteResult {
  /** Suite name */
  name: string;
  /** Suite status */
  status: TestStatus;
  /** Start time */
  startTime: Date;
  /** End time */
  endTime: Date;
  /** Duration in ms */
  duration: number;
  /** Test cases */
  tests: TestCaseResult[];
  /** Child suites */
  suites: TestSuiteResult[];
  /** Suite-level attachments */
  attachments: TestAttachment[];
}

/**
 * Test run summary
 */
export interface TestRunSummary {
  /** Run ID */
  runId: string;
  /** Start time */
  startTime: Date;
  /** End time */
  endTime: Date;
  /** Total duration */
  duration: number;
  /** Total tests */
  total: number;
  /** Passed tests */
  passed: number;
  /** Failed tests */
  failed: number;
  /** Skipped tests */
  skipped: number;
  /** Broken tests */
  broken: number;
  /** Pass rate percentage */
  passRate: number;
  /** Environment info */
  environment: Record<string, string>;
  /** App being tested */
  app?: string;
  /** Browser/platform info */
  platform?: string;
}

/**
 * Report format
 */
export type ReportFormat = 'allure' | 'junit' | 'json' | 'html' | 'custom';

/**
 * Reporter configuration
 */
export interface ReporterConfig {
  /** Output directory */
  outputDir: string;
  /** Report formats to generate */
  formats: ReportFormat[];
  /** Screenshot on failure */
  screenshotOnFailure: boolean;
  /** Attach traces */
  attachTraces: boolean;
  /** Attach videos */
  attachVideos: boolean;
  /** Environment info */
  environment?: Record<string, string>;
  /** Custom metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: ReporterConfig = {
  outputDir: 'allure-results',
  formats: ['allure', 'json'],
  screenshotOnFailure: true,
  attachTraces: true,
  attachVideos: false,
};

/**
 * Allure result file structure
 */
interface AllureResult {
  uuid: string;
  historyId: string;
  name: string;
  fullName: string;
  status: string;
  stage: string;
  start: number;
  stop: number;
  steps: AllureStep[];
  attachments: AllureAttachment[];
  parameters: Array<{ name: string; value: string }>;
  labels: Array<{ name: string; value: string }>;
  links: Array<{ name: string; url: string; type?: string }>;
  statusDetails?: { message: string; trace?: string };
}

interface AllureStep {
  name: string;
  status: string;
  stage: string;
  start: number;
  stop: number;
  steps?: AllureStep[];
  attachments?: AllureAttachment[];
  parameters?: Array<{ name: string; value: string }>;
  statusDetails?: { message: string };
}

interface AllureAttachment {
  name: string;
  source: string;
  type: string;
}

/**
 * Reporting Adapter
 */
export class ReportingAdapter {
  private readonly config: ReporterConfig;
  private readonly logger: Logger;
  private currentTest: TestCaseResult | null = null;
  private currentStepStack: TestStep[] = [];
  private suites: Map<string, TestSuiteResult> = new Map();
  private testResults: TestCaseResult[] = [];
  private runStartTime: Date = new Date();
  private runId: string;

  constructor(config: Partial<ReporterConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.logger = getLogger('ReportingAdapter');
    this.runId = `run-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    this.ensureOutputDir();
  }

  /**
   * Ensure output directory exists
   */
  private ensureOutputDir(): void {
    if (!fs.existsSync(this.config.outputDir)) {
      fs.mkdirSync(this.config.outputDir, { recursive: true });
    }
  }

  /**
   * Start test run
   */
  startRun(environment?: Record<string, string>): void {
    this.runStartTime = new Date();
    this.testResults = [];
    this.suites.clear();

    if (environment) {
      this.writeEnvironmentFile(environment);
    }

    this.logger.info('Test run started', { runId: this.runId });
  }

  /**
   * End test run
   */
  endRun(): TestRunSummary {
    const endTime = new Date();
    const summary = this.calculateSummary(endTime);

    // Write summary file
    this.writeSummaryFile(summary);

    this.logger.info('Test run completed', {
      runId: this.runId,
      total: summary.total,
      passed: summary.passed,
      failed: summary.failed,
      passRate: `${summary.passRate.toFixed(1)}%`,
    });

    return summary;
  }

  /**
   * Start test case
   */
  startTest(options: {
    id?: string;
    name: string;
    fullName?: string;
    suite?: string;
    feature?: string;
    scenario?: string;
    severity?: TestSeverity;
    labels?: Record<string, string>;
    parameters?: Record<string, string>;
  }): void {
    this.currentTest = {
      id: options.id || `test-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      name: options.name,
      fullName: options.fullName || options.name,
      status: 'pending',
      severity: options.severity,
      duration: 0,
      startTime: new Date(),
      endTime: new Date(),
      steps: [],
      attachments: [],
      labels: options.labels || {},
      parameters: options.parameters || {},
      links: [],
      retryCount: 0,
      suite: options.suite,
      feature: options.feature,
      scenario: options.scenario,
    };

    this.currentStepStack = [];
    this.logger.debug(`Test started: ${options.name}`);
  }

  /**
   * End test case
   */
  endTest(status: TestStatus, error?: { message: string; trace?: string }): void {
    if (!this.currentTest) {
      this.logger.warn('endTest called without active test');
      return;
    }

    this.currentTest.endTime = new Date();
    this.currentTest.duration = this.currentTest.endTime.getTime() - this.currentTest.startTime.getTime();
    this.currentTest.status = status;

    if (error) {
      this.currentTest.error = error;
    }

    // Write result files
    this.writeTestResult(this.currentTest);
    this.testResults.push(this.currentTest);

    this.logger.debug(`Test ended: ${this.currentTest.name} - ${status}`, {
      duration: this.currentTest.duration,
    });

    this.currentTest = null;
    this.currentStepStack = [];
  }

  /**
   * Start step
   */
  startStep(name: string, parameters?: Record<string, string>): void {
    const step: TestStep = {
      name,
      status: 'pending',
      duration: 0,
      startTime: new Date(),
      parameters,
      steps: [],
      attachments: [],
    };

    if (this.currentStepStack.length > 0) {
      // Nested step
      const parent = this.currentStepStack[this.currentStepStack.length - 1];
      if (!parent.steps) {
        parent.steps = [];
      }
      parent.steps.push(step);
    } else if (this.currentTest) {
      // Top-level step
      this.currentTest.steps.push(step);
    }

    this.currentStepStack.push(step);
  }

  /**
   * End step
   */
  endStep(status: TestStatus = 'passed', error?: string): void {
    const step = this.currentStepStack.pop();
    if (!step) {
      return;
    }

    step.status = status;
    step.duration = Date.now() - step.startTime.getTime();

    if (error) {
      step.error = error;
    }
  }

  /**
   * Add attachment to current test or step
   */
  addAttachment(attachment: TestAttachment): void {
    // Copy file to results dir if it's a path
    let source = attachment.source;
    if (fs.existsSync(attachment.source)) {
      const ext = path.extname(attachment.source);
      const filename = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}${ext}`;
      const destPath = path.join(this.config.outputDir, filename);
      fs.copyFileSync(attachment.source, destPath);
      source = filename;
    }

    const processedAttachment = { ...attachment, source };

    if (this.currentStepStack.length > 0) {
      const step = this.currentStepStack[this.currentStepStack.length - 1];
      if (!step.attachments) {
        step.attachments = [];
      }
      step.attachments.push(processedAttachment);
    } else if (this.currentTest) {
      this.currentTest.attachments.push(processedAttachment);
    }
  }

  /**
   * Add screenshot
   */
  addScreenshot(name: string, source: string): void {
    this.addAttachment({
      name,
      type: 'screenshot',
      source,
      mimeType: 'image/png',
    });
  }

  /**
   * Add video
   */
  addVideo(name: string, source: string): void {
    this.addAttachment({
      name,
      type: 'video',
      source,
      mimeType: 'video/webm',
    });
  }

  /**
   * Add trace
   */
  addTrace(name: string, source: string): void {
    this.addAttachment({
      name,
      type: 'trace',
      source,
      mimeType: 'application/zip',
    });
  }

  /**
   * Add label to current test
   */
  addLabel(name: string, value: string): void {
    if (this.currentTest) {
      this.currentTest.labels[name] = value;
    }
  }

  /**
   * Add link to current test
   */
  addLink(name: string, url: string, type?: string): void {
    if (this.currentTest) {
      this.currentTest.links.push({ name, url, type });
    }
  }

  /**
   * Add Jira link
   */
  addJiraLink(issueKey: string, baseUrl?: string): void {
    const url = baseUrl
      ? `${baseUrl}/browse/${issueKey}`
      : `https://jira.example.com/browse/${issueKey}`;
    this.addLink(issueKey, url, 'issue');
  }

  /**
   * Set test severity
   */
  setSeverity(severity: TestSeverity): void {
    if (this.currentTest) {
      this.currentTest.severity = severity;
    }
  }

  /**
   * Write test result to file
   */
  private writeTestResult(test: TestCaseResult): void {
    if (this.config.formats.includes('allure')) {
      this.writeAllureResult(test);
    }

    if (this.config.formats.includes('json')) {
      this.writeJsonResult(test);
    }
  }

  /**
   * Write Allure result file
   */
  private writeAllureResult(test: TestCaseResult): void {
    const allureResult: AllureResult = {
      uuid: test.id,
      historyId: this.generateHistoryId(test.fullName),
      name: test.name,
      fullName: test.fullName,
      status: this.mapStatusToAllure(test.status),
      stage: 'finished',
      start: test.startTime.getTime(),
      stop: test.endTime.getTime(),
      steps: test.steps.map((s) => this.convertStepToAllure(s)),
      attachments: test.attachments.map((a) => ({
        name: a.name,
        source: a.source,
        type: a.mimeType || this.getMimeType(a.type),
      })),
      parameters: Object.entries(test.parameters).map(([name, value]) => ({ name, value })),
      labels: [
        ...Object.entries(test.labels).map(([name, value]) => ({ name, value })),
        ...(test.severity ? [{ name: 'severity', value: test.severity }] : []),
        ...(test.suite ? [{ name: 'suite', value: test.suite }] : []),
        ...(test.feature ? [{ name: 'feature', value: test.feature }] : []),
        ...(test.scenario ? [{ name: 'story', value: test.scenario }] : []),
      ],
      links: test.links,
    };

    if (test.error) {
      allureResult.statusDetails = {
        message: test.error.message,
        trace: test.error.trace,
      };
    }

    const filename = `${test.id}-result.json`;
    const filepath = path.join(this.config.outputDir, filename);
    fs.writeFileSync(filepath, JSON.stringify(allureResult, null, 2));
  }

  /**
   * Convert step to Allure format
   */
  private convertStepToAllure(step: TestStep): AllureStep {
    return {
      name: step.name,
      status: this.mapStatusToAllure(step.status),
      stage: 'finished',
      start: step.startTime.getTime(),
      stop: step.startTime.getTime() + step.duration,
      steps: step.steps?.map((s) => this.convertStepToAllure(s)),
      attachments: step.attachments?.map((a) => ({
        name: a.name,
        source: a.source,
        type: a.mimeType || this.getMimeType(a.type),
      })),
      parameters: step.parameters
        ? Object.entries(step.parameters).map(([name, value]) => ({ name, value }))
        : undefined,
      statusDetails: step.error ? { message: step.error } : undefined,
    };
  }

  /**
   * Map status to Allure status
   */
  private mapStatusToAllure(status: TestStatus): string {
    switch (status) {
      case 'passed':
        return 'passed';
      case 'failed':
        return 'failed';
      case 'skipped':
        return 'skipped';
      case 'broken':
        return 'broken';
      case 'pending':
        return 'skipped';
      default:
        return 'unknown';
    }
  }

  /**
   * Write JSON result file
   */
  private writeJsonResult(test: TestCaseResult): void {
    const filename = `${test.id}.json`;
    const filepath = path.join(this.config.outputDir, filename);
    fs.writeFileSync(filepath, JSON.stringify(test, null, 2));
  }

  /**
   * Write environment file
   */
  private writeEnvironmentFile(environment: Record<string, string>): void {
    // Allure format
    const allureEnv = Object.entries(environment)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');

    fs.writeFileSync(path.join(this.config.outputDir, 'environment.properties'), allureEnv);

    // JSON format
    fs.writeFileSync(
      path.join(this.config.outputDir, 'environment.json'),
      JSON.stringify(environment, null, 2)
    );
  }

  /**
   * Write summary file
   */
  private writeSummaryFile(summary: TestRunSummary): void {
    const filepath = path.join(this.config.outputDir, 'summary.json');
    fs.writeFileSync(filepath, JSON.stringify(summary, null, 2));
  }

  /**
   * Calculate run summary
   */
  private calculateSummary(endTime: Date): TestRunSummary {
    const passed = this.testResults.filter((t) => t.status === 'passed').length;
    const failed = this.testResults.filter((t) => t.status === 'failed').length;
    const skipped = this.testResults.filter((t) => t.status === 'skipped').length;
    const broken = this.testResults.filter((t) => t.status === 'broken').length;
    const total = this.testResults.length;

    return {
      runId: this.runId,
      startTime: this.runStartTime,
      endTime,
      duration: endTime.getTime() - this.runStartTime.getTime(),
      total,
      passed,
      failed,
      skipped,
      broken,
      passRate: total > 0 ? (passed / total) * 100 : 0,
      environment: this.config.environment || {},
      app: process.env.TARGET_APP,
      platform: process.env.BROWSER || 'chromium',
    };
  }

  /**
   * Generate history ID for test
   */
  private generateHistoryId(fullName: string): string {
    let hash = 0;
    for (let i = 0; i < fullName.length; i++) {
      const char = fullName.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16);
  }

  /**
   * Get MIME type for attachment type
   */
  private getMimeType(type: AttachmentType): string {
    switch (type) {
      case 'screenshot':
        return 'image/png';
      case 'video':
        return 'video/webm';
      case 'trace':
        return 'application/zip';
      case 'log':
        return 'text/plain';
      case 'json':
        return 'application/json';
      case 'html':
        return 'text/html';
      case 'text':
      default:
        return 'text/plain';
    }
  }

  /**
   * Get current test info
   */
  getCurrentTest(): TestCaseResult | null {
    return this.currentTest;
  }

  /**
   * Get all test results
   */
  getResults(): TestCaseResult[] {
    return [...this.testResults];
  }
}

/**
 * Singleton instance
 */
let reporterInstance: ReportingAdapter | null = null;

/**
 * Get singleton reporter
 */
export function getReporter(config?: Partial<ReporterConfig>): ReportingAdapter {
  if (!reporterInstance) {
    reporterInstance = new ReportingAdapter(config);
  }
  return reporterInstance;
}

/**
 * Reset singleton (for testing)
 */
export function resetReporter(): void {
  reporterInstance = null;
}
