import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthedRequest, AuthUser, Role } from "../types.js";

export function signToken(user: AuthUser) {
  return jwt.sign(user, process.env.JWT_SECRET ?? "dev-secret", { expiresIn: "8h" });
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) {
    console.warn("[auth] missing Authorization bearer token", {
      path: req.path,
      hasAuthorizationHeader: Boolean(header)
    });
    return res.status(401).json({ message: "Missing token" });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET ?? "dev-secret") as AuthUser;
    console.info("[auth] verified token", { userId: req.user.id, role: req.user.role, path: req.path });
    next();
  } catch (error) {
    console.warn("[auth] invalid token", { path: req.path, error });
    res.status(401).json({ message: "Invalid or expired token" });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      console.warn("[auth] forbidden role", {
        path: req.path,
        userId: req.user?.id,
        role: req.user?.role,
        requiredRoles: roles
      });
      return res.status(403).json({ message: "Forbidden" });
    }
    next();
  };
}
