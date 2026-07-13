import http from "http";
import https from "https";
import { Request, Response } from "express";

const TIMEOUT = 5000;

export const apiCaller = (
  req: Request,
  res: Response,
  serviceUrl: string,
): Promise<{ success: boolean }> => {
  return new Promise((resolve) => {
    // Shared guard for EVERY resolution path - request, backend connection,
    // response streaming - all funnel through this one function.
    let settled = false;
    const settle = (success: boolean) => {
      if (settled) return;
      settled = true;
      resolve({ success });
    };

    const url = new URL(`${serviceUrl}${req.path}`);
    const client = url.protocol === "https:" ? https : http;

    const proxyRequest = client.request(
      {
        hostname: url.hostname,
        path: url.pathname + url.search,
        port: url.port,
        method: req.method,
        headers: { ...req.headers, host: url.hostname },
        timeout: TIMEOUT,
      },
      (upstream) => {
        res.writeHead(Number(upstream.statusCode), upstream.headers);

        upstream.on("error", () => settle(false)); // Stage 3: backend broke mid-reply
        upstream.on("end", () => settle(true)); // Success: backend fully replied

        res.on("close", () => {
          // Stage 4: browser disconnected
          if (!res.writableEnded) settle(false);
        });
        res.on("error", () => settle(false));

        upstream.pipe(res);
      },
    );

    // Stage 1: browser disconnected before its request fully reached us.
    // 'aborted' is deprecated - 'close' + req.complete is the modern replacement.
    req.on("close", () => {
      if (!req.complete) {
        proxyRequest.destroy();
        settle(false);
      }
    });

    // Stage 2: couldn't reach/maintain a connection to the backend at all.
    proxyRequest.on("error", (e) => {
      console.log("Upstream connection error:", e.message);
      settle(false);
    });

    proxyRequest.on("timeout", () => {
      console.log("Upstream connection timed out.");
      settle(false);
    });

    req.pipe(proxyRequest);
  });
};
