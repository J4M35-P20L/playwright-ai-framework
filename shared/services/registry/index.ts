/**
 * Service Registry Module
 *
 * Dependency injection container with lifecycle management.
 *
 * @module shared/services/registry
 */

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
} from './ServiceRegistry';
