/** @type {import('@remix-run/dev').AppConfig} */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

const candidates = [path.join(process.cwd(), ".env"), path.join(process.cwd(), "..", "..", ".env")];
for (const p of candidates) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p, override: true });
    break;
  }
}

export default {
  appDirectory: "app",
  assetsBuildDirectory: "public/build",
  publicPath: "/build/",
  serverBuildPath: "build/server/index.cjs",
  serverModuleFormat: "cjs",
  ignoredRouteFiles: ["**/.*"],
  future: {
    v3_fetcherPersist: true,
    v3_relativeSplatPath: true,
    v3_throwAbortReason: true,
    v3_singleFetch: true,
    v3_lazyRouteDiscovery: true
  }
};
