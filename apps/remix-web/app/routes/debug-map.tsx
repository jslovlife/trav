import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { AmapMapClient } from "../components/AmapMap";
import { ensureEnvLoaded } from "../env.server";

export async function loader({ request }: LoaderFunctionArgs) {
  ensureEnvLoaded();
  const url = new URL(request.url);
  const jsKeyLen = (process.env.AMAP_JS_KEY || "").length;
  const secLen = (process.env.AMAP_SECURITY_JS_CODE || "").length;
  return json({ host: url.host, jsKeyLen, secLen });
}

export default function DebugMapRoute() {
  const data = useLoaderData<typeof loader>();
  const markers = [
    { id: "1", lng: 116.397428, lat: 39.90923, order: 1, label: "1" },
    { id: "2", lng: 116.406605, lat: 39.912135, order: 2, label: "2" },
    { id: "3", lng: 116.414917, lat: 39.916165, order: 3, label: "3" },
    { id: "4", lng: 116.423219, lat: 39.913789, order: 4, label: "4" }
  ];

  return (
    <div className="app">
      <div className="mapStage">
        <div
          id="nonReactProbe"
          style={{
            position: "absolute",
            top: 54,
            left: 12,
            right: 12,
            zIndex: 90,
            fontSize: 12,
            padding: "6px 10px",
            borderRadius: 10,
            border: "1px solid rgba(255,255,255,0.18)",
            background: "rgba(0,0,0,0.45)"
          }}
        >
          probe: booting...
        </div>
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => {
  const el = document.getElementById("nonReactProbe");
  if (!el) return;
  const tick = () => {
    const hyd = (window).__TRAV_HYDRATE__ || "unset";
    const amap = Boolean((window).AMap);
    const sec = Boolean((window)._AMapSecurityConfig);
    const fb = (window).__AMAP_FALLBACK_STATUS__ || "fallback:idle";
    el.textContent =
      "probe hydrate=" +
      hyd +
      " amap=" +
      (amap ? "yes" : "no") +
      " securityCfg=" +
      (sec ? "yes" : "no") +
      " " +
      fb;
  };
  tick();
  window.setInterval(tick, 1000);
})();`
          }}
        />
        <AmapMapClient markers={markers} debug />
        <div className="topBar">
          <div className="chip">
            <div className="brand">
              <div className="brandTitle">Debug Map</div>
              <div className="brandSub">
                host={data.host} · jsKeyLen={data.jsKeyLen} · secLen={data.secLen}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
