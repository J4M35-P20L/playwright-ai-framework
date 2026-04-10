/**
 * Shared Test Types
 */

import type { AppName } from './config.types';

export interface TestUser {
  username: string;
  password: string;
  role?: string;
}

export interface TestOrganization {
  id: string;
  name: string;
  fullName: string;
  location: string;
}

export interface TestData {
  users: Record<string, TestUser>;
  organizations: TestOrganization[];
  [key: string]: unknown;
}

export interface TestContext {
  appName: AppName;
  environment: string;
  correlationId: string;
  startTime: Date;
}

export interface TestResult {
  name: string;
  status: 'passed' | 'failed' | 'skipped';
  duration: number;
  error?: string;
  screenshots?: string[];
}

export interface TestSuite {
  name: string;
  tests: TestResult[];
  totalPassed: number;
  totalFailed: number;
  totalSkipped: number;
  duration: number;
}
