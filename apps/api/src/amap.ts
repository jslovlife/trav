import { z } from "zod";
import { getEnv } from "./env";

const AmapBase = "https://restapi.amap.com";

function getKey(): string {
  const key = getEnv().AMAP_WEB_SERVICE_KEY;
  if (!key) throw new Error("AMAP_WEB_SERVICE_KEY is required");
  return key;
}

function buildUrl(path: string, params: Record<string, string | undefined>): string {
  const u = new URL(AmapBase + path);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue;
    u.searchParams.set(k, v);
  }
  return u.toString();
}

export async function placeTextSearch(input: {
  keywords: string;
  city?: string;
  page?: number;
}): Promise<
  Array<{
    id: string;
    name: string;
    address: string;
    location: { lng: number; lat: number };
  }>
> {
  const url = buildUrl("/v3/place/text", {
    key: getKey(),
    keywords: input.keywords,
    city: input.city,
    citylimit: "true",
    offset: "10",
    page: String(input.page ?? 1)
  });

  const res = await fetch(url);
  const data = await res.json();

  const Parsed = z
    .object({
      status: z.string(),
      pois: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            address: z.string().optional().default(""),
            location: z.string()
          })
        )
        .default([])
    })
    .parse(data);

  if (Parsed.status !== "1") return [];

  return Parsed.pois
    .map((p) => {
      const [lng, lat] = p.location.split(",").map((s) => Number(s.trim()));
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
      return { id: p.id, name: p.name, address: p.address, location: { lng, lat } };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
}

export async function geocode(input: {
  address: string;
  city?: string;
}): Promise<{ lng: number; lat: number } | null> {
  const url = buildUrl("/v3/geocode/geo", {
    key: getKey(),
    address: input.address,
    city: input.city
  });

  const res = await fetch(url);
  const data = await res.json();

  const Parsed = z
    .object({
      status: z.string(),
      geocodes: z
        .array(
          z.object({
            location: z.string()
          })
        )
        .default([])
    })
    .parse(data);

  if (Parsed.status !== "1") return null;
  if (!Parsed.geocodes[0]) return null;

  const [lng, lat] = Parsed.geocodes[0].location.split(",").map((s) => Number(s.trim()));
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return { lng, lat };
}

export async function route(input: {
  from: { lng: number; lat: number };
  to: { lng: number; lat: number };
  mode: "driving" | "walking";
}): Promise<{ distance_m: number; duration_s: number; route_id?: string } | null> {
  const path = input.mode === "walking" ? "/v3/direction/walking" : "/v3/direction/driving";

  const url = buildUrl(path, {
    key: getKey(),
    origin: `${input.from.lng},${input.from.lat}`,
    destination: `${input.to.lng},${input.to.lat}`
  });

  const res = await fetch(url);
  const data = await res.json();

  const Parsed = z
    .object({
      status: z.string(),
      route: z
        .object({
          paths: z
            .array(
              z.object({
                distance: z.string(),
                duration: z.string()
              })
            )
            .default([])
        })
        .optional()
    })
    .parse(data);

  if (Parsed.status !== "1") return null;

  const first = Parsed.route?.paths?.[0];
  if (!first) return null;

  const distance_m = Number(first.distance);
  const duration_s = Number(first.duration);
  if (!Number.isFinite(distance_m) || !Number.isFinite(duration_s)) return null;

  return { distance_m, duration_s };
}

