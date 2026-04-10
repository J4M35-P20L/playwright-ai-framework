/**
 * Shared Configuration Types
 */

export type AppName = string;

export type ExecutionContext = 'web' | 'desktop' | 'hybrid';

export type EnvironmentName = string;

export type TestFramework = 'playwright' | 'cucumber' | 'both';

export interface AppConfig {
  name: AppName;
  displayName: string;
  context: ExecutionContext;
  framework: TestFramework;
  baseUrl?: string;
  appPath?: string;
  featuresPath: string;
  stepsPath: string;
  pagesPath: string;
  dataPath: string;
  defaultTimeout: number;
  maxWorkers: number;
  tags: {
    include: string[];
    exclude: string[];
  };
  env: {
    required: string[];
    optional: string[];
  };
}

export interface EnvironmentConfig {
  name: string;
  baseUrl: string;
  apiBaseUrl: string;
}

export interface ExecutionModeConfig {
  app: AppName;
  context: ExecutionContext;
  framework: TestFramework;
  featuresPath: string;
  stepsPath: string;
  pageObjectsPath: string;
  testDataPath: string;
  baseUrl?: string;
  appPath?: string;
  requiredEnvVars: string[];
  defaultTimeout: number;
  maxWorkers: number;
  includeTags: string[];
  excludeTags: string[];
}
