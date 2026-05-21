import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { getEnv } from "./env";

export const LoginSchema = z.object({
  code: z.string().min(1),
  password: z.string().min(1),
  name: z.string().min(1).max(40)
});

export type LoginInput = z.infer<typeof LoginSchema>;

export type AuthUser = {
  memberId: string;
  name: string;
};

export function memberIdFromName(name: string): string {
  const env = getEnv();
  return crypto
    .createHash("sha256")
    .update(`${env.APP_SHARED_CODE}:${name}`)
    .digest("hex")
    .slice(0, 24);
}

export function verifySharedSecret(code: string, password: string): boolean {
  const env = getEnv();

  const a = Buffer.from(code);
  const b = Buffer.from(env.APP_SHARED_CODE);
  const c = Buffer.from(password);
  const d = Buffer.from(env.APP_SHARED_PASSWORD);

  if (a.length !== b.length || c.length !== d.length) return false;

  return crypto.timingSafeEqual(a, b) && crypto.timingSafeEqual(c, d);
}

export function signToken(user: AuthUser): string {
  const env = getEnv();
  return jwt.sign(user, env.JWT_SECRET, { expiresIn: "30d" });
}

export function verifyToken(token: string): AuthUser {
  const env = getEnv();
  const payload = jwt.verify(token, env.JWT_SECRET);
  return z
    .object({
      memberId: z.string().min(1),
      name: z.string().min(1)
    })
    .parse(payload);
}

