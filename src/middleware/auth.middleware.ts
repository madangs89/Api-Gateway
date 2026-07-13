import { Request, Response } from "express";
import { verifyToken } from "../utils/jwt.js";

export const authMiddleware = async (
  req: Request,
  res: Response,
  tokenName: string = "token",
  secretKey: string,
) => {
  try {
    const token =
      req.headers["authorization"]?.split(" ")[1] || req.cookies[tokenName];

    if (!token) {
      return res.status(401).json({ message: "Unauthorized", success: false });
    }

    const isTokenValid = await verifyToken(token, secretKey);
    if (!isTokenValid) {
      return res.status(401).json({ message: "Unauthorized", success: false });
    }
    
  } catch (error) {
    console.error("Auth Middleware Error:", error);
    return res
      .status(500)
      .json({ message: "Internal Server Error", success: false });
  }
};
