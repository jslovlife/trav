import fs from "node:fs/promises";
import path from "node:path";
import { pool } from "./db";

export async function runMigrations(): Promise<void> {
  const candidates = [
    path.join(process.cwd(), "migrations"),
    path.join(process.cwd(), "apps", "api", "migrations"),
    path.join(__dirname, "..", "migrations")
  ];

  let migrationsDir: string | null = null;
  for (const c of candidates) {
    try {
      const st = await fs.stat(c);
      if (st.isDirectory()) {
        migrationsDir = c;
        break;
      }
    } catch {}
  }

  if (!migrationsDir) return;

  const entries = await fs.readdir(migrationsDir, { withFileTypes: true });

  const files = entries
    .filter((e) => e.isFile() && e.name.endsWith(".sql"))
    .map((e) => e.name)
    .sort();

  for (const file of files) {
    const sql = await fs.readFile(path.join(migrationsDir, file), "utf-8");
    await pool.query(sql);
  }
}
