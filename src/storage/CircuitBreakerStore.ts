import { CircuitBreaker } from "../types/route.js";
import { RouteStore } from "./RouteStore.js";

export class CircuitBreakerStore {
  private circuitBreakers: Map<string, CircuitBreaker>;
  public readonly openCircuitWindowDuration: number = 20 * 1000; // 20 seconds
  public readonly closeCircuitWindowDuration: number = 20 * 1000; // 20 seconds
  public readonly minimumRequestCount: number = 5; // 5 requests
  public readonly minimumHalfOpenRequestCount: number = 5; // 5 requests
  private readonly errorThresholdPercentage: number = 50; // 50%
  constructor() {
    this.circuitBreakers = new Map<string, CircuitBreaker>();
    this.load();
  }
  public load() {
    // const allRoutes = new RouteStore();
    // allRoutes.getAllRoutes().forEach((route) => {
    //   const { service } = route;
    //   if (!this.circuitBreakers.has(service)) {
    //     this.circuitBreakers.set(service, {
    //       state: "OPEN",
    //       OpenCircuitStartTime: 0,
    //       OpenCircuitTotalRequestCount: 0,
    //       OpenCircuitErrorCount: 0,
    //       CloseCircuitStartTime: 0,
    //       HALFOpenCircuitErrorCount: 0,
    //       HALFOpenCircuitRequestCount: 0,
    //     });
    //   }
    // });
  }

  public getCircuitBreaker(service: string): CircuitBreaker | undefined {
    return this.circuitBreakers.get(service);
  }

  public createCircuitBreaker(
    service: string,
    requestTime: number,
  ): CircuitBreaker | undefined {
    console.log("createCircuitBreaker called");

    if (!this.circuitBreakers.has(service)) {
      this.circuitBreakers.set(service, {
        state: "OPEN",
        OpenCircuitStartTime: requestTime,
        OpenCircuitTotalRequestCount: 0,
        OpenCircuitErrorCount: 0,
        CloseCircuitStartTime: 0,
        HALFOpenCircuitErrorCount: 0,
        HALFOpenCircuitRequestCount: 0,
      });
    }

    let data = this.circuitBreakers.get(service);

    if (data?.OpenCircuitStartTime === 0) {
      data.OpenCircuitStartTime = requestTime;
    }
    return data;
  }

  public handleOpenStateRequests(
    service: string,
    requestTime: number,
    isSuccess: boolean,
  ): void {
    let circuitBreaker = this.circuitBreakers.get(service);
    if (!circuitBreaker) {
      circuitBreaker = this.createCircuitBreaker(service, requestTime);
    }

    if (circuitBreaker) {
      circuitBreaker.OpenCircuitTotalRequestCount += 1;
      if (!isSuccess) {
        circuitBreaker.OpenCircuitErrorCount += 1;
      }

      //   1. Need to check if OPEN state window open or not
      //  if open then need to check if the request count is greater than the minimum request count
      //  if greater than the minimum request count then need to check if the error percentage is greater than the threshold
      //  if greater than the threshold then need to change the state to CLOSED and start the block window and reset the counters
      //  if not greater than the threshold then need to keep the state as OPEN and continue to allow the requests
      // 2. If the OPEN state window is closed then need to check error threshold
      // if greater we need to update the state to CLOSED and start the block window and reset the counters
      // if not greater than the threshold then need to keep the state as OPEN and need to reset the counters and start the OPEN state window again

      //  this condition for open state window there or not

      console.log(
        requestTime <
          circuitBreaker.OpenCircuitStartTime + this.openCircuitWindowDuration,
      );
      if (
        requestTime <
        circuitBreaker.OpenCircuitStartTime + this.openCircuitWindowDuration
      ) {
        if (
          circuitBreaker.OpenCircuitTotalRequestCount <=
          this.minimumRequestCount
        ) {
          return;
        }

        let errorPercentage = circuitBreaker.OpenCircuitTotalRequestCount
          ? (circuitBreaker.OpenCircuitErrorCount /
              circuitBreaker.OpenCircuitTotalRequestCount) *
            100
          : 0;

        if (errorPercentage > this.errorThresholdPercentage) {
          circuitBreaker.state = "CLOSED";
          circuitBreaker.CloseCircuitStartTime = requestTime;
          circuitBreaker.OpenCircuitErrorCount = 0;
          circuitBreaker.OpenCircuitTotalRequestCount = 0;
          return;
        }
      } else {
        let errorPercentage = circuitBreaker.OpenCircuitTotalRequestCount
          ? (circuitBreaker.OpenCircuitErrorCount /
              circuitBreaker.OpenCircuitTotalRequestCount) *
            100
          : 0;

        console.log("Error Percentage", errorPercentage);
        console.log(
          "Error Threshold Percentage",
          errorPercentage > this.errorThresholdPercentage,
        );
        if (errorPercentage > this.errorThresholdPercentage) {
          circuitBreaker.state = "CLOSED";
          circuitBreaker.CloseCircuitStartTime = requestTime;
          circuitBreaker.OpenCircuitErrorCount = 0;
          circuitBreaker.OpenCircuitTotalRequestCount = 0;
          return;
        }

        circuitBreaker.OpenCircuitStartTime = requestTime;
        circuitBreaker.OpenCircuitErrorCount = 0;
        circuitBreaker.OpenCircuitTotalRequestCount = 0;
      }
    }
  }

  public handleCloseStateRequests(service: string): void {
    let circuitBreaker = this.circuitBreakers.get(service);
    if (circuitBreaker && circuitBreaker.state === "CLOSED") {
      circuitBreaker.state = "HALF_OPEN";
      circuitBreaker.HALFOpenCircuitRequestCount = 0;
      circuitBreaker.HALFOpenCircuitErrorCount = 0;
    }
  }

  public handleHalfOpenStateRequests(
    service: string,
    isSuccess: boolean,
  ): void {
    let circuitBreaker = this.circuitBreakers.get(service);
    if (circuitBreaker) {
      circuitBreaker.HALFOpenCircuitRequestCount += 1;
      if (!isSuccess) {
        circuitBreaker.HALFOpenCircuitErrorCount += 1;
      }

      if (
        circuitBreaker.HALFOpenCircuitRequestCount <
        this.minimumHalfOpenRequestCount
      ) {
        return;
      }

      let errorPercentage = circuitBreaker.HALFOpenCircuitRequestCount
        ? (circuitBreaker.HALFOpenCircuitErrorCount /
            circuitBreaker.HALFOpenCircuitRequestCount) *
          100
        : 0;

      if (errorPercentage > this.errorThresholdPercentage) {
        circuitBreaker.state = "CLOSED";
        circuitBreaker.CloseCircuitStartTime = Date.now();
        circuitBreaker.HALFOpenCircuitErrorCount = 0;
        circuitBreaker.HALFOpenCircuitRequestCount = 0;
        return;
      } else {
        circuitBreaker.state = "OPEN";
        circuitBreaker.OpenCircuitStartTime = Date.now();
        circuitBreaker.HALFOpenCircuitErrorCount = 0;
        circuitBreaker.HALFOpenCircuitRequestCount = 0;
        return;
      }
    }
  }
}
