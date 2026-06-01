import type { Request } from "express";

export type Role = "admin" | "student";

export type AuthUser = {
  id: string;
  role: Role;
  name: string;
  email: string;
};

export type AuthedRequest = Request & {
  user?: AuthUser;
};
