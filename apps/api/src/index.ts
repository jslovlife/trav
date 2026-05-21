import http from "node:http";
import path from "node:path";
import cors from "cors";
import express from "express";
import multer from "multer";
import { z } from "zod";
import { LoginSchema, memberIdFromName, signToken, verifySharedSecret } from "./auth";
import { geocode, placeTextSearch, route } from "./amap";
import { pool } from "./db";
import { getEnv } from "./env";
import { authMiddleware, type AuthedRequest } from "./http";
import { newId } from "./ids";
import { runMigrations } from "./migrate";
import { attachRealtime } from "./realtime";
import { parseItineraryXlsx } from "./xlsxImport";
import { presignPutObject } from "./s3";

const upload = multer({ storage: multer.memoryStorage() });

function formatDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function main(): Promise<void> {
  const env = getEnv();

  await runMigrations();

  const app = express();
  app.set("etag", false);
  app.use(cors({ origin: true, credentials: false }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => res.json({ ok: true }));

  app.post("/auth/login", async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_body" });
      return;
    }

    const { code, password, name } = parsed.data;
    if (!verifySharedSecret(code, password)) {
      res.status(401).json({ error: "invalid_credentials" });
      return;
    }

    const memberId = memberIdFromName(name);
    const token = signToken({ memberId, name });
    res.json({ token, memberId, name });
  });

  app.get("/me", authMiddleware, async (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  app.post("/imports/xlsx", authMiddleware, upload.single("file"), async (_req: AuthedRequest, res) => {
    const req = _req as AuthedRequest & { file?: Express.Multer.File };

    if (!req.file?.buffer) {
      res.status(400).json({ error: "file_required" });
      return;
    }

    const replace = String(req.query.replace ?? "1") === "1";

    const imported = await parseItineraryXlsx(req.file.buffer);
    if (imported.length === 0) {
      res.status(400).json({ error: "no_rows" });
      return;
    }

    const first = imported[0]?.date;
    const last = imported[imported.length - 1]?.date;
    const name = first && last ? `Trip ${formatDateLocal(first)} - ${formatDateLocal(last)}` : "Trip";

    const tripId = newId("trip");

    const client = await pool.connect();
    try {
      await client.query("begin");

      if (replace) {
        await client.query("delete from trips");
      }

      await client.query("insert into trips (id, name) values ($1,$2)", [tripId, name]);

      const dayIdByDate = new Map<string, string>();
      const geocodeCache = new Map<string, { lng: number; lat: number } | null>();

      for (const row of imported) {
        const dateKey = formatDateLocal(row.date);
        let dayId = dayIdByDate.get(dateKey);
        if (!dayId) {
          dayId = newId("day");
          dayIdByDate.set(dateKey, dayId);
          await client.query(
            "insert into trip_days (id, trip_id, date, weekday, city) values ($1,$2,$3,$4,$5)",
            [dayId, tripId, dateKey, row.weekday ?? null, row.placeText ?? null]
          );
        }

        let lat: number | null = null;
        let lng: number | null = null;
        const placeText = (row.placeText ?? "").trim();
        if (placeText) {
          if (!geocodeCache.has(placeText)) {
            let geo: { lng: number; lat: number } | null = null;
            try {
              geo = await geocode({ address: placeText });
            } catch {}
            geocodeCache.set(placeText, geo);
          }
          const geo = geocodeCache.get(placeText);
          if (geo) {
            lat = geo.lat;
            lng = geo.lng;
          }
        }

        await client.query(
          "insert into events (id, trip_id, day_id, sort_key, start_time, end_time, place_text, title, transport_mode, hotel_text, note, lat, lng) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
          [
            newId("evt"),
            tripId,
            dayId,
            row.sortKey,
            row.startTime ?? null,
            row.endTime ?? null,
            row.placeText ?? null,
            row.title,
            row.transportMode ?? null,
            row.hotelText ?? null,
            row.note ?? null,
            lat,
            lng
          ]
        );
      }

      await client.query("commit");
    } catch {
      await client.query("rollback");
      res.status(500).json({ error: "import_failed" });
      return;
    } finally {
      client.release();
    }

    res.json({ tripId });
  });

  app.get("/trips", authMiddleware, async (_req: AuthedRequest, res) => {
    const q = await pool.query("select id, name, timezone, created_at::text from trips order by created_at desc");
    res.json({ items: q.rows });
  });

  app.get("/trips/:tripId/days", authMiddleware, async (req: AuthedRequest, res) => {
    const tripId = req.params.tripId;
    const q = await pool.query(
      "select id, trip_id, date::text as date, weekday, city from trip_days where trip_id=$1 order by date asc",
      [tripId]
    );
    res.json({ items: q.rows });
  });

  app.get("/days/:dayId/events", authMiddleware, async (req: AuthedRequest, res) => {
    const dayId = req.params.dayId;
    const events = await pool.query(
      "select id, trip_id, day_id, sort_key, start_time, end_time, place_text, title, transport_mode, hotel_text, note, phone, lat, lng from events where day_id=$1 order by sort_key asc, created_at asc",
      [dayId]
    );

    if (events.rows.length === 0) {
      res.json({ events: [], legs: [] });
      return;
    }

    const legs = await pool.query(
      "select from_event_id, to_event_id, mode, distance_m, duration_s from event_legs where from_event_id = any($1::text[])",
      [events.rows.map((e) => e.id)]
    );

    res.json({ events: events.rows, legs: legs.rows });
  });

  app.post("/days/:dayId/events", authMiddleware, async (req: AuthedRequest, res) => {
    const dayId = req.params.dayId;
    const Body = z.object({
      title: z.string().trim().min(1),
      start_time: z.string().trim().optional().nullable(),
      end_time: z.string().trim().optional().nullable(),
      place_text: z.string().trim().optional().nullable(),
      note: z.string().trim().optional().nullable(),
      phone: z.string().trim().optional().nullable(),
      lat: z.number().optional().nullable(),
      lng: z.number().optional().nullable()
    });
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_body" });
      return;
    }

    const dayQ = await pool.query("select trip_id from trip_days where id=$1", [dayId]);
    const tripId = dayQ.rows[0]?.trip_id as string | undefined;
    if (!tripId) {
      res.status(404).json({ error: "day_not_found" });
      return;
    }

    const maxSortQ = await pool.query("select coalesce(max(sort_key), 0) as max_sort from events where day_id=$1", [dayId]);
    const sortKey = Number(maxSortQ.rows[0]?.max_sort ?? 0) + 10;

    const f = parsed.data;
    const id = newId("evt");
    await pool.query(
      "insert into events (id, trip_id, day_id, sort_key, start_time, end_time, place_text, title, note, phone, lat, lng) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      [
        id,
        tripId,
        dayId,
        sortKey,
        f.start_time || null,
        f.end_time || null,
        f.place_text || null,
        f.title,
        f.note || null,
        f.phone || null,
        f.lat ?? null,
        f.lng ?? null
      ]
    );
    res.json({ id });
  });

  app.patch("/events/:eventId", authMiddleware, async (req: AuthedRequest, res) => {
    const eventId = req.params.eventId;

    const Body = z
      .object({
        sort_key: z.number().int().optional(),
        start_time: z.string().optional().nullable(),
        end_time: z.string().optional().nullable(),
        place_text: z.string().optional().nullable(),
        title: z.string().optional(),
        transport_mode: z.string().optional().nullable(),
        hotel_text: z.string().optional().nullable(),
        note: z.string().optional().nullable(),
        phone: z.string().optional().nullable(),
        lat: z.number().optional().nullable(),
        lng: z.number().optional().nullable()
      })
      .strict();

    const parsed = Body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_body" });
      return;
    }

    const fields = parsed.data;
    const keys = Object.keys(fields) as Array<keyof typeof fields>;
    if (keys.length === 0) {
      res.json({ ok: true });
      return;
    }

    const sets: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    for (const k of keys) {
      sets.push(`${k}=$${i++}`);
      values.push((fields as any)[k]);
    }
    values.push(eventId);

    await pool.query(`update events set ${sets.join(", ")}, updated_at=now() where id=$${i}`, values);
    res.json({ ok: true });
  });

  app.delete("/events/:eventId", authMiddleware, async (req: AuthedRequest, res) => {
    const eventId = req.params.eventId;
    await pool.query("delete from events where id=$1", [eventId]);
    res.json({ ok: true });
  });

  app.get("/amap/place-search", authMiddleware, async (req: AuthedRequest, res) => {
    const keywords = String(req.query.keywords ?? "").trim();
    const city = String(req.query.city ?? "").trim() || undefined;
    if (!keywords) {
      res.status(400).json({ error: "keywords_required" });
      return;
    }

    try {
      const items = await placeTextSearch({ keywords, city });
      res.json({ items });
    } catch {
      res.status(500).json({ error: "amap_failed" });
    }
  });

  app.post("/legs/recompute", authMiddleware, async (req: AuthedRequest, res) => {
    const Body = z.object({ dayId: z.string().min(1) });
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_body" });
      return;
    }

    const dayId = parsed.data.dayId;
    const q = await pool.query(
      "select id, trip_id, lat, lng, transport_mode from events where day_id=$1 order by sort_key asc, created_at asc",
      [dayId]
    );

    const events: Array<{ id: string; trip_id: string; lat: number | null; lng: number | null; transport_mode: string | null }> =
      q.rows;

    const client = await pool.connect();
    try {
      await client.query("begin");
      for (let idx = 0; idx < events.length - 1; idx += 1) {
        const from = events[idx]!;
        const to = events[idx + 1]!;
        if (!from.lat || !from.lng || !to.lat || !to.lng) continue;

        const mode = (from.transport_mode ?? "").includes("步行") ? "walking" : "driving";
        const result = await route({
          from: { lng: from.lng, lat: from.lat },
          to: { lng: to.lng, lat: to.lat },
          mode
        });
        if (!result) continue;

        await client.query(
          "insert into event_legs (id, trip_id, from_event_id, to_event_id, mode, distance_m, duration_s, updated_at) values ($1,$2,$3,$4,$5,$6,$7,now()) on conflict (from_event_id, to_event_id, mode) do update set distance_m=$6, duration_s=$7, updated_at=now()",
          [newId("leg"), from.trip_id, from.id, to.id, mode, result.distance_m, result.duration_s]
        );
      }
      await client.query("commit");
    } catch {
      await client.query("rollback");
      res.status(500).json({ error: "recompute_failed" });
      return;
    } finally {
      client.release();
    }

    res.json({ ok: true });
  });

  app.post("/uploads/presign", authMiddleware, async (req: AuthedRequest, res) => {
    const Body = z.object({
      contentType: z.string().min(1),
      sizeBytes: z.number().int().positive().optional()
    });
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid_body" });
      return;
    }

    const user = req.user!;
    const ext = parsed.data.contentType.split("/")[1] ?? "bin";
    const key = path.posix.join("uploads", user.memberId, `${Date.now()}_${newId("obj")}.${ext}`);

    try {
      const url = await presignPutObject({ key, contentType: parsed.data.contentType });
      await pool.query(
        "insert into uploads (id, member_id, s3_key, content_type, size_bytes) values ($1,$2,$3,$4,$5)",
        [newId("upl"), user.memberId, key, parsed.data.contentType, parsed.data.sizeBytes ?? null]
      );
      res.json({ url, key });
    } catch {
      res.status(500).json({ error: "presign_failed" });
    }
  });

  const server = http.createServer(app);
  attachRealtime(server);

  server.listen(Number(env.PORT), "0.0.0.0");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
