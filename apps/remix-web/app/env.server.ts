import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

let loaded = false;

export function ensureEnvLoaded(): void {
  if (loaded) return;

  const candidates = [path.join(process.cwd(), ".env"), path.join(process.cwd(), "..", "..", ".env")];
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    dotenv.config({ path: p, override: false });
    break;
  }

  loaded = true;
}

