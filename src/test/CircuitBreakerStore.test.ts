import { CircuitBreakerStore } from "../storage/CircuitBreakerStore.js";
import { jest } from "@jest/globals";
describe("Circuit Breaker Store", () => {
  let store: CircuitBreakerStore;

  const service = "test-service";

  let window = 20 * 1000;
  let minimumRequestCount = 5;
  let threshold = 50;

  beforeEach(() => {
    store = new CircuitBreakerStore();
  });

  afterEach(() => {
    store = null as any;
  });

  describe("open State", () => {
    test("should create a new circuit breaker for a service", () => {
      const circuitBreaker = store.createCircuitBreaker(service, 1000);

      expect(circuitBreaker).toEqual({
        state: "OPEN",
        OpenCircuitStartTime: 1000,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
        CloseCircuitStartTime: 0,
        HALFOpenCircuitErrorCount: 0,
        HALFOpenCircuitRequestCount: 0,
      });
    });

    test("does not overwrite an existing breaker on a second call", () => {
      const firstCall = store.createCircuitBreaker(service, 1000);
      const secondCall = store.createCircuitBreaker(service, 2000);

      store.handleOpenStateRequests(service, 3000, false);

      expect(firstCall?.OpenCircuitStartTime).toEqual(1000);
      expect(secondCall?.OpenCircuitStartTime).toEqual(1000);
      expect(secondCall?.OpenCircuitTotalRequestCount).toEqual(1);
      expect(secondCall?.OpenCircuitErrorCount).toEqual(1);
    });
    test("counts successes and failures", () => {
      store.createCircuitBreaker(service, 1000);

      store.handleOpenStateRequests(service, 2000, true);
      store.handleOpenStateRequests(service, 2000, true);
      store.handleOpenStateRequests(service, 2000, false);
      store.handleOpenStateRequests(service, 3000, true);

      expect(
        store.getCircuitBreaker(service)?.OpenCircuitTotalRequestCount,
      ).toEqual(4);
      expect(store.getCircuitBreaker(service)?.OpenCircuitErrorCount).toEqual(
        1,
      );
    });

    test("stay open for below request count even though all failed", () => {
      store.createCircuitBreaker(service, 1000);

      for (let i = 1; i <= minimumRequestCount; i++) {
        store.handleOpenStateRequests(service, 1000 + i, false);
      }

      let d = store.getCircuitBreaker(service);
      expect(d?.state).toEqual("OPEN");
      expect(d?.OpenCircuitTotalRequestCount).toEqual(minimumRequestCount);
      expect(d?.OpenCircuitErrorCount).toEqual(minimumRequestCount);
    });

    test("trips to CLOSED once past the minimum count, within the window, if error rate > 50%", () => {
      store.createCircuitBreaker(service, 1000);

      for (let i = 1; i <= minimumRequestCount + 1; i++) {
        store.handleOpenStateRequests(service, 1000 * i, false);
      }

      let d = store.getCircuitBreaker(service);

      expect(d?.state).toEqual("CLOSED");
      expect(d?.CloseCircuitStartTime).toBe(minimumRequestCount * 1000 + 1000);
      expect(d?.OpenCircuitTotalRequestCount).toEqual(0);
      expect(d?.OpenCircuitErrorCount).toEqual(0);
    });

    test("stays OPEN and resets the window if the window expired with error rate <= 50%", () => {
      store.createCircuitBreaker(service, 0);

      // 6 requests, only 2 failures (~33%) -> below threshold
      for (let i = 1; i <= 6; i++) {
        store.handleOpenStateRequests(service, i * 1000, i > 2);
      }

      // Now push requestTime past the 20s window so it takes the "window expired" branch
      store.handleOpenStateRequests(service, 25000, true);

      const cb = store.getCircuitBreaker(service)!;
      expect(cb.state).toBe("OPEN");
      expect(cb.OpenCircuitStartTime).toBe(25000);
      expect(cb.OpenCircuitTotalRequestCount).toBe(0);
      expect(cb.OpenCircuitErrorCount).toBe(0);
    });

    test("trips to CLOSED if the window expired with error rate > 50%", () => {
      store.createCircuitBreaker(service, 1000);

      for (let i = 1; i <= minimumRequestCount; i++) {
        store.handleOpenStateRequests(service, 1000 * i, false);
      }
      // Now push requestTime past the 20s window so it takes the "window expired" branch
      store.handleOpenStateRequests(service, 25000, true);
      const cb = store.getCircuitBreaker(service)!;
      expect(cb.state).toBe("CLOSED");
      expect(cb.CloseCircuitStartTime).toBe(25000);
      expect(cb.OpenCircuitTotalRequestCount).toBe(0);
      expect(cb.OpenCircuitErrorCount).toBe(0);
    });
  });

  describe("Close", () => {
    test("updates State to HALF_OPEN", () => {
      store.createCircuitBreaker(service, 1000);
      const d = store.getCircuitBreaker(service)!;
      d.state = "CLOSED";
      d.CloseCircuitStartTime = 1000;

      store.handleCloseStateRequests(service);

      const cb = store.getCircuitBreaker(service)!;
      expect(cb.state).toBe("HALF_OPEN");
      expect(cb.HALFOpenCircuitRequestCount).toBe(0);
      expect(cb.HALFOpenCircuitErrorCount).toBe(0);
    });
  });

  describe("Half Open", () => {
    beforeEach(() => {
      store.createCircuitBreaker(service, 0);
      const cb = store.getCircuitBreaker(service)!;
      cb.state = "HALF_OPEN";
    });
    it("stays HALF_OPEN below the minimum half-open request count (5)", () => {
      for (let i = 0; i < 4; i++) {
        store.handleHalfOpenStateRequests(service, false);
      }

      const cb = store.getCircuitBreaker(service)!;
      expect(cb.state).toBe("HALF_OPEN");
      expect(cb.HALFOpenCircuitRequestCount).toBe(4);
    });

    it("trips to CLOSED once at/above the minimum count if error rate > 50%", () => {
      jest.spyOn(Date, "now").mockReturnValue(123456);

      // 3 failures / 5 requests = 60%
      store.handleHalfOpenStateRequests(service, true);
      store.handleHalfOpenStateRequests(service, false);
      store.handleHalfOpenStateRequests(service, false);
      store.handleHalfOpenStateRequests(service, false);
      store.handleHalfOpenStateRequests(service, true);

      const cb = store.getCircuitBreaker(service)!;
      expect(cb.state).toBe("CLOSED");
      expect(cb.CloseCircuitStartTime).toBe(123456);
      expect(cb.HALFOpenCircuitRequestCount).toBe(0);
      expect(cb.HALFOpenCircuitErrorCount).toBe(0);
    });

    it("recovers to OPEN once at/above the minimum count if error rate <= 50%", () => {
      jest.spyOn(Date, "now").mockReturnValue(654321);

      // 2 failures / 5 requests = 40%
      store.handleHalfOpenStateRequests(service, true);
      store.handleHalfOpenStateRequests(service, true);
      store.handleHalfOpenStateRequests(service, false);
      store.handleHalfOpenStateRequests(service, true);
      store.handleHalfOpenStateRequests(service, false);

      const cb = store.getCircuitBreaker(service)!;
      expect(cb.state).toBe("OPEN");
      expect(cb.OpenCircuitStartTime).toBe(654321);
      expect(cb.HALFOpenCircuitRequestCount).toBe(0);
      expect(cb.HALFOpenCircuitErrorCount).toBe(0);
    });
  });
});
