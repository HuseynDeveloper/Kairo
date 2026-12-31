import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import dgram from "node:dgram";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMintuConnectHost, decodeWsFrames, sanitizeFilename, extractOtpCode } from "./server.mjs";
import { encryptEnvelope, decryptEnvelope } from "./e2e_crypto.mjs";
import { renderDashboardHtml } from "./dashboard.mjs";
import { SUPPORTED_LANGUAGES, TRANSLATIONS } from "./i18n.mjs";

function encodeClientFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const mask = crypto.randomBytes(4);
  const len = payload.length;
  const header =
    len < 126
      ? Buffer.from([0x81, 0x80 | len])
      : Buffer.from([0x81, 0x80 | 126, (len >> 8) & 0xff, len & 0xff]);
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i % 4];
  return Buffer.concat([header, mask, masked]);
}

function connectWs(port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, "127.0.0.1");
    const key = crypto.randomBytes(16).toString("base64");
    let upgraded = false;
    let buf = Buffer.alloc(0);
    const queue = [];
    let waiter = null;

    sock.on("connect", () => {
      sock.write(
        [
          "GET / HTTP/1.1",
          `Host: 127.0.0.1:${port}`,
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Key: ${key}`,
          "Sec-WebSocket-Version: 13",
          "\r\n",
        ].join("\r\n")
      );
    });

    sock.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) return;
        upgraded = true;
        buf = buf.subarray(idx + 4);
        resolve({
          sendJson: (obj) => sock.write(encodeClientFrame(JSON.stringify(obj))),
          nextJson: () =>
            new Promise((res) => {
              if (queue.length > 0) res(queue.shift());
              else waiter = res;
            }),
          close: () => sock.destroy(),
        });
      }
      if (buf.length > 0) {
        const { messages, remaining } = decodeWsFrames(buf);
        buf = remaining;
        for (const m of messages) {
          if (m.opcode === 0x01) {
            const parsed = JSON.parse(m.data);
            if (waiter) {
              const fn = waiter;
              waiter = null;
              fn(parsed);
            } else {
              queue.push(parsed);
            }
          }
        }
      }
    });
    sock.on("error", reject);
  });
}

test("Security: sanitizeFilename blocks path traversal and reserved Windows names", () => {
  assert.equal(sanitizeFilename("../../Windows/System32/evil.exe"), "evil.exe");
  assert.ok(sanitizeFilename("CON.txt").startsWith("drop-"));
  assert.ok(sanitizeFilename("...").startsWith("drop-"));
  assert.equal(sanitizeFilename("hello\0world.txt"), "helloworld.txt");
});

test("Features: Auto-OTP extraction (multi-language) and 25-language dictionary", () => {
  assert.equal(extractOtpCode("Google", "Your verification code is G-482910"), "482910");
  assert.equal(extractOtpCode("Kapital Bank", "Təsdiq kodunuz: 739104. Heç kimə verməyin."), "739104");
  assert.equal(extractOtpCode("Telegram", "Login code: 591-204"), "591204");
  assert.equal(extractOtpCode("Банк", "Код подтверждения 8842 для входа"), "8842");
  assert.equal(extractOtpCode("Store", "Your order total is 2500 AZN in 2026"), null);
  assert.equal(SUPPORTED_LANGUAGES.length, 25);
  for (const lang of SUPPORTED_LANGUAGES) {
    assert.ok(TRANSLATIONS[lang.code], `Missing translation for ${lang.code}`);
  }
});

test("Mintu Connect Host: security auth, rate limit, Find PC/Phone, bidirectional Drop & Disconnect", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-sec-"));
  const host = createMintuConnectHost({
    wsPort: 0,
    httpPort: 0,
    udpPort: 0,
    pin: "424242",
    dropDir: tmpDir,
    enableSystemBridge: false,
  });
  const info = await host.start();

  try {
    // 1. Dashboard + local offline fonts + security headers
    const dashResp = await fetch(`http://127.0.0.1:${info.httpPort}/`);
    assert.equal(dashResp.status, 200);
    assert.equal(dashResp.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(dashResp.headers.get("x-content-type-options"), "nosniff");
    const dashHtml = await dashResp.text();
    assert.ok(dashHtml.includes("424242"));
    assert.ok(dashHtml.includes("Pair your phone"));

    const fontResp = await fetch(`http://127.0.0.1:${info.httpPort}/fonts/inter-400.woff2`);
    assert.equal(fontResp.status, 200);
    assert.equal(fontResp.headers.get("content-type"), "font/woff2");

    // 2. UDP discovery never leaks PIN
    const discovered = await new Promise((resolve, reject) => {
      const sock = dgram.createSocket("udp4");
      const timer = setTimeout(() => {
        try { sock.close(); } catch {}
        reject(new Error("UDP timeout"));
      }, 2000);
      sock.once("message", (msg) => {
        clearTimeout(timer);
        try { sock.close(); } catch {}
        resolve(JSON.parse(msg.toString("utf8")));
      });
      sock.send(Buffer.from("MINTU_CONNECT_DISCOVER"), info.udpPort, "127.0.0.1");
    });
    assert.equal(discovered.type, "mintu_connect_announce");
    assert.equal(discovered.pin, undefined);

    // 3. Unauthenticated upload MUST fail with 401
    const unauthUpload = await fetch(`http://127.0.0.1:${info.httpPort}/upload`, {
      method: "POST",
      headers: { "x-file-name": "evil.txt" },
      body: "nope",
    });
    assert.equal(unauthUpload.status, 401);

    // 4. Unauthenticated WS commands MUST fail with 401
    const client = await connectWs(info.wsPort);
    client.sendJson({ v: 1, type: "lock_pc", payload: {} });
    const unauthWs = await client.nextJson();
    assert.equal(unauthWs.type, "error");
    assert.equal(unauthWs.payload.code, 401);

    // 5. Wrong PIN rejected
    client.sendJson({ v: 1, type: "pair_req", payload: { pin: "000000", device_name: "Pixel 9" } });
    const badAck = await client.nextJson();
    assert.equal(badAck.payload.ok, false);

    // 6. Valid PIN issues 64-char hex session token + pc_stats
    client.sendJson({ v: 1, type: "pair_req", payload: { pin: "424242", device_name: "Pixel 9" } });
    const goodAck = await client.nextJson();
    assert.equal(goodAck.payload.ok, true);
    const token = goodAck.payload.session_token;
    assert.equal(token.length, 64);
    assert.ok(goodAck.payload.pc_stats.ram_total_gb > 0);
    // Drain initial photos_list_req, phone_ls_req & phone_telemetry_req pushed after pair_ack
    const initPhotosReq = await client.nextJson();
    assert.equal(initPhotosReq.type, "photos_list_req");
    const initLsReq = await client.nextJson();
    assert.equal(initLsReq.type, "phone_ls_req");
    const initTelReq = await client.nextJson();
    assert.equal(initTelReq.type, "phone_telemetry_req");

    // Verify Notes Sync, Macros & QR Text endpoint (Protocol Rev 5)
    client.sendJson({ v: 1, type: "notes_sync", payload: { text: "Hello shared note" } });
    const noteAck = await client.nextJson();
    assert.equal(noteAck.type, "notes_ack");
    assert.equal(noteAck.payload.ok, true);

    client.sendJson({ v: 1, type: "macros_req", payload: {} });
    const macrosList = await client.nextJson();
    assert.equal(macrosList.type, "macros_list");
    assert.ok(Array.isArray(macrosList.payload.items) && macrosList.payload.items.length >= 4);

    const qrResp = await fetch(`http://127.0.0.1:${info.httpPort}/api/qr-text?text=hello-kairo`);
    assert.equal(qrResp.status, 200);
    assert.ok((await qrResp.text()).includes("<svg"));

    // 7. Authenticated Find PC, Lock PC, Open URL safety, Presenter, Screen Peek & Photos sync
    client.sendJson({ v: 1, type: "ring_pc", payload: {} });
    const ringAck = await client.nextJson();
    assert.equal(ringAck.type, "find_ack");
    assert.equal(ringAck.payload.action, "ring_pc");

    client.sendJson({ v: 1, type: "lock_pc", payload: {} });
    const lockAck = await client.nextJson();
    assert.equal(lockAck.type, "security_ack");
    assert.equal(lockAck.payload.action, "lock_pc");

    // Reject unsafe URL schemes (file://, javascript:)
    client.sendJson({ v: 1, type: "open_url", payload: { url: "file:///C:/Windows/win.ini" } });
    const badUrl = await client.nextJson();
    assert.equal(badUrl.type, "error");
    assert.equal(badUrl.payload.code, 400);

    client.sendJson({ v: 1, type: "open_url", payload: { url: "https://example.com" } });
    const okUrl = await client.nextJson();
    assert.equal(okUrl.type, "url_ack");
    assert.equal(okUrl.payload.ok, true);

    client.sendJson({ v: 1, type: "presenter", payload: { action: "next" } });
    const presAck = await client.nextJson();
    assert.equal(presAck.type, "presenter_ack");
    assert.equal(presAck.payload.action, "next");

    client.sendJson({ v: 1, type: "peek_screen_req", payload: {} });
    const scrFrame = await client.nextJson();
    assert.equal(scrFrame.type, "pc_screen_frame");

    client.sendJson({ v: 1, type: "quick_action", payload: { action: "screen_off" } });
    const qaAck = await client.nextJson();
    assert.equal(qaAck.type, "security_ack");
    assert.equal(qaAck.payload.action, "screen_off");

    // Auto-OTP notification auto-captures OTP into clipboard
    client.sendJson({
      v: 1,
      type: "notification",
      payload: { app_name: "Bank", title: "SMS", body: "Təsdiq kodunuz: 618492" },
    });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(host.state.lastClipboard, "618492");

    // Camera OCR text sync
    client.sendJson({ v: 1, type: "ocr_text", payload: { text: "Scanned Invoice #99" } });
    const ocrAck = await client.nextJson();
    assert.equal(ocrAck.type, "ocr_ack");
    assert.equal(host.state.lastClipboard, "Scanned Invoice #99");

    // App Volume Mixer session query
    client.sendJson({ v: 1, type: "audio_sessions_req", payload: {} });
    const mixerMsg = await client.nextJson();
    assert.equal(mixerMsg.type, "audio_sessions");
    assert.ok(Array.isArray(mixerMsg.payload.sessions));

    // Guest Web Drop: wrong PIN -> 401, valid PIN -> 200
    const gStart = await (await fetch(`http://127.0.0.1:${info.httpPort}/api/guest-session`, { method: "POST" })).json();
    assert.equal(gStart.ok, true);
    const gBad = await fetch(`http://127.0.0.1:${info.httpPort}/guest/${gStart.id}/upload`, {
      method: "POST",
      headers: { "x-guest-pin": "0000", "x-file-name": "guest.txt" },
      body: "blocked",
    });
    assert.equal(gBad.status, 401);
    const gGood = await fetch(`http://127.0.0.1:${info.httpPort}/guest/${gStart.id}/upload`, {
      method: "POST",
      headers: { "x-guest-pin": gStart.pin, "x-file-name": "guest-iphone.txt" },
      body: "Hello from iPhone browser!",
    });
    assert.equal(gGood.status, 200);
    await fetch(`http://127.0.0.1:${info.httpPort}/api/guest-close`, { method: "POST" });

    // 8. Authenticated Phone -> PC File Upload
    const authUpload = await fetch(`http://127.0.0.1:${info.httpPort}/upload`, {
      method: "POST",
      headers: { "x-file-name": "../../secret-note.txt", "x-mintu-token": token },
      body: "Mintu secure drop",
    });
    assert.equal(authUpload.status, 200);
    const upJson = await authUpload.json();
    assert.equal(upJson.name, "secret-note.txt");
    const fileEvt = await client.nextJson();
    assert.equal(fileEvt.type, "file_received");

    // 9. PC -> Phone File Push & authenticated download
    const pushResp = await fetch(`http://127.0.0.1:${info.httpPort}/api/push-file`, {
      method: "POST",
      headers: { "x-file-name": "from-pc.txt" },
      body: "Hello phone from PC",
    });
    assert.equal(pushResp.status, 200);
    const pushJson = await pushResp.json();
    const offerEvt = await client.nextJson();
    assert.equal(offerEvt.type, "pc_file_offer");
    assert.equal(offerEvt.payload.id, pushJson.id);

    const noTokenDl = await fetch(`http://127.0.0.1:${info.httpPort}/pc-drop/${pushJson.id}`);
    assert.equal(noTokenDl.status, 401);

    const okDl = await fetch(`http://127.0.0.1:${info.httpPort}/pc-drop/${pushJson.id}`, {
      headers: { "x-mintu-token": token },
    });
    assert.equal(okDl.status, 200);
    assert.equal(await okDl.text(), "Hello phone from PC");

    // 10. PC -> Phone Ring & Disconnect revokes token immediately
    await fetch(`http://127.0.0.1:${info.httpPort}/api/ring-phone`, { method: "POST" });
    const ringPhoneEvt = await client.nextJson();
    assert.equal(ringPhoneEvt.type, "ring_phone");

    const discResp = await fetch(`http://127.0.0.1:${info.httpPort}/api/disconnect`, { method: "POST" });
    assert.equal(discResp.status, 200);
    const discEvt = await client.nextJson();
    assert.equal(discEvt.type, "disconnected");

    // Old token MUST be revoked immediately after disconnect
    const revokedUpload = await fetch(`http://127.0.0.1:${info.httpPort}/upload`, {
      method: "POST",
      headers: { "x-file-name": "after-revoke.txt", "x-mintu-token": token },
      body: "blocked",
    });
    assert.equal(revokedUpload.status, 401);
    client.close();
  } finally {
    await host.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Security: PIN brute-force rate limiting locks out after 5 failed attempts", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-rl-"));
  const host = createMintuConnectHost({
    wsPort: 0,
    httpPort: 0,
    udpPort: null,
    pin: "987654",
    dropDir: tmpDir,
    enableSystemBridge: false,
  });
  const info = await host.start();
  try {
    const client = await connectWs(info.wsPort);
    for (let i = 0; i < 5; i++) {
      client.sendJson({ v: 1, type: "pair_req", payload: { pin: "111111" } });
      const res = await client.nextJson();
      assert.equal(res.payload.ok, false);
    }
    // 6th attempt even with valid PIN is blocked by rate limit
    client.sendJson({ v: 1, type: "pair_req", payload: { pin: "987654" } });
    const locked = await client.nextJson();
    assert.equal(locked.payload.ok, false);
    assert.ok(String(locked.payload.error).includes("Too many failed attempts"));
    client.close();
  } finally {
    await host.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Dashboard UI: inline script boots without errors and renders Connected SSE state", () => {
  const html = renderDashboardHtml({
    hostName: "Studio-PC",
    lanIp: "192.168.1.42",
    wsPort: 48101,
    httpPort: 48102,
    pin: "482916",
    qrSvg: "<svg/>",
  });
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m && m[1], "Dashboard HTML must include inline script");

  const els = new Map();
  const makeEl = (id = "") => {
    const classes = new Set();
    return {
      id,
      textContent: "",
      innerHTML: "",
      value: "",
      placeholder: "",
      title: "",
      disabled: true,
      style: {},
      _attrs: { "data-pin": "482916" },
      _classes: classes,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, f) => {
          if (f === undefined) {
            if (classes.has(c)) classes.delete(c);
            else classes.add(c);
          } else if (f) classes.add(c);
          else classes.delete(c);
        },
        contains: (c) => classes.has(c),
      },
      getAttribute(k) {
        return this._attrs[k] || "";
      },
      setAttribute(k, v) {
        this._attrs[k] = String(v);
      },
      addEventListener() {},
      querySelector() {
        return makeEl();
      },
      querySelectorAll() {
        return [];
      },
      focus() {},
      click() {},
    };
  };
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeEl(id));
    return els.get(id);
  };
  let esInstance = null;
  const ctx = {
    document: {
      readyState: "complete",
      activeElement: null,
      documentElement: makeEl("html"),
      getElementById: getEl,
      querySelector: () => makeEl(),
      querySelectorAll: () => [],
      addEventListener() {},
    },
    window: { addEventListener() {} },
    navigator: {},
    setTimeout,
    clearTimeout,
    EventSource: class {
      constructor(u) {
        this.url = u;
        esInstance = this;
      }
    },
    fetch: async () => ({ ok: true, text: async () => "<svg/>" }),
    console,
    Set,
    Date,
    JSON,
    String,
    Number,
    Boolean,
    Math,
    Array,
    encodeURIComponent,
  };
  const fn = new Function(...Object.keys(ctx), m[1]);
  fn(...Object.values(ctx));
  assert.equal(esInstance?.url, "/events");

  // Open custom language popover and ensure SSE tick does NOT close it
  getEl("lang-popover").classList.remove("hidden");
  esInstance.onmessage({
    data: JSON.stringify({
      pairedCount: 1,
      connectedDeviceName: "Pixel 9",
      connectionMode: "LAN",
      pin: "482916",
      lang: "en",
      devices: [{ device_id: "d1", device_name: "Pixel 9", transport: "LAN" }],
      activeDeviceId: "d1",
      lastHeartbeat: { battery_percent: 88, is_charging: true },
      recentNotifications: [],
      receivedFiles: [],
      phonePhotos: [],
      phoneFiles: [],
      customMacros: [{ id: "m1", label: "Lock PC", action: "lock_pc", arg: "" }],
      trustedDevices: [{ device_id: "d1", device_name: "Pixel 9", last_seen: Date.now() }],
      cloud: { enabled: false, connected: false, peerOnline: false, relayUrl: "" },
    }),
  });
  assert.equal(getEl("sidebar-status").textContent, "Connected");
  assert.equal(getEl("sidebar-device").textContent, "Pixel 9");
  assert.equal(getEl("pair-banner")._classes.has("hidden"), true);
  assert.equal(getEl("btn-send-clip").disabled, false);
  assert.equal(getEl("lang-popover")._classes.has("hidden"), false);
});

