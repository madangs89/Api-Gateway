import { Request, Response } from "express";
import { ConfigBody } from "../types/route.js";
import { RouteStore } from "../storage/RouteStore.js";
import { store } from "../app.js";
export const CreateConfigs = async (
  req: Request<
    {},
    {},
    {
      configs: ConfigBody[];
    }
  >,
  res: Response,
) => {
  try {
    const configs = req.body.configs;
    if (!configs || configs.length === 0) {
      return res
        .status(400)
        .json({ message: "Invalid or empty configs provided", success: false });
    }

    for (const conf of configs) {
      if (!conf.instances) conf.instances = [];
      for (const inst of conf.instances) {
        if (!inst.url) {
          return res
            .status(400)
            .json({
              message: `Invalid instance url in service ${conf.service}`,
              success: false,
            });
        }
        inst.id = Buffer.from(inst.url).toString("base64url"); // base64url, see #4
      }
    }

    store.addRoutes(configs);
    return res.status(200).json({ message: "success", success: true });
  } catch (error) {
    console.log("error", error);
    return res
      .status(500)
      .json({ message: "Internal Server Error", success: false });
  }
};
