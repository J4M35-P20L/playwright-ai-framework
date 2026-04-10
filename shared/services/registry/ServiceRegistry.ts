/**
 * Service Registry
 *
 * Dependency injection container with service lifecycle management,
 * health checks, and configuration-based instantiation.
 *
 * @module shared/services/registry/ServiceRegistry
 */

import { EventEmitter } from 'events';

/**
 * Service lifecycle states
 */
export type ServiceState = 'unregistered' | 'registered' | 'initializing' | 'ready' | 'error' | 'disposed';

/**
 * Service scope
 */
export type ServiceScope = 'singleton' | 'transient' | 'scoped';

/**
 * Health check result
 */
export interface HealthCheckResult {
  /** Service name */
  service: string;
  /** Health status */
  healthy: boolean;
  /** Status message */
  message?: string;
  /** Response time in ms */
  responseTime: number;
  /** Last check time */
  checkedAt: Date;
  /** Additional details */
  details?: Record<string, unknown>;
}

/**
 * Service definition
 */
export interface ServiceDefinition<T = unknown> {
  /** Service name (unique identifier) */
  name: string;
  /** Service scope */
  scope: ServiceScope;
  /** Factory function to create instance */
  factory: (registry: ServiceRegistry) => T | Promise<T>;
  /** Dependencies (other service names) */
  dependencies?: string[];
  /** Health check function */
  healthCheck?: (instance: T) => Promise<HealthCheckResult> | HealthCheckResult;
  /** Initialization function */
  initialize?: (instance: T) => Promise<void> | void;
  /** Disposal function */
  dispose?: (instance: T) => Promise<void> | void;
  /** Configuration key (for config-based instantiation) */
  configKey?: string;
  /** Tags for categorization */
  tags?: string[];
}

/**
 * Service registration
 */
interface ServiceRegistration<T = unknown> {
  definition: ServiceDefinition<T>;
  state: ServiceState;
  instance: T | null;
  error?: Error;
  initializePromise?: Promise<void>;
  healthCheckResult?: HealthCheckResult;
}

/**
 * Scope context for scoped services
 */
export interface ScopeContext {
  id: string;
  createdAt: Date;
  instances: Map<string, unknown>;
}

/**
 * Registry configuration
 */
export interface RegistryConfig {
  /** Enable health check scheduling */
  enableHealthChecks?: boolean;
  /** Health check interval in ms */
  healthCheckInterval?: number;
  /** Enable service event logging */
  logging?: boolean;
  /** Throw on missing dependency */
  strictDependencies?: boolean;
}

/**
 * Registry statistics
 */
export interface RegistryStats {
  /** Total registered services */
  totalServices: number;
  /** Services by state */
  byState: Record<ServiceState, number>;
  /** Services by scope */
  byScope: Record<ServiceScope, number>;
  /** Healthy services count */
  healthyServices: number;
  /** Unhealthy services count */
  unhealthyServices: number;
  /** Active scopes */
  activeScopes: number;
}

/**
 * Service Registry
 *
 * Central dependency injection container for managing service instances.
 */
export class ServiceRegistry extends EventEmitter {
  private services: Map<string, ServiceRegistration> = new Map();
  private scopes: Map<string, ScopeContext> = new Map();
  private config: RegistryConfig;
  private healthCheckTimer?: ReturnType<typeof setInterval>;
  private initializationOrder: string[] = [];

  constructor(config: RegistryConfig = {}) {
    super();
    this.config = {
      enableHealthChecks: false,
      healthCheckInterval: 60000,
      logging: false,
      strictDependencies: true,
      ...config,
    };
  }

  /**
   * Register a service
   */
  register<T>(definition: ServiceDefinition<T>): void {
    if (this.services.has(definition.name)) {
      throw new Error(`Service already registered: ${definition.name}`);
    }

    // Validate dependencies exist (if strict mode)
    if (this.config.strictDependencies && definition.dependencies) {
      for (const dep of definition.dependencies) {
        if (!this.services.has(dep) && dep !== definition.name) {
          this.log(`Warning: Dependency '${dep}' not yet registered for '${definition.name}'`);
        }
      }
    }

    this.services.set(definition.name, {
      definition: definition as ServiceDefinition<unknown>,
      state: 'registered',
      instance: null,
    });

    this.emit('service:registered', { name: definition.name });
    this.log(`Registered service: ${definition.name} (${definition.scope})`);
  }

