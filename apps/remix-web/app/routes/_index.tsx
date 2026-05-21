import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, Link, useFetcher, useLoaderData } from "@remix-run/react";
import { useMemo, useState } from "react";
import { apiFetch } from "../api.server";
import { Nav } from "../components/Nav";
import { AmapMapClient } from "../components/AmapMap";
import { requireUser } from "../session.server";

type Trip = { id: string; name: string; timezone: string };
type Day = { id: string; date: string; weekday: string | null; city: string | null };
type EventItem = {
  id: string;
  trip_id: string;
  day_id: string;
  sort_key: number;
  start_time: string | null;
  end_time: string | null;
  place_text: string | null;
  title: string;
  transport_mode: string | null;
  note: string | null;
  phone?: string | null;
  lat: number | null;
  lng: number | null;
  day_date?: string;
  day_weekday?: string | null;
};
type Leg = { from_event_id: string; to_event_id: string; mode: string; distance_m: number | null; duration_s: number | null };

/* ── SVG icon helpers ── */
const IcoClock = () => (
  <svg className="evtMetaIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
  </svg>
);
const IcoPin = () => (
  <svg className="evtMetaIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="10" r="3" /><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
  </svg>
);
const IcoPhone = () => (
  <svg className="evtMetaIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.67A2 2 0 012 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 7.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
  </svg>
);
const IcoNote = () => (
  <svg className="evtMetaIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" />
  </svg>
);
const IcoCar = () => (
  <svg className="evtMetaIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1" y="3" width="15" height="13" rx="2" /><path d="M16 8h4l3 5v3h-7z" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" />
  </svg>
);
const IcoArrow = () => (
  <svg style={{ width: 10, height: 10, flexShrink: 0, opacity: 0.5 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
  </svg>
);

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const url = new URL(request.url);
  const view = url.searchParams.get("view") === "all" ? "all" : "day";

  const trips = await apiFetch<{ items: Trip[] }>("/trips", { token: user.token });
  const tripId = url.searchParams.get("tripId") || "";
  const trip = trips.items.find((t) => t.id === tripId) ?? trips.items[0];
  if (!trip)
    return json({
      user, view, trips: [] as Trip[], trip: null as Trip | null,
      days: [] as Day[], selectedTripId: "", selectedDayId: "",
      events: [] as EventItem[], legs: [] as Leg[]
    });

  const days = await apiFetch<{ items: Day[] }>(`/trips/${trip.id}/days`, { token: user.token });
  const dayIdSet = new Set(days.items.map((d) => d.id));
  const dayIdParam = url.searchParams.get("dayId") || "";
  const selectedDayId = (dayIdParam && dayIdSet.has(dayIdParam) ? dayIdParam : days.items[0]?.id) || "";
  if (!selectedDayId)
    return json({
      user, view, trips: trips.items, trip, days: [] as Day[],
      selectedTripId: trip.id, selectedDayId: "", events: [], legs: []
    });

  const dayById = new Map(days.items.map((d) => [d.id, d]));
  if (view === "all") {
    const allEvents: EventItem[] = [];
    const allLegs: Leg[] = [];
    for (const d of days.items) {
      const data = await apiFetch<{ events: EventItem[]; legs: Leg[] }>(`/days/${d.id}/events`, { token: user.token });
      for (const e of data.events) allEvents.push({ ...e, day_date: d.date, day_weekday: d.weekday });
      allLegs.push(...data.legs);
    }
    allEvents.sort((a, b) => {
      const ad = dayById.get(a.day_id)?.date || "";
      const bd = dayById.get(b.day_id)?.date || "";
      if (ad !== bd) return ad.localeCompare(bd);
      return a.sort_key - b.sort_key;
    });
    return json({ user, view, trips: trips.items, trip, days: days.items, selectedTripId: trip.id, selectedDayId, events: allEvents, legs: allLegs });
  }

  const data = await apiFetch<{ events: EventItem[]; legs: Leg[] }>(`/days/${selectedDayId}/events`, { token: user.token });
  const events = data.events.map((e) => ({ ...e, day_date: dayById.get(e.day_id)?.date, day_weekday: dayById.get(e.day_id)?.weekday }));
  return json({ user, view, trips: trips.items, trip, days: days.items, selectedTripId: trip.id, selectedDayId, events, legs: data.legs });
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireUser(request);
  const form = await request.formData();
  const intent = String(form.get("intent") || "");
  const backView = String(form.get("view") || "day");
  const backTripId = String(form.get("tripId") || "");
  const backDayId = String(form.get("dayId") || "");
  const backTo = `/?view=${encodeURIComponent(backView)}${backTripId ? `&tripId=${encodeURIComponent(backTripId)}` : ""}${backDayId ? `&dayId=${encodeURIComponent(backDayId)}` : ""}`;

  if (intent === "setPlace") {
    const eventId = String(form.get("eventId") || "");
    const name = String(form.get("name") || "");
    const lat = Number(form.get("lat"));
    const lng = Number(form.get("lng"));
    if (!eventId || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) return json({ ok: false }, { status: 400 });
    await apiFetch(`/events/${eventId}`, {
      method: "PATCH", token: user.token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ place_text: name, lat, lng })
    });
    return redirect(backTo);
  }

  if (intent === "createEvent") {
    const dayId = String(form.get("dayId") || "");
    const title = String(form.get("title") || "").trim();
    if (!dayId || !title) return json({ ok: false }, { status: 400 });
    await apiFetch(`/days/${dayId}/events`, {
      method: "POST", token: user.token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        start_time: String(form.get("start_time") || "").trim() || null,
        end_time: String(form.get("end_time") || "").trim() || null,
        place_text: String(form.get("place_text") || "").trim() || null,
        note: String(form.get("note") || "").trim() || null,
        phone: String(form.get("phone") || "").trim() || null
      })
    });
    return redirect(backTo);
  }

  if (intent === "saveEvent") {
    const eventId = String(form.get("eventId") || "");
    const title = String(form.get("title") || "").trim();
    if (!eventId || !title) return json({ ok: false }, { status: 400 });
    await apiFetch(`/events/${eventId}`, {
      method: "PATCH", token: user.token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        start_time: String(form.get("start_time") || "").trim() || null,
        end_time: String(form.get("end_time") || "").trim() || null,
        place_text: String(form.get("place_text") || "").trim() || null,
        note: String(form.get("note") || "").trim() || null,
        phone: String(form.get("phone") || "").trim() || null
      })
    });
    return redirect(backTo);
  }

  if (intent === "deleteEvent") {
    const eventId = String(form.get("eventId") || "");
    if (!eventId) return json({ ok: false }, { status: 400 });
    await apiFetch(`/events/${eventId}`, { method: "DELETE", token: user.token });
    return redirect(backTo);
  }

  if (intent === "moveEvent") {
    const dayId = String(form.get("dayId") || "");
    const eventId = String(form.get("eventId") || "");
    const dir = String(form.get("dir") || "");
    if (!dayId || !eventId || (dir !== "up" && dir !== "down")) return json({ ok: false }, { status: 400 });
    const dayData = await apiFetch<{ events: EventItem[] }>(`/days/${dayId}/events`, { token: user.token });
    const ids = dayData.events.map((e) => e.id);
    const idx = ids.findIndex((id) => id === eventId);
    if (idx < 0) return redirect(backTo);
    const next = dir === "up" ? idx - 1 : idx + 1;
    if (next < 0 || next >= ids.length) return redirect(backTo);
    [ids[idx], ids[next]] = [ids[next], ids[idx]];
    await Promise.all(
      ids.map((id, i) =>
        apiFetch(`/events/${id}`, {
          method: "PATCH", token: user.token,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sort_key: (i + 1) * 10 })
        })
      )
    );
    return redirect(backTo);
  }

  if (intent === "recompute") {
    const dayId = String(form.get("dayId") || "");
    if (!dayId) return json({ ok: false }, { status: 400 });
    await apiFetch(`/legs/recompute`, {
      method: "POST", token: user.token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dayId })
    });
    return redirect(backTo);
  }

  return json({ ok: false }, { status: 400 });
}

