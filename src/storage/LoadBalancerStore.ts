import { circuitBreakerStore, healthStore } from "../app.js";
import { ServiceInstance } from "../types/route.js";

export class LoadBalancerStore {
  private roundRobinCounters: Map<string, number> = new Map();

  public getEligibleInstances(instances: ServiceInstance[]): ServiceInstance[] {
    return instances.filter((inst) => {
      const health = healthStore.getHealthCheckData(inst.id);
      const cb = circuitBreakerStore.getCircuitBreaker(inst.id);
      if (health?.status === "DOWN") return false;
      if (cb?.state === "CLOSED") return false;
      return true;
    });
  }

  public pickInstance(
    service: string,
    eligible: ServiceInstance[],
  ): ServiceInstance | null {
    if (eligible.length === 0) return null;
    const idx = (this.roundRobinCounters.get(service) ?? 0) % eligible.length;
    this.roundRobinCounters.set(service, idx + 1);
    return eligible[idx];
  }
}
