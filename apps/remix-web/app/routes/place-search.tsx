import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { apiFetch } from "../api.server";
import { requireUser } from "../session.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireUser(request);
  const url = new URL(request.url);
  const keywords = String(url.searchParams.get("keywords") || "").trim();
  const city = String(url.searchParams.get("city") || "").trim() || undefined;

  if (!keywords) return json({ items: [] });

  const data = await apiFetch<{ items: any[] }>(`/amap/place-search?keywords=${encodeURIComponent(keywords)}${city ? `&city=${encodeURIComponent(city)}` : ""}`, {
    token: user.token
  });

  return json({ items: data.items });
}

export default function PlaceSearchRoute() {
  return null;
}

