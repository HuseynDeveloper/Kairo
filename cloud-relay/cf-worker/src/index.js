import { DurableObject } from "cloudflare:workers";

/**
 * Cloudflare Workers + Durable Objects Zero-Knowledge Relay for Kairo.
 * Deploy for free with: `npx wrangler deploy`
 * Never sees plaintext — forwards only AES-256-GCM encrypted `relay_enc` envelopes.
 */
export class RelayRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.authTag = null;
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket Upgrade Required", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 2 * 1024 * 1024) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    const att = ws.deserializeAttachment();
    if (!att) {
      if (msg?.type !== "join_room") {
        ws.send(JSON.stringify({ type: "relay_error", code: 401, error: "Join room first" }));
        ws.close(1008, "Join required");
        return;
      }
      const roomId = String(msg.room_id || "");
      const role = msg.role === "pc" ? "pc" : msg.role === "phone" ? "phone" : "";
      const authTag = String(msg.auth_tag || "");
      if (roomId.length < 8 || !role || authTag.length !== 64) {
        ws.close(1008, "Invalid join");
        return;
      }
      const storedTag = this.authTag || (await this.ctx.storage.get("authTag"));
      if (storedTag && storedTag !== authTag) {
        ws.send(JSON.stringify({ type: "relay_error", code: 403, error: "Invalid room auth tag" }));
        ws.close(1008, "Forbidden");
        return;
      }
      if (!storedTag) {
        this.authTag = authTag;
        await this.ctx.storage.put("authTag", authTag);
      }

      // Close stale socket with same role
      for (const s of this.ctx.getWebSockets()) {
        if (s === ws) continue;
        const a = s.deserializeAttachment();
        if (a?.role === role) s.close(1000, "Replaced");
      }

      ws.serializeAttachment({ roomId, role });
      const otherRole = role === "pc" ? "phone" : "pc";
      const peer = this.ctx.getWebSockets().find((s) => s !== ws && s.deserializeAttachment()?.role === otherRole);
      ws.send(JSON.stringify({ type: "joined", room_id: roomId, role, peer_online: Boolean(peer) }));
      if (peer) {
        peer.send(JSON.stringify({ type: "peer_status", peer_online: true, role }));
      }
      return;
    }

    if (msg?.type === "relay_enc" && typeof msg.iv === "string" && typeof msg.ct === "string") {
      const otherRole = att.role === "pc" ? "phone" : "pc";
      const peer = this.ctx.getWebSockets().find((s) => s !== ws && s.deserializeAttachment()?.role === otherRole);
      if (peer) {
        peer.send(JSON.stringify({ type: "relay_enc", iv: msg.iv, ct: msg.ct }));
      } else {
        ws.send(JSON.stringify({ type: "peer_status", peer_online: false, role: otherRole }));
      }
    }
  }

  async webSocketClose(ws) {
    const att = ws.deserializeAttachment();
    if (!att) return;
    const otherRole = att.role === "pc" ? "phone" : "pc";
    const peer = this.ctx.getWebSockets().find((s) => s !== ws && s.deserializeAttachment()?.role === otherRole);
    if (peer) {
      peer.send(JSON.stringify({ type: "peer_status", peer_online: false, role: att.role }));
    }
    if (this.ctx.getWebSockets().length <= 1) {
      this.authTag = null;
      await this.ctx.storage.delete("authTag");
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "kairo-cloud-relay-cf" });
    }
    const roomId = url.searchParams.get("room") || "default";
    const id = env.RELAY_ROOMS.idFromName(roomId);
    const stub = env.RELAY_ROOMS.get(id);
    return stub.fetch(request);
  },
};
