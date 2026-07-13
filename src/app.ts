import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import configRouter from "./routes/config.routes.js";
import { RouteStore } from "./storage/RouteStore.js";
import axios from "axios";
import { rateLimiterMiddleware } from "./middleware/ratelimitter.middleware.js";
import { authMiddleware } from "./middleware/auth.middleware.js";
import { CircuitBreakerStore } from "./storage/CircuitBreakerStore.js";
import { apiCaller } from "./serveces/proxy.service.js";
import { HealthCheckStore } from "./storage/HealthCheckStore.js";
import { httpLogger } from "./middleware/logger.middleware.js";
import { LoadBalancerStore } from "./storage/LoadBalancerStore.js";

export const gateWayApp = express();

export const adminApp = express();

gateWayApp.use(httpLogger);
gateWayApp.use(cookieParser());

gateWayApp.use(cors());

adminApp.use(cookieParser());
adminApp.use(express.json());
adminApp.use(express.urlencoded({ extended: true }));
adminApp.use(cors());

export const store = new RouteStore();
export const circuitBreakerStore = new CircuitBreakerStore();
export const healthStore = new HealthCheckStore();
export const balancerStore = new LoadBalancerStore();

const RATE_LIMIT_WINDOW = 60 * 1000;

adminApp.get("/", async (req, res) => {
  res.send(`Hello World! ${store.getAllRoutes()}`);
});
adminApp.use("/api/config", configRouter);

gateWayApp.use(async (req: Request, res: Response, next: NextFunction) => {
  const routeData = store.getRoutes(req.path);

  if (!routeData) {
    req.log.warn({ path: req.path }, "No matching route found");
    return res
      .status(404)
      .json({ message: "Unable to Redirect Please try again", success: false });
  }

  const { instances, isAuthCheckNeeded, rateLimitCount, service } = routeData;
  req.log.info({ path: req.path, service }, "Route resolved");

  if (rateLimitCount) {
    await rateLimiterMiddleware(
      req,
      res,
      next,
      RATE_LIMIT_WINDOW,
      rateLimitCount,
    );

    if (res.headersSent) {
      req.log.warn({ service }, "Request blocked by rate limiter");
      return;
    }
  }

  if (isAuthCheckNeeded) {
    await authMiddleware(req, res, "token", "secret");
    if (res.headersSent) {
      req.log.warn({ service }, "Request blocked by auth check");
      return;
    }
  }

  const eligibleInstances = balancerStore.getEligibleInstances(instances);

  if (eligibleInstances.length === 0) {
    req.log.warn({ service }, "No eligible instances available");
    return res.status(503).json({
      message: "Service Unavailable. Please try again later.",
      success: false,
    });
  }

  const pickedInstance = balancerStore.pickInstance(service, eligibleInstances);

  if (!pickedInstance) {
    req.log.warn({ service }, "Failed to pick an instance");
    return res.status(503).json({
      message: "Service Unavailable. Please try again later.",
      success: false,
    });
  }

  req.log.info({ service, instance: pickedInstance.id }, "Instance picked");

  // 1. Check the circuit breaker state.
  let circuitBreakerData = circuitBreakerStore.getCircuitBreaker(
    pickedInstance.id,
  );

  if (!circuitBreakerData) {
    circuitBreakerData = circuitBreakerStore.createCircuitBreaker(
      pickedInstance.id,
      Date.now(),
    );
    req.log.info({ service }, "Circuit breaker created");
  }
  // 2. If state == OPEN
  //    - Allow the request.
  //    - Update request count and failure count.
  //    - If failure percentage exceeds the threshold:
  //        -> Change state to CLOSED.
  //        -> Start the block window.
  //        -> Reset counters.
  if (circuitBreakerData?.state === "OPEN") {
    const apiRes = await apiCaller(req, res, pickedInstance.url);

    const { success } = apiRes;
    req.log.info(
      { service, success, state: "OPEN" },
      "Proxy request completed",
    );
    circuitBreakerStore.handleOpenStateRequests(
      pickedInstance.id,
      Date.now(),
      success,
    );
    return;
  } else if (circuitBreakerData?.state === "CLOSED") {
    // 3. If state == CLOSED
    //    - If the block window has not expired:
    //        -> Block the request.

    //    - If the block window has expired:
    //        -> Change state to HALF_OPEN.
    //        -> Reset HALF_OPEN counters.
    //        -> Allow the request.
    const currentTime = Date.now();
    if (
      currentTime <
      circuitBreakerData.CloseCircuitStartTime +
        circuitBreakerStore.closeCircuitWindowDuration
    ) {
      req.log.warn({ service }, "Circuit breaker CLOSED, blocking request");
      return res.status(503).json({
        message: "Service Unavailable. Please try again later.",
        success: false,
      });
    }

    circuitBreakerStore.handleCloseStateRequests(pickedInstance.id);
    req.log.info(
      { service },
      "Circuit breaker moved to HALF_OPEN, allowing trial request",
    );
    const apiRes = await apiCaller(req, res, pickedInstance.url);

    const { success } = apiRes;

    req.log.info(
      { service, success, state: "HALF_OPEN" },
      "Trial request completed",
    );
    circuitBreakerStore.handleHalfOpenStateRequests(pickedInstance.id, success);
    return;
  } else if (circuitBreakerData?.state === "HALF_OPEN") {
    // 4. If state == HALF_OPEN
    //    - Allow only the configured number of trial requests.
    //    - Track total trial requests and failed trial requests.

    //    - After all trial requests complete:
    //        - If failure percentage is below the threshold:
    //            -> Change state to OPEN.
    //            -> Reset all counters.

    //  - Otherwise:
    //      -> Change state back to CLOSED.
    //      -> Start a new block window.
    //      -> Reset all counters.

    if (
      circuitBreakerData.HALFOpenCircuitRequestCount >=
      circuitBreakerStore.minimumHalfOpenRequestCount
    ) {
      req.log.warn(
        { service },
        "HALF_OPEN trial limit reached, blocking request",
      );
      return res.status(503).json({
        message: "Service Unavailable. Please try again later.",
        success: false,
      });
    }
    const apiRes = await apiCaller(req, res, pickedInstance.url);

    const { success } = apiRes;
    req.log.info(
      { service, success, state: "HALF_OPEN" },
      "Trial request completed",
    );
    // need to call handleHalfOpenStateRequests to update the circuit breaker data
    circuitBreakerStore.handleHalfOpenStateRequests(pickedInstance.id, success);

    return;
  }
  req.log.error(
    { service, state: circuitBreakerData?.state },
    "Unhandled circuit breaker state",
  );
  return res
    .status(500)
    .json({ message: "Internal Server Error", success: false });
});
