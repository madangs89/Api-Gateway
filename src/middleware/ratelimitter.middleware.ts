import { NextFunction, Request, Response } from "express";
import { redisClient } from "../utils/redis.js";

export const rateLimiterMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction,
  window: number = 60 * 1000,
  limit: number = 10,
): Promise<void | Response<{ message: string; success: boolean }>> => {
  try {
    const ip =
      req.ip ||
      req.headersDistinct["x-forwarded-for"] ||
      req.socket.remoteAddress;

    let key = `rate-limit:${ip}`;

    let now = Date.now();

    let windowStart = now - window;

    const multi = redisClient.multi();

    multi.zRemRangeByScore(key, "-inf", windowStart);

    multi.zCard(key);

    multi.zAdd(key, {
      score: now,
      value: `${now}:${Math.random().toString(36).substring(2, 7)}`,
    });

    multi.expire(key, window / 1000);

    const results = await multi.exec();
    if (!results) {
      return;
    }
    const requestCount = results[1] as unknown as number;
    console.log("Request Count", requestCount, "Limit", limit);
    if (requestCount > limit) {
      return res
        .status(429)
        .json({ message: "Too Many Requests", success: false });
    }
  } catch (error) {
    console.error("Rate Limiter Error:", error);
    return;
  }
};
