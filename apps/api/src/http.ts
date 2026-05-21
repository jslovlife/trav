import type { NextFunction, Request, Response } from "express";
import { verifyToken, type AuthUser } from "./auth";

export type AuthedRequest = Request & { user?: AuthUser };

export function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  const token = header.slice("Bearer ".length);

  try {
    req.user = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ error: "unauthorized" });
  }
}