  /**
   * Register multiple services
   */
  registerAll(definitions: ServiceDefinition[]): void {
    for (const definition of definitions) {
      this.register(definition);
    }
  }

  /**
   * Unregister a service
   */
  async unregister(name: string): Promise<void> {
    const registration = this.services.get(name);
    if (!registration) {
      return;
    }

    // Dispose if initialized
    if (registration.instance && registration.definition.dispose) {
      await registration.definition.dispose(registration.instance);
    }

    this.services.delete(name);
    this.emit('service:unregistered', { name });
    this.log(`Unregistered service: ${name}`);
  }

  /**
   * Get a service instance
   */
  async get<T>(name: string, scopeId?: string): Promise<T> {
    const registration = this.services.get(name);
    if (!registration) {
      throw new Error(`Service not found: ${name}`);
    }

    const definition = registration.definition;

    // Handle scoped services
    if (definition.scope === 'scoped') {
      if (!scopeId) {
        throw new Error(`Scope ID required for scoped service: ${name}`);
      }

      const scope = this.scopes.get(scopeId);
      if (!scope) {
        throw new Error(`Scope not found: ${scopeId}`);
      }

      if (scope.instances.has(name)) {
        return scope.instances.get(name) as T;
      }

      const instance = await this.createInstance<T>(registration);
      scope.instances.set(name, instance);
      return instance;
    }

    // Handle transient services (always create new)
    if (definition.scope === 'transient') {
      return this.createInstance<T>(registration);
    }

    // Handle singleton services
    if (registration.instance) {
      return registration.instance as T;
    }

    // Wait if currently initializing
    if (registration.initializePromise) {
      await registration.initializePromise;
      return registration.instance as T;
    }

    // Create and initialize
    const instance = await this.createInstance<T>(registration);
    registration.instance = instance;
    return instance;
  }

  /**
   * Get service synchronously (must be already initialized)
   */
  getSync<T>(name: string): T {
    const registration = this.services.get(name);
    if (!registration) {
      throw new Error(`Service not found: ${name}`);
    }

    if (!registration.instance) {
      throw new Error(`Service not initialized: ${name}. Use get() for async initialization.`);
    }

    return registration.instance as T;
  }

  /**
   * Check if service is registered
   */
  has(name: string): boolean {
    return this.services.has(name);
  }

  /**
   * Get service state
   */
  getState(name: string): ServiceState {
    const registration = this.services.get(name);
    return registration?.state ?? 'unregistered';
  }

  /**
   * Create service instance
   */
  private async createInstance<T>(registration: ServiceRegistration): Promise<T> {
    const { definition } = registration;

    try {
      registration.state = 'initializing';
      this.emit('service:initializing', { name: definition.name });

      // Resolve dependencies first
      if (definition.dependencies) {
        for (const dep of definition.dependencies) {
          await this.get(dep);
        }
      }

      // Create instance
      const instance = await definition.factory(this);

      // Initialize if needed
      if (definition.initialize) {
        const initPromise = Promise.resolve(definition.initialize(instance));
        registration.initializePromise = initPromise;
        await initPromise;
      }

      registration.state = 'ready';
      registration.instance = instance;
      this.initializationOrder.push(definition.name);
      this.emit('service:ready', { name: definition.name });
      this.log(`Service ready: ${definition.name}`);

      return instance as T;
    } catch (error) {
      registration.state = 'error';
      registration.error = error as Error;
      this.emit('service:error', { name: definition.name, error });
      this.log(`Service error: ${definition.name} - ${error}`);
      throw error;
    }
  }

  // ==========================================
  // SCOPE MANAGEMENT
  // ==========================================

