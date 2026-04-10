/**
 * API Services Module
 *
 * HTTP client with retry logic and circuit breaker pattern.
 *
 * @module shared/services/api
 */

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
} from './BaseApiClient';
