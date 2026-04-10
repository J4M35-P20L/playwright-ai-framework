/**
 * Base API Client
 *
 * Generic HTTP client with retry logic, circuit breaker pattern,
 * and comprehensive error handling for external service integration.
 *
 * @module shared/services/api/BaseApiClient
 */

/**
 * HTTP methods
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

/**
 * Request options
 */
export interface RequestOptions {
  /** Request headers */
  headers?: Record<string, string>;
  /** Query parameters */
  params?: Record<string, string | number | boolean>;
  /** Request body */
  body?: unknown;
  /** Request timeout in ms */
  timeout?: number;
  /** Number of retry attempts */
  retries?: number;
  /** Skip circuit breaker check */
  skipCircuitBreaker?: boolean;
}

/**
 * API response wrapper
 */
export interface ApiClientResponse<T> {
  /** Response data */
  data: T | null;
  /** HTTP status code */
  status: number;
  /** HTTP status text */
  statusText: string;
  /** Response headers */
  headers: Record<string, string>;
  /** Request was successful */
  ok: boolean;
  /** Error message if failed */
  error?: string;
  /** Request duration in ms */
  duration: number;
  /** Number of retries attempted */
  retryCount: number;
}

/**
 * Retry configuration
 */
export interface RetryConfig {
  /** Maximum retry attempts */
  maxRetries: number;
  /** Initial delay in ms */
  initialDelay: number;
  /** Maximum delay in ms */
  maxDelay: number;
  /** Backoff multiplier */
  backoffMultiplier: number;
  /** HTTP status codes to retry on */
  retryableStatuses: number[];
  /** Retry on network errors */
  retryOnNetworkError: boolean;
}

/**
 * Circuit breaker states
 */
export type CircuitState = 'closed' | 'open' | 'half-open';

/**
 * Circuit breaker configuration
 */
export interface CircuitBreakerConfig {
  /** Failure threshold to open circuit */
  failureThreshold: number;
  /** Success threshold to close circuit (in half-open state) */
  successThreshold: number;
  /** Time in ms before attempting recovery */
  resetTimeout: number;
  /** Enable circuit breaker */
  enabled: boolean;
}

/**
 * Circuit breaker state
 */
interface CircuitBreakerState {
  state: CircuitState;
  failures: number;
  successes: number;
  lastFailureTime: number;
  lastStateChange: number;
}

/**
 * Request interceptor
 */
export type RequestInterceptor = (
  url: string,
  options: RequestOptions
) => Promise<{ url: string; options: RequestOptions }> | { url: string; options: RequestOptions };

/**
 * Response interceptor
 */
export type ResponseInterceptor<T = unknown> = (
  response: ApiClientResponse<T>
) => Promise<ApiClientResponse<T>> | ApiClientResponse<T>;

/**
 * Client configuration
 */
export interface ApiClientConfig {
  /** Base URL for all requests */
  baseUrl: string;
  /** Default headers */
  defaultHeaders?: Record<string, string>;
  /** Default timeout in ms */
  timeout?: number;
  /** Retry configuration */
  retry?: Partial<RetryConfig>;
  /** Circuit breaker configuration */
  circuitBreaker?: Partial<CircuitBreakerConfig>;
  /** Enable request logging */
  logging?: boolean;
  /** Custom fetch implementation */
  fetchImpl?: typeof fetch;
}

/**
 * Request metrics
 */
export interface RequestMetrics {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  averageResponseTime: number;
  circuitBreakerTrips: number;
  retryAttempts: number;
}

/**
 * Default retry configuration
 */
const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  initialDelay: 1000,
  maxDelay: 10000,
  backoffMultiplier: 2,
  retryableStatuses: [408, 429, 500, 502, 503, 504],
  retryOnNetworkError: true,
};

/**
 * Default circuit breaker configuration
 */
const DEFAULT_CIRCUIT_BREAKER_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  successThreshold: 2,
  resetTimeout: 30000,
  enabled: true,
};

/**
 * Base API Client
 *
 * Provides a robust HTTP client with enterprise-grade features.
 */
