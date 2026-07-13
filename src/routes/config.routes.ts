import express from "express";
import { CreateConfigs } from "../controllres/config.controller.js";

const configRouter = express.Router();

configRouter.post("/create", CreateConfigs);

export default configRouter;
