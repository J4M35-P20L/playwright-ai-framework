/**
 * Jira Integration Service
 *
 * Provides comprehensive Jira integration for test management,
 * story-to-test traceability, and test execution reporting.
 *
 * @module shared/services/jira/JiraIntegrationService
 */

import { BaseApiClient, createApiClient, type ApiClientResponse, type ApiClientConfig } from '../api';

/**
 * Jira issue types
 */
export type JiraIssueType = 'Story' | 'Bug' | 'Task' | 'Epic' | 'Test' | 'Sub-task' | string;

/**
 * Jira issue status
 */
export type JiraIssueStatus = 'To Do' | 'In Progress' | 'Done' | 'Blocked' | string;

/**
 * Jira priority
 */
export type JiraPriority = 'Highest' | 'High' | 'Medium' | 'Low' | 'Lowest';

/**
 * Jira user
 */
export interface JiraUser {
  accountId: string;
  displayName: string;
  emailAddress?: string;
  avatarUrls?: Record<string, string>;
  active: boolean;
}

/**
 * Jira issue link type
 */
export interface JiraIssueLinkType {
  id: string;
  name: string;
  inward: string;
  outward: string;
}

/**
 * Jira issue link
 */
export interface JiraIssueLink {
  id: string;
  type: JiraIssueLinkType;
  inwardIssue?: JiraIssueReference;
  outwardIssue?: JiraIssueReference;
}

/**
 * Jira issue reference (minimal)
 */
export interface JiraIssueReference {
  id: string;
  key: string;
  self: string;
  fields?: {
    summary?: string;
    status?: { name: string };
    issuetype?: { name: string };
  };
}

/**
 * Jira comment
 */
export interface JiraComment {
  id: string;
  author: JiraUser;
  body: string;
  created: string;
  updated: string;
}

/**
 * Jira attachment
 */
export interface JiraAttachment {
  id: string;
  filename: string;
  author: JiraUser;
  created: string;
  size: number;
  mimeType: string;
  content: string;
}

/**
 * Jira issue (full)
 */
export interface JiraIssue {
  id: string;
  key: string;
  self: string;
  fields: {
    summary: string;
    description?: string;
    issuetype: { name: string; id: string };
    status: { name: string; id: string };
    priority?: { name: string; id: string };
    assignee?: JiraUser;
    reporter?: JiraUser;
    created: string;
    updated: string;
    labels?: string[];
    components?: Array<{ name: string; id: string }>;
    fixVersions?: Array<{ name: string; id: string }>;
    issuelinks?: JiraIssueLink[];
    comment?: { comments: JiraComment[] };
    attachment?: JiraAttachment[];
    [key: string]: unknown;
  };
}

/**
 * Test execution status
 */
export type TestExecutionStatus = 'passed' | 'failed' | 'skipped' | 'blocked' | 'pending';

/**
 * Test execution result
 */
export interface TestExecutionResult {
  /** Test case key */
  testKey: string;
  /** Execution status */
  status: TestExecutionStatus;
  /** Execution duration in ms */
  duration: number;
  /** Error message if failed */
  error?: string;
  /** Stack trace if failed */
  stackTrace?: string;
  /** Screenshots */
  screenshots?: string[];
  /** Execution timestamp */
  executedAt: Date;
  /** Environment info */
  environment?: string;
  /** Browser/App info */
  platform?: string;
}

/**
 * Test cycle
 */
export interface TestCycle {
  id: string;
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  status: 'planned' | 'in-progress' | 'completed';
  projectKey: string;
}

/**
 * JQL query builder options
 */
export interface JqlQueryOptions {
  project?: string;
  issueType?: JiraIssueType | JiraIssueType[];
  status?: JiraIssueStatus | JiraIssueStatus[];
  assignee?: string;
  reporter?: string;
  labels?: string[];
  components?: string[];
  sprint?: string;
  text?: string;
  createdAfter?: Date;
  updatedAfter?: Date;
  orderBy?: string;
  maxResults?: number;
  startAt?: number;
}

