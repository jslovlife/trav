import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { Form, Link, useFetcher, useLoaderData, useParams } from "@remix-run/react";
import { useMemo, useState } from "react";
import { apiFetch } from "../api.server";
import { AmapMapClient } from "../components/AmapMap";
import { Nav } from "../components/Nav";
import { requireUser } from "../session.server";

type EventItem = {
  id: string;
  sort_key: number;
  start_time: string | null;
  end_time: string | null;
  place_text: string | null;
  title: string;
  transport_mode: string | null;
  note: string | null;
  lat: number | null;
  lng: number | null;
};
type Leg = { from_event_id: string; to_event_id: string; mode: string; distance_m: number | null; duration_s: number | null };

export async function loader({ request, params }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const dayId = params.dayId || "";
  if (!dayId) throw redirect("/trips");
  const data = await apiFetch<{ events: EventItem[]; legs: Leg[] }>(`/days/${dayId}/events`, { token: user.token });
  return json({ user, dayId, events: data.events, legs: data.legs });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const user = await requireUser(request);
  const dayId = params.dayId || "";
  const form = await request.formData();
  const intent = String(form.get("intent") || "");

  if (intent === "setPlace") {
    const eventId = String(form.get("eventId") || "");
    const name = String(form.get("name") || "");
    const lat = Number(form.get("lat"));
    const lng = Number(form.get("lng"));
    if (!eventId || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) return json({ ok: false }, { status: 400 });
    await apiFetch(`/events/${eventId}`, {
      method: "PATCH",
      token: user.token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ place_text: name, lat, lng })
    });
    return redirect(`/days/${dayId}`);
  }

  if (intent === "recompute") {
    await apiFetch(`/legs/recompute`, {
      method: "POST",
      token: user.token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dayId })
    });
    return redirect(`/days/${dayId}`);
  }

  return json({ ok: false }, { status: 400 });
}

export default function DayRoute() {
  const data = useLoaderData<typeof loader>();
  const [openId, setOpenId] = useState<string>("");
  const [keywords, setKeywords] = useState<string>("");
  const fetcher = useFetcher<{ items: Array<{ id: string; name: string; address: string; location: { lng: number; lat: number } }> }>();

  const markers = useMemo(
    () => {
      let n = 0;
      return data.events
        .filter((e) => e.lat !== null && e.lng !== null)
        .map((e) => ({
          id: e.id,
          lng: e.lng as number,
          lat: e.lat as number,
          order: ++n,
          label: `${e.start_time ?? ""} ${e.title}`.trim()
        }));
    },
    [data.events]
  );

  const legByKey = useMemo(() => {
    const m = new Map<string, Leg>();
    for (const l of data.legs ?? []) m.set(`${l.from_event_id}->${l.to_event_id}`, l);
    return m;
  }, [data.legs]);

  function fmtLeg(leg?: Leg) {
    if (!leg?.distance_m || !leg.duration_s) return null;
    const km = leg.distance_m / 1000;
    const min = Math.round(leg.duration_s / 60);
    return `${km.toFixed(km < 10 ? 1 : 0)} km · ${min} min`;
  }

  return (
    <div className="app">
      <div className="mapStage">
        <AmapMapClient markers={markers} />

        <div className="topBar">
          <div className="chip">
            <div className="brand">
              <div className="brandTitle">当天地图</div>
              <div className="brandSub">点位设好后可计算路程</div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <Link to="/trips" className="btn">
              返回行程
            </Link>
            <Form method="post">
              <input type="hidden" name="intent" value="recompute" />
              <button className="btn btnOk" type="submit">
                计算路程
              </button>
            </Form>
          </div>
        </div>

        <div className="sheet">
          <div className="handle" />

          {data.events.map((e, idx) => (
            <div key={e.id} className="row">
              <div className="rowTop">
                <div style={{ minWidth: 0 }}>
                  <div className="time">
                    {e.start_time ?? "--:--"}
                    {e.end_time ? ` - ${e.end_time}` : ""}
                  </div>
                  <div className="title">{e.title}</div>
                  {e.place_text ? <div className="meta">{e.place_text}</div> : null}
                  {e.transport_mode ? <div className="meta">交通：{e.transport_mode}</div> : null}
                  {e.note ? <div className="meta">{e.note}</div> : null}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 112 }}>
                  <a
                    className="btn"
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
                    className="btn"
                    onClick={() => {
                      setOpenId(openId === e.id ? "" : e.id);
                      setKeywords((e.place_text || e.title || "").toString());
                    }}
                  >
                    {e.lat && e.lng ? "改地点" : "设地点"}
                  </button>
                </div>
              </div>

              {openId === e.id ? (
                <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  <fetcher.Form method="get" action="/place-search">
                    <input
                      className="input"
                      name="keywords"
                      value={keywords}
                      onChange={(ev) => setKeywords(ev.target.value)}
                      placeholder="搜索地点（高德）"
                    />
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button className="btn btnPrimary" type="submit" disabled={!keywords}>
                        搜索
                      </button>
                      <button className="btn" type="button" onClick={() => setOpenId("")}>
                        关闭
                      </button>
                    </div>
                  </fetcher.Form>

                  {fetcher.data?.items?.length ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {fetcher.data.items.map((p) => (
                        <Form method="post" key={p.id}>
                          <input type="hidden" name="intent" value="setPlace" />
                          <input type="hidden" name="eventId" value={e.id} />
                          <input type="hidden" name="name" value={p.name} />
                          <input type="hidden" name="lat" value={String(p.location.lat)} />
                          <input type="hidden" name="lng" value={String(p.location.lng)} />
                          <button className="btn" type="submit" style={{ width: "100%", textAlign: "left" }}>
                            <div style={{ fontWeight: 900 }}>{p.name}</div>
                            <div style={{ color: "var(--muted)", fontSize: 12 }}>{p.address}</div>
                          </button>
                        </Form>
                      ))}
                    </div>
                  ) : fetcher.state === "idle" ? (
                    <div style={{ color: "var(--muted)", fontSize: 12 }}>没有结果</div>
                  ) : null}
                </div>
              ) : null}

              {(() => {
                const next = data.events[idx + 1];
                if (!next) return null;
                const leg = legByKey.get(`${e.id}->${next.id}`);
                const text = fmtLeg(leg);
                if (!text) return null;
                return <div className="meta">去下一个：{text}</div>;
              })()}
            </div>
          ))}
        </div>
      </div>

      <Nav />
    </div>
  );
}