export default function IndexRoute() {
  const data = useLoaderData<typeof loader>();
  const [openId, setOpenId] = useState<string>("");
  const [editId, setEditId] = useState<string>("");
  const [focusedId, setFocusedId] = useState<string>("");
  const [keywords, setKeywords] = useState<string>("");
  const [distanceMode, setDistanceMode] = useState<"straight" | "route">("straight");
  const [mapOnly, setMapOnly] = useState(false);
  const [sheetMode, setSheetMode] = useState<"peek" | "full">("peek");
  const fetcher = useFetcher<{ items: Array<{ id: string; name: string; address: string; location: { lng: number; lat: number } }> }>();

  const panToCoord = useMemo(() => {
    if (!focusedId) return undefined;
    const evt = data.events.find((e) => e.id === focusedId);
    if (!evt?.lat || !evt?.lng) return undefined;
    return { lat: evt.lat, lng: evt.lng };
  }, [focusedId, data.events]);

  const markers = useMemo(() => {
    let n = 0;
    const list: Array<{ id: string; lng: number; lat: number; order: number; label: string; kind: "start" | "end" | "normal" }> = data.events
      .filter((e) => e.lat !== null && e.lng !== null)
      .map((e) => ({
        id: e.id, lng: e.lng as number, lat: e.lat as number,
        order: ++n, label: `${e.start_time ?? ""} ${e.title}`.trim(),
        kind: "normal" as "start" | "end" | "normal"
      }));
    if (list.length > 0) list[0]!.kind = "start";
    if (list.length > 1) list[list.length - 1]!.kind = "end";
    return list;
  }, [data.events]);

  const legByKey = useMemo(() => {
    const m = new Map<string, Leg>();
    for (const l of data.legs ?? []) m.set(`${l.from_event_id}->${l.to_event_id}`, l);
    return m;
  }, [data.legs]);

  const straightLegByKey = useMemo(() => {
    const m = new Map<string, number>();
    const toRad = (x: number) => (x * Math.PI) / 180;
    for (let i = 0; i < data.events.length - 1; i++) {
      const from = data.events[i]!;
      const to = data.events[i + 1]!;
      if (from.lat === null || from.lng === null || to.lat === null || to.lng === null) continue;
      const R = 6371000;
      const dLat = toRad(to.lat - from.lat);
      const dLng = toRad(to.lng - from.lng);
      const lat1 = toRad(from.lat);
      const lat2 = toRad(to.lat);
      const s = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
      m.set(`${from.id}->${to.id}`, 2 * R * Math.asin(Math.sqrt(s)));
    }
    return m;
  }, [data.events]);

  const totalDistanceKm = useMemo(() => {
    if (distanceMode === "route") {
      let m = 0;
      for (const leg of data.legs) { if (leg.distance_m) m += leg.distance_m; }
      return m / 1000;
    }
    let m = 0;
    for (const d of straightLegByKey.values()) m += d;
    return m / 1000;
  }, [distanceMode, data.legs, straightLegByKey]);

  function fmtLeg(leg?: Leg) {
    if (!leg?.distance_m || !leg.duration_s) return null;
    const km = leg.distance_m / 1000;
    const min = Math.round(leg.duration_s / 60);
    return `${km.toFixed(km < 10 ? 1 : 0)} km · ${min} min`;
  }

  const selectedDay = data.days.find((d) => d.id === data.selectedDayId);

  return (
    <div className="app">
      <div className="mapStage">
        <AmapMapClient markers={markers} showPolyline panTo={panToCoord} />

        {/* ── Top Bar ── */}
        <div className="topBar">
          <div className="chip">
            <div className="chipIcon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                <line x1="9" y1="3" x2="9" y2="18" />
                <line x1="15" y1="6" x2="15" y2="21" />
              </svg>
            </div>
            <div className="brand">
              <div className="brandTitle">{data.trip ? data.trip.name : "旅行地图"}</div>
              <div className="brandSub">
                {data.view === "all"
                  ? `全程 · ${data.events.length} 个地点`
                  : selectedDay
                    ? `${selectedDay.date} ${selectedDay.weekday ?? ""}`
                    : "选择日期"}
              </div>
            </div>
          </div>

          <div className="mapTopActions">
            <button
              className={`btn btnSm ${mapOnly ? "btnOk" : ""}`}
              type="button"
              onClick={() => setMapOnly((v) => !v)}
            >
              {mapOnly ? "显示行程" : "全屏"}
            </button>
            {!mapOnly ? (
              <Link to="/trips" className="btn btnSm">行程</Link>
            ) : null}
            <Form method="post" action="/logout">
              <button className="btn btnSm btnGhost" type="submit">退出</button>
            </Form>
          </div>
        </div>

        {/* ── Bottom Sheet ── */}
        {!mapOnly ? (
          <div className={`sheet ${sheetMode === "peek" ? "sheetPeek" : ""}`}>
            <button
              className="handle"
              type="button"
              onClick={() => setSheetMode((v) => (v === "peek" ? "full" : "peek"))}
              aria-label="切换面板高度"
            >
              <span className="handleBar" />
            </button>

            {!data.trip || data.days.length === 0 ? (
              <div className="row" style={{ textAlign: "center", padding: "28px 16px" }}>
                <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>还没有行程</div>
                <div className="meta" style={{ marginBottom: 14 }}>先导入你的 行程.xlsx</div>
                <Link className="btn btnPrimary" to="/import">去导入</Link>
              </div>
            ) : (
              <div>
                {/* Sheet Header */}
                <div className="sheetHeader">
                  <div>
                    <div className="sheetTitle">
                      {data.view === "all" ? "全程行程" : "当天行程"}
                    </div>
                    <div className="sheetSub">
                      总距离（{distanceMode === "straight" ? "直线" : "路网"}）：{totalDistanceKm.toFixed(totalDistanceKm < 10 ? 1 : 0)} km
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {/* View toggle */}
                    <div className="segmentedGroup">
                      <Link
                        to={`/?view=day&tripId=${encodeURIComponent(data.selectedTripId || "")}&dayId=${encodeURIComponent(data.selectedDayId || "")}`}
                        className={`segBtn ${data.view === "day" ? "segBtnActive" : ""}`}
                      >
                        当天
                      </Link>
                      <Link
                        to={`/?view=all&tripId=${encodeURIComponent(data.selectedTripId || "")}&dayId=${encodeURIComponent(data.selectedDayId || "")}`}
                        className={`segBtn ${data.view === "all" ? "segBtnActive" : ""}`}
                      >
                        全程
                      </Link>
                    </div>

                    {/* Distance mode toggle */}
                    <div className="segmentedGroup">
                      <button
                        className={`segBtn ${distanceMode === "straight" ? "segBtnActive" : ""}`}
                        type="button"
                        onClick={() => setDistanceMode("straight")}
                      >
                        直线
                      </button>
                      <button
                        className={`segBtn ${distanceMode === "route" ? "segBtnActive" : ""}`}
                        type="button"
                        onClick={() => setDistanceMode("route")}
                      >
                        路网
                      </button>
                    </div>
                  </div>
                </div>

                {/* Toolbar: trip selector + day selector */}
                <div className="sheetToolbar">
                  <Form method="get" style={{ display: "flex", gap: 8, flex: 1 }}>
                    <input type="hidden" name="view" value={data.view} />
                    {data.trips.length > 1 ? (
                      <select className="input" name="tripId" defaultValue={data.selectedTripId} style={{ flex: "0 0 auto", maxWidth: 160 }}>
                        {data.trips.map((t) => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    ) : (
                      <input type="hidden" name="tripId" value={data.selectedTripId} />
                    )}
                    <select className="input" name="dayId" defaultValue={data.selectedDayId} style={{ flex: 1 }}>
                      {data.days.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.date} {d.weekday ?? ""}{d.city ? ` · ${d.city}` : ""}
                        </option>
                      ))}
                    </select>
                    <button className="btn btnSm" type="submit">切换</button>
                  </Form>

                  {data.view === "day" ? (
                    <Form method="post">
                      <input type="hidden" name="intent" value="recompute" />
                      <input type="hidden" name="tripId" value={data.selectedTripId} />
                      <input type="hidden" name="dayId" value={data.selectedDayId} />
                      <input type="hidden" name="view" value={data.view} />
                      <button className="btn btnSm btnOk" type="submit">计算路程</button>
                    </Form>
                  ) : null}
                </div>

                {/* Add event form (day view only) */}
                {data.view === "day" ? (
                  <Form method="post" className="addEvtCard" style={{ marginBottom: 14 }}>
                    <input type="hidden" name="intent" value="createEvent" />
                    <input type="hidden" name="tripId" value={data.selectedTripId} />
                    <input type="hidden" name="dayId" value={data.selectedDayId} />
                    <input type="hidden" name="view" value={data.view} />

                    <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10, color: "var(--brand)" }}>
                      + 新增行程点
                    </div>

                    <div className="formGrid2" style={{ marginBottom: 8 }}>
                      <input className="input" name="title" placeholder="名称（必填）" required />
                      <input className="input" name="start_time" placeholder="09:00" />
                      <input className="input" name="end_time" placeholder="10:00" />
                    </div>
                    <div className="formGrid3" style={{ marginBottom: 8 }}>
                      <input className="input" name="place_text" placeholder="地址（可选）" />
                      <input className="input" name="phone" placeholder="电话（可选）" />
                      <button className="btn btnOk" type="submit" style={{ whiteSpace: "nowrap" }}>新增</button>
                    </div>
                    <input className="input" name="note" placeholder="备注（集合点/注意事项）" />
                  </Form>
                ) : (
                  <div className="meta" style={{ marginBottom: 12, padding: "0 4px" }}>
                    全程视图为只读模式 · 切回「当天」可编辑
                  </div>
                )}

                {/* Event Timeline */}
                <div className="timeline">
                  {data.events.map((e, idx) => {
                    const isLast = idx === data.events.length - 1;
                    const isDayBreak = data.view === "all" && (idx === 0 || data.events[idx - 1]!.day_id !== e.day_id);

                    const next = data.events[idx + 1];
                    const showDist = next && (next.day_id === e.day_id || data.view !== "all");
                    const distText = (() => {
                      if (!showDist) return null;
                      if (distanceMode === "route") {
                        const leg = legByKey.get(`${e.id}->${next!.id}`);
                        return fmtLeg(leg);
                      }
                      const m = straightLegByKey.get(`${e.id}->${next!.id}`);
                      if (!m) return null;
                      return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
                    })();

                    let dotKind: "normal" | "start" | "end" = "normal";
                    if (idx === 0) dotKind = "start";
                    else if (isLast) dotKind = "end";

                    return (
                      <div key={e.id}>
                        {isDayBreak ? (
                          <div className="dayGroupHeader">
                            {e.day_date} {e.day_weekday ?? ""}
                          </div>
                        ) : null}

                        <div className="timelineItem">
                          <div className="timelineAxis">
                            <div className={`timelineDot ${dotKind === "start" ? "timelineDotStart" : dotKind === "end" ? "timelineDotEnd" : ""}`}>
                              {idx + 1}
                            </div>
                            {!isLast ? <div className="timelineConnector" /> : null}
                          </div>

                          <div className={`timelineCard${focusedId === e.id ? " timelineCardFocused" : ""}`}>
                            {/* Clickable info area → pan map */}
                            <div
                              style={{ cursor: e.lat && e.lng ? "pointer" : "default" }}
                              onClick={() => {
                                if (!e.lat || !e.lng) return;
                                setFocusedId(e.id);
                                setSheetMode("peek");
                              }}
                            >
                              {/* Time */}
                              {(e.start_time || e.end_time) ? (
                                <div className="evtTime">
                                  {e.start_time ?? ""}
                                  {e.end_time ? ` → ${e.end_time}` : ""}
                                </div>
                              ) : null}

                              {/* Title */}
                              <div className="evtTitle">
                                {e.title}
                                {e.lat && e.lng ? (
                                  <span style={{ fontSize: 10, color: "var(--brand)", fontWeight: 600, marginLeft: 6, opacity: 0.7 }}>
                                    ↗ 地图
                                  </span>
                                ) : null}
                              </div>

                              {/* Meta rows */}
                              <div className="evtMeta">
                                {e.place_text ? (
                                  <div className="evtMetaRow">
                                    <IcoPin />
                                    <span>{e.place_text}</span>
                                  </div>
                                ) : null}
                                {e.transport_mode ? (
                                  <div className="evtMetaRow">
                                    <IcoCar />
                                    <span>{e.transport_mode}</span>
                                  </div>
                                ) : null}
                                {e.phone ? (
                                  <div className="evtMetaRow">
                                    <IcoPhone />
                                    <span>{e.phone}</span>
                                  </div>
                                ) : null}
                                {e.note ? (
                                  <div className="evtMetaRow">
                                    <IcoNote />
                                    <span>{e.note}</span>
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            {/* Distance to next */}
                            {distText ? (
                              <div className="evtDist">
                                <IcoArrow />
                                <span>去下一个（{distanceMode === "straight" ? "直线" : "路网"}）：{distText}</span>
                              </div>
                            ) : null}

                            {/* Actions */}
                            <div className="evtActions">
                              <a
                                className="btn btnSm"
                                href={
                                  e.lat && e.lng
                                    ? `https://uri.amap.com/marker?position=${e.lng},${e.lat}&name=${encodeURIComponent(e.title)}`
                                    : "#"
                                }
                                target={e.lat && e.lng ? "_blank" : undefined}
                                rel="noreferrer"
                              >
                                高德打开
                              </a>

                              <button
                                className="btn btnSm"
                                type="button"
                                onClick={() => {
                                  setOpenId(openId === e.id ? "" : e.id);
                                  setKeywords((e.place_text || e.title || "").toString());
                                }}
                              >
                                {e.lat && e.lng ? "改地点" : "设地点"}
                              </button>

                              {data.view === "day" ? (
                                <>
                                  <button
                                    className="btn btnSm"
                                    type="button"
                                    onClick={() => setEditId(editId === e.id ? "" : e.id)}
                                  >
                                    {editId === e.id ? "收起" : "编辑"}
                                  </button>

                                  <Form method="post" style={{ display: "contents" }}>
                                    <input type="hidden" name="intent" value="moveEvent" />
                                    <input type="hidden" name="tripId" value={data.selectedTripId} />
                                    <input type="hidden" name="view" value={data.view} />
                                    <input type="hidden" name="dayId" value={e.day_id} />
                                    <input type="hidden" name="eventId" value={e.id} />
                                    <input type="hidden" name="dir" value="up" />
                                    <button className="btn btnSm btnGhost" type="submit" title="上移">↑</button>
                                  </Form>

                                  <Form method="post" style={{ display: "contents" }}>
                                    <input type="hidden" name="intent" value="moveEvent" />
                                    <input type="hidden" name="tripId" value={data.selectedTripId} />
                                    <input type="hidden" name="view" value={data.view} />
                                    <input type="hidden" name="dayId" value={e.day_id} />
                                    <input type="hidden" name="eventId" value={e.id} />
                                    <input type="hidden" name="dir" value="down" />
                                    <button className="btn btnSm btnGhost" type="submit" title="下移">↓</button>
                                  </Form>

                                  <Form
                                    method="post"
                                    style={{ display: "contents" }}
                                    onSubmit={(ev) => !window.confirm("删除这个行程点？") && ev.preventDefault()}
                                  >
                                    <input type="hidden" name="intent" value="deleteEvent" />
                                    <input type="hidden" name="tripId" value={data.selectedTripId} />
                                    <input type="hidden" name="view" value={data.view} />
                                    <input type="hidden" name="dayId" value={e.day_id} />
                                    <input type="hidden" name="eventId" value={e.id} />
                                    <button className="btn btnSm btnDanger" type="submit">删除</button>
                                  </Form>
                                </>
                              ) : null}
                            </div>

                            {/* Edit form */}
                            {editId === e.id ? (
                              <Form method="post" style={{ marginTop: 12 }}>
                                <input type="hidden" name="intent" value="saveEvent" />
                                <input type="hidden" name="tripId" value={data.selectedTripId} />
                                <input type="hidden" name="view" value={data.view} />
                                <input type="hidden" name="dayId" value={e.day_id} />
                                <input type="hidden" name="eventId" value={e.id} />

                                <div className="formGrid2" style={{ marginBottom: 8 }}>
                                  <input className="input" name="title" defaultValue={e.title} required />
                                  <input className="input" name="start_time" defaultValue={e.start_time ?? ""} placeholder="09:00" />
                                  <input className="input" name="end_time" defaultValue={e.end_time ?? ""} placeholder="10:00" />
                                </div>
                                <div className="formGrid3" style={{ marginBottom: 8 }}>
                                  <input className="input" name="place_text" defaultValue={e.place_text ?? ""} placeholder="地址" />
                                  <input className="input" name="phone" defaultValue={e.phone ?? ""} placeholder="电话" />
                                  <button className="btn btnPrimary" type="submit">保存</button>
                                </div>
                                <input className="input" name="note" defaultValue={e.note ?? ""} placeholder="备注" />
                              </Form>
                            ) : null}

                            {/* Place search */}
                            {openId === e.id ? (
                              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                                <fetcher.Form method="get" action="/place-search">
                                  <input type="hidden" name="eventId" value={e.id} />
                                  <div style={{ display: "flex", gap: 8 }}>
                                    <input
                                      className="input"
                                      name="keywords"
                                      value={keywords}
                                      onChange={(ev) => setKeywords(ev.target.value)}
                                      placeholder="搜索高德地点"
                                    />
                                    <button className="btn btnPrimary btnSm" type="submit" disabled={!keywords} style={{ flexShrink: 0 }}>
                                      搜索
                                    </button>
                                    <button className="btn btnSm" type="button" onClick={() => setOpenId("")} style={{ flexShrink: 0 }}>
                                      关闭
                                    </button>
                                  </div>
                                </fetcher.Form>

                                {fetcher.data?.items?.length ? (
                                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                    {fetcher.data.items.map((p) => (
                                      <Form method="post" key={p.id}>
                                        <input type="hidden" name="intent" value="setPlace" />
                                        <input type="hidden" name="tripId" value={data.selectedTripId} />
                                        <input type="hidden" name="view" value={data.view} />
                                        <input type="hidden" name="dayId" value={e.day_id} />
                                        <input type="hidden" name="eventId" value={e.id} />
                                        <input type="hidden" name="name" value={p.name} />
                                        <input type="hidden" name="lat" value={String(p.location.lat)} />
                                        <input type="hidden" name="lng" value={String(p.location.lng)} />
                                        <button className="btn" type="submit" style={{ width: "100%", textAlign: "left", display: "flex", flexDirection: "column", gap: 2, padding: "10px 12px" }}>
                                          <div style={{ fontWeight: 700 }}>{p.name}</div>
                                          <div style={{ color: "var(--muted)", fontSize: 11 }}>{p.address}</div>
                                        </button>
                                      </Form>
                                    ))}
                                  </div>
                                ) : fetcher.state === "idle" ? (
                                  <div style={{ color: "var(--muted)", fontSize: 12 }}>没有找到结果</div>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {data.events.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "24px 0", color: "var(--muted)", fontSize: 13 }}>
                    今天还没有行程点 · 在上方新增
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {!mapOnly ? <Nav /> : null}
    </div>
  );
}
