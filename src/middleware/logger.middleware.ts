import pino from "pino";
import pinoHttp from "pino-http";
import { randomUUID } from "crypto";
import { Request } from "express";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.password",
      "*.token",
      "*.secret",
    ],
    censor: "[REDACTED]",
  },
  transport:
    process.env.NODE_ENV !== "production"
      ? { target: "pino-pretty" }
      : undefined,
});

export const httpLogger = (pinoHttp as any)({
  logger,
  genReqId: (req: Request) => {
    const id = req.headers["x-request-id"];
    return Array.isArray(id) ? id[0] : id || randomUUID();
  },
  customProps: (req: Request) => ({ requestId: req.id }),
  serializers: {
    req: (req: any) => ({ method: req.method, url: req.url }),
    res: (res: any) => ({ statusCode: res.statusCode }),
  },
});
