import { RemixBrowser } from "@remix-run/react";
import { hydrateRoot } from "react-dom/client";

try {
  (window as any).__TRAV_HYDRATE__ = "starting";
  hydrateRoot(document, <RemixBrowser />);
  (window as any).__TRAV_HYDRATE__ = "mounted";
} catch (err) {
  (window as any).__TRAV_HYDRATE__ = `error:${(err as Error)?.message ?? "unknown"}`;
  console.error("hydrateRoot failed", err);
}

