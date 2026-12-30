import http from "node:http";
import crypto from "node:crypto";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_MSGS_PER_10S = 120;

function timingSafeHexEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a || "")).digest();
  const hb = crypto.createHash("sha256").update(String(b || "")).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function encodeWsTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsFrames(buffer) {
  const messages = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b1 = buffer[offset];
    const b2 = buffer[offset + 1];
    const opcode = b1 & 0x0f;
    const masked = (b2 & 0x80) !== 0;
    let payloadLen = b2 & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }
    if (payloadLen > MAX_FRAME_BYTES) {
      return { messages: [{ opcode: 0x08, data: "" }], remaining: Buffer.alloc(0) };
    }
    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buffer.length) break;

    let maskKey = null;
    if (masked) {
      maskKey = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
    }
    const raw = Buffer.from(buffer.subarray(cursor, cursor + payloadLen));
    if (maskKey) {
      for (let i = 0; i < raw.length; i++) raw[i] ^= maskKey[i % 4];
    }
    offset = cursor + payloadLen;
    if (opcode === 0x08) messages.push({ opcode: 0x08, data: "" });
    else if (opcode === 0x01 || opcode === 0x09 || opcode === 0x0a) {
      messages.push({ opcode, data: raw.toString("utf8") });
    }
  }
  return { messages, remaining: buffer.subarray(offset) };
}

/**
 * Zero-knowledge Kairo Cloud Relay.
 * Only validates HMAC auth tags for room admission and forwards opaque AES-256-GCM envelopes.
 */
export function createCloudRelayServer(options = {}) {
  const port = options.port ?? Number(process.env.PORT || 48200);
  const host = options.host ?? "0.0.0.0";

  // roomId -> { authTag, pc: socket|null, phone: socket|null }
  const rooms = new Map();
  const socketMeta = new Map(); // socket -> { roomId, role, msgCount, windowStart }
  const allSockets = new Set();

  function sendJson(socket, obj) {
    if (!socket || socket.destroyed) return;
    socket.write(encodeWsTextFrame(JSON.stringify(obj)));
  }

  function cleanupSocket(socket) {
    allSockets.delete(socket);
    const meta = socketMeta.get(socket);
    if (!meta) return;
    socketMeta.delete(socket);
    const room = rooms.get(meta.roomId);
    if (!room) return;
    if (room[meta.role] === socket) {
      room[meta.role] = null;
      const otherRole = meta.role === "pc" ? "phone" : "pc";
      if (room[otherRole]) {
        sendJson(room[otherRole], { type: "peer_status", peer_online: false, role: meta.role });
      }
    }
    if (!room.pc && !room.phone) {
      rooms.delete(meta.roomId);
    }
  }

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    if (req.method === "GET" && urlPath === "/health") {
      res.writeHead(200, { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff" });
      res.end(JSON.stringify({ ok: true, service: "kairo-cloud-relay", active_rooms: rooms.size }));
      return;
    }
    res.writeHead(426, { "Content-Type": "text/plain" });
    res.end("Kairo Cloud Relay — WebSocket Upgrade Required");
  });

  server.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${accept}`,
        "\r\n",
      ].join("\r\n")
    );

    allSockets.add(socket);
    let pending = Buffer.alloc(0);

    socket.on("data", (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      const { messages, remaining } = decodeWsFrames(pending);
      pending = remaining;

      for (const m of messages) {
        if (m.opcode === 0x08) {
          socket.end();
          return;
        }
        if (m.opcode === 0x09) {
          socket.write(Buffer.from([0x8a, 0x00]));
          continue;
        }
        if (m.opcode !== 0x01) continue;

        let msg;
        try {
          msg = JSON.parse(m.data);
        } catch {
          continue;
        }

        const existing = socketMeta.get(socket);
        if (!existing) {
          if (msg?.type !== "join_room") {
            sendJson(socket, { type: "relay_error", code: 401, error: "Join room first" });
            socket.end();
            return;
          }
          const roomId = String(msg.room_id || "").trim();
          const role = msg.role === "pc" ? "pc" : msg.role === "phone" ? "phone" : "";
          const authTag = String(msg.auth_tag || "").trim();
          if (roomId.length < 8 || roomId.length > 80 || !role || authTag.length !== 64) {
            sendJson(socket, { type: "relay_error", code: 400, error: "Invalid join parameters" });
            socket.end();
            return;
          }

          let room = rooms.get(roomId);
          if (!room) {
            room = { authTag, pc: null, phone: null };
            rooms.set(roomId, room);
          } else if (!timingSafeHexEqual(room.authTag, authTag)) {
            sendJson(socket, { type: "relay_error", code: 403, error: "Invalid room auth tag" });
            socket.end();
            return;
          }

          // Replace stale connection of same role
          if (room[role] && room[role] !== socket) {
            try {
              room[role].end();
            } catch {}
          }
          room[role] = socket;
          socketMeta.set(socket, { roomId, role, msgCount: 0, windowStart: Date.now() });

          const otherRole = role === "pc" ? "phone" : "pc";
          const peerOnline = Boolean(room[otherRole] && !room[otherRole].destroyed);
          sendJson(socket, { type: "joined", room_id: roomId, role, peer_online: peerOnline });
          if (peerOnline) {
            sendJson(room[otherRole], { type: "peer_status", peer_online: true, role });
          }
          continue;
        }

        // Per-socket rate limit
        const now = Date.now();
        if (now - existing.windowStart > 10000) {
          existing.windowStart = now;
          existing.msgCount = 0;
        }
        existing.msgCount += 1;
        if (existing.msgCount > MAX_MSGS_PER_10S) {
          sendJson(socket, { type: "relay_error", code: 429, error: "Rate limit exceeded" });
          continue;
        }

        // Only forward opaque E2E encrypted envelopes (`relay_enc`)
        if (msg?.type === "relay_enc" && typeof msg.iv === "string" && typeof msg.ct === "string") {
          const room = rooms.get(existing.roomId);
          const otherRole = existing.role === "pc" ? "phone" : "pc";
          const target = room?.[otherRole];
          if (target && !target.destroyed) {
            sendJson(target, { type: "relay_enc", iv: msg.iv, ct: msg.ct });
          } else {
            sendJson(socket, { type: "peer_status", peer_online: false, role: otherRole });
          }
        }
      }
    });

    socket.on("close", () => cleanupSocket(socket));
    socket.on("error", () => cleanupSocket(socket));
  });

  return {
    rooms,
    start: () =>
      new Promise((resolve) => {
        server.listen(port, host, () => {
          resolve({ port: server.address().port, host });
        });
      }),
    stop: () =>
      new Promise((resolve) => {
        for (const s of allSockets) s.destroy();
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  const relay = createCloudRelayServer();
  relay.start().then((info) => {
    console.log(`Kairo Zero-Knowledge Cloud Relay listening on ws://${info.host}:${info.port}`);
  });
}
