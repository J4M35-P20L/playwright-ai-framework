/**
 * Shared Services Module
 *
 * Core services for the automation framework.
 *
 * @module shared/services
 */

// API Client
export {
  BaseApiClient,
  createApiClient,
  type HttpMethod,
  type RequestOptions,
  type ApiClientResponse,
  type RetryConfig,
  type CircuitState,
  type CircuitBreakerConfig,
  type RequestInterceptor,
  type ResponseInterceptor,
  type ApiClientConfig,
  type RequestMetrics,
} from './api';

// Service Registry
export {
  ServiceRegistry,
  getServiceRegistry,
  resetServiceRegistry,
  Service,
  type ServiceState,
  type ServiceScope,
  type HealthCheckResult,
  type ServiceDefinition,
  type ScopeContext,
  type RegistryConfig,
  type RegistryStats,
} from './registry';

// Jira Integration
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
} from './jira';

// AI Services
export {
  type AiProvider,
  type AiProviderName,
  type AiCompletionOptions,
  type JsonSchema,
  AiClientFactory,
  getAiClient,
  resetAiClient,
  AiServiceUnavailableError,
  AiRequestError,
} from './ai';

export {
  TestPrioritizer,
  type FileClassification,
  type ClassifiedFile,
  type ImpactSummary,
  type PrioritizedTest,
  type PrioritizationResult,
} from './ai';

export {
  TestResultAnalyzer,
  type FailedScenario,
  type ParsedReport,
  type FailureGroup,
  type AnalyzedGroup,
  type AnalysisResult,
} from './ai';

// AI Services — Self-Healing
export {
  HealingRecord,
  type HealEvent,
  AiSelectorHealer,
  type HealResult,
  type DesktopLocatorConfig,
  SelectorPatcher,
  type PatchResult,
  WebHealingLocator,
  DesktopHealingLocator,
  isHealingEnabled,
  detectHealingMode,
  getMaxHeals,
  getConfidenceThreshold,
  type WebHealingLocatorOptions,
  type DesktopHealingLocatorOptions,
  type ResolveOptions,
  type HealingMode,
} from './ai';

// AI Services — Intelligent Test Data Generation
export {
  DataPoolLoader,
  type PoolItem,
  type PoolMeta,
  type PoolFile,
  ScenarioDataMatcher,
  type ScenarioContext as AiScenarioContext,
  type MatchResult,
  TestDataProvider,
  type TestDataProviderOptions,
  AiDataPoolGenerator,
  registerEntitySchema,
  type EntityFieldSchema,
  type EntitySchemaMap,
  type PoolGeneratorOptions,
  type GeneratedPool,
} from './ai';

// AI Services — Flakiness Detection (Phase 3A)
export {
  TestRunStore,
  type ScenarioRunRecord,
  type QueryOptions as FlakeQueryOptions,
  FlakinessDetector,
  type FlakinessScore,
  type FlakinessPattern,
  type FlakinessTrend,
  type DetectionOptions,
  type DetectionResult,
  FlakeAnalyzer,
  type FlakeCategory,
  type FlakeAnalysis,
  type FlakeAnalysisResult,
  FlakeReporter,
} from './ai';
