import { healthStore, store } from "../app.js";
import {
  DOWN_HEALTH_CHECK_INTERVAL,
  HEALTH_CHECK_INTERVAL,
  HEALTH_CHECK_TIMEOUT,
} from "../config/env.js";
import axios from "axios";
import { ConfigBody, ServiceInstance } from "../types/route.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const DEFAULT_HEALTH_CHECK_CODE = [200, 201, 202, 204, 301, 302, 401, 403];

const checkServiceHealth = async (
  route: ServiceInstance,
  acceptedHealthStatusCodes: number[],
) => {
  while (true) {
    const checkUrl = route.healthCheckUrl ?? route.url;

    let acceptedCodes = [];

    if (acceptedHealthStatusCodes && acceptedHealthStatusCodes.length > 0) {
      acceptedCodes = acceptedHealthStatusCodes;
    } else {
      acceptedCodes = DEFAULT_HEALTH_CHECK_CODE;
    }

    try {
      const data = await axios.get(checkUrl, {
        timeout: HEALTH_CHECK_TIMEOUT,
        validateStatus: (status) => acceptedCodes.includes(status),
      });

      console.log(
        `Health check for ${route.url} returned status: ${data.status}`,
      );

      healthStore.handleSuccessHealth(route.id);
    } catch {
      console.log(`Health check for ${route.url} failed`);
      healthStore.handleFailureHealth(route.id);
    }

    const status = healthStore.getHealthCheckData(route.id)?.status;

    const interval =
      status === "DOWN" ? DOWN_HEALTH_CHECK_INTERVAL : HEALTH_CHECK_INTERVAL;

    await sleep(interval);
  }
};

export const health = () => {
  const routes = store.getAllRoutes();

  for (const route of routes) {
    route.acceptedHealthStatusCodes =
      route.acceptedHealthStatusCodes ?? DEFAULT_HEALTH_CHECK_CODE;
    for (const instance of route.instances) {
      checkServiceHealth(instance, route.acceptedHealthStatusCodes);
    }
  }
};
