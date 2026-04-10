/**
 * Jira Integration Module
 *
 * Jira API integration for test management and traceability.
 *
 * @module shared/services/jira
 */

export {
  JiraIntegrationService,
  getJiraService,
  resetJiraService,
  createJiraServiceFromEnv,
  type JiraIssueType,
  type JiraIssueStatus,
  type JiraPriority,
  type JiraUser,
  type JiraIssueLinkType,
  type JiraIssueLink,
  type JiraIssueReference,
  type JiraComment,
  type JiraAttachment,
  type JiraIssue,
  type TestExecutionStatus,
  type TestExecutionResult,
  type TestCycle,
  type JqlQueryOptions,
  type JiraConfig,
  type JiraSearchResult,
  type TraceabilityLink,
} from './JiraIntegrationService';
