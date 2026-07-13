export type ServiceInstance = {
  id: string;
  url: string;
  weight?: number;
  healthCheckUrl?: string;
};

export type ConfigBody = {
  prefix: string;
  service: string;
  rateLimitCount: number;
  isAuthCheckNeeded: boolean;
  instances: ServiceInstance[];
  acceptedHealthStatusCodes?: number[];
};

export type CircuitBreakerStore = {
  circuitBreakers: Map<string, CircuitBreaker>;
};

export type CircuitBreaker = {
  state: "CLOSED" | "OPEN" | "HALF_OPEN";
  OpenCircuitErrorCount: number;
  OpenCircuitStartTime: number;
  OpenCircuitTotalRequestCount: number;
  CloseCircuitStartTime: number;
  HALFOpenCircuitRequestCount: number;
  HALFOpenCircuitErrorCount: number;
};

export type HealthCheck = {
  status: "UP" | "DOWN";
  consecutiveFailures: number;
  consecutiveSuccesses: number;
};
