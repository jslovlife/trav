import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import dotenv from "dotenv";
import express from "express";
import type { ServerBuild } from "@remix-run/node";
import { createRequestHandler } from "@remix-run/express";

const candidates = [path.join(process.cwd(), ".env"), path.join(process.cwd(), "..", "..", ".env")];
for (const p of candidates) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p, override: true });
    break;
  }
}

const app = express();
app.disable("x-powered-by");

app.use((req, res, next) => {
  const host = req.headers.host ?? "";
  if (host.startsWith("localhost:")) {
    const target = `http://127.0.0.1:${host.split(":")[1] ?? "3000"}${req.originalUrl}`;
    res.redirect(302, target);
    return;
  }
  next();
});

app.use("/build", express.static("public/build", { immutable: true, maxAge: "1y" }));
app.use(express.static("public", { maxAge: "1h" }));

if (process.env.NODE_ENV !== "production") {
  const vitePort = Number(process.env.REMIX_DEV_SERVER_PORT ?? "3001");
  app.get(/^\/(@vite|@id|@fs)\/.*/, (req, res) => {
    res.redirect(302, `http://localhost:${vitePort}${req.originalUrl}`);
  });
  app.get("/@react-refresh", (req, res) => {
    res.redirect(302, `http://localhost:${vitePort}${req.originalUrl}`);
  });
}

const require = createRequire(import.meta.url);
const buildPath = path.join(process.cwd(), "build", "server", "index.cjs");

app.all("*", async (req, res, next) => {
  let build: ServerBuild;
  try {
    delete require.cache[buildPath];
    build = require(buildPath) as ServerBuild;
  } catch {
    res.status(503).send("Remix is compiling...");
    return;
  }

  return createRequestHandler({ build, mode: process.env.NODE_ENV })(req, res, next);
});

const port = Number(process.env.PORT ?? "3000");
app.listen(port, "0.0.0.0");