  /**
   * Create a new scope
   */
  createScope(): ScopeContext {
    const scope: ScopeContext = {
      id: `scope-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      createdAt: new Date(),
      instances: new Map(),
    };

    this.scopes.set(scope.id, scope);
    this.emit('scope:created', { id: scope.id });
    this.log(`Created scope: ${scope.id}`);

    return scope;
  }

  /**
   * Dispose a scope
   */
  async disposeScope(scopeId: string): Promise<void> {
    const scope = this.scopes.get(scopeId);
    if (!scope) {
      return;
    }

    // Dispose all scoped instances
    for (const [name, instance] of scope.instances) {
      const registration = this.services.get(name);
      if (registration?.definition.dispose) {
        try {
          await registration.definition.dispose(instance);
        } catch (error) {
          this.log(`Error disposing scoped service ${name}: ${error}`);
        }
      }
    }

    scope.instances.clear();
    this.scopes.delete(scopeId);
    this.emit('scope:disposed', { id: scopeId });
    this.log(`Disposed scope: ${scopeId}`);
  }

  /**
   * Execute within a scope
   */
  async withScope<T>(fn: (scopeId: string) => Promise<T>): Promise<T> {
    const scope = this.createScope();
    try {
      return await fn(scope.id);
    } finally {
      await this.disposeScope(scope.id);
    }
  }

  // ==========================================
  // HEALTH CHECKS
  // ==========================================

  /**
   * Run health check for a service
   */
  async checkHealth(name: string): Promise<HealthCheckResult> {
    const registration = this.services.get(name);
    if (!registration) {
      return {
        service: name,
        healthy: false,
        message: 'Service not found',
        responseTime: 0,
        checkedAt: new Date(),
      };
    }

    if (!registration.definition.healthCheck) {
      return {
        service: name,
        healthy: registration.state === 'ready',
        message: `No health check defined (state: ${registration.state})`,
        responseTime: 0,
        checkedAt: new Date(),
      };
    }

    if (!registration.instance) {
      return {
        service: name,
        healthy: false,
        message: 'Service not initialized',
        responseTime: 0,
        checkedAt: new Date(),
      };
    }

    const startTime = Date.now();
    try {
      const result = await registration.definition.healthCheck(registration.instance);
      result.responseTime = Date.now() - startTime;
      result.checkedAt = new Date();
      registration.healthCheckResult = result;
      return result;
    } catch (error) {
      const result: HealthCheckResult = {
        service: name,
        healthy: false,
        message: error instanceof Error ? error.message : 'Health check failed',
        responseTime: Date.now() - startTime,
        checkedAt: new Date(),
      };
      registration.healthCheckResult = result;
      return result;
    }
  }

  /**
   * Run health checks for all services
   */
  async checkAllHealth(): Promise<HealthCheckResult[]> {
    const results: HealthCheckResult[] = [];

    for (const name of this.services.keys()) {
      const result = await this.checkHealth(name);
      results.push(result);
    }

    return results;
  }

  /**
   * Get last health check result
   */
  getHealthCheckResult(name: string): HealthCheckResult | undefined {
    return this.services.get(name)?.healthCheckResult;
  }

  /**
   * Start scheduled health checks
   */
  startHealthChecks(): void {
    if (this.healthCheckTimer) {
      return;
    }

    this.healthCheckTimer = setInterval(async () => {
      const results = await this.checkAllHealth();
      this.emit('healthcheck:complete', { results });
    }, this.config.healthCheckInterval);

    this.log('Started health check scheduler');
  }

  /**
   * Stop scheduled health checks
   */
  stopHealthChecks(): void {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = undefined;
      this.log('Stopped health check scheduler');
    }
  }

  // ==========================================
  // INITIALIZATION & DISPOSAL
  // ==========================================

  /**
   * Initialize all singleton services
   */
  async initializeAll(): Promise<{ initialized: string[]; errors: Array<{ name: string; error: string }> }> {
    const initialized: string[] = [];
    const errors: Array<{ name: string; error: string }> = [];

    // Sort by dependencies
    const sorted = this.topologicalSort();

    for (const name of sorted) {
      const registration = this.services.get(name);
      if (!registration || registration.definition.scope !== 'singleton') {
        continue;
      }

      try {
        await this.get(name);
        initialized.push(name);
      } catch (error) {
        errors.push({
          name,
          error: error instanceof Error ? error.message : 'Initialization failed',
        });
      }
    }

    if (this.config.enableHealthChecks) {
      this.startHealthChecks();
    }

    return { initialized, errors };
  }

  /**
   * Dispose all services
   */
  async disposeAll(): Promise<void> {
    this.stopHealthChecks();

    // Dispose scopes first
    for (const scopeId of this.scopes.keys()) {
      await this.disposeScope(scopeId);
    }

    // Dispose singletons in reverse initialization order
    const reverseOrder = [...this.initializationOrder].reverse();

    for (const name of reverseOrder) {
      const registration = this.services.get(name);
      if (registration?.instance && registration.definition.dispose) {
        try {
          await registration.definition.dispose(registration.instance);
          registration.instance = null;
          registration.state = 'disposed';
        } catch (error) {
          this.log(`Error disposing service ${name}: ${error}`);
        }
      }
    }

    this.initializationOrder = [];
    this.emit('registry:disposed');
    this.log('Disposed all services');
  }

  /**
   * Topological sort of services based on dependencies
   */
  private topologicalSort(): string[] {
    const sorted: string[] = [];
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (name: string) => {
      if (visited.has(name)) {
        return;
      }
      if (visiting.has(name)) {
        throw new Error(`Circular dependency detected: ${name}`);
      }

      visiting.add(name);

      const registration = this.services.get(name);
      if (registration?.definition.dependencies) {
        for (const dep of registration.definition.dependencies) {
          if (this.services.has(dep)) {
            visit(dep);
          }
        }
      }

      visiting.delete(name);
      visited.add(name);
      sorted.push(name);
    };

    for (const name of this.services.keys()) {
      visit(name);
    }

    return sorted;
  }

  // ==========================================
  // STATISTICS & INTROSPECTION
  // ==========================================

  /**
   * Get registry statistics
   */
  getStats(): RegistryStats {
    const byState: Record<ServiceState, number> = {
      unregistered: 0,
      registered: 0,
      initializing: 0,
      ready: 0,
      error: 0,
      disposed: 0,
    };

    const byScope: Record<ServiceScope, number> = {
      singleton: 0,
      transient: 0,
      scoped: 0,
    };

    let healthyServices = 0;
    let unhealthyServices = 0;

    for (const registration of this.services.values()) {
      byState[registration.state]++;
      byScope[registration.definition.scope]++;

      if (registration.healthCheckResult) {
        if (registration.healthCheckResult.healthy) {
          healthyServices++;
        } else {
          unhealthyServices++;
        }
      }
    }

    return {
      totalServices: this.services.size,
      byState,
      byScope,
      healthyServices,
      unhealthyServices,
      activeScopes: this.scopes.size,
    };
  }

  /**
   * Get list of registered service names
   */
  getServiceNames(): string[] {
    return Array.from(this.services.keys());
  }

  /**
   * Get services by tag
   */
  getServicesByTag(tag: string): string[] {
    const result: string[] = [];
    for (const [name, registration] of this.services) {
      if (registration.definition.tags?.includes(tag)) {
        result.push(name);
      }
    }
    return result;
  }

  /**
   * Log helper
   */
  private log(message: string): void {
    if (this.config.logging) {
      console.log(`[ServiceRegistry] ${message}`);
    }
  }
}

/**
 * Singleton registry instance
 */
let registryInstance: ServiceRegistry | null = null;

/**
 * Get singleton registry
 */
export function getServiceRegistry(config?: RegistryConfig): ServiceRegistry {
  if (!registryInstance) {
    registryInstance = new ServiceRegistry(config);
  }
  return registryInstance;
}

/**
 * Reset singleton registry
 */
export async function resetServiceRegistry(): Promise<void> {
  if (registryInstance) {
    await registryInstance.disposeAll();
    registryInstance = null;
  }
}

/**
 * Service decorator factory (for class-based registration)
 */
export function Service(definition: Omit<ServiceDefinition, 'factory'>): ClassDecorator {
  return (target: unknown) => {
    const registry = getServiceRegistry();
    registry.register({
      ...definition,
      factory: () => new (target as new () => unknown)(),
    } as ServiceDefinition);
  };
}
