import request from "supertest";
import { NextFunction, Request, Response } from "express";
import { jest } from "@jest/globals";

jest.unstable_mockModule("../storage/RouteStore.js", () => {
  return {
    RouteStore: jest.fn().mockImplementation(() => {
      return {
        getRoutes: jest.fn(),
        getAllRoutes: jest.fn().mockImplementation(() => []),
      };
    }),
  };
});

jest.unstable_mockModule("../storage/CircuitBreakerStore.js", () => {
  return {
    CircuitBreakerStore: jest.fn().mockImplementation(() => {
      return {
        openCircuitWindowDuration: 20 * 1000,
        closeCircuitWindowDuration: 20 * 1000,
        minimumRequestCount: 5,
        minimumHalfOpenRequestCount: 5,
        errorThresholdPercentage: 50,
        load: jest.fn(),
        getCircuitBreaker: jest.fn(),
        createCircuitBreaker: jest.fn(),
        handleOpenStateRequests: jest.fn(),
        handleCloseStateRequests: jest.fn(),
        handleHalfOpenStateRequests: jest.fn(),
      };
    }),
  };
});

jest.unstable_mockModule("../storage/HealthCheckStore.js", () => {
  return {
    HealthCheckStore: jest.fn().mockImplementation(() => {
      return {
        load: jest.fn(),
        getHealthCheckData: jest.fn(),
        setHealthCheckData: jest.fn(),
        handleSuccessHealth: jest.fn(),
        handleFailureHealth: jest.fn(),
      };
    }),
  };
});

jest.unstable_mockModule("../storage/LoadBalancerStore.js", () => {
  return {
    LoadBalancerStore: jest.fn().mockImplementation(() => {
      return {
        getEligibleInstances: jest.fn(),
        pickInstance: jest.fn(),
      };
    }),
  };
});

jest.unstable_mockModule("../serveces/proxy.service.js", () => {
  return {
    apiCaller: jest.fn(),
  };
});
jest.unstable_mockModule("../middleware/ratelimitter.middleware.js", () => {
  return {
    rateLimiterMiddleware: jest.fn(
      (
        req: Request,
        res: Response,
        next: NextFunction,
        window: number = 60 * 1000,
        limit: number = 10,
      ) => next(),
    ),
  };
});

jest.unstable_mockModule("../middleware/auth.middleware.js", () => {
  return {
    authMiddleware: jest.fn(),
  };
});

jest.mock("axios", () => {
  return {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
    patch: jest.fn(),
  };
});

const { RouteStore } = await import("../storage/RouteStore.js");
const {
  gateWayApp,
  store,
  circuitBreakerStore: Cstore,
  balancerStore,
} = await import("../app.js");
const { apiCaller } = await import("../serveces/proxy.service.js");
const { rateLimiterMiddleware } =
  await import("../middleware/ratelimitter.middleware.js");

const { authMiddleware } = await import("../middleware/auth.middleware.js");
const { CircuitBreakerStore } =
  await import("../storage/CircuitBreakerStore.js");
const { LoadBalancerStore } =
  await import("../storage/LoadBalancerStore.js");

