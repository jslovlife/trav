import http from "node:http";
import WebSocket, { WebSocketServer } from "ws";
import { z } from "zod";
import { verifyToken } from "./auth";
import { pool } from "./db";

const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("location:update"),
    lat: z.number(),
    lng: z.number(),
    accuracy_m: z.number().optional()
  }),
  z.object({ type: z.literal("ping") })
]);

type ClientMessage = z.infer<typeof ClientMessageSchema>;

function safeSend(ws: WebSocket, data: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(data));
}

async function loadAllLocations(): Promise<
  Array<{ member_id: string; member_name: string; lat: number; lng: number; accuracy_m: number | null; updated_at: string }>
> {
  const res = await pool.query(
    "select member_id, member_name, lat, lng, accuracy_m, updated_at::text from live_locations order by updated_at desc"
  );
  return res.rows;
}

export function attachRealtime(server: http.Server): void {
  const wss = new WebSocketServer({ server, path: "/realtime" });
  const clients = new Map<string, WebSocket>();

  wss.on("connection", async (ws, req) => {
    const url = new URL(req.url ?? "", "http://localhost");
    const token = url.searchParams.get("token") ?? "";

    let user: { memberId: string; name: string } | null = null;
    try {
      user = verifyToken(token);
    } catch {
      ws.close(1008, "unauthorized");
      return;
    }

    clients.set(user.memberId, ws);

    safeSend(ws, { type: "location:all", items: await loadAllLocations() });

    ws.on("message", async (data) => {
      let msg: ClientMessage;
      try {
        msg = ClientMessageSchema.parse(JSON.parse(data.toString("utf-8")));
      } catch {
        return;
      }

      if (!user) return;

      if (msg.type === "ping") {
        safeSend(ws, { type: "pong" });
        return;
      }

      if (msg.type === "location:update") {
        await pool.query(
          "insert into live_locations (member_id, member_name, lat, lng, accuracy_m, updated_at) values ($1,$2,$3,$4,$5,now()) on conflict (member_id) do update set member_name=$2, lat=$3, lng=$4, accuracy_m=$5, updated_at=now()",
          [user.memberId, user.name, msg.lat, msg.lng, msg.accuracy_m ?? null]
        );

        const payload = {
          type: "location:update",
          item: {
            member_id: user.memberId,
            member_name: user.name,
            lat: msg.lat,
            lng: msg.lng,
            accuracy_m: msg.accuracy_m ?? null,
            updated_at: new Date().toISOString()
          }
        };

        for (const [memberId, client] of clients) {
          if (memberId === user.memberId) continue;
          safeSend(client, payload);
        }
      }
    });

    ws.on("close", () => {
      clients.delete(user.memberId);
    });
  });
}

