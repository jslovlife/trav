import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Nav } from "../components/Nav";
import { AmapMapClient } from "../components/AmapMap";
import { requireUser } from "../session.server";

type LocationItem = {
  member_id: string;
  member_name: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  updated_at: string;
};

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  return json({ user });
}

function toRad(x: number) { return (x * Math.PI) / 180; }

function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(s));
}

function getWsUrl(token: string) {
  const base = window.__RUNTIME__?.wsBaseUrl || "";
  if (base) return `${base.replace(/\/$/, "")}/realtime?token=${encodeURIComponent(token)}`;
  const loc = window.location;
  if (loc.hostname === "localhost" || loc.hostname === "127.0.0.1") {
    return `ws://${loc.hostname}:8080/realtime?token=${encodeURIComponent(token)}`;
  }
  return `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}/realtime?token=${encodeURIComponent(token)}`;
}

const statusLabels: Record<string, string> = {
  online: "实时在线",
  connecting: "连接中…",
  error: "连接错误",
  idle: "未连接"
};

export default function LocationsRoute() {
  const data = useLoaderData<typeof loader>();
  const [items, setItems] = useState<LocationItem[]>([]);
  const [status, setStatus] = useState<"idle" | "connecting" | "online" | "error">("idle");
  const [sharing, setSharing] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastSentRef = useRef<{ at: number; lat: number; lng: number } | null>(null);

  useEffect(() => {
    setStatus("connecting");
    const ws = new WebSocket(getWsUrl(data.user.token));
    wsRef.current = ws;
    ws.onopen = () => setStatus("online");
    ws.onerror = () => setStatus("error");
    ws.onclose = () => setStatus("idle");
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string);
        if (msg.type === "location:all") setItems(msg.items as LocationItem[]);
        if (msg.type === "location:update") {
          const next = msg.item as LocationItem;
          setItems((prev) => {
            const m = new Map(prev.map((p) => [p.member_id, p]));
            m.set(next.member_id, next);
            return Array.from(m.values()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
          });
        }
      } catch {}
    };
    return () => { wsRef.current?.close(); wsRef.current = null; };
  }, [data.user.token]);

  useEffect(() => {
    if (!sharing) return;
    if (!navigator.geolocation) return;
    const thresholdM = 80;
    const maxIntervalMs = 5 * 60 * 1000;
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const now = Date.now();
        const last = lastSentRef.current;
        const shouldSend = !last || distanceM({ lat: last.lat, lng: last.lng }, { lat, lng }) >= thresholdM || now - last.at >= maxIntervalMs;
        if (!shouldSend) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ type: "location:update", lat, lng, accuracy_m: pos.coords.accuracy }));
        lastSentRef.current = { at: now, lat, lng };
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 10_000 }
    );
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [sharing]);

  const markers = useMemo(
    () => items.map((i) => ({
      id: i.member_id, lng: i.lng, lat: i.lat,
      label: `${i.member_name} · ${new Date(i.updated_at).toLocaleTimeString()}`
    })),
    [items]
  );

  return (
    <div className="app">
      <div className="mapStage">
        <AmapMapClient markers={markers} />

        {/* Top bar */}
        <div className="topBar">
          <div className="chip">
            <div className="chipIcon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="10" r="3" />
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
              </svg>
            </div>
            <div className="brand">
              <div className="brandTitle">实时位置</div>
              <div className="brandSub">
                <span className={`statusDot status${status.charAt(0).toUpperCase() + status.slice(1)}`}
                  style={{ display: "inline-block", marginRight: 5 }} />
                {statusLabels[status]}
              </div>
            </div>
          </div>

          <button
            className={sharing ? "btn btnSm" : "btn btnSm btnOk"}
            onClick={() => setSharing((v) => !v)}
            disabled={status !== "online"}
          >
            {sharing ? "暂停共享" : "共享位置"}
          </button>
        </div>

        {/* Bottom sheet */}
        <div className="sheet sheetPeek">
          <div className="handle">
            <span className="handleBar" />
          </div>

          <div className="sheetHeader">
            <div>
              <div className="sheetTitle">彼此位置</div>
              <div className="sheetSub">{items.length > 0 ? `${items.length} 个成员在线` : "暂无位置数据"}</div>
            </div>
          </div>

          {items.length === 0 ? (
            <div style={{ textAlign: "center", padding: "24px 0 12px", color: "var(--muted)", fontSize: 13 }}>
              点击「共享位置」后地图上会实时显示
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {items.map((i) => (
                <div key={i.member_id} className="panelCard" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 14px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{
                      width: 38, height: 38, borderRadius: "50%",
                      background: "var(--brand-dim)", border: "1px solid var(--brand-glow)",
                      display: "grid", placeItems: "center",
                      fontWeight: 800, fontSize: 15, color: "var(--brand)", flexShrink: 0
                    }}>
                      {i.member_name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{i.member_name}</div>
                      <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 2 }}>
                        更新于 {new Date(i.updated_at).toLocaleTimeString()}
                        {i.accuracy_m ? ` · ±${Math.round(i.accuracy_m)}m` : ""}
                      </div>
                    </div>
                  </div>
                  <a
                    className="btn btnSm btnPrimary"
                    href={`https://uri.amap.com/marker?position=${i.lng},${i.lat}&name=${encodeURIComponent(i.member_name)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    导航
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Nav />
    </div>
  );
}
