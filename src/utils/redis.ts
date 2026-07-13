import { createClient } from "redis";

export let redisClient: ReturnType<typeof createClient> = createClient({
  url: "redis://localhost:6379",
});

redisClient.on("connect", () => {
  console.log("Redis Client Connected");
});

redisClient.on("error", (err) => {
  console.log("Redis Client Error", err);
});
