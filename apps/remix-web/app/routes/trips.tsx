import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Link, useLoaderData } from "@remix-run/react";
import { apiFetch } from "../api.server";
import { Nav } from "../components/Nav";
import { requireUser } from "../session.server";

type Trip = { id: string; name: string; timezone: string };
type Day = { id: string; date: string; weekday: string | null; city: string | null };

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const trips = await apiFetch<{ items: Trip[] }>("/trips", { token: user.token });

  const items: Array<{ trip: Trip; days: Day[] }> = [];
  for (const t of trips.items) {
    const days = await apiFetch<{ items: Day[] }>(`/trips/${t.id}/days`, { token: user.token });
    items.push({ trip: t, days: days.items });
  }

  return json({ user, items });
}

export default function TripsRoute() {
  const data = useLoaderData<typeof loader>();

  return (
    <div className="app">
      <div className="panelPage">
        <div className="pageHeader">
          <div>
            <div className="pageTitle">我的旅途</div>
            <div className="pageSubtitle">点击日期可打开当天地图</div>
          </div>
          <Link to="/import" className="btn btnPrimary">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            导入
          </Link>
        </div>

        {data.items.length === 0 ? (
          <div className="panelCard" style={{ textAlign: "center", padding: "40px 20px" }}>
            <div style={{ fontSize: 40, marginBottom: 16 }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--muted2)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", margin: "0 auto" }}>
                <rect x="3" y="4" width="18" height="18" rx="3" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>还没有行程</div>
            <div style={{ color: "var(--muted)", fontSize: 13, marginBottom: 20 }}>先导入你的 行程.xlsx 开始规划</div>
            <Link to="/import" className="btn btnPrimary">去导入</Link>
          </div>
        ) : (
          <div className="tripList">
            {data.items.map((x, tripIdx) => (
              <div key={x.trip.id} className="tripCard">
                <div className="tripCardBar" style={{
                  background: tripIdx % 2 === 0
                    ? "linear-gradient(90deg, #38bdf8, #34d399)"
                    : "linear-gradient(90deg, #818cf8, #38bdf8)"
                }} />

                <div className="tripCardName">{x.trip.name}</div>

                <div className="tripCardRow">
                  <span className="badgeBrand badge">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="18" rx="3" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    {x.days.length} 天
                  </span>
                  <span className="badgeText">{x.trip.timezone}</span>
                </div>

                <Link
                  to={`/?view=all&tripId=${encodeURIComponent(x.trip.id)}`}
                  className="tripOpenBtn"
                >
                  <span>打开全程地图</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                    <line x1="9" y1="3" x2="9" y2="18" />
                    <line x1="15" y1="6" x2="15" y2="21" />
                  </svg>
                </Link>

                {x.days.length > 0 ? (
                  <div className="dayList">
                    {x.days.map((d) => (
                      <Link
                        key={d.id}
                        to={`/?view=day&tripId=${encodeURIComponent(x.trip.id)}&dayId=${encodeURIComponent(d.id)}`}
                        className="dayLink"
                      >
                        <div>
                          <div className="dayLinkDate">{d.date}</div>
                          <div className="dayLinkMeta">
                            {[d.weekday, d.city ? `· ${d.city}` : null].filter(Boolean).join(" ")}
                          </div>
                        </div>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--muted2)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <Nav />
    </div>
  );
}
