/**
 * Parallel Execution Manager
 *
 * Manages parallel test execution across different apps and contexts.
 * Handles worker coordination, result aggregation, and resource management.
 *
 * @module config/execution/ParallelExecutionManager
 */

import { spawn, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { type AppName, getExecutionMode, getSupportedApps } from './ExecutionMode';

/**
 * Worker status
 */
export type WorkerStatus = 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';

/**
 * Test result
 */
export interface TestResult {
  /** Test name */
  name: string;
  /** Test status */
  status: 'passed' | 'failed' | 'skipped' | 'pending';
  /** Duration in ms */
  duration: number;
  /** Error message if failed */
  error?: string;
  /** Retry count */
  retries: number;
}

/**
 * Worker result
 */
export interface WorkerResult {
  /** Worker ID */
  workerId: string;
  /** App being tested */
  app: AppName;
  /** Exit code */
  exitCode: number;
  /** Start time */
  startTime: Date;
  /** End time */
  endTime: Date;
  /** Duration in ms */
  duration: number;
  /** Test results */
  tests: TestResult[];
  /** Total passed */
  passed: number;
  /** Total failed */
  failed: number;
  /** Total skipped */
  skipped: number;
  /** Output log */
  output: string;
  /** Error output */
  errorOutput: string;
}

/**
 * Worker configuration
 */
export interface WorkerConfig {
  /** App to test */
  app: AppName;
  /** Tags to include */
  tags?: string[];
  /** Tags to exclude */
  excludeTags?: string[];
  /** Specific feature files */
  features?: string[];
  /** Environment variables */
  env?: Record<string, string>;
  /** Timeout in ms */
  timeout?: number;
  /** Retry count */
  retries?: number;
}

/**
 * Execution plan
 */
export interface ExecutionPlan {
  /** Plan ID */
  id: string;
  /** Workers to run */
  workers: WorkerConfig[];
  /** Max parallel workers */
  maxParallel: number;
  /** Global timeout */
  timeout: number;
  /** Fail fast on first failure */
  failFast: boolean;
  /** Created at */
  createdAt: Date;
}

/**
 * Execution summary
 */
export interface ExecutionSummary {
  /** Plan ID */
  planId: string;
  /** Start time */
  startTime: Date;
  /** End time */
  endTime: Date;
  /** Total duration */
  duration: number;
  /** Overall status */
  status: 'passed' | 'failed' | 'cancelled';
  /** Worker results */
  workers: WorkerResult[];
  /** Total tests */
  totalTests: number;
  /** Total passed */
  totalPassed: number;
  /** Total failed */
  totalFailed: number;
  /** Total skipped */
  totalSkipped: number;
  /** Pass rate */
  passRate: number;
}

/**
 * Manager configuration
 */
export interface ManagerConfig {
  /** Max parallel workers */
  maxParallel: number;
  /** Default timeout per worker (ms) */
  defaultTimeout: number;
  /** Default retry count */
  defaultRetries: number;
  /** Fail fast on first failure */
  failFast: boolean;
  /** Output directory for results */
  outputDir: string;
  /** Verbose logging */
  verbose: boolean;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: ManagerConfig = {
  maxParallel: 4,
  defaultTimeout: 600000, // 10 minutes
  defaultRetries: 2,
  failFast: false,
  outputDir: 'test-results',
  verbose: false,
};

/**
 * Worker instance
 */
interface WorkerInstance {
  id: string;
  config: WorkerConfig;
  process: ChildProcess | null;
  status: WorkerStatus;
  output: string;
  errorOutput: string;
  startTime: Date | null;
  endTime: Date | null;
}

/**
 * Parallel Execution Manager
 *
 * Orchestrates parallel test execution across multiple apps.
 */
export class ParallelExecutionManager extends EventEmitter {
  private config: ManagerConfig;
  private workers: Map<string, WorkerInstance> = new Map();
  private activeWorkers = 0;
  private pendingWorkers: WorkerConfig[] = [];
  private results: WorkerResult[] = [];
  private cancelled = false;
  private currentPlan: ExecutionPlan | null = null;

  constructor(config: Partial<ManagerConfig> = {}) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Create an execution plan
   */
  createPlan(workers: WorkerConfig[], options: Partial<ExecutionPlan> = {}): ExecutionPlan {
    const plan: ExecutionPlan = {
      id: `plan-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      workers,
      maxParallel: options.maxParallel ?? this.config.maxParallel,
      timeout: options.timeout ?? this.config.defaultTimeout,
      failFast: options.failFast ?? this.config.failFast,
      createdAt: new Date(),
    };

    return plan;
  }

  /**
   * Create a plan to run all supported apps
   */
  createAllAppsPlan(options: Partial<ExecutionPlan> = {}): ExecutionPlan {
    const apps = getSupportedApps();
    const workers: WorkerConfig[] = apps.map(app => {
      const mode = getExecutionMode(app);
      return {
        app,
        tags: mode.includeTags,
        excludeTags: mode.excludeTags,
        timeout: mode.defaultTimeout,
      };
    });

    return this.createPlan(workers, options);
  }

  /**
   * Execute a plan
   */
  async execute(plan: ExecutionPlan): Promise<ExecutionSummary> {
    this.currentPlan = plan;
    this.cancelled = false;
    this.results = [];
    this.pendingWorkers = [...plan.workers];

    const startTime = new Date();
    this.emit('plan:start', plan);

    try {
      // Start initial workers up to maxParallel
      while (this.activeWorkers < plan.maxParallel && this.pendingWorkers.length > 0) {
        await this.startNextWorker();
      }

      // Wait for all workers to complete
      await this.waitForCompletion(plan.timeout);
    } catch (error) {
      this.emit('plan:error', error);
    }

    const endTime = new Date();

    // Calculate summary
    const summary = this.createSummary(plan.id, startTime, endTime);
    this.emit('plan:complete', summary);

    this.currentPlan = null;
    return summary;
  }

  /**
   * Cancel execution
   */
  cancel(): void {
    this.cancelled = true;
    this.pendingWorkers = [];

    // Kill all active workers
    for (const worker of this.workers.values()) {
      if (worker.process && worker.status === 'running') {
        worker.process.kill('SIGTERM');
        worker.status = 'cancelled';
      }
    }

    this.emit('plan:cancelled');
  }

  /**
   * Start the next pending worker
   */
  private async startNextWorker(): Promise<void> {
    if (this.cancelled || this.pendingWorkers.length === 0) {
      return;
    }

    const workerConfig = this.pendingWorkers.shift()!;
    const workerId = `worker-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const worker: WorkerInstance = {
      id: workerId,
      config: workerConfig,
      process: null,
      status: 'idle',
      output: '',
      errorOutput: '',
      startTime: null,
      endTime: null,
    };

    this.workers.set(workerId, worker);
    this.activeWorkers++;

    try {
      await this.runWorker(worker);
    } catch (error) {
      worker.status = 'failed';
      worker.errorOutput += `\n${error}`;
    }

    this.activeWorkers--;

    // Check fail fast
    if (
      this.currentPlan?.failFast &&
      worker.status === 'failed' &&
      !this.cancelled
    ) {
      this.cancel();
      return;
    }

    // Start next worker if available
    if (!this.cancelled && this.pendingWorkers.length > 0) {
      await this.startNextWorker();
    }
  }

  /**
   * Run a worker
   */
  private async runWorker(worker: WorkerInstance): Promise<void> {
    const mode = getExecutionMode(worker.config.app);

    // Build command
    const command = this.buildCommand(worker.config, mode);

    worker.startTime = new Date();
    worker.status = 'running';
    this.emit('worker:start', { workerId: worker.id, app: worker.config.app });

    return new Promise((resolve, reject) => {
      const env = {
        ...process.env,
        TARGET_APP: worker.config.app,
        ...worker.config.env,
      };

      if (this.config.verbose) {
        console.log(`[${worker.id}] Starting: ${command.join(' ')}`);
      }

      worker.process = spawn(command[0], command.slice(1), {
        env,
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      worker.process.stdout?.on('data', (data: Buffer) => {
        const text = data.toString();
        worker.output += text;
        if (this.config.verbose) {
          process.stdout.write(`[${worker.id}] ${text}`);
        }
      });

      worker.process.stderr?.on('data', (data: Buffer) => {
        const text = data.toString();
        worker.errorOutput += text;
        if (this.config.verbose) {
          process.stderr.write(`[${worker.id}] ${text}`);
        }
      });

      const timeout = setTimeout(() => {
        if (worker.process) {
          worker.process.kill('SIGTERM');
          worker.status = 'failed';
          worker.errorOutput += '\nWorker timed out';
        }
      }, worker.config.timeout || this.config.defaultTimeout);

      worker.process.on('close', (code) => {
        clearTimeout(timeout);
        worker.endTime = new Date();
        worker.status = code === 0 ? 'completed' : 'failed';

        const result = this.createWorkerResult(worker, code || 0);
        this.results.push(result);

        this.emit('worker:complete', result);
        resolve();
      });

      worker.process.on('error', (error) => {
        clearTimeout(timeout);
        worker.endTime = new Date();
        worker.status = 'failed';
        worker.errorOutput += `\n${error.message}`;
        reject(error);
      });
    });
  }

  /**
   * Build test command for a worker
   */
  private buildCommand(
    workerConfig: WorkerConfig,
    mode: ReturnType<typeof getExecutionMode>
  ): string[] {
    const command: string[] = ['npx'];

    if (mode.framework === 'cucumber' || mode.framework === 'both') {
      command.push('cucumber-js');
      command.push('--config', `config/cucumber/cucumber.${workerConfig.app}.js`);

      // Add tags
      if (workerConfig.tags && workerConfig.tags.length > 0) {
        command.push('--tags', workerConfig.tags.join(' and '));
      }

      // Add specific features
      if (workerConfig.features && workerConfig.features.length > 0) {
        command.push(...workerConfig.features);
      }

      // Add retries
      const retries = workerConfig.retries ?? this.config.defaultRetries;
      if (retries > 0) {
        command.push('--retry', retries.toString());
      }
    } else {
      // Playwright
      command.push('playwright', 'test');
      command.push('--project', workerConfig.app);

      if (workerConfig.tags && workerConfig.tags.length > 0) {
        command.push('--grep', workerConfig.tags.join('|'));
      }
    }

    return command;
  }

  /**
   * Create worker result
   */
  private createWorkerResult(worker: WorkerInstance, exitCode: number): WorkerResult {
    const tests = this.parseTestResults(worker.output);
    const passed = tests.filter(t => t.status === 'passed').length;
    const failed = tests.filter(t => t.status === 'failed').length;
    const skipped = tests.filter(t => t.status === 'skipped').length;

    return {
      workerId: worker.id,
      app: worker.config.app,
      exitCode,
      startTime: worker.startTime!,
      endTime: worker.endTime!,
      duration: worker.endTime!.getTime() - worker.startTime!.getTime(),
      tests,
      passed,
      failed,
      skipped,
      output: worker.output,
      errorOutput: worker.errorOutput,
    };
  }

  /**
   * Parse test results from output
   */
  private parseTestResults(output: string): TestResult[] {
    const results: TestResult[] = [];

    // Parse Cucumber-style output
    const scenarioRegex = /(?:✓|✔|√|PASS|passed)\s+(.+?)\s+\((\d+)ms\)/g;
    const failedRegex = /(?:✗|✘|×|FAIL|failed)\s+(.+)/g;
    const skippedRegex = /(?:-|SKIP|skipped|pending)\s+(.+)/g;

    let match;

    while ((match = scenarioRegex.exec(output)) !== null) {
      results.push({
        name: match[1].trim(),
        status: 'passed',
        duration: parseInt(match[2], 10),
        retries: 0,
      });
    }

    while ((match = failedRegex.exec(output)) !== null) {
      results.push({
        name: match[1].trim(),
        status: 'failed',
        duration: 0,
        retries: 0,
      });
    }

    while ((match = skippedRegex.exec(output)) !== null) {
      results.push({
        name: match[1].trim(),
        status: 'skipped',
        duration: 0,
        retries: 0,
      });
    }

    return results;
  }

  /**
   * Wait for all workers to complete
   */
  private async waitForCompletion(timeout: number): Promise<void> {
    const startTime = Date.now();

    while (this.activeWorkers > 0 || this.pendingWorkers.length > 0) {
      if (this.cancelled) {
        break;
      }

      if (Date.now() - startTime > timeout) {
        this.cancel();
        throw new Error('Execution plan timed out');
      }

      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /**
   * Create execution summary
   */
  private createSummary(
    planId: string,
    startTime: Date,
    endTime: Date
  ): ExecutionSummary {
    const totalTests = this.results.reduce((sum, r) => sum + r.tests.length, 0);
    const totalPassed = this.results.reduce((sum, r) => sum + r.passed, 0);
    const totalFailed = this.results.reduce((sum, r) => sum + r.failed, 0);
    const totalSkipped = this.results.reduce((sum, r) => sum + r.skipped, 0);

    const status = this.cancelled
      ? 'cancelled'
      : totalFailed > 0
        ? 'failed'
        : 'passed';

    return {
      planId,
      startTime,
      endTime,
      duration: endTime.getTime() - startTime.getTime(),
      status,
      workers: this.results,
      totalTests,
      totalPassed,
      totalFailed,
      totalSkipped,
      passRate: totalTests > 0 ? totalPassed / totalTests : 0,
    };
  }

  /**
   * Format summary as string
   */
  formatSummary(summary: ExecutionSummary): string {
    const lines: string[] = [];

    lines.push('═══════════════════════════════════════════════════════════════');
    lines.push('                    EXECUTION SUMMARY');
    lines.push('═══════════════════════════════════════════════════════════════');
    lines.push('');
    lines.push(`Plan ID: ${summary.planId}`);
    lines.push(`Status: ${summary.status.toUpperCase()}`);
    lines.push(`Duration: ${(summary.duration / 1000).toFixed(2)}s`);
    lines.push('');
    lines.push('───────────────────────────────────────────────────────────────');
    lines.push('                    TEST RESULTS');
    lines.push('───────────────────────────────────────────────────────────────');
    lines.push(`Total Tests: ${summary.totalTests}`);
    lines.push(`  ✓ Passed:  ${summary.totalPassed}`);
    lines.push(`  ✗ Failed:  ${summary.totalFailed}`);
    lines.push(`  - Skipped: ${summary.totalSkipped}`);
    lines.push(`  Pass Rate: ${(summary.passRate * 100).toFixed(1)}%`);
    lines.push('');
    lines.push('───────────────────────────────────────────────────────────────');
    lines.push('                    WORKER DETAILS');
    lines.push('───────────────────────────────────────────────────────────────');

    for (const worker of summary.workers) {
      const statusIcon = worker.exitCode === 0 ? '✓' : '✗';
      lines.push(`${statusIcon} ${worker.app.toUpperCase()}`);
      lines.push(`    Duration: ${(worker.duration / 1000).toFixed(2)}s`);
      lines.push(`    Tests: ${worker.passed}/${worker.tests.length} passed`);
      if (worker.failed > 0) {
        lines.push(`    Failed: ${worker.failed}`);
      }
    }

    lines.push('');
    lines.push('═══════════════════════════════════════════════════════════════');

    return lines.join('\n');
  }
}

/**
 * Singleton instance
 */
let managerInstance: ParallelExecutionManager | null = null;

/**
 * Get singleton manager
 */
export function getParallelExecutionManager(
  config?: Partial<ManagerConfig>
): ParallelExecutionManager {
  if (!managerInstance) {
    managerInstance = new ParallelExecutionManager(config);
  }
  return managerInstance;
}

/**
 * Run tests for a specific app
 */
export async function runAppTests(
  app: AppName,
  options: Partial<WorkerConfig> = {}
): Promise<WorkerResult> {
  const manager = getParallelExecutionManager();
  const plan = manager.createPlan([{ app, ...options }], { maxParallel: 1 });
  const summary = await manager.execute(plan);
  return summary.workers[0];
}

/**
 * Run tests for all apps in parallel
 */
export async function runAllAppsTests(
  options: Partial<ExecutionPlan> = {}
): Promise<ExecutionSummary> {
  const manager = getParallelExecutionManager();
  const plan = manager.createAllAppsPlan(options);
  return manager.execute(plan);
}
