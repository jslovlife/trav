import { useEffect, useMemo, useRef, useState } from "react";

type Marker = { id: string; lng: number; lat: number; label?: string; order?: number; kind?: "start" | "end" | "normal" };

declare global {
  interface Window {
    AMap?: any;
  }
}

function loadAmap(key: string): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("no_window"));
  if (window.AMap) return Promise.resolve(window.AMap);

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
    script.async = true;
    script.referrerPolicy = "origin";
    script.onload = () => {
      if (window.AMap) resolve(window.AMap);
      else reject(new Error("amap_loaded_but_missing"));
    };
    script.onerror = () => reject(new Error("amap_load_failed"));
    document.head.appendChild(script);
  });
}

export function AmapMapClient({
  markers,
  center,
  zoom,
  debug,
  showPolyline = true,
  panTo
}: {
  markers: Marker[];
  center?: { lng: number; lat: number };
  zoom?: number;
  debug?: boolean;
  showPolyline?: boolean;
  panTo?: { lng: number; lat: number } | undefined;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRefs = useRef<any[]>([]);
  const lineRef = useRef<any>(null);
  const [hint, setHint] = useState<string>("");
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [debugInfo, setDebugInfo] = useState<string>("");

  const usableMarkers = useMemo(
    () => markers.filter((m) => Number.isFinite(m.lng) && Number.isFinite(m.lat)),
    [markers]
  );
  const serializedMarkers = JSON.stringify(usableMarkers);

  useEffect(() => {
    (window as any).__AMAP_REACT_EFFECT_RAN__ = true;
    const key = window.__RUNTIME__?.amapJsKey || "";
    const securityJsCode = window.__RUNTIME__?.amapSecurityJsCode || "";
    if (debug) {
      setDebugInfo(
        `effect:start keyLen=${key.length} secLen=${securityJsCode.length} ref=${ref.current ? "yes" : "no"} host=${window.location.host}`
      );
    }
    if (!ref.current) {
      setStatus("error");
      setHint("地图容器未挂载：请刷新页面后重试");
      return;
    }
    if (!key) {
      setStatus("error");
      setHint("AMAP_JS_KEY 未配置：请在 .env 里填入高德 Web(JS API) Key，然后重启 web");
      if (debug) setDebugInfo("effect:missing_key");
      return;
    }

    let alive = true;
    let cleanupResize: (() => void) | null = null;
    setStatus("loading");
    setHint(`地图加载中…（当前域名：${window.location.host}）`);
    if (securityJsCode) {
      (window as any)._AMapSecurityConfig = { securityJsCode };
    }
    if (debug) setDebugInfo("effect:loading_sdk");

    loadAmap(key)
      .then((AMap) => {
        if (!alive || !ref.current) return;
        if (mapRef.current) return;
        if (debug) setDebugInfo("sdk:loaded creating_map");

        try {
          const rect = ref.current.getBoundingClientRect();
          if (rect.width < 10 || rect.height < 10) {
            setStatus("error");
            setHint(`地图容器尺寸异常：${Math.round(rect.width)}×${Math.round(rect.height)}（请刷新页面或重启 dev server）`);
            return;
          }

          const map = new AMap.Map(ref.current, {
            zoom: zoom ?? 12,
            viewMode: "2D",
            resizeEnable: true,
            center: center ? [center.lng, center.lat] : undefined
          });
          mapRef.current = map;
          if (debug) setDebugInfo("map:created waiting_complete");

          window.setTimeout(() => {
            try {
              map.resize?.();
            } catch {}
          }, 300);

          const onResize = () => {
            try {
              map.resize?.();
            } catch {}
          };
          window.addEventListener("resize", onResize);
          cleanupResize = () => {
            window.removeEventListener("resize", onResize);
          };

          let completed = false;
          const onComplete = () => {
            completed = true;
            setStatus("ready");
            setHint("");
            if (debug) setDebugInfo("map:complete");
          };

          try {
            map.on?.("complete", onComplete);
          } catch {}

          window.setTimeout(() => {
            if (!alive || completed) return;
            setStatus("error");
            setHint(
              `地图未完成加载：请在高德控制台把 ${window.location.host} 加入 Web端 Key 的域名白名单，并确认安全密钥正确；打开浏览器控制台查看 403/INVALID_USER_KEY/Referer 相关报错`
            );
            if (debug) setDebugInfo("map:timeout_no_complete");
          }, 6000);

          window.setTimeout(() => {
            if (!alive) return;
            if (!ref.current) return;
            const hasDom = Boolean(ref.current.querySelector(".amap-maps, canvas, .amap-logo, .amap-copyright"));
            if (!hasDom) {
              setStatus("error");
              setHint(
                `地图已初始化但未渲染任何 DOM：请检查浏览器是否拦截了 webapi.amap.com（广告拦截/公司网络），以及控制台是否有报错`
              );
              if (debug) setDebugInfo("map:no_dom_after_init");
            }
          }, 1200);
        } catch (err) {
          setStatus("error");
          setHint("地图初始化失败：通常是 Key/安全密钥/域名白名单未配置正确");
          if (debug) setDebugInfo(`map:init_exception ${(err as Error)?.message ?? "unknown"}`);
        }
      })
      .catch((err) => {
        setStatus("error");
        setHint("地图加载失败：请检查 Key 是否有效，以及高德控制台是否已把 localhost/你的域名加入白名单");
        if (debug) setDebugInfo(`sdk:load_failed ${(err as Error)?.message ?? "unknown"}`);
      });

    const watchdog = window.setTimeout(() => {
      if (!alive) return;
      if (!mapRef.current) {
        setStatus("error");
        setHint("地图一直加载中：请检查浏览器控制台是否有 AMap 403/INVALID_USER_KEY/Referer 相关报错");
        if (debug) setDebugInfo("watchdog:no_map_instance");
      }
    }, 9000);

    const debugTimer = window.setTimeout(() => {
      if (!alive) return;
      if (!debug) return;
      try {
        const entries = performance.getEntriesByType("resource") as Array<{ name: string }>;
        const amapJs = entries.filter((e) => e.name.includes("webapi.amap.com/maps")).length;
        const tiles = entries.filter((e) => e.name.includes("autonavi.com") || e.name.includes("amap.com")).length;
        const mapEl = ref.current;
        const rect = mapEl ? mapEl.getBoundingClientRect() : null;
        const size = rect ? `${Math.round(rect.width)}×${Math.round(rect.height)}` : "unknown";
        const hasDom = mapEl
          ? Boolean(mapEl.querySelector(".amap-maps, canvas, .amap-logo, .amap-copyright, .amap-layers"))
          : false;
        setDebugInfo(`resource: amapJs=${amapJs}, amapRelated=${tiles} · size=${size} · dom=${hasDom ? "yes" : "no"}`);
      } catch {
        setDebugInfo("resource: unavailable");
      }
    }, 2500);

    return () => {
      alive = false;
      window.clearTimeout(watchdog);
      window.clearTimeout(debugTimer);
      cleanupResize?.();
    };
  }, [center?.lat, center?.lng, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const AMap = window.AMap;
    if (!map || !AMap) return;

    for (const m of markerRefs.current) {
      try {
        map.remove(m);
      } catch {}
    }
    markerRefs.current = [];
    if (lineRef.current) {
      try {
        map.remove(lineRef.current);
      } catch {}
      lineRef.current = null;
    }

    const newMarkers = usableMarkers.map((m) => {
      const content = Number.isFinite(m.order)
        ? `<div class="amapMarkerPin ${m.kind === "start" ? "amapMarkerPinStart" : m.kind === "end" ? "amapMarkerPinEnd" : ""}"><div class="amapMarkerPinInner">${m.order}</div><div class="amapMarkerPinTail"></div></div>`
        : undefined;

      const marker = new AMap.Marker({
        position: [m.lng, m.lat],
        title: m.label ?? "",
        anchor: content ? "bottom-center" : "center",
        content
      });
      markerRefs.current.push(marker);
      map.add(marker);
      return marker;
    });

    if (newMarkers.length > 0) {
      if (showPolyline && usableMarkers.length >= 2) {
        const polyline = new AMap.Polyline({
          path: usableMarkers.map((m) => [m.lng, m.lat]),
          isOutline: true,
          outlineColor: "rgba(0,0,0,0.28)",
          borderWeight: 2,
          strokeColor: "rgba(56,189,248,0.95)",
          strokeWeight: 6,
          strokeOpacity: 0.9,
          lineJoin: "round",
          lineCap: "round",
          zIndex: 8
        });
        lineRef.current = polyline;
        map.add(polyline);
        map.setFitView([polyline, ...newMarkers], false, [44, 44, 220, 44], 15);
      } else {
        map.setFitView(newMarkers, false, [44, 44, 220, 44], 15);
      }
    }
  }, [usableMarkers, showPolyline]);

  // Pan map to a specific location when user clicks an event card
  useEffect(() => {
    if (!panTo) return;
    const map = mapRef.current;
    if (!map) return;
    try {
      map.setZoomAndCenter(16, [panTo.lng, panTo.lat]);
    } catch {}
  }, [panTo?.lng, panTo?.lat]);

  return (
    <div className="mapCanvasWrap">
      <div className="mapCanvas" ref={ref} />
      <script
        dangerouslySetInnerHTML={{
          __html: `(() => {
  if ((window).__AMAP_FALLBACK_BOOTSTRAPPED__) return;
  (window).__AMAP_FALLBACK_BOOTSTRAPPED__ = true;
  const fallbackMarkers = ${serializedMarkers};
  const loadSdk = (key) => {
    if ((window).AMap) return Promise.resolve((window).AMap);
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://webapi.amap.com/maps?v=2.0&key=" + encodeURIComponent(key);
      s.async = true;
      s.referrerPolicy = "origin";
      s.onload = () => (window).AMap ? resolve((window).AMap) : reject(new Error("amap_missing_after_load"));
      s.onerror = () => reject(new Error("amap_sdk_load_failed"));
      document.head.appendChild(s);
    });
  };
  const boot = () => {
    if ((window).__AMAP_REACT_EFFECT_RAN__) return;
    const host = window.location.host;
    const key = (window).__RUNTIME__?.amapJsKey || "";
    const sec = (window).__RUNTIME__?.amapSecurityJsCode || "";
    if (!key) {
      (window).__AMAP_FALLBACK_STATUS__ = "fallback:missing_key";
      return;
    }
    if (sec) (window)._AMapSecurityConfig = { securityJsCode: sec };
    const el = document.querySelector(".mapCanvas");
    if (!el) {
      (window).__AMAP_FALLBACK_STATUS__ = "fallback:no_container";
      return;
    }
    if ((window).__AMAP_FALLBACK_MAP__) {
      (window).__AMAP_FALLBACK_STATUS__ = "fallback:already_inited";
      return;
    }
    (window).__AMAP_FALLBACK_STATUS__ = "fallback:loading_sdk";
    loadSdk(key)
      .then((AMap) => {
        if ((window).__AMAP_REACT_EFFECT_RAN__) {
          (window).__AMAP_FALLBACK_STATUS__ = "fallback:react_took_over";
          return;
        }
        const map = new AMap.Map(el, { zoom: 12, viewMode: "2D", resizeEnable: true });
        (window).__AMAP_FALLBACK_MAP__ = map;
        const ms = Array.isArray(fallbackMarkers) ? fallbackMarkers : [];
        const markerObjs = ms.map((m) => new AMap.Marker({ position: [m.lng, m.lat], title: m.label || "" }));
        if (markerObjs.length) {
          map.add(markerObjs);
          map.setFitView(markerObjs, false, [44, 44, 220, 44], 15);
        }
        (window).__AMAP_FALLBACK_STATUS__ = "fallback:map_ready@" + host;
      })
      .catch((err) => {
        (window).__AMAP_FALLBACK_STATUS__ = "fallback:error:" + (err?.message || "unknown");
      });
  };
  window.setTimeout(() => {
    if ((window).__AMAP_REACT_EFFECT_RAN__) return;
    boot();
    const timer = window.setInterval(() => {
      if ((window).__AMAP_REACT_EFFECT_RAN__ || (window).__AMAP_FALLBACK_MAP__) {
        window.clearInterval(timer);
        return;
      }
      boot();
    }, 1500);
  }, 1500);
})();`
        }}
      />
      {hint ? (
        <div className="mapHint">
          <div style={{ fontWeight: 900, marginBottom: 6 }}>
            {status === "loading" ? "地图加载中" : "地图未加载"}
          </div>
          <div>{hint}</div>
        </div>
      ) : null}
      {debug ? <div className="mapHint" style={{ top: 12, zIndex: 60 }}>{debugInfo || "debug: collecting..."}</div> : null}
    </div>
  );
}