/**
 * Jira configuration
 */
export interface JiraConfig {
  /** Jira base URL */
  baseUrl: string;
  /** API token or password */
  apiToken: string;
  /** Username or email */
  username: string;
  /** Default project key */
  projectKey?: string;
  /** API version */
  apiVersion?: string;
  /** Enable request logging */
  logging?: boolean;
  /** Rate limit (requests per second) */
  rateLimit?: number;
}

/**
 * Search result
 */
export interface JiraSearchResult {
  issues: JiraIssue[];
  total: number;
  maxResults: number;
  startAt: number;
}

/**
 * Traceability link
 */
export interface TraceabilityLink {
  storyKey: string;
  testKey: string;
  linkType: 'tests' | 'is-tested-by' | 'covers' | 'is-covered-by';
  created: Date;
}

/**
 * Jira Integration Service
 */
export class JiraIntegrationService {
  private readonly client: BaseApiClient;
  private readonly config: JiraConfig;
  private lastRequestTime = 0;
  private readonly minRequestInterval: number;

  constructor(config: JiraConfig) {
    this.config = {
      apiVersion: '3',
      logging: false,
      rateLimit: 10,
      ...config,
    };

    this.minRequestInterval = 1000 / (this.config.rateLimit || 10);

    const clientConfig: ApiClientConfig = {
      baseUrl: `${this.config.baseUrl}/rest/api/${this.config.apiVersion}`,
      defaultHeaders: {
        'Authorization': `Basic ${Buffer.from(`${this.config.username}:${this.config.apiToken}`).toString('base64')}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      timeout: 30000,
      retry: {
        maxRetries: 3,
        retryableStatuses: [429, 500, 502, 503, 504],
      },
      circuitBreaker: {
        enabled: true,
        failureThreshold: 5,
        resetTimeout: 60000,
      },
      logging: this.config.logging,
    };

    this.client = createApiClient(clientConfig);
  }

  /**
   * Rate limiting helper
   */
  private async rateLimit(): Promise<void> {
    const now = Date.now();
    const elapsed = now - this.lastRequestTime;

    if (elapsed < this.minRequestInterval) {
      await new Promise((resolve) => setTimeout(resolve, this.minRequestInterval - elapsed));
    }

    this.lastRequestTime = Date.now();
  }

  // ==========================================
  // ISSUE OPERATIONS
  // ==========================================

  /**
   * Get issue by key
   */
  async getIssue(issueKey: string, expand?: string[]): Promise<ApiClientResponse<JiraIssue>> {
    await this.rateLimit();

    const params: Record<string, string> = {};
    if (expand && expand.length > 0) {
      params.expand = expand.join(',');
    }

    return this.client.get<JiraIssue>(`/issue/${issueKey}`, { params });
  }

  /**
   * Create issue
   */
  async createIssue(fields: {
    project: { key: string };
    summary: string;
    description?: string;
    issuetype: { name: string };
    priority?: { name: string };
    assignee?: { accountId: string };
    labels?: string[];
    components?: Array<{ name: string }>;
    [key: string]: unknown;
  }): Promise<ApiClientResponse<JiraIssueReference>> {
    await this.rateLimit();

    return this.client.post<JiraIssueReference>('/issue', { fields });
  }

  /**
   * Update issue
   */
  async updateIssue(
    issueKey: string,
    fields: Record<string, unknown>
  ): Promise<ApiClientResponse<void>> {
    await this.rateLimit();

    return this.client.put<void>(`/issue/${issueKey}`, { fields });
  }

  /**
   * Delete issue
   */
  async deleteIssue(issueKey: string): Promise<ApiClientResponse<void>> {
    await this.rateLimit();

    return this.client.delete<void>(`/issue/${issueKey}`);
  }

  /**
   * Transition issue to new status
   */
  async transitionIssue(
    issueKey: string,
    transitionId: string,
    fields?: Record<string, unknown>
  ): Promise<ApiClientResponse<void>> {
    await this.rateLimit();

    const body: { transition: { id: string }; fields?: Record<string, unknown> } = {
      transition: { id: transitionId },
    };

    if (fields) {
      body.fields = fields;
    }

    return this.client.post<void>(`/issue/${issueKey}/transitions`, body);
  }

  /**
   * Get available transitions for issue
   */
  async getTransitions(
    issueKey: string
  ): Promise<ApiClientResponse<{ transitions: Array<{ id: string; name: string; to: { name: string } }> }>> {
    await this.rateLimit();

    return this.client.get(`/issue/${issueKey}/transitions`);
  }

  // ==========================================
  // SEARCH OPERATIONS
  // ==========================================

  /**
   * Search issues with JQL
   */
  async searchIssues(jql: string, options?: {
    maxResults?: number;
    startAt?: number;
    fields?: string[];
    expand?: string[];
  }): Promise<ApiClientResponse<JiraSearchResult>> {
    await this.rateLimit();

    const body = {
      jql,
      maxResults: options?.maxResults ?? 50,
      startAt: options?.startAt ?? 0,
      fields: options?.fields ?? ['summary', 'status', 'issuetype', 'priority', 'assignee', 'labels'],
      expand: options?.expand,
    };

    return this.client.post<JiraSearchResult>('/search', body);
  }

  /**
   * Build JQL query from options
   */
  buildJql(options: JqlQueryOptions): string {
    const clauses: string[] = [];

    if (options.project) {
      clauses.push(`project = "${options.project}"`);
    }

    if (options.issueType) {
      const types = Array.isArray(options.issueType) ? options.issueType : [options.issueType];
      clauses.push(`issuetype IN (${types.map((t) => `"${t}"`).join(', ')})`);
    }

    if (options.status) {
      const statuses = Array.isArray(options.status) ? options.status : [options.status];
      clauses.push(`status IN (${statuses.map((s) => `"${s}"`).join(', ')})`);
    }

    if (options.assignee) {
      clauses.push(`assignee = "${options.assignee}"`);
    }

    if (options.reporter) {
      clauses.push(`reporter = "${options.reporter}"`);
    }

    if (options.labels && options.labels.length > 0) {
      clauses.push(`labels IN (${options.labels.map((l) => `"${l}"`).join(', ')})`);
    }

    if (options.components && options.components.length > 0) {
      clauses.push(`component IN (${options.components.map((c) => `"${c}"`).join(', ')})`);
    }

    if (options.sprint) {
      clauses.push(`sprint = "${options.sprint}"`);
    }

    if (options.text) {
      clauses.push(`text ~ "${options.text}"`);
    }

    if (options.createdAfter) {
      clauses.push(`created >= "${options.createdAfter.toISOString().split('T')[0]}"`);
    }

    if (options.updatedAfter) {
      clauses.push(`updated >= "${options.updatedAfter.toISOString().split('T')[0]}"`);
    }

    let jql = clauses.join(' AND ');

    if (options.orderBy) {
      jql += ` ORDER BY ${options.orderBy}`;
    }

    return jql;
  }

  /**
   * Search with options (convenience method)
   */
  async search(options: JqlQueryOptions): Promise<ApiClientResponse<JiraSearchResult>> {
    const jql = this.buildJql(options);
    return this.searchIssues(jql, {
      maxResults: options.maxResults,
      startAt: options.startAt,
    });
  }

  // ==========================================
  // COMMENT OPERATIONS
  // ==========================================

  /**
   * Add comment to issue
   */
  async addComment(issueKey: string, body: string): Promise<ApiClientResponse<JiraComment>> {
    await this.rateLimit();

    return this.client.post<JiraComment>(`/issue/${issueKey}/comment`, {
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: body }],
          },
        ],
      },
    });
  }

  /**
   * Get comments for issue
   */
  async getComments(issueKey: string): Promise<ApiClientResponse<{ comments: JiraComment[] }>> {
    await this.rateLimit();

    return this.client.get(`/issue/${issueKey}/comment`);
  }

  // ==========================================
  // LINK OPERATIONS (Test Traceability)
  // ==========================================

  /**
   * Create issue link (for test traceability)
   */
  async createIssueLink(
    inwardKey: string,
    outwardKey: string,
    linkType: string
  ): Promise<ApiClientResponse<void>> {
    await this.rateLimit();

    return this.client.post<void>('/issueLink', {
      type: { name: linkType },
      inwardIssue: { key: inwardKey },
      outwardIssue: { key: outwardKey },
    });
  }

  /**
   * Link test to story
   */
  async linkTestToStory(
    testKey: string,
    storyKey: string,
    linkType = 'Tests'
  ): Promise<ApiClientResponse<void>> {
    return this.createIssueLink(testKey, storyKey, linkType);
  }

  /**
   * Get linked issues
   */
  async getLinkedIssues(issueKey: string): Promise<ApiClientResponse<JiraIssueLink[]>> {
    const response = await this.getIssue(issueKey, ['issuelinks']);

    if (!response.ok || !response.data) {
      return {
        ...response,
        data: null,
      };
    }

    return {
      ...response,
      data: response.data.fields.issuelinks || [],
    };
  }

  /**
   * Get test cases linked to a story
   */
  async getTestsForStory(storyKey: string): Promise<ApiClientResponse<JiraIssueReference[]>> {
    const response = await this.getLinkedIssues(storyKey);

    if (!response.ok || !response.data) {
      return {
        ...response,
        data: null,
      };
    }

    const tests = response.data
      .filter(
        (link) =>
          link.type.name.toLowerCase().includes('test') ||
          link.type.inward.toLowerCase().includes('test')
      )
      .map((link) => link.inwardIssue || link.outwardIssue)
      .filter((issue): issue is JiraIssueReference => issue !== undefined);

    return {
      ...response,
      data: tests,
    };
  }

  // ==========================================
  // TEST EXECUTION REPORTING
  // ==========================================

  /**
   * Report test execution result
   */
  async reportTestExecution(result: TestExecutionResult): Promise<ApiClientResponse<JiraComment>> {
    const statusEmoji = this.getStatusEmoji(result.status);
    const duration = (result.duration / 1000).toFixed(2);

    let body = `${statusEmoji} Test Execution: ${result.status.toUpperCase()}\n\n`;
    body += `Duration: ${duration}s\n`;
    body += `Executed: ${result.executedAt.toISOString()}\n`;

    if (result.environment) {
      body += `Environment: ${result.environment}\n`;
    }

    if (result.platform) {
      body += `Platform: ${result.platform}\n`;
    }

    if (result.error) {
      body += `\nError: ${result.error}\n`;
    }

    if (result.stackTrace) {
      body += `\nStack Trace:\n{code}${result.stackTrace}{code}\n`;
    }

    return this.addComment(result.testKey, body);
  }

  /**
   * Report multiple test results
   */
  async reportTestResults(results: TestExecutionResult[]): Promise<{
    successful: number;
    failed: number;
    errors: string[];
  }> {
    let successful = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const result of results) {
      const response = await this.reportTestExecution(result);

      if (response.ok) {
        successful++;
      } else {
        failed++;
        errors.push(`${result.testKey}: ${response.error}`);
      }
    }

    return { successful, failed, errors };
  }

  /**
   * Create test execution summary comment on story
   */
  async createExecutionSummary(
    storyKey: string,
    results: TestExecutionResult[]
  ): Promise<ApiClientResponse<JiraComment>> {
    const passed = results.filter((r) => r.status === 'passed').length;
    const failed = results.filter((r) => r.status === 'failed').length;
    const skipped = results.filter((r) => r.status === 'skipped').length;
    const total = results.length;
    const passRate = total > 0 ? ((passed / total) * 100).toFixed(1) : '0';

    let body = `Test Execution Summary\n\n`;
    body += `Total: ${total} | Passed: ${passed} | Failed: ${failed} | Skipped: ${skipped}\n`;
    body += `Pass Rate: ${passRate}%\n\n`;

    if (failed > 0) {
      body += `Failed Tests:\n`;
      for (const result of results.filter((r) => r.status === 'failed')) {
        body += `- ${result.testKey}: ${result.error || 'Unknown error'}\n`;
      }
    }

    return this.addComment(storyKey, body);
  }

  // ==========================================
  // UTILITY METHODS
  // ==========================================

  /**
   * Get status emoji
   */
  private getStatusEmoji(status: TestExecutionStatus): string {
    switch (status) {
      case 'passed':
        return '✅';
      case 'failed':
        return '❌';
      case 'skipped':
        return '⏭️';
      case 'blocked':
        return '🚫';
      case 'pending':
        return '⏳';
      default:
        return '❓';
    }
  }

  /**
   * Get project info
   */
  async getProject(projectKey: string): Promise<ApiClientResponse<{
    id: string;
    key: string;
    name: string;
    description?: string;
  }>> {
    await this.rateLimit();

    return this.client.get(`/project/${projectKey}`);
  }

  /**
   * Get issue types for project
   */
  async getIssueTypes(projectKey: string): Promise<ApiClientResponse<Array<{
    id: string;
    name: string;
    description?: string;
    subtask: boolean;
  }>>> {
    await this.rateLimit();

    return this.client.get(`/project/${projectKey}/statuses`);
  }

  /**
   * Get current user
   */
  async getCurrentUser(): Promise<ApiClientResponse<JiraUser>> {
    await this.rateLimit();

    return this.client.get('/myself');
  }

  /**
   * Test connection to Jira
   */
  async testConnection(): Promise<{ connected: boolean; user?: string; error?: string }> {
    const response = await this.getCurrentUser();

    if (response.ok && response.data) {
      return {
        connected: true,
        user: response.data.displayName,
      };
    }

    return {
      connected: false,
      error: response.error || 'Connection failed',
    };
  }

  /**
   * Get API client metrics
   */
  getMetrics(): ReturnType<BaseApiClient['getMetrics']> {
    return this.client.getMetrics();
  }
}

/**
 * Create Jira service from environment variables
 */
export function createJiraServiceFromEnv(): JiraIntegrationService {
  const baseUrl = process.env.JIRA_BASE_URL;
  const apiToken = process.env.JIRA_API_TOKEN;
  const username = process.env.JIRA_USERNAME;
  const projectKey = process.env.JIRA_PROJECT_KEY;

  if (!baseUrl || !apiToken || !username) {
    throw new Error(
      'Missing required Jira environment variables: JIRA_BASE_URL, JIRA_API_TOKEN, JIRA_USERNAME'
    );
  }

  return new JiraIntegrationService({
    baseUrl,
    apiToken,
    username,
    projectKey,
    logging: process.env.JIRA_LOGGING === 'true',
  });
}

/**
 * Singleton instance
 */
let jiraServiceInstance: JiraIntegrationService | null = null;

/**
 * Get singleton Jira service instance
 */
export function getJiraService(config?: JiraConfig): JiraIntegrationService {
  if (!jiraServiceInstance) {
    if (config) {
      jiraServiceInstance = new JiraIntegrationService(config);
    } else {
      jiraServiceInstance = createJiraServiceFromEnv();
    }
  }
  return jiraServiceInstance;
}

/**
 * Reset singleton (for testing)
 */
export function resetJiraService(): void {
  jiraServiceInstance = null;
}
