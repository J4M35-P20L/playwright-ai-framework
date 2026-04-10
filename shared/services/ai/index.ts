/**
 * AI Services Module
 *
 * Multi-provider AI abstraction layer. Supports Claude (Bedrock + Direct),
 * OpenAI, Gemini, and GitHub Models. Provider auto-detected from env vars.
 *
 * @module shared/services/ai
 */

// ─── Core Types & Factory ───────────────────────

export {
  type AiProvider,
  type AiProviderName,
  type AiCompletionOptions,
  type JsonSchema,
  AiServiceUnavailableError,
  AiRequestError,
  validateJsonResponse,
} from './types';

export {
  AiClientFactory,
  getAiClient,
  resetAiClient,
} from './AiClientFactory';

// ─── Provider Adapters ──────────────────────────

export { ClaudeBedrockProvider } from './providers/ClaudeBedrockProvider';
export { ClaudeDirectProvider } from './providers/ClaudeDirectProvider';
export { OpenAiProvider } from './providers/OpenAiProvider';
export { GeminiProvider } from './providers/GeminiProvider';
export { GitHubModelsProvider } from './providers/GitHubModelsProvider';

// ─── Phase 1: Smart Test Intelligence ───────────

export {
  TestPrioritizer,
  type FileClassification,
  type ClassifiedFile,
  type ImpactSummary,
  type PrioritizedTest,
  type PrioritizationResult,
} from './TestPrioritizer';

export {
  TestResultAnalyzer,
  type FailedScenario,
  type ParsedReport,
  type FailureGroup,
  type AnalyzedGroup,
  type AnalysisResult,
} from './TestResultAnalyzer';

// ─── Phase 2A: Self-Healing Tests ───────────────

export {
  HealingRecord,
  type HealEvent,
} from './HealingRecord';

export {
  AiSelectorHealer,
  type HealResult,
  type DesktopLocatorConfig,
} from './AiSelectorHealer';

export {
  SelectorPatcher,
  type PatchResult,
} from './SelectorPatcher';

export {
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
} from './SelfHealingLocator';

// ─── Phase 2B: Intelligent Test Data Generation ─

export {
  DataPoolLoader,
  type PoolItem,
  type PoolMeta,
  type PoolFile,
} from './DataPoolLoader';

export {
  ScenarioDataMatcher,
  type ScenarioContext,
  type MatchResult,
} from './ScenarioDataMatcher';

export {
  TestDataProvider,
  type TestDataProviderOptions,
} from './TestDataProvider';

export {
  AiDataPoolGenerator,
  registerEntitySchema,
  type EntityFieldSchema,
  type EntitySchemaMap,
  type PoolGeneratorOptions,
  type GeneratedPool,
} from './AiDataPoolGenerator';

// ─── Phase 3A: Flakiness Detection & Root Cause ─

export {
  TestRunStore,
  type ScenarioRunRecord,
  type QueryOptions,
} from './TestRunStore';

export {
  FlakinessDetector,
  type FlakinessScore,
  type FlakinessPattern,
  type FlakinessTrend,
  type DetectionOptions,
  type DetectionResult,
} from './FlakinessDetector';

export {
  FlakeAnalyzer,
  type FlakeCategory,
  type FlakeAnalysis,
  type FlakeAnalysisResult,
} from './FlakeAnalyzer';

export {
  FlakeReporter,
} from './FlakeReporter';

// ─── Phase 3B-2: NL Step Interpreter ─────────────

export {
  StepCatalogBuilder,
  type CatalogEntry,
  type CatalogParameter,
  type StepCatalog,
} from './StepCatalogBuilder';

export {
  NlStepResolver,
  type NlResolveRequest,
  type ResolvedStep,
  type NlResolveResult,
} from './NlStepResolver';

export {
  NlStepCache,
  type CacheStats,
} from './NlStepCache';

export {
  NlStepExecutor,
  type StepExecutionDetail,
  type ExecutionResult,
} from './NlStepExecutor';

// ─── Phase 4: Visual Regression ─────────────────

export {
  type MaskRegion,
  type ScreenConfig,
  type VisualConfig,
  type CaptureResult,
  type DiffResult,
  type VisualVerdict,
  type VisualAnalysis,
  type VisualTestResult,
  DEFAULT_VISUAL_CONFIG,
  getScreenConfig,
  loadVisualConfig,
  getBaselineDir,
  getConfigPath,
  getArtifactDir,
} from './visual-config';

export { ScreenshotCapture } from './ScreenshotCapture';
export { VisualDiffEngine } from './VisualDiffEngine';
export { AiVisualAnalyzer } from './AiVisualAnalyzer';
export { VisualRegressionRunner } from './VisualRegressionRunner';
