import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

const EnvSchema = z.object({
  PORT: z.string().optional().default("8080"),
  DATABASE_URL: z.string().min(1),
  APP_SHARED_CODE: z.string().min(1),
  APP_SHARED_PASSWORD: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  AMAP_WEB_SERVICE_KEY: z.string().optional().default(""),
  S3_REGION: z.string().optional().default(""),
  S3_BUCKET: z.string().optional().default(""),
  S3_ACCESS_KEY_ID: z.string().optional().default(""),
  S3_SECRET_ACCESS_KEY: z.string().optional().default("")
});

export type Env = z.infer<typeof EnvSchema>;

let loaded = false;

function tryLoadDotEnv(): void {
  if (loaded) return;
  loaded = true;

  const candidates = [
    path.join(process.cwd(), ".env"),
    path.join(process.cwd(), "..", "..", ".env")
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      dotenv.config({ path: p });
      return;
    }
  }
}

export function getEnv(): Env {
  tryLoadDotEnv();
  return EnvSchema.parse(process.env);
}
