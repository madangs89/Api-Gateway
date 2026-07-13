import { store } from "../app.js";
import {
  HEALTH_CHECK_FAILURE_THRESHOLD,
  HEALTH_CHECK_SUCCESS_THRESHOLD,
} from "../config/env.js";
import { HealthCheck } from "../types/route.js";
import { RouteStore } from "./RouteStore.js";

const healthSuccessBody: HealthCheck = {
  status: "UP",
  consecutiveFailures: 0,
  consecutiveSuccesses: 0,
};

export class HealthCheckStore {
  private healthCheckData: Map<string, HealthCheck>;

  constructor() {
    this.healthCheckData = new Map<string, HealthCheck>();
    this.load();
  }

  public load() {
    store.getAllRoutes().forEach((route) => {
      this.healthCheckData.set(route.service, { ...healthSuccessBody });
    });
  }

  public getHealthCheckData(service: string): HealthCheck | undefined {
    return this.healthCheckData.get(service);
  }

  public setHealthCheckData(service: string): HealthCheck {
    this.healthCheckData.set(service, { ...healthSuccessBody });
    return this.healthCheckData.get(service)!;
  }
  public handleSuccessHealth(service: string): void {
    let healthCheck = this.healthCheckData.get(service);

    if (!healthCheck) {
      healthCheck = this.setHealthCheckData(service);
    }

    healthCheck.consecutiveSuccesses += 1;
    healthCheck.consecutiveFailures = 0;
    if (
      healthCheck.consecutiveSuccesses >= Number(HEALTH_CHECK_SUCCESS_THRESHOLD)
    ) {
      healthCheck.status = "UP";
    }
  }
  public handleFailureHealth(service: string): void {
    let healthCheck = this.healthCheckData.get(service);
    if (!healthCheck) {
      healthCheck = this.setHealthCheckData(service);
    }
    healthCheck.consecutiveFailures += 1;
    healthCheck.consecutiveSuccesses = 0;
    if (
      healthCheck.consecutiveFailures >= Number(HEALTH_CHECK_FAILURE_THRESHOLD)
    ) {
      healthCheck.status = "DOWN";
    }
  }
}