export class BaseApiClient {
  private readonly config: Required<ApiClientConfig>;
  private readonly retryConfig: RetryConfig;
  private readonly circuitBreakerConfig: CircuitBreakerConfig;
  private circuitBreaker: CircuitBreakerState;
  private requestInterceptors: RequestInterceptor[] = [];
  private responseInterceptors: ResponseInterceptor[] = [];
  private metrics: RequestMetrics;
  private responseTimes: number[] = [];

  constructor(config: ApiClientConfig) {
    this.config = {
      baseUrl: config.baseUrl,
      defaultHeaders: config.defaultHeaders || {},
      timeout: config.timeout || 30000,
      retry: config.retry || {},
      circuitBreaker: config.circuitBreaker || {},
      logging: config.logging ?? false,
      fetchImpl: config.fetchImpl || globalThis.fetch,
    };

    this.retryConfig = { ...DEFAULT_RETRY_CONFIG, ...config.retry };
    this.circuitBreakerConfig = { ...DEFAULT_CIRCUIT_BREAKER_CONFIG, ...config.circuitBreaker };

    this.circuitBreaker = {
      state: 'closed',
      failures: 0,
      successes: 0,
      lastFailureTime: 0,
      lastStateChange: Date.now(),
    };

    this.metrics = {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0,
      circuitBreakerTrips: 0,
      retryAttempts: 0,
    };
  }

  /**
   * Add request interceptor
   */
  addRequestInterceptor(interceptor: RequestInterceptor): void {
    this.requestInterceptors.push(interceptor);
  }

  /**
   * Add response interceptor
   */
  addResponseInterceptor(interceptor: ResponseInterceptor): void {
    this.responseInterceptors.push(interceptor);
  }

  /**
   * Clear all interceptors
   */
  clearInterceptors(): void {
    this.requestInterceptors = [];
    this.responseInterceptors = [];
  }

  /**
   * Get current metrics
   */
  getMetrics(): RequestMetrics {
    return { ...this.metrics };
  }

  /**
   * Reset metrics
   */
  resetMetrics(): void {
    this.metrics = {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0,
      circuitBreakerTrips: 0,
      retryAttempts: 0,
    };
    this.responseTimes = [];
  }

  /**
   * Get circuit breaker state
   */
  getCircuitState(): CircuitState {
    return this.circuitBreaker.state;
  }

  /**
   * Force circuit breaker reset
   */
  resetCircuitBreaker(): void {
    this.circuitBreaker = {
      state: 'closed',
      failures: 0,
      successes: 0,
      lastFailureTime: 0,
      lastStateChange: Date.now(),
    };
  }

  /**
   * Make GET request
   */
  async get<T>(path: string, options?: RequestOptions): Promise<ApiClientResponse<T>> {
    return this.request<T>('GET', path, options);
  }