describe("gateWay Test", () => {
  const RATE_LIMIT_WINDOW = 60 * 1000;

  const instance = {
    id: "aHR0cHM6Ly9wdWJsaWMtYXBpLnNpeXVrYXR1LmNvbQ",
    url: "https://public-api.siyukatu.com",
  };

  const mockGetRoutes = store.getRoutes as jest.MockedFunction<
    typeof store.getRoutes
  >;
  const mockRateLimiterMiddleware =
    rateLimiterMiddleware as jest.MockedFunction<typeof rateLimiterMiddleware>;

  const mockApiCaller = apiCaller as jest.MockedFunction<typeof apiCaller>;
  const mockAuthMiddleware = authMiddleware as jest.MockedFunction<
    typeof authMiddleware
  >;

  const mockedGetEligibleInstances =
    balancerStore.getEligibleInstances as jest.MockedFunction<
      typeof balancerStore.getEligibleInstances
    >;
  const mockedPickInstance = balancerStore.pickInstance as jest.MockedFunction<
    typeof balancerStore.pickInstance
  >;

  const mockedHandleCloseStateRequests =
    Cstore.handleCloseStateRequests as jest.MockedFunction<
      typeof Cstore.handleCloseStateRequests
    >;

  const mockedHandleHalfOpenStateRequests =
    Cstore.handleHalfOpenStateRequests as jest.MockedFunction<
      typeof Cstore.handleHalfOpenStateRequests
    >;

  const mockedGetCircuitBreaker =
    Cstore.getCircuitBreaker as jest.MockedFunction<
      typeof Cstore.getCircuitBreaker
    >;
  const mockedCreateCircuitBreaker =
    Cstore.createCircuitBreaker as jest.MockedFunction<
      typeof Cstore.createCircuitBreaker
    >;

  const mockedHandleOpenStateRequests =
    Cstore.handleOpenStateRequests as jest.MockedFunction<
      typeof Cstore.handleOpenStateRequests
    >;

  const mockApiCallerSuccess = (body: any = {}, status = 200) => {
    mockApiCaller.mockImplementation(async (req, res) => {
      res.status(status).json(body);
      return { success: true };
    });
  };

  const baseRoute = {
    prefix: "/time.json",
    service: "Time",
    rateLimitCount: 100,
    isAuthCheckNeeded: false,
    instances: [instance],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetEligibleInstances.mockReturnValue([instance]);
    mockedPickInstance.mockReturnValue(instance);
  });

  describe("Top Level Tests", () => {
    beforeEach(() => {
      mockedGetCircuitBreaker.mockReturnValue({
        state: "OPEN",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 0,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 0,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });

      mockApiCallerSuccess({});
    });

    test("should return 404 if no route is found", async () => {
      mockGetRoutes.mockReturnValue(null);

      const res = await request(gateWayApp).get("/nonexistent-route");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        message: "Unable to Redirect Please try again",
        success: false,
      });
      expect(apiCaller).not.toHaveBeenCalled();
    });

    test("stops the request if the rate limiter sends a response", async () => {
      mockGetRoutes.mockReturnValue(baseRoute);

      mockRateLimiterMiddleware.mockImplementationOnce(async (req, res) => {
        return res
          .status(429)
          .json({ message: "Too Many Requests", success: false });
      });

      const res = await request(gateWayApp).get("/time.json");
      expect(mockRateLimiterMiddleware).toHaveBeenCalled();
      expect(res.status).toBe(429);
      expect(res.body).toEqual({
        message: "Too Many Requests",
        success: false,
      });

      expect(apiCaller).not.toHaveBeenCalled();
    });

    test("Rate limiter should not be called when rateLimitCount is 0", async () => {
      mockGetRoutes.mockReturnValue({ ...baseRoute, rateLimitCount: 0 });
      const res = await request(gateWayApp).get("/time.json");
      expect(mockRateLimiterMiddleware).not.toHaveBeenCalled();
    });

    test("rate limiter called with correct window/limit args", async () => {
      mockGetRoutes.mockReturnValue(baseRoute);

      const res = await request(gateWayApp).get("/time.json");
      expect(mockRateLimiterMiddleware).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        expect.any(Function),
        RATE_LIMIT_WINDOW,
        100,
      );
    });

    test("rate limiter allows → flow continues to next stage", async () => {
      mockGetRoutes.mockReturnValue(baseRoute);

      const res = await request(gateWayApp).get("/time.json");
      expect(mockRateLimiterMiddleware).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        expect.any(Function),
        RATE_LIMIT_WINDOW,
        100,
      );

      expect(apiCaller).toHaveBeenCalled();
    });

    test("authMiddleware should be called if isAuthCheckNeeded", async () => {
      mockGetRoutes.mockReturnValue({ ...baseRoute, isAuthCheckNeeded: true });

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockResolvedValue(undefined);

      const res = await request(gateWayApp).get("/time.json");
      expect(mockAuthMiddleware).toHaveBeenCalled();
    });

    test("authMiddleware should not be called if isAuthCheckNeeded = false", async () => {
      mockGetRoutes.mockReturnValue({
        ...baseRoute,
        isAuthCheckNeeded: false,
      });

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockResolvedValue(undefined);

      const res = await request(gateWayApp).get("/time.json");
      expect(mockAuthMiddleware).not.toHaveBeenCalled();
    });

    test("stops the request if the authMiddleware sends a response", async () => {
      mockGetRoutes.mockReturnValue({ ...baseRoute, isAuthCheckNeeded: true });

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockImplementationOnce(async (req, res) => {
        return res
          .status(401)
          .json({ message: "Unauthorized", success: false });
      });

      const res = await request(gateWayApp).get("/time.json");
      expect(mockAuthMiddleware).toHaveBeenCalled();
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        message: "Unauthorized",
        success: false,
      });
    });

    test("authMiddleware allows → flow continues to next stage", async () => {
      mockGetRoutes.mockReturnValue({ ...baseRoute, isAuthCheckNeeded: true });

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockImplementationOnce(async (req, res) => {});

      const res = await request(gateWayApp).get("/time.json");
      expect(mockAuthMiddleware).toHaveBeenCalled();
      expect(apiCaller).toHaveBeenCalled();
    });

    test("authMiddleware should be called with correct args", async () => {
      mockGetRoutes.mockReturnValue({ ...baseRoute, isAuthCheckNeeded: true });

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockImplementationOnce(async (req, res) => {});

      const res = await request(gateWayApp).get("/time.json");
      expect(mockAuthMiddleware).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        "token",
        "secret",
      );
    });
  });

  describe("Load Balancer Tests", () => {
    beforeEach(() => {
      mockGetRoutes.mockReturnValue(baseRoute);
      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockResolvedValue(undefined);
      mockApiCallerSuccess({});

      mockedGetCircuitBreaker.mockReturnValue({
        state: "OPEN",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 0,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 0,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });
    });

    test("getEligibleInstances is called with the route's instances", async () => {
      await request(gateWayApp).get("/time.json");
      expect(mockedGetEligibleInstances).toHaveBeenCalledWith(
        baseRoute.instances,
      );
    });

    test("returns 503 when no eligible instances are available", async () => {
      mockedGetEligibleInstances.mockReturnValue([]);

      const res = await request(gateWayApp).get("/time.json");

      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        message: "Service Unavailable. Please try again later.",
        success: false,
      });
      expect(mockedPickInstance).not.toHaveBeenCalled();
      expect(mockApiCaller).not.toHaveBeenCalled();
    });

    test("returns 503 when pickInstance fails to return an instance", async () => {
      mockedGetEligibleInstances.mockReturnValue([instance]);
      mockedPickInstance.mockReturnValue(null);

      const res = await request(gateWayApp).get("/time.json");

      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        message: "Service Unavailable. Please try again later.",
        success: false,
      });
      expect(mockApiCaller).not.toHaveBeenCalled();
    });

    test("pickInstance is called with the service name and eligible instances", async () => {
      mockedGetEligibleInstances.mockReturnValue([instance]);

      await request(gateWayApp).get("/time.json");

      expect(mockedPickInstance).toHaveBeenCalledWith("Time", [instance]);
    });
  });

  describe("Circuit Breaker Tests", () => {
    beforeEach(() => {
      mockGetRoutes.mockReturnValue(baseRoute);

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockResolvedValue(undefined);
      mockApiCallerSuccess({});

      mockedGetCircuitBreaker.mockReturnValue({
        state: "OPEN",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 0,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 1000,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });
    });

    test("Circuit breaker should be called with the picked instance id", async () => {
      const res = await request(gateWayApp).get("/time.json");
      expect(mockedGetCircuitBreaker).toHaveBeenCalled();
      expect(mockedGetCircuitBreaker).toHaveBeenCalledWith(instance.id);
    });

    test("Circuit breaker should be created if not exists", async () => {
      jest.spyOn(Date, "now").mockImplementation(() => 1000);
      mockedGetCircuitBreaker.mockReturnValue(undefined);
      mockedCreateCircuitBreaker.mockReturnValue({
        state: "OPEN",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 0,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 1000,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });

      const res = await request(gateWayApp).get("/time.json");
      expect(mockedCreateCircuitBreaker).toHaveBeenCalled();
      expect(mockedCreateCircuitBreaker).toHaveBeenCalledWith(
        instance.id,
        1000,
      );
    });
  });

  describe("Open State", () => {
    beforeEach(() => {
      mockGetRoutes.mockReturnValue(baseRoute);

      mockApiCallerSuccess({});

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockResolvedValue(undefined);

      mockedGetCircuitBreaker.mockReturnValue({
        state: "OPEN",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 0,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 1000,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });
    });

    test("should allow requests when circuit is OPEN and within the open window", async () => {
      jest.spyOn(Date, "now").mockImplementation(() => 1000);
      const res = await request(gateWayApp).get("/time.json");

      expect(mockApiCaller).toHaveBeenCalled();
      expect(mockApiCaller).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        instance.url,
      );

      expect(mockedHandleOpenStateRequests).toHaveBeenCalled();
      expect(mockedHandleOpenStateRequests).toHaveBeenCalledWith(
        instance.id,
        1000,
        true,
      );

      expect(res.status).toEqual(expect.any(Number));
    });
  });

  describe("Closed State", () => {
    beforeEach(() => {
      mockGetRoutes.mockReturnValue(baseRoute);

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockResolvedValue(undefined);
    });

    test("blocks request when still inside the block window", async () => {
      jest.spyOn(Date, "now").mockImplementation(() => 5000);

      mockedGetCircuitBreaker.mockReturnValue({
        state: "CLOSED",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 0,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 0,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });

      const res = await request(gateWayApp).get("/time.json");

      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        message: "Service Unavailable. Please try again later.",
        success: false,
      });
      expect(mockApiCaller).not.toHaveBeenCalled();
      expect(mockedHandleCloseStateRequests).not.toHaveBeenCalled();
    });

    test("allows request through once the block window has expired", async () => {
      jest.spyOn(Date, "now").mockImplementation(() => 25000);

      mockedGetCircuitBreaker.mockReturnValue({
        state: "CLOSED",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 0,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 0,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });

      mockApiCallerSuccess({ message: "ok" }, 200);

      const res = await request(gateWayApp).get("/time.json");

      expect(mockedHandleCloseStateRequests).toHaveBeenCalledWith(
        instance.id,
      );
      expect(mockApiCaller).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        instance.url,
      );

      expect(mockedHandleHalfOpenStateRequests).toHaveBeenCalledWith(
        instance.id,
        true,
      );

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: "ok" });
    });
  });

  describe("Half Open State", () => {
    beforeEach(() => {
      mockGetRoutes.mockReturnValue(baseRoute);

      mockRateLimiterMiddleware.mockResolvedValue(undefined);
      mockAuthMiddleware.mockResolvedValue(undefined);
    });

    test("blocks request when HALFOpenCircuitRequestCount >= minimumHalfOpenRequestCount", async () => {
      mockedGetCircuitBreaker.mockReturnValue({
        state: "HALF_OPEN",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 5,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 0,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });

      const res = await request(gateWayApp).get("/time.json");

      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        message: "Service Unavailable. Please try again later.",
        success: false,
      });
      expect(mockApiCaller).not.toHaveBeenCalled();
    });

    test("allows request when below the trial request threshold", async () => {
      mockedGetCircuitBreaker.mockReturnValue({
        state: "HALF_OPEN",
        CloseCircuitStartTime: 0,
        HALFOpenCircuitRequestCount: 2,
        HALFOpenCircuitErrorCount: 0,
        OpenCircuitStartTime: 0,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
      });

      mockApiCallerSuccess({ message: "ok" }, 200);

      const res = await request(gateWayApp).get("/time.json");

      expect(mockApiCaller).toHaveBeenCalledWith(
        expect.any(Object),
        expect.any(Object),
        instance.url,
      );
      expect(mockedHandleHalfOpenStateRequests).toHaveBeenCalledWith(
        instance.id,
        true,
      );
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: "ok" });
    });
  });
});