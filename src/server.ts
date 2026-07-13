import { adminApp, gateWayApp } from "./app.js";
import { OPEN_PORT, SECURE_PORT } from "./config/env.js";
import { health } from "./serveces/health.service.js";
import { redisClient } from "./utils/redis.js";

health();

await redisClient.connect();
gateWayApp.listen(OPEN_PORT, async () => {
  console.log(`Gateway App is Running : http://localhost:${OPEN_PORT}`);
});
adminApp.listen(SECURE_PORT, async () => {
  console.log(`Admin App is Running : http://localhost:${SECURE_PORT}`);
});