  /**
   * Make POST request
   */
  async post<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions
  ): Promise<ApiClientResponse<T>> {
    return this.request<T>('POST', path, { ...options, body });
  }

  /**
   * Make PUT request
   */
  async put<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions
  ): Promise<ApiClientResponse<T>> {
    return this.request<T>('PUT', path, { ...options, body });
  }

  /**
   * Make PATCH request
   */
  async patch<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions
  ): Promise<ApiClientResponse<T>> {
    return this.request<T>('PATCH', path, { ...options, body });
  }

  /**
   * Make DELETE request
   */
  async delete<T>(path: string, options?: RequestOptions): Promise<ApiClientResponse<T>> {
    return this.request<T>('DELETE', path, options);
  }

  /**
   * Make HTTP request
   */
  async request<T>(
    method: HttpMethod,
    path: string,
    options: RequestOptions = {}
  ): Promise<ApiClientResponse<T>> {
    const startTime = Date.now();
    this.metrics.totalRequests++;

    // Check circuit breaker
    if (!options.skipCircuitBreaker && !this.canMakeRequest()) {
      return this.createCircuitOpenResponse<T>(startTime);
    }

    let url = this.buildUrl(path, options.params);
    let requestOptions = { ...options };

    // Apply request interceptors
    for (const interceptor of this.requestInterceptors) {
      const result = await interceptor(url, requestOptions);
      url = result.url;
      requestOptions = result.options;
    }

    const maxRetries = requestOptions.retries ?? this.retryConfig.maxRetries;
    let lastError: Error | null = null;
    let retryCount = 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        retryCount++;
        this.metrics.retryAttempts++;
        const delay = this.calculateBackoff(attempt);
        await this.sleep(delay);

        if (this.config.logging) {
          console.log(`[API] Retry attempt ${attempt}/${maxRetries} for ${method} ${url}`);
        }
      }

      try {
        const response = await this.executeRequest<T>(method, url, requestOptions, startTime);

        // Check if should retry based on status
        if (!response.ok && this.shouldRetry(response.status, attempt, maxRetries)) {
          lastError = new Error(`HTTP ${response.status}: ${response.statusText}`);
          continue;
        }

        // Apply response interceptors
        let finalResponse = response;
        for (const interceptor of this.responseInterceptors) {
          finalResponse = (await interceptor(finalResponse)) as ApiClientResponse<T>;
        }

        // Update circuit breaker and metrics
        if (finalResponse.ok) {
          this.recordSuccess();
          this.metrics.successfulRequests++;
        } else {
          this.recordFailure();
          this.metrics.failedRequests++;
        }

        finalResponse.retryCount = retryCount;
        this.updateResponseTimeMetrics(finalResponse.duration);

        return finalResponse;
      } catch (error) {
        lastError = error as Error;

        if (!this.retryConfig.retryOnNetworkError || attempt >= maxRetries) {
          break;
        }
      }
    }

    // All retries exhausted
    this.recordFailure();
    this.metrics.failedRequests++;

    const duration = Date.now() - startTime;
    this.updateResponseTimeMetrics(duration);

    return {
      data: null,
      status: 0,
      statusText: 'Network Error',
      headers: {},
      ok: false,
      error: lastError?.message || 'Request failed after all retries',
      duration,
      retryCount,
    };
  }

  /**
   * Execute single request
   */
  private async executeRequest<T>(
    method: HttpMethod,
    url: string,
    options: RequestOptions,
    startTime: number
  ): Promise<ApiClientResponse<T>> {
    const headers = {
      ...this.config.defaultHeaders,
      ...options.headers,
    };

    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const fetchOptions: RequestInit = {
      method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    };

    const timeout = options.timeout ?? this.config.timeout;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    fetchOptions.signal = controller.signal;

    if (this.config.logging) {
      console.log(`[API] ${method} ${url}`);
    }

    try {
      const response = await this.config.fetchImpl(url, fetchOptions);
      clearTimeout(timeoutId);

      const duration = Date.now() - startTime;
      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });

      let data: T | null = null;
      const contentType = response.headers.get('content-type');

      if (contentType?.includes('application/json')) {
        try {
          data = (await response.json()) as T;
        } catch {
          data = null;
        }
      }

      return {
        data,
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        ok: response.ok,
        error: response.ok ? undefined : `HTTP ${response.status}: ${response.statusText}`,
        duration,
        retryCount: 0,
      };
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  }

  /**
   * Build full URL with query parameters
   */
  private buildUrl(path: string, params?: Record<string, string | number | boolean>): string {
    const baseUrl = this.config.baseUrl.endsWith('/')
      ? this.config.baseUrl.slice(0, -1)
      : this.config.baseUrl;

    const fullPath = path.startsWith('/') ? path : `/${path}`;
    let url = `${baseUrl}${fullPath}`;

    if (params && Object.keys(params).length > 0) {
      const searchParams = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        searchParams.append(key, String(value));
      }
      url += `?${searchParams.toString()}`;
    }

    return url;
  }

  /**
   * Check if circuit breaker allows request
   */
  private canMakeRequest(): boolean {
    if (!this.circuitBreakerConfig.enabled) {
      return true;
    }

    const now = Date.now();

    switch (this.circuitBreaker.state) {
      case 'closed':
        return true;

      case 'open':
        // Check if reset timeout has passed
        if (now - this.circuitBreaker.lastFailureTime >= this.circuitBreakerConfig.resetTimeout) {
          this.circuitBreaker.state = 'half-open';
          this.circuitBreaker.successes = 0;
          this.circuitBreaker.lastStateChange = now;
          if (this.config.logging) {
            console.log('[API] Circuit breaker: open -> half-open');
          }
          return true;
        }
        return false;

      case 'half-open':
        return true;

      default:
        return true;
    }
  }

  /**
   * Record successful request for circuit breaker
   */
  private recordSuccess(): void {
    if (!this.circuitBreakerConfig.enabled) {
      return;
    }

    if (this.circuitBreaker.state === 'half-open') {
      this.circuitBreaker.successes++;

      if (this.circuitBreaker.successes >= this.circuitBreakerConfig.successThreshold) {
        this.circuitBreaker.state = 'closed';
        this.circuitBreaker.failures = 0;
        this.circuitBreaker.lastStateChange = Date.now();
        if (this.config.logging) {
          console.log('[API] Circuit breaker: half-open -> closed');
        }
      }
    } else if (this.circuitBreaker.state === 'closed') {
      // Reset failure count on success
      this.circuitBreaker.failures = 0;
    }
  }

  /**
   * Record failed request for circuit breaker
   */
  private recordFailure(): void {
    if (!this.circuitBreakerConfig.enabled) {
      return;
    }

    this.circuitBreaker.failures++;
    this.circuitBreaker.lastFailureTime = Date.now();

    if (this.circuitBreaker.state === 'half-open') {
      // Immediately open circuit on failure in half-open state
      this.circuitBreaker.state = 'open';
      this.circuitBreaker.lastStateChange = Date.now();
      this.metrics.circuitBreakerTrips++;
      if (this.config.logging) {
        console.log('[API] Circuit breaker: half-open -> open');
      }
    } else if (
      this.circuitBreaker.state === 'closed' &&
      this.circuitBreaker.failures >= this.circuitBreakerConfig.failureThreshold
    ) {
      this.circuitBreaker.state = 'open';
      this.circuitBreaker.lastStateChange = Date.now();
      this.metrics.circuitBreakerTrips++;
      if (this.config.logging) {
        console.log('[API] Circuit breaker: closed -> open');
      }
    }
  }

  /**
   * Create response for circuit open state
   */
  private createCircuitOpenResponse<T>(startTime: number): ApiClientResponse<T> {
    return {
      data: null,
      status: 503,
      statusText: 'Service Unavailable',
      headers: {},
      ok: false,
      error: 'Circuit breaker is open - service temporarily unavailable',
      duration: Date.now() - startTime,
      retryCount: 0,
    };
  }

  /**
   * Check if request should be retried
   */
  private shouldRetry(status: number, attempt: number, maxRetries: number): boolean {
    if (attempt >= maxRetries) {
      return false;
    }
    return this.retryConfig.retryableStatuses.includes(status);
  }

  /**
   * Calculate backoff delay for retry
   */
  private calculateBackoff(attempt: number): number {
    const delay =
      this.retryConfig.initialDelay *
      Math.pow(this.retryConfig.backoffMultiplier, attempt - 1);
    // Add jitter (±10%)
    const jitter = delay * 0.1 * (Math.random() * 2 - 1);
    return Math.min(delay + jitter, this.retryConfig.maxDelay);
  }

  /**
   * Update response time metrics
   */
  private updateResponseTimeMetrics(duration: number): void {
    this.responseTimes.push(duration);

    // Keep only last 100 response times
    if (this.responseTimes.length > 100) {
      this.responseTimes.shift();
    }

    this.metrics.averageResponseTime =
      this.responseTimes.reduce((a, b) => a + b, 0) / this.responseTimes.length;
  }

  /**
   * Sleep utility
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Create a pre-configured API client
 */
export function createApiClient(config: ApiClientConfig): BaseApiClient {
  return new BaseApiClient(config);
}
