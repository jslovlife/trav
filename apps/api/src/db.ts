import pg from "pg";
import { getEnv } from "./env";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: getEnv().DATABASE_URL
});

