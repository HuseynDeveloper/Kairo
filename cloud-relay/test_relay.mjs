import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCloudRelayServer } from "./server.mjs";
import { createMintuConnectHost } from "../pc-host/server.mjs";
import {
  computeRoomAuthTag,
  encryptEnvelope,
  decryptEnvelope,
} from "../pc-host/e2e_crypto.mjs";

function waitForWsOpen(ws) {
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
}

function nextWsMessage(ws) {
  return new Promise((resolve) => {
    ws.addEventListener(
      "message",
      (ev) => resolve(JSON.parse(String(ev.data))),
      { once: true }
    );
  });
}

test("Cloud Relay E2E: AES-256-GCM remote Ring PC, Lock PC, Clipboard, Cloud File Drop & Tamper Rejection", async () => {
  const relay = createCloudRelayServer({ port: 0, host: "127.0.0.1" });
  const relayInfo = await relay.start();
  const relayUrl = `ws://127.0.0.1:${relayInfo.port}`;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mintu-cloud-e2e-"));
  const host = createMintuConnectHost({
    wsPort: 0,
    httpPort: 0,
    udpPort: null,
    pin: "555666",
    dropDir: tmpDir,
    configPath: null,
    relayUrl,
    enableSystemBridge: false,
  });
  const hostInfo = await host.start();

  try {
    // Wait briefly for PC Host to join its Cloud Relay room
    await new Promise((r) => setTimeout(r, 250));
    const health = await (await fetch(`http://127.0.0.1:${hostInfo.httpPort}/health`)).json();
    assert.equal(health.protocol_rev, 5);
    assert.equal(health.cloud_connected, true);

    // 1. Intruder with wrong HMAC auth tag MUST be rejected with 403
    const intruder = new globalThis.WebSocket(`${relayUrl}?room=${host.roomId}`);
    await waitForWsOpen(intruder);
    intruder.send(
      JSON.stringify({
        type: "join_room",
        room_id: host.roomId,
        role: "phone",
        auth_tag: "0".repeat(64),
      })
    );
    const rej = await nextWsMessage(intruder);
    assert.equal(rej.type, "relay_error");
    assert.equal(rej.code, 403);
    intruder.close();

    // 2. Legitimate phone joins over Cloud Relay using HMAC(roomSecret)
    const phone = new globalThis.WebSocket(`${relayUrl}?room=${host.roomId}`);
    await waitForWsOpen(phone);
    phone.send(
      JSON.stringify({
        type: "join_room",
        room_id: host.roomId,
        role: "phone",
        auth_tag: computeRoomAuthTag(host.roomSecret, host.roomId),
      })
    );
    const joined = await nextWsMessage(phone);
    assert.equal(joined.type, "joined");
    assert.equal(joined.peer_online, true);

    // 3. Send E2E encrypted cloud_hello
    phone.send(
      JSON.stringify(
        encryptEnvelope(host.roomSecret, host.roomId, {
          v: 1,
          type: "cloud_hello",
          payload: { device_id: "phone-4g", device_name: "Pixel 9", platform: "android" },
        })
      )
    );
    const ackEnv = await nextWsMessage(phone);
    assert.equal(ackEnv.type, "relay_enc");
    const ack = decryptEnvelope(host.roomSecret, host.roomId, ackEnv);
    assert.equal(ack.type, "cloud_ack");
    assert.equal(ack.payload.ok, true);

    // 4. Send E2E encrypted Ring PC + Lock PC remotely over Cloud
    phone.send(
      JSON.stringify(
        encryptEnvelope(host.roomSecret, host.roomId, {
          v: 1,
          type: "ring_pc",
          payload: {},
        })
      )
    );
    const ringAck = decryptEnvelope(host.roomSecret, host.roomId, await nextWsMessage(phone));
    assert.equal(ringAck.type, "find_ack");
    assert.equal(ringAck.payload.action, "ring_pc");

    phone.send(
      JSON.stringify(
        encryptEnvelope(host.roomSecret, host.roomId, {
          v: 1,
          type: "lock_pc",
          payload: {},
        })
      )
    );
    const lockAck = decryptEnvelope(host.roomSecret, host.roomId, await nextWsMessage(phone));
    assert.equal(lockAck.type, "security_ack");
    assert.equal(lockAck.payload.action, "lock_pc");

    // 5. E2E Cloud File Drop
    phone.send(
      JSON.stringify(
        encryptEnvelope(host.roomSecret, host.roomId, {
          v: 1,
          type: "cloud_file_drop",
          payload: {
            name: "away-from-home.txt",
            data_b64: Buffer.from("Encrypted 4G file").toString("base64"),
          },
        })
      )
    );
    const fileAck = decryptEnvelope(host.roomSecret, host.roomId, await nextWsMessage(phone));
    assert.equal(fileAck.type, "file_received");
    assert.equal(fileAck.payload.name, "away-from-home.txt");
    assert.equal(fs.readFileSync(path.join(tmpDir, "away-from-home.txt"), "utf8"), "Encrypted 4G file");

    // 6. Tampered ciphertext MUST be rejected by GCM auth tag
    const tampered = encryptEnvelope(host.roomSecret, host.roomId, {
      v: 1,
      type: "clipboard_sync",
      payload: { text: "tampered" },
    });
    const rawCt = Buffer.from(tampered.ct, "base64");
    rawCt[0] ^= 0xff;
    tampered.ct = rawCt.toString("base64");
    phone.send(JSON.stringify(tampered));
    await new Promise((r) => setTimeout(r, 120));
    assert.notEqual(host.state.lastClipboard, "tampered");

    phone.close();
  } finally {
    await host.stop();
    await relay.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