test("Protocol Rev 6: LAN AES-256-GCM encryption, AnyDesk Remote Desktop & Bidirectional Companion PWA", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-rev6-"));
  const host = createMintuConnectHost({
    wsPort: 0,
    httpPort: 0,
    udpPort: null,
    pin: "314159",
    dropDir: tmpDir,
    configPath: null,
    enableSystemBridge: false,
  });
  const info = await host.start();
  try {
    // 1. LAN AES-256-GCM encrypted WS frame + AnyDesk Remote Desktop
    const client = await connectWs(info.wsPort);
    client.sendJson({ v: 1, type: "pair_req", payload: { pin: "314159", device_name: "Pixel 9" } });
    const ack = await client.nextJson();
    assert.equal(ack.payload.ok, true);
    assert.equal(ack.payload.lan_e2e_supported, true);
    const token = ack.payload.session_token;
    const pcDevId = ack.payload.device_id;
    // Drain initial 3 requests
    await client.nextJson();
    await client.nextJson();
    await client.nextJson();

    // Send encrypted LAN frame (pc_remote_start)
    const encReq = encryptEnvelope(token, pcDevId, { v: 1, type: "pc_remote_start", payload: {} });
    client.sendJson({ type: "lan_enc", iv: encReq.iv, ct: encReq.ct });
    const encResp = await client.nextJson();
    assert.equal(encResp.type, "lan_enc");
    const decResp = decryptEnvelope(token, pcDevId, encResp);
    assert.equal(decResp.type, "pc_remote_ack");
    assert.equal(decResp.payload.ok, true);
    assert.equal(host.state.remoteControlBy, "Pixel 9");
    client.close();

    // 2. Bidirectional Companion PWA (iPhone/Mac)
    const gCreate = await (await fetch(`http://127.0.0.1:${info.httpPort}/api/guest-session`, { method: "POST" })).json();
    assert.equal(gCreate.ok, true);
    const badPin = await fetch(`http://127.0.0.1:${info.httpPort}/guest/${gCreate.id}/state`, {
      headers: { "x-guest-pin": "0000" },
    });
    assert.equal(badPin.status, 401);

    const clipPost = await fetch(`http://127.0.0.1:${info.httpPort}/guest/${gCreate.id}/clipboard`, {
      method: "POST",
      headers: { "x-guest-pin": gCreate.pin, "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Hello from iPhone Safari" }),
    });
    assert.equal(clipPost.status, 200);
    const gState = await (await fetch(`http://127.0.0.1:${info.httpPort}/guest/${gCreate.id}/state`, {
      headers: { "x-guest-pin": gCreate.pin },
    })).json();
    assert.equal(gState.lastClipboard, "Hello from iPhone Safari");
  } finally {
    await host.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Protocol Rev 7: Multi-Monitor, High-FPS Config, Auto-Sync, Previewer, Phone Mkdir/Rename & Audio", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-rev7-"));
  const host = createMintuConnectHost({
    wsPort: 0,
    httpPort: 0,
    udpPort: null,
    pin: "271828",
    dropDir: tmpDir,
    configPath: null,
    enableSystemBridge: false,
  });
  const info = await host.start();
  try {
    const client = await connectWs(info.wsPort);
    client.sendJson({ v: 1, type: "pair_req", payload: { pin: "271828", device_name: "Pixel 9" } });
    const ack = await client.nextJson();
    assert.equal(ack.payload.ok, true);
    const token = ack.payload.session_token;
    const pcDevId = ack.payload.device_id;
    const recvDec = async () => {
      const m = await client.nextJson();
      return m.type === "lan_enc" ? decryptEnvelope(token, pcDevId, m) : m;
    };
    const sendEnc = (type, payload) => {
      const env = encryptEnvelope(token, pcDevId, { v: 1, type, payload });
      client.sendJson({ type: "lan_enc", iv: env.iv, ct: env.ct });
    };
    // Drain initial 3 requests
    await recvDec();
    await recvDec();
    await recvDec();

    // 1. Multi-Monitor + High-FPS Remote Config
    sendEnc("pc_remote_config", { monitor_index: 1, fps: 30, quality: 60 });
    const monMsg = await recvDec();
    assert.equal(monMsg.type, "pc_monitors");
    assert.equal(host.state.remoteStreamConfig.fps, 30);
    assert.equal(host.state.remoteStreamConfig.monitorIndex, 1);

    // 2. Bidirectional Audio: PC Audio Start & Phone Mic Chunk
    sendEnc("pc_audio_start", {});
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(host.state.pcAudioActive, true);
    sendEnc("mic_audio_chunk", { pcm_b64: Buffer.alloc(64).toString("base64"), rms: 0.42 });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(host.state.micActive, true);
    assert.ok(host.state.micLevel > 0.4);

    // 3. Instant In-App File Previewer (local + phone RAM cache)
    fs.writeFileSync(path.join(tmpDir, "notes.md"), "# Kairo Preview Test", "utf8");
    const locPrev = await fetch(`http://127.0.0.1:${info.httpPort}/api/preview-local?name=notes.md`);
    assert.equal(locPrev.status, 200);
    assert.equal(await locPrev.text(), "# Kairo Preview Test");

    sendEnc("phone_preview_data", {
      path: "Download/hello.txt",
      name: "hello.txt",
      data_b64: Buffer.from("Phone Preview OK", "utf8").toString("base64"),
    });
    await new Promise((r) => setTimeout(r, 40));
    const phPrev = await fetch(`http://127.0.0.1:${info.httpPort}/api/phone-preview-blob`);
    assert.equal(phPrev.status, 200);
    assert.equal(await phPrev.text(), "Phone Preview OK");

    // 4. Auto-Sync Folder Upload + Download over LAN HTTP
    const syncUp = await fetch(`http://127.0.0.1:${info.httpPort}/sync-upload`, {
      method: "POST",
      headers: { "x-mintu-token": token, "x-file-name": "sync-doc.txt" },
      body: Buffer.from("Synced from Phone", "utf8"),
    });
    assert.equal(syncUp.status, 200);
    const syncDown = await fetch(`http://127.0.0.1:${info.httpPort}/sync-file/sync-doc.txt`, {
      headers: { "x-mintu-token": token },
    });
    assert.equal(syncDown.status, 200);
    assert.equal(await syncDown.text(), "Synced from Phone");

    // 5. Direct Phone Storage Mkdir & Rename dispatch
    await fetch(`http://127.0.0.1:${info.httpPort}/api/phone-mkdir`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: "Download", name: "WorkDocs" }),
    });
    const mkMsg = await recvDec();
    assert.equal(mkMsg.type, "phone_mkdir_req");
    assert.equal(mkMsg.payload.name, "WorkDocs");

    // 6. Quick Snippets, Vault 30s, Focus Mode, Proximity Lock, Shortcuts & Window Switcher
    const snipRes = await (await fetch(`http://127.0.0.1:${info.httpPort}/api/snippets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "add", label: "Email", text: "dev@kairo.app" }),
    })).json();
    assert.equal(snipRes.ok, true);
    assert.equal(snipRes.snippets.length, 1);
    const snipPush = await recvDec();
    assert.equal(snipPush.type, "snippets_list");

    await fetch(`http://127.0.0.1:${info.httpPort}/api/send-clipboard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "TopSecret123", ephemeralSec: 30, sendAll: true }),
    });
    const vaultMsg = await recvDec();
    assert.equal(vaultMsg.type, "clipboard_sync");
    assert.equal(vaultMsg.payload.ephemeral_sec, 30);
    assert.ok(!host.state.clipboardHistory.some((h) => h.text === "TopSecret123"));

    sendEnc("focus_mode_set", { enabled: true });
    const fmMsg = await recvDec();
    assert.equal(fmMsg.type, "focus_mode_sync");
    assert.equal(fmMsg.payload.enabled, true);

    sendEnc("pc_windows_req", {});
    const winMsg = await recvDec();
    assert.equal(winMsg.type, "pc_windows");
    assert.ok(Array.isArray(winMsg.payload.items));

    // 7. Settings: Notification App Filter (Blacklist) + Custom Download Dir + Persistent Files
    await fetch(`http://127.0.0.1:${info.httpPort}/api/muted-apps`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "add", appName: "NoisyGame" }),
    });
    const beforeNotifs = host.state.recentNotifications.length;
    sendEnc("notification", { app_name: "NoisyGame", title: "Buy gems!", body: "Sale" });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(host.state.recentNotifications.length, beforeNotifs);

    const customDir = path.join(tmpDir, "CustomDrops");
    fs.mkdirSync(customDir, { recursive: true });
    fs.writeFileSync(path.join(customDir, "existing.txt"), "persisted", "utf8");
    const dirRes = await (await fetch(`http://127.0.0.1:${info.httpPort}/api/download-dir`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: customDir }),
    })).json();
    assert.equal(dirRes.ok, true);
    assert.ok(host.state.receivedFiles.some((f) => f.name === "existing.txt"));

    client.close();
  } finally {
    await host.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
