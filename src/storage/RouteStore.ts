import { ConfigBody } from "../types/route.js";

import fs from "fs";
import path from "path";

const folder = path.join(process.cwd(), "config");
const filePath = path.join(folder, "routes.json");

export class RouteStore {
  private routes: ConfigBody[] = [];
  //   private pathMap: Map<string, string> = new Map();

  constructor() {
    this.loadRoutes();
  }

  public loadRoutes(): void {
    console.log("Loading routes from the database...");
    const data = fs.readFileSync(filePath, "utf8");
    if (data) {
      this.routes = JSON.parse(data);
    }
  }

  public getAllRoutes(): ConfigBody[] {
    return this.routes;
  }
  public getRoutes(path: string): ConfigBody | null {
    // find ALL routes whose prefix matches this path
    const matches = this.routes.filter((route) =>
      path.startsWith(route.prefix),
    );

    if (matches.length === 0) {
      return null;
    }

    // pick the one with the LONGEST prefix — that's the most specific match
    let bestMatch = matches[0];
    for (const route of matches) {
      if (route.prefix.length > bestMatch.prefix.length) {
        bestMatch = route;
      }
    }

    return bestMatch;
  }

  public addRoute(route: ConfigBody): void {
    const { isAuthCheckNeeded, prefix, rateLimitCount, service } = route;

    const findIndex = this.routes.findIndex(
      (r) => r.prefix === prefix && r.service === service,
    );

    if (findIndex !== -1) {
      this.routes[findIndex] = route;
    } else {
      this.routes.push(route);
    }
  }

  public addRoutes(routes: ConfigBody[]): void {
    routes.forEach((route) => this.addRoute(route));
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(this.routes, null, 2)); // write full state, not the param
  }
}
