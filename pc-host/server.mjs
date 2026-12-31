import http from "node:http";
import dgram from "node:dgram";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { renderDashboardHtml } from "./dashboard.mjs";
import { renderCompanionPwaHtml } from "./companion_pwa.mjs";
import { isSupportedLanguage } from "./i18n.mjs";
import {
  generateRoomCredentials,
  computeRoomAuthTag,
  encryptEnvelope,
  decryptEnvelope,
} from "./e2e_crypto.mjs";
import {
  writeSystemClipboard,
  readSystemClipboard,
  triggerMediaAction,
  openSafeUrlOnPc,
  capturePcScreenJpeg,
  openDropFolder,
  lockPc,
  sleepPc,
  turnOffMonitor,
  scheduleShutdownPc,
  cancelShutdownPc,
  ringPc,
  stopRingPc,
  showWindowsToast,
  getSystemStats,
  sendMouseMove,
  sendMouseClick,
  sendMouseScroll,
  sendNormalizedMouseMove,
  sendNormalizedMouseClick,
  listPcMonitors,
  getCachedMonitor,
  startScreenStream,
  stopScreenStream,
  startPcAudioStream,
  stopPcAudioStream,
  sendAnnotationStroke,
  clearAnnotations,
  stopAnnotationOverlay,
  sendKeyboardText,
  sendSpecialKey,
  sendKeyCombo,
  enableUsbReverseTunnel,
  listOpenWindows,
  controlWindowByPid,
  isFullscreenFocusActive,
  pickDownloadFolderDialog,
  getSystemIntegrationStatus,
  setSystemAutostart,
  setExplorerContextMenu,
  triggerFirewallAllow,
  stopInputHelper,
  listAudioSessions,
  setAppAudioVolume,
  getMasterAudio,
  setMasterAudio,
  getNowPlayingMedia,
  getExtendedSystemStats,
  readClipboardImagePng,
  writeClipboardImage,
  runSafePcMacro,
} from "./win_bridge.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const PROTOCOL_REV = 7;
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_STREAM_UPLOAD_BYTES = 8 * 1024 * 1024 * 1024; // 8 GB streaming directly to disk!
const MAX_CLOUD_FILE_BYTES = 1.4 * 1024 * 1024;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_FAILED_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 60 * 1000;
const GUEST_TTL_MS = 5 * 60 * 1000;

const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

const PKG_VERSION = (() => {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
    return raw.version || "1.1.0";
  } catch {
    return "1.1.0";
  }
})();

const FONT_FILES = {
  "inter-400.woff2": path.join(__dirname, "node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2"),
  "inter-500.woff2": path.join(__dirname, "node_modules/@fontsource/inter/files/inter-latin-500-normal.woff2"),
  "inter-600.woff2": path.join(__dirname, "node_modules/@fontsource/inter/files/inter-latin-600-normal.woff2"),
  "inter-ext-400.woff2": path.join(__dirname, "node_modules/@fontsource/inter/files/inter-latin-ext-400-normal.woff2"),
  "inter-ext-500.woff2": path.join(__dirname, "node_modules/@fontsource/inter/files/inter-latin-ext-500-normal.woff2"),
  "inter-ext-600.woff2": path.join(__dirname, "node_modules/@fontsource/inter/files/inter-latin-ext-600-normal.woff2"),
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self' blob:; font-src 'self'; connect-src 'self'",
};

function guessMimeType(fileName) {
  const ext = path.extname(String(fileName || "")).toLowerCase();
  const map = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
    ".json": "text/plain; charset=utf-8",
    ".js": "text/plain; charset=utf-8",
    ".mjs": "text/plain; charset=utf-8",
    ".ts": "text/plain; charset=utf-8",
    ".py": "text/plain; charset=utf-8",
    ".rs": "text/plain; charset=utf-8",
    ".kt": "text/plain; charset=utf-8",
    ".dart": "text/plain; charset=utf-8",
    ".html": "text/plain; charset=utf-8",
    ".css": "text/plain; charset=utf-8",
    ".csv": "text/plain; charset=utf-8",
    ".log": "text/plain; charset=utf-8",
    ".xml": "text/plain; charset=utf-8",
    ".yaml": "text/plain; charset=utf-8",
    ".yml": "text/plain; charset=utf-8",
  };
  return map[ext] || "application/octet-stream";
}

export function timingSafeEqualStr(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function sanitizeFilename(rawName) {
  let base = path.basename(String(rawName || "")).replace(/\0/g, "");
  base = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim();
  while (base.startsWith(".")) base = base.slice(1);
  if (!base || base === "." || base === ".." || RESERVED_WIN_NAMES.test(base)) {
    base = `drop-${Date.now()}.bin`;
  }
  if (base.length > 140) {
    const ext = path.extname(base).slice(0, 16);
    base = base.slice(0, 140 - ext.length) + ext;
  }
  return base;
}

export function resolveSafeChild(baseDir, fileName) {
  const safe = sanitizeFilename(fileName);
  const root = path.resolve(baseDir);
  const target = path.resolve(root, safe);
  if (!target.startsWith(root + path.sep)) {
    throw new Error("Path traversal blocked");
  }
  return { safeName: safe, fullPath: target };
}

export function isLoopbackAddress(addr) {
  const a = String(addr || "");
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}

export function isValidHttpUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidRelayUrl(raw) {
  if (!raw) return true;
  try {
    const u = new URL(String(raw).trim());
    return u.protocol === "wss:" || u.protocol === "ws:";
  } catch {
    return false;
  }
}

const OTP_CONTEXT_RE =
  /(?:^|[^\p{L}\p{N}])(otp|code|kod|kodu|kodunuz|pin|verify|verification|təsdiq|tesdiq|doğrulama|dogrulama|код|подтвержд\p{L}*|2fa|passcode|login|giriş|giris|security|şifrə|sifre|one[- ]time|auth)(?:$|[^\p{L}\p{N}])/iu;

/** Extracts a 4-8 digit OTP / 2FA verification code only when OTP context keywords are present. */
export function extractOtpCode(title, body) {
  const full = `${String(title || "")} ${String(body || "")}`.trim();
  if (!full || !OTP_CONTEXT_RE.test(full)) return null;
  // Strip currency amounts & URLs to avoid false matches
  const cleaned = full.replace(/https?:\/\/\S+/g, " ").replace(/\b\d+[.,]\d+\s?(azn|usd|eur|try|rub|\$|€|₺)/gi, " ");
  // Match G-123456 or standalone 4-8 digits (or 3-3 dashed like 482-910)
  const gMatch = cleaned.match(/\bG-(\d{4,8})\b/);
  if (gMatch) return gMatch[1];
  const dashMatch = cleaned.match(/\b(\d{3})-(\d{3})\b/);
  if (dashMatch) return `${dashMatch[1]}${dashMatch[2]}`;
  const matches = cleaned.match(/(?<![\d+.-])\b(\d{4,8})\b(?![\d-]|(?:\.\d))/g);
  if (!matches) return null;
  for (const m of matches) {
    if (/^(19\d\d|20[0-3]\d)$/.test(m)) continue; // skip calendar years
    return m;
  }
  return null;
}

export function encodeWsTextFrame(text) {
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

export function decodeWsFrames(buffer) {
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

    if (payloadLen > MAX_JSON_BYTES) {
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
      for (let i = 0; i < raw.length; i++) {
        raw[i] ^= maskKey[i % 4];
      }
    }

    offset = cursor + payloadLen;
    if (opcode === 0x08) {
      messages.push({ opcode: 0x08, data: "" });
    } else if (opcode === 0x01 || opcode === 0x09 || opcode === 0x0a) {
      messages.push({ opcode, data: raw.toString("utf8") });
    }
  }

  return { messages, remaining: buffer.subarray(offset) };
}

const VIRTUAL_IFACE_RE =
  /vethernet|vmware|vmnet|virtualbox|vbox|wsl|hyper-v|docker|tailscale|zerotier|hamachi|loopback|tunnel|teredo|bluetooth|pseudo|npcap|vpn/i;
const WIFI_IFACE_RE = /wi-?fi|wlan|wireless|беспровод|en0/i;
const ETH_IFACE_RE = /ethernet|eth\d|enp|eno/i;

function isPrivateIpv4(ip) {
  return (
    ip.startsWith("192.168.") ||
    ip.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
}

export function getLanNetworkInfo() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const net of list || []) {
      if (net.family !== "IPv4" || net.internal) continue;
      if (net.address.startsWith("169.254.")) continue;
      let score = 0;
      if (VIRTUAL_IFACE_RE.test(name)) score -= 1000;
      if (WIFI_IFACE_RE.test(name)) score += 100;
      else if (ETH_IFACE_RE.test(name)) score += 50;
      if (isPrivateIpv4(net.address)) score += 20;
      if (net.address.endsWith(".1")) score -= 10;
      candidates.push({ name, address: net.address, mac: net.mac || "", score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const ip =
    process.env.MINTU_HOST_IP && process.env.MINTU_HOST_IP.trim()
      ? process.env.MINTU_HOST_IP.trim()
      : (best?.address || "127.0.0.1");
  const mac = best?.mac && best.mac !== "00:00:00:00:00:00" ? best.mac.toUpperCase() : "";
  return { lanIp: ip, macAddress: mac };
}

export function getLanIpv4() {
  return getLanNetworkInfo().lanIp;
}

export function generateQrSvg(text, bg = "#FFFFFF", fg = "#1D1D1F") {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const margin = 3;
  const total = size + margin * 2;
  let rects = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.modules.get(r, c)) {
        rects += `<rect x="${c + margin}" y="${r + margin}" width="1" height="1" fill="${fg}"/>`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${bg}"/>${rects}</svg>`;
}

function generatePin(digits = 6) {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

const DEFAULT_MACROS = [
  { id: "m-vscode", label: "Open VS Code", action: "open_app", arg: "vscode" },
  { id: "m-term", label: "Open Terminal", action: "open_app", arg: "terminal" },
  { id: "m-shot", label: "Screenshot to Phone", action: "screenshot_to_phone", arg: "" },
  { id: "m-mute", label: "Toggle PC Mute", action: "mute_master", arg: "" },
  { id: "m-lock", label: "Lock PC", action: "lock_pc", arg: "" },
];

function loadOrCreateConfig(configPath, envRelayUrl) {
  let saved = {};
  if (configPath && fs.existsSync(configPath)) {
    try {
      saved = JSON.parse(fs.readFileSync(configPath, "utf8"));
    } catch {}
  }
  const creds = saved.roomId && saved.roomSecret ? saved : generateRoomCredentials();
  const cfg = {
    deviceId: saved.deviceId || crypto.randomUUID(),
    roomId: creds.roomId,
    roomSecret: creds.roomSecret,
    relayUrl: envRelayUrl !== undefined ? envRelayUrl : (saved.relayUrl || ""),
    autoClipboard: Boolean(saved.autoClipboard),
    autoOtp: saved.autoOtp !== false,
    theme: saved.theme === "dark" ? "dark" : "light",
    lang: isSupportedLanguage(saved.lang) ? saved.lang : "en",
    sharedNotes: typeof saved.sharedNotes === "string" ? saved.sharedNotes.slice(0, 65536) : "",
    trustedDevices: Array.isArray(saved.trustedDevices) ? saved.trustedDevices.slice(0, 30) : [],
    backedUpPhotoIds: Array.isArray(saved.backedUpPhotoIds) ? saved.backedUpPhotoIds.slice(-500) : [],
    automations: {
      batteryFullAlert: saved.automations?.batteryFullAlert !== false,
      autoPhotoBackup: Boolean(saved.automations?.autoPhotoBackup),
      autoSyncFolder: Boolean(saved.automations?.autoSyncFolder),
      proximityAutoLock: Boolean(saved.automations?.proximityAutoLock),
      focusMode: Boolean(saved.automations?.focusMode),
      autoFocusFullscreen: saved.automations?.autoFocusFullscreen !== false,
      lanEncryption: saved.automations?.lanEncryption !== false,
    },
    snippets: Array.isArray(saved.snippets) ? saved.snippets.slice(0, 30) : [],
    customDropDir: typeof saved.customDropDir === "string" ? saved.customDropDir.trim().slice(0, 300) : "",
    mutedNotificationApps: Array.isArray(saved.mutedNotificationApps)
      ? saved.mutedNotificationApps.map((s) => String(s).trim().toLowerCase()).filter(Boolean).slice(0, 60)
      : [],
    customMacros:
      Array.isArray(saved.customMacros) && saved.customMacros.length > 0
        ? saved.customMacros.slice(0, 24)
        : DEFAULT_MACROS.map((m) => ({ ...m })),
  };
  if (configPath) {
    try {
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), { mode: 0o600 });
    } catch {}
  }
  return cfg;
}

function renderGuestDropPage({ hostName, guestId, expiresAt }) {
  const esc = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const remainMin = Math.max(1, Math.ceil((expiresAt - Date.now()) / 60000));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Kairo — Guest Drop</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #F5F5F7; color: #1D1D1F; padding: 24px 16px; }
  .card { max-width: 440px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5E5EA; border-radius: 10px; padding: 22px; display: flex; flex-direction: column; gap: 14px; }
  h1 { font-size: 19px; font-weight: 600; }
  p { font-size: 13.5px; color: #6E6E73; }
  input[type=text], input[type=file] { width: 100%; padding: 10px 12px; border: 1px solid #E5E5EA; border-radius: 8px; font-size: 14px; }
  button { background: #0A66FF; color: #FFFFFF; border: none; border-radius: 8px; padding: 11px 16px; font-size: 14px; font-weight: 500; cursor: pointer; }
  button:disabled { opacity: 0.5; }
  .msg { font-size: 13px; color: #1F9D55; min-height: 18px; }
  .msg.err { color: #DC2626; }
</style>
</head>
<body>
  <div class="card">
    <h1>Send files to ${esc(hostName)}</h1>
    <p>Temporary Guest Drop link (valid ~${remainMin} min). Enter the 4-digit Guest PIN shown on PC.</p>
    <input type="text" id="gpin" inputmode="numeric" maxlength="4" placeholder="4-digit Guest PIN" />
    <input type="file" id="gfile" />
    <button id="gsend">Upload to PC</button>
    <div class="msg" id="gmsg"></div>
  </div>
  <script>
    const btn = document.getElementById("gsend");
    const msg = document.getElementById("gmsg");
    btn.addEventListener("click", async () => {
      const pin = document.getElementById("gpin").value.trim();
      const file = document.getElementById("gfile").files[0];
      if (!pin || !file) { msg.className = "msg err"; msg.textContent = "Enter PIN and select a file."; return; }
      btn.disabled = true; msg.className = "msg"; msg.textContent = "Uploading...";
      try {
        const resp = await fetch("/guest/${esc(guestId)}/upload", {
          method: "POST",
          headers: { "x-guest-pin": pin, "x-file-name": encodeURIComponent(file.name) },
          body: file
        });
        const j = await resp.json().catch(() => ({}));
        if (resp.ok) { msg.className = "msg"; msg.textContent = "Sent " + (j.name || file.name) + "!"; }
        else { msg.className = "msg err"; msg.textContent = j.error || "Upload failed"; }
      } catch (e) { msg.className = "msg err"; msg.textContent = "Network error"; }
      finally { btn.disabled = false; }
    });
  </script>
</body>
</html>`;
}

export function createMintuConnectHost(options = {}) {
  const wsPort = options.wsPort ?? 48101;
  const httpPort = options.httpPort ?? 48102;
  const udpPort = options.udpPort ?? 48100;
  const enableSystemBridge = options.enableSystemBridge ?? true;
  const enforceLoopbackDashboard = options.enforceLoopbackDashboard ?? true;
  const trayMode = process.env.MINTU_TRAY_ACTIVE === "1";
  const defaultConfigDir =
    process.platform === "win32"
      ? path.join(process.env.APPDATA || os.homedir(), "Kairo")
      : path.join(os.homedir(), ".config", "kairo");
  const configPath =
    options.configPath === null
      ? null
      : (options.configPath ?? path.join(defaultConfigDir, "config.json"));

  const cfg = loadOrCreateConfig(configPath, options.relayUrl ?? process.env.MINTU_RELAY_URL);
  let currentPin = options.pin ?? generatePin(6);
  let stopped = false;

  const defaultDropDir = path.join(os.homedir(), "Downloads", "Kairo");
  let dropDir = options.dropDir ?? (cfg.customDropDir || defaultDropDir);
  let photoBackupDir = path.join(dropDir, "PhotoBackup");
  let syncDir = path.join(dropDir, "Sync");
  let sentDir = path.join(dropDir, ".sent");
  try {
    fs.mkdirSync(dropDir, { recursive: true });
    fs.mkdirSync(photoBackupDir, { recursive: true });
    fs.mkdirSync(syncDir, { recursive: true });
    fs.mkdirSync(sentDir, { recursive: true });
  } catch {
    dropDir = defaultDropDir;
    photoBackupDir = path.join(dropDir, "PhotoBackup");
    syncDir = path.join(dropDir, "Sync");
    sentDir = path.join(dropDir, ".sent");
    fs.mkdirSync(dropDir, { recursive: true });
    fs.mkdirSync(photoBackupDir, { recursive: true });
    fs.mkdirSync(syncDir, { recursive: true });
    fs.mkdirSync(sentDir, { recursive: true });
  }

  const deviceId = options.deviceId ?? cfg.deviceId;
  const hostName = options.hostName ?? os.hostname();

  const clients = new Set();
  const authenticatedSockets = new Map(); // peer -> { deviceId, deviceName, token, transport }
  const activeTokens = new Map(); // token -> { deviceId, peer }
  const failedPinMap = new Map();
  const sentFiles = new Map();
  const sseClients = new Set();

  let activeDeviceId = null;
  let guestSession = null; // { id, pin, expiresAt, url, qrSvg }

  let relayWs = null;
  let relayReconnectTimer = null;
  let relayConnected = false;
  let relayPeerOnline = false;
  const cloudPeerId = Symbol("cloud-peer");

  let clipPollTimer = null;
  let lastPolledWinClip = "";
  let lowBatteryAlertSent = false;
  let fullBatteryAlertSent = false;
  let latestMirrorJpeg = null;
  let latestCamJpeg = null;
  let latestPhonePreview = null; // { seq, name, path, mime, buf }
  const mjpegClients = new Set();
  const micAudioClients = new Set();
  const remoteViewers = new Set();
  const pcAudioViewers = new Set();
  let syncWatcher = null;
  let syncDebounceTimer = null;
  const syncRecentlyWritten = new Map(); // filename -> { sha256, ts }
  let proximityLockTimer = null;
  let usbPollTimer = null;
  let vaultClearTimer = null;

  // Outgoing AnyDesk-style PC-to-PC controller session
  let p2pWs = null;
  let p2pMeta = null; // { host, wsPort, httpPort, token, hostName, connected }
  let latestP2pJpeg = null;

  const state = {
    pairedDevices: new Map(), // deviceId -> { device_id, device_name, platform, transport, battery_percent, is_charging, pairedAt }
    lastClipboard: "",
    lastClipboardTs: 0,
    clipboardHistory: [],
    recentNotifications: [],
    receivedFiles: [],
    sentFilesList: [],
    phonePhotos: [],
    phonePhotosTotal: 0,
    phoneFilesDir: "Download",
    phoneFilesParent: "",
    phoneFiles: [],
    phoneFilesTotal: 0,
    phoneTelemetry: null,
    screenMirrorActive: false,
    screenMirrorSeq: 0,
    webcamActive: false,
    webcamSeq: 0,
    micActive: false,
    micLevel: 0,
    pcAudioActive: false,
    monitors: [{ index: 0, name: "Monitor 1 (Primary)", x: 0, y: 0, width: 1920, height: 1080, primary: true }],
    remoteStreamConfig: { fps: 20, quality: 50, maxWidth: 960, monitorIndex: 0 },
    phonePreviewSeq: 0,
    phonePreviewMeta: null,
    syncFolder: { enabled: cfg.automations.autoSyncFolder, path: syncDir, fileCount: 0, lastSyncTs: 0 },
    proximityLockAt: 0,
    usbBridge: { active: false, deviceCount: 0, adbFound: false },
    systemSettings: { autostart: false, contextMenu: false },
    updateInfo: null,
    smsThreads: [],
    lastSmsStatus: null,
    remoteControlBy: "",
    p2p: { connected: false, hostName: "", host: "", frameSeq: 0, monitors: [], activeMonitor: 0, discovered: [] },
    lastHeartbeat: null,
    lastMediaAction: null,
    isRingingPc: false,
  };

  function scanExistingReceivedFiles() {
    const out = [];
    try {
      for (const name of fs.readdirSync(dropDir)) {
        if (name.startsWith(".") || name === "PhotoBackup" || name === "Sync") continue;
        const full = path.join(dropDir, name);
        const st = fs.statSync(full);
        if (!st.isFile()) continue;
        out.push({ name, size: st.size, saved_path: full, ts: Math.round(st.mtimeMs) });
      }
      out.sort((a, b) => b.ts - a.ts);
    } catch {}
    state.receivedFiles = out.slice(0, 40);
  }
  scanExistingReceivedFiles();

  function applyCustomDropDir(nextDir) {
    const clean = String(nextDir || "").trim();
    if (!clean) return false;
    const resolved = path.resolve(clean);
    try {
      fs.mkdirSync(resolved, { recursive: true });
      dropDir = resolved;
      photoBackupDir = path.join(dropDir, "PhotoBackup");
      syncDir = path.join(dropDir, "Sync");
      sentDir = path.join(dropDir, ".sent");
      fs.mkdirSync(photoBackupDir, { recursive: true });
      fs.mkdirSync(syncDir, { recursive: true });
      fs.mkdirSync(sentDir, { recursive: true });
      cfg.customDropDir = dropDir;
      state.syncFolder.path = syncDir;
      saveConfig();
      scanExistingReceivedFiles();
      startSyncFolderWatcher();
      pushSse();
      return true;
    } catch {
      return false;
    }
  }

  function sha256File(fullPath) {
    const hash = crypto.createHash("sha256");
    hash.update(fs.readFileSync(fullPath));
    return hash.digest("hex");
  }

  function scanLocalSyncManifest() {
    const items = [];
    try {
      for (const name of fs.readdirSync(syncDir)) {
        if (name.startsWith(".")) continue;
        const full = path.join(syncDir, name);
        const st = fs.statSync(full);
        if (!st.isFile() || st.size > 20 * 1024 * 1024) continue;
        items.push({ name, size: st.size, mtime: st.mtimeMs, sha256: sha256File(full) });
      }
    } catch {}
    state.syncFolder.fileCount = items.length;
    return items;
  }

  function triggerAutoSyncNow() {
    if (!cfg.automations.autoSyncFolder) return;
    const target = getActivePeer();
    if (!target || target.meta.transport !== "LAN") return;
    const localItems = scanLocalSyncManifest();
    sendToPeer(target.peer, "sync_manifest_req", { local_items: localItems });
  }

  function startSyncFolderWatcher() {
    if (syncWatcher) {
      try { syncWatcher.close(); } catch {}
      syncWatcher = null;
    }
    state.syncFolder.enabled = Boolean(cfg.automations.autoSyncFolder);
    scanLocalSyncManifest();
    if (!cfg.automations.autoSyncFolder || stopped) return;
    try {
      syncWatcher = fs.watch(syncDir, () => {
        if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
        syncDebounceTimer = setTimeout(() => {
          triggerAutoSyncNow();
          pushSse();
        }, 900);
      });
    } catch {}
  }

  function updatePcAudioStream() {
    if (pcAudioViewers.size === 0) {
      stopPcAudioStream();
      state.pcAudioActive = false;
      return;
    }
    state.pcAudioActive = true;
    if (enableSystemBridge) {
      startPcAudioStream((pcmB64) => {
        for (const p of Array.from(pcAudioViewers)) {
          if (p !== cloudPeerId && p.destroyed) {
            pcAudioViewers.delete(p);
            continue;
          }
          if (p !== cloudPeerId && typeof p.writableLength === "number" && p.writableLength > 64 * 1024) {
            continue;
          }
          sendToPeer(p, "pc_audio_chunk", { pcm_b64: pcmB64 });
        }
        if (pcAudioViewers.size === 0) {
          stopPcAudioStream();
          state.pcAudioActive = false;
        }
      });
    }
  }

  function updateIncomingRemoteStream() {
    if (remoteViewers.size === 0) {
      stopScreenStream();
      stopAnnotationOverlay();
      state.remoteControlBy = "";
      return;
    }
    const firstPeer = remoteViewers.values().next().value;
    const auth = authenticatedSockets.get(firstPeer);
    state.remoteControlBy = auth?.deviceName || "Remote Device";
    const rc = state.remoteStreamConfig;
    const intervalMs = Math.max(33, Math.min(250, Math.round(1000 / Math.max(5, Math.min(30, rc.fps || 20)))));
    if (enableSystemBridge) {
      listPcMonitors().then((mons) => {
        state.monitors = mons;
        for (const p of Array.from(remoteViewers)) {
          sendToPeer(p, "pc_monitors", { monitors: mons, active_index: rc.monitorIndex });
        }
      });
      startScreenStream(
        (jpgB64) => {
          const ts = Date.now();
          for (const p of Array.from(remoteViewers)) {
            if (p !== cloudPeerId && p.destroyed) {
              remoteViewers.delete(p);
              continue;
            }
            if (p !== cloudPeerId && typeof p.writableLength === "number" && p.writableLength > 192 * 1024) {
              continue;
            }
            sendToPeer(p, "pc_remote_frame", { jpg_b64: jpgB64, ts });
          }
          if (remoteViewers.size === 0) {
            stopScreenStream();
            stopAnnotationOverlay();
          }
        },
        {
          maxWidth: rc.maxWidth || 960,
          quality: rc.quality || 50,
          intervalMs,
          monitorIndex: rc.monitorIndex || 0,
        }
      );
    }
  }

  function upsertTrustedDevice(devId, devName, ipStr) {
    const now = Date.now();
    const idx = cfg.trustedDevices.findIndex((d) => d.device_id === devId);
    if (idx >= 0) {
      cfg.trustedDevices[idx] = {
        ...cfg.trustedDevices[idx],
        device_name: cfg.trustedDevices[idx].custom_name || devName,
        last_seen: now,
        last_ip: ipStr || cfg.trustedDevices[idx].last_ip || "",
      };
    } else {
      cfg.trustedDevices.unshift({
        device_id: devId,
        device_name: devName,
        custom_name: "",
        first_seen: now,
        last_seen: now,
        last_ip: ipStr || "",
      });
      if (cfg.trustedDevices.length > 30) cfg.trustedDevices.length = 30;
    }
    saveConfig();
  }

  function cancelProximityLockCountdown() {
    if (proximityLockTimer) {
      clearTimeout(proximityLockTimer);
      proximityLockTimer = null;
    }
    if (state.proximityLockAt) {
      state.proximityLockAt = 0;
      pushSse();
    }
  }

  function scheduleProximityLockCountdown() {
    cancelProximityLockCountdown();
    if (!cfg.automations.proximityAutoLock || state.pairedDevices.size > 0 || stopped) return;
    const delayMs = 15000;
    state.proximityLockAt = Date.now() + delayMs;
    addActivity("Proximity Lock", "Phone disconnected — locking PC in 15s");
    pushSse();
    proximityLockTimer = setTimeout(async () => {
      proximityLockTimer = null;
      state.proximityLockAt = 0;
      if (!stopped && cfg.automations.proximityAutoLock && state.pairedDevices.size === 0) {
        if (enableSystemBridge) await lockPc();
        addActivity("Proximity Lock", "PC auto-locked after phone left");
      }
      pushSse();
    }, delayMs);
  }

  async function refreshUsbTunnel() {
    if (!enableSystemBridge || stopped) return;
    try {
      const info = getPairInfo();
      const res = await enableUsbReverseTunnel(info.wsPort, info.httpPort);
      const changed = state.usbBridge.active !== res.ok || state.usbBridge.deviceCount !== res.deviceCount;
      state.usbBridge = { active: Boolean(res.ok), deviceCount: res.deviceCount || 0, adbFound: Boolean(res.adbFound) };
      if (changed) pushSse();
    } catch {}
  }

  function pushBufferToActivePhone(rawName, buf, label = "Sent File", targetDir = "", sendAll = false) {
    const id = crypto.randomUUID();
    const { safeName } = resolveSafeChild(sentDir, rawName);
    const { fullPath } = resolveSafeChild(sentDir, `${id}-${safeName}`);
    fs.writeFileSync(fullPath, buf);
    const item = { id, name: safeName, size: buf.length, fullPath, targetDir, ts: Date.now() };
    sentFiles.set(id, item);
    state.sentFilesList.unshift({ id, name: safeName, size: buf.length, ts: item.ts });
    if (state.sentFilesList.length > 40) state.sentFilesList.length = 40;

    if (sendAll) {
      for (const [peer, meta] of authenticatedSockets.entries()) {
        if (meta.transport === "CLOUD") {
          if (buf.length <= MAX_CLOUD_FILE_BYTES) {
            sendToPeer(peer, "cloud_file_drop", { name: safeName, size: buf.length, target_dir: targetDir, data_b64: buf.toString("base64") });
          }
        } else {
          sendToPeer(peer, "pc_file_offer", { id, name: safeName, size: buf.length, target_dir: targetDir, ts: item.ts });
        }
      }
    } else {
      const target = getActivePeer();
      if (target) {
        if (target.meta.transport === "CLOUD") {
          if (buf.length <= MAX_CLOUD_FILE_BYTES) {
            sendToPeer(target.peer, "cloud_file_drop", {
              name: safeName,
              size: buf.length,
              target_dir: targetDir,
              data_b64: buf.toString("base64"),
            });
          }
        } else {
          sendToPeer(target.peer, "pc_file_offer", { id, name: safeName, size: buf.length, target_dir: targetDir, ts: item.ts });
        }
      }
    }
    addActivity(label, safeName, `${Math.max(1, Math.round(buf.length / 1024))} KB`);
    pushSse();
    return { id, name: safeName, size: buf.length };
  }

  function saveConfig() {
    if (!configPath) return;
    try {
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), { mode: 0o600 });
    } catch {}
  }

  function pushClipboardHistory(text, source) {
    const clean = String(text || "").trim();
    if (!clean) return;
    state.lastClipboard = clean;
    state.lastClipboardTs = Date.now();
    state.clipboardHistory = state.clipboardHistory.filter((x) => x.text !== clean);
    state.clipboardHistory.unshift({ text: clean, source, ts: state.lastClipboardTs });
    if (state.clipboardHistory.length > 10) state.clipboardHistory.length = 10;
  }

  function addActivity(appName, title, body = "", extra = {}) {
    state.recentNotifications.unshift({
      id: crypto.randomUUID(),
      app_name: String(appName || "Kairo"),
      title: String(title || ""),
      body: String(body || ""),
      key: extra.key ? String(extra.key) : "",
      can_reply: Boolean(extra.can_reply),
      kind: extra.kind || "event",
      ts: Date.now(),
    });
    if (state.recentNotifications.length > 40) state.recentNotifications.length = 40;
  }

  function isValidToken(candidate) {
    if (!candidate || typeof candidate !== "string") return false;
    for (const token of activeTokens.keys()) {
      if (timingSafeEqualStr(token, candidate)) return true;
    }
    return false;
  }

  function ensureActiveDeviceId() {
    if (activeDeviceId && state.pairedDevices.has(activeDeviceId)) return activeDeviceId;
    const first = state.pairedDevices.keys().next().value || null;
    activeDeviceId = first;
    return activeDeviceId;
  }

  function getActivePeer() {
    const targetId = ensureActiveDeviceId();
    if (!targetId) return null;
    for (const [peer, meta] of authenticatedSockets.entries()) {
      if (meta.deviceId === targetId) return { peer, meta };
    }
    return null;
  }

  function getPairInfo() {
    const { lanIp, macAddress } = getLanNetworkInfo();
    const realWsPort = wsServer.address()?.port ?? wsPort;
    const realHttpPort = httpServer.address()?.port ?? httpPort;
    let realUdpPort = udpPort ?? 48100;
    if (udpSocket) {
      try {
        realUdpPort = udpSocket.address().port;
      } catch {}
    }
    const pairUri = `kairo://pair?id=${encodeURIComponent(deviceId)}&host=${encodeURIComponent(lanIp)}&port=${realWsPort}&http=${realHttpPort}&pin=${currentPin}`;
    return {
      deviceId,
      hostName,
      lanIp,
      macAddress,
      wsPort: realWsPort,
      httpPort: realHttpPort,
      udpPort: realUdpPort,
      pin: currentPin,
      pairUri,
      relayUrl: cfg.relayUrl,
      roomId: cfg.roomId,
    };
  }

  function getActiveGuest() {
    if (guestSession && Date.now() > guestSession.expiresAt) {
      guestSession = null;
    }
    return guestSession;
  }

  function getSnapshot() {
    const activeId = ensureActiveDeviceId();
    const activeDev = activeId ? state.pairedDevices.get(activeId) : null;
    const info = getPairInfo();
    const unreadMessages = state.recentNotifications.filter((n) => n.kind === "notification").length;
    const devices = Array.from(state.pairedDevices.values()).map((d) => ({
      device_id: d.device_id,
      device_name: d.device_name,
      transport: d.transport || "LAN",
      battery_percent: d.battery_percent ?? null,
      is_charging: Boolean(d.is_charging),
    }));
    const activeGuest = getActiveGuest();
    return {
      hostName,
      version: PKG_VERSION,
      trayActive: trayMode,
      pairedCount: state.pairedDevices.size,
      activeDeviceId: activeId,
      devices,
      connectionMode: activeDev?.transport || null,
      connectedDeviceName: activeDev?.device_name || null,
      pin: info.pin,
      lanIp: info.lanIp,
      macAddress: info.macAddress,
      wsPort: info.wsPort,
      httpPort: info.httpPort,
      udpPort: info.udpPort,
      lastClipboard: state.lastClipboard,
      lastClipboardTs: state.lastClipboardTs,
      clipboardHistory: state.clipboardHistory,
      autoClipboard: cfg.autoClipboard,
      autoOtp: cfg.autoOtp,
      theme: cfg.theme,
      lang: cfg.lang,
      lastHeartbeat: activeDev
        ? {
            device_name: activeDev.device_name,
            battery_percent: activeDev.battery_percent ?? 100,
            is_charging: Boolean(activeDev.is_charging),
          }
        : null,
      receivedFiles: state.receivedFiles.slice(0, 40),
      sentFiles: state.sentFilesList.slice(0, 40),
      phonePhotos: state.phonePhotos.slice(0, 24),
      phonePhotosTotal: state.phonePhotosTotal,
      phoneFilesDir: state.phoneFilesDir,
      phoneFilesParent: state.phoneFilesParent,
      phoneFiles: state.phoneFiles.slice(0, 120),
      phoneFilesTotal: state.phoneFilesTotal,
      phoneTelemetry: state.phoneTelemetry,
      screenMirrorActive: state.screenMirrorActive,
      screenMirrorSeq: state.screenMirrorSeq,
      webcamActive: state.webcamActive,
      webcamSeq: state.webcamSeq,
      micActive: state.micActive,
      micLevel: state.micLevel,
      pcAudioActive: state.pcAudioActive,
      monitors: state.monitors,
      remoteStreamConfig: state.remoteStreamConfig,
      phonePreviewSeq: state.phonePreviewSeq,
      phonePreviewMeta: state.phonePreviewMeta,
      syncFolder: state.syncFolder,
      proximityLockAt: state.proximityLockAt,
      usbBridge: state.usbBridge,
      systemSettings: state.systemSettings,
      dropDir,
      mutedNotificationApps: cfg.mutedNotificationApps,
      updateInfo: state.updateInfo,
      snippets: cfg.snippets,
      smsThreads: state.smsThreads.slice(0, 40),
      lastSmsStatus: state.lastSmsStatus,
      remoteControlBy: state.remoteControlBy,
      p2p: state.p2p,
      automations: cfg.automations,
      sharedNotes: cfg.sharedNotes,
      customMacros: cfg.customMacros,
      trustedDevices: cfg.trustedDevices,
      recentNotifications: state.recentNotifications.slice(0, 40),
      unreadMessages,
      isRingingPc: state.isRingingPc,
      guest: activeGuest
        ? { id: activeGuest.id, pin: activeGuest.pin, url: activeGuest.url, expiresAt: activeGuest.expiresAt }
        : null,
      cloud: {
        enabled: Boolean(cfg.relayUrl),
        connected: relayConnected,
        peerOnline: relayPeerOnline,
        relayUrl: cfg.relayUrl,
        roomId: cfg.roomId,
      },
    };
  }

  function pushSse() {
    const line = `data: ${JSON.stringify(getSnapshot())}\n\n`;
    for (const res of sseClients) {
      if (!res.writableEnded) res.write(line);
    }
  }

  function sendToPeer(peer, type, payload) {
    const obj = { v: 1, type, id: crypto.randomUUID(), ts: Date.now(), payload };
    if (peer === cloudPeerId) {
      if (relayWs && relayWs.readyState === 1 && relayPeerOnline) {
        try {
          const env = encryptEnvelope(cfg.roomSecret, cfg.roomId, obj);
          relayWs.send(JSON.stringify(env));
        } catch {}
      }
      return;
    }
    if (!peer || peer.destroyed) return;
    const auth = authenticatedSockets.get(peer);
    if (auth?.lanEncrypted && auth.token && type !== "pair_ack") {
      try {
        const env = encryptEnvelope(auth.token, deviceId, obj);
        peer.write(encodeWsTextFrame(JSON.stringify({ type: "lan_enc", iv: env.iv, ct: env.ct })));
        return;
      } catch {}
    }
    peer.write(encodeWsTextFrame(JSON.stringify(obj)));
  }

  function sendToActiveOrAll(type, payload, all = false) {
    if (!all) {
      const active = getActivePeer();
      if (active) {
        sendToPeer(active.peer, type, payload);
        return;
      }
    }
    for (const peer of authenticatedSockets.keys()) {
      sendToPeer(peer, type, payload);
    }
  }

  function disconnectDevices(targetDeviceId = null, rotatePin = true) {
    for (const [peer, meta] of Array.from(authenticatedSockets.entries())) {
      if (targetDeviceId && meta.deviceId !== targetDeviceId) continue;
      if (meta.token) activeTokens.delete(meta.token);
      state.pairedDevices.delete(meta.deviceId);
      authenticatedSockets.delete(peer);
      try {
        sendToPeer(peer, "disconnected", { reason: "Disconnected by PC" });
        if (peer !== cloudPeerId) peer.end();
      } catch {}
    }
    if (state.pairedDevices.size === 0) {
      activeDeviceId = null;
      state.lastHeartbeat = null;
      state.phonePhotos = [];
      state.phonePhotosTotal = 0;
      state.phoneFiles = [];
      state.phoneFilesTotal = 0;
      lowBatteryAlertSent = false;
      fullBatteryAlertSent = false;
      remoteViewers.clear();
      updateIncomingRemoteStream();
      if (rotatePin && !options.pin) {
        currentPin = generatePin(6);
      }
    } else {
      ensureActiveDeviceId();
    }
    addActivity("Security", "Device disconnected & session revoked");
    pushSse();
  }

  function checkPinRateLimit(ip) {
    const entry = failedPinMap.get(ip);
    if (!entry) return { blocked: false };
    if (entry.lockedUntil && Date.now() < entry.lockedUntil) {
      const remainSec = Math.ceil((entry.lockedUntil - Date.now()) / 1000);
      return { blocked: true, remainSec };
    }
    if (entry.lockedUntil && Date.now() >= entry.lockedUntil) {
      failedPinMap.delete(ip);
    }
    return { blocked: false };
  }

  function recordFailedPin(ip) {
    const entry = failedPinMap.get(ip) || { count: 0, lockedUntil: 0 };
    entry.count += 1;
    if (entry.count >= MAX_FAILED_PIN_ATTEMPTS) {
      entry.lockedUntil = Date.now() + PIN_LOCKOUT_MS;
      addActivity("Security", `PIN rate limit triggered (${ip})`);
      pushSse();
    }
    failedPinMap.set(ip, entry);
  }

  function startAutoClipboardWatcher() {
    if (clipPollTimer) clearInterval(clipPollTimer);
    if (!enableSystemBridge || !cfg.autoClipboard) return;
    clipPollTimer = setInterval(async () => {
      if (stopped || !cfg.autoClipboard || authenticatedSockets.size === 0) return;
      try {
        const current = (await readSystemClipboard()).trim();
        if (current && current !== lastPolledWinClip && current !== state.lastClipboard) {
          lastPolledWinClip = current;
          pushClipboardHistory(current, hostName);
          sendToActiveOrAll("clipboard_sync", { text: current.slice(0, 65536), source_device: hostName }, false);
          addActivity("Clipboard", "Auto-synced PC clipboard to phone", current.slice(0, 80), { kind: "clipboard" });
          pushSse();
        }
      } catch {}
    }, 2000);
  }

  async function handleMessage(peer, msg, transport = "LAN") {
    const { type, payload = {} } = msg || {};
    const remoteIp = peer === cloudPeerId ? "cloud-relay" : (peer.remoteAddress || "unknown");

    if (type === "pair_req") {
      const rl = checkPinRateLimit(remoteIp);
      if (rl.blocked) {
        sendToPeer(peer, "pair_ack", {
          ok: false,
          error: `Too many failed attempts. Retry in ${rl.remainSec}s`,
        });
        return;
      }

      if (!timingSafeEqualStr(String(payload.pin || ""), currentPin)) {
        recordFailedPin(remoteIp);
        sendToPeer(peer, "pair_ack", { ok: false, error: "Invalid PIN" });
        return;
      }

      failedPinMap.delete(remoteIp);
      const token = crypto.randomBytes(32).toString("hex");
      const devId = String(payload.device_id || crypto.randomUUID()).slice(0, 80);
      const devName = String(payload.device_name || "Phone").slice(0, 64);

      authenticatedSockets.set(peer, { deviceId: devId, deviceName: devName, token, transport });
      activeTokens.set(token, { deviceId: devId, peer });
      state.pairedDevices.set(devId, {
        device_id: devId,
        device_name: devName,
        platform: String(payload.platform || "android").slice(0, 24),
        transport,
        battery_percent: 100,
        is_charging: false,
        pairedAt: Date.now(),
      });
      activeDeviceId = devId;
      cancelProximityLockCountdown();
      upsertTrustedDevice(devId, devName, remoteIp);

      const netInfo = getLanNetworkInfo();
      addActivity("Pairing", `${devName} connected (${transport})`);
      sendToPeer(peer, "pair_ack", {
        ok: true,
        session_token: token,
        device_id: deviceId,
        host_name: hostName,
        lan_e2e_supported: true,
        lan_e2e_preferred: cfg.automations.lanEncryption,
        mac_address: netInfo.macAddress,
        pc_stats: getSystemStats(),
        shared_notes: cfg.sharedNotes,
        macros: cfg.customMacros,
        snippets: cfg.snippets,
        focus_mode: Boolean(cfg.automations.focusMode),
        cloud: {
          relay_url: cfg.relayUrl,
          room_id: cfg.roomId,
          room_secret: cfg.roomSecret,
        },
      });
      sendToPeer(peer, "photos_list_req", { limit: 18 });
      sendToPeer(peer, "phone_ls_req", { dir: state.phoneFilesDir });
      sendToPeer(peer, "phone_telemetry_req", {});
      pushSse();
      return;
    }

    if (peer === cloudPeerId && type === "cloud_hello") {
      const devId = String(payload.device_id || "cloud-phone").slice(0, 80);
      const devName = String(payload.device_name || "Phone").slice(0, 64);
      authenticatedSockets.set(cloudPeerId, {
        deviceId: devId,
        deviceName: devName,
        token: null,
        transport: "CLOUD",
      });
      state.pairedDevices.set(devId, {
        device_id: devId,
        device_name: devName,
        platform: String(payload.platform || "android").slice(0, 24),
        transport: "CLOUD",
        battery_percent: 100,
        is_charging: false,
        pairedAt: Date.now(),
      });
      activeDeviceId = devId;
      addActivity("Cloud E2E", `${devName} connected remotely`);
      sendToPeer(cloudPeerId, "cloud_ack", {
        ok: true,
        host_name: hostName,
        pc_stats: getSystemStats(),
      });
      sendToPeer(cloudPeerId, "photos_list_req", { limit: 12 });
      pushSse();
      return;
    }

    const auth = authenticatedSockets.get(peer);
    if (!auth) {
      sendToPeer(peer, "error", { code: 401, error: "Unauthorized: pairing required" });
      return;
    }

    if (type === "heartbeat") {
      const devName = String(payload.device_name || auth.deviceName || "Phone").slice(0, 64);
      const pct = Math.max(0, Math.min(100, Number(payload.battery_percent ?? 100)));
      const charging = Boolean(payload.is_charging);
      auth.deviceName = devName;
      const dev = state.pairedDevices.get(auth.deviceId);
      if (dev) {
        dev.device_name = devName;
        dev.battery_percent = pct;
        dev.is_charging = charging;
      }
      state.lastHeartbeat = { battery_percent: pct, is_charging: charging, device_name: devName, ts: Date.now() };
      if (pct <= 15 && !charging && !lowBatteryAlertSent) {
        lowBatteryAlertSent = true;
        addActivity("Battery", `${devName} battery low (${pct}%)`);
        if (enableSystemBridge) showWindowsToast("Kairo", "Low Phone Battery", `${devName} is at ${pct}%`);
      } else if (pct > 20 || charging) {
        lowBatteryAlertSent = false;
      }
      if (cfg.automations.batteryFullAlert && pct >= 100 && charging && !fullBatteryAlertSent) {
        fullBatteryAlertSent = true;
        addActivity("Automation", `${devName} fully charged (100%)`);
        if (enableSystemBridge) showWindowsToast("Kairo", "Battery Full (100%)", `${devName} is ready to unplug`);
      } else if (pct < 98 || !charging) {
        fullBatteryAlertSent = false;
      }
      pushSse();
      return;
    }

    if (type === "clipboard_sync") {
      const txt = String(payload.text || "").slice(0, 65536);
      const ephemeralSec = Math.max(0, Math.min(300, Math.round(Number(payload.ephemeral_sec || 0))));
      if (ephemeralSec > 0) {
        lastPolledWinClip = txt;
        if (enableSystemBridge && txt) await writeSystemClipboard(txt);
        if (vaultClearTimer) clearTimeout(vaultClearTimer);
        vaultClearTimer = setTimeout(async () => {
          vaultClearTimer = null;
          lastPolledWinClip = "";
          if (enableSystemBridge) await writeSystemClipboard("");
        }, ephemeralSec * 1000);
        sendToPeer(peer, "clipboard_ack", { length: txt.length, ephemeral_sec: ephemeralSec });
        addActivity("Vault (Burn-After-Read)", `Secret copied (${ephemeralSec}s auto-wipe)`, "", { kind: "clipboard" });
      } else {
        pushClipboardHistory(txt, auth.deviceName);
        lastPolledWinClip = txt;
        if (enableSystemBridge && txt) await writeSystemClipboard(txt);
        sendToPeer(peer, "clipboard_ack", { length: txt.length });
        addActivity("Clipboard", "Copied item from phone", txt.slice(0, 90), { kind: "clipboard" });
      }
      pushSse();
      return;
    }

    if (type === "ocr_text") {
      const txt = String(payload.text || "").trim().slice(0, 65536);
      if (txt) {
        pushClipboardHistory(txt, `${auth.deviceName} OCR`);
        lastPolledWinClip = txt;
        if (enableSystemBridge) {
          await writeSystemClipboard(txt);
          showWindowsToast("Camera OCR", "Text copied to PC clipboard", txt.slice(0, 120));
        }
        sendToPeer(peer, "ocr_ack", { length: txt.length, ok: true });
        addActivity("Camera OCR", "Scanned text copied to PC", txt.slice(0, 90), { kind: "clipboard" });
        pushSse();
      }
      return;
    }

    if (type === "audio_sessions_req") {
      const sessions = enableSystemBridge ? await listAudioSessions() : [];
      sendToPeer(peer, "audio_sessions", { sessions });
      return;
    }

    if (type === "set_app_volume") {
      const pid = Number(payload.pid || 0);
      const vol = payload.volume;
      const muted = payload.muted;
      const ok = enableSystemBridge ? await setAppAudioVolume(pid, vol, muted) : true;
      sendToPeer(peer, "audio_sessions_ack", { pid, ok });
      return;
    }

    if (type === "open_url") {
      const rawUrl = String(payload.url || "").trim();
      if (!isValidHttpUrl(rawUrl)) {
        sendToPeer(peer, "error", { code: 400, error: "Only http:// and https:// URLs are allowed" });
        return;
      }
      const ok = enableSystemBridge ? await openSafeUrlOnPc(rawUrl) : true;
      sendToPeer(peer, "url_ack", { ok, url: rawUrl });
      addActivity("Open URL", "Opened link on PC", rawUrl.slice(0, 90));
      pushSse();
      return;
    }

    if (type === "mouse_move") {
      if (enableSystemBridge) sendMouseMove(payload.dx, payload.dy);
      return;
    }
    if (type === "mouse_click") {
      if (enableSystemBridge) sendMouseClick(String(payload.button || "left"));
      return;
    }
    if (type === "mouse_scroll") {
      if (enableSystemBridge) sendMouseScroll(payload.dy);
      return;
    }
    if (type === "key_type") {
      if (enableSystemBridge) sendKeyboardText(payload.text);
      return;
    }
    if (type === "key_special") {
      if (enableSystemBridge) sendSpecialKey(payload.key);
      return;
    }

    if (type === "key_combo") {
      if (enableSystemBridge) sendKeyCombo(payload.combo);
      return;
    }

    // Live PC Window / App Switcher
    if (type === "pc_windows_req") {
      const items = enableSystemBridge ? await listOpenWindows() : [];
      sendToPeer(peer, "pc_windows", { items });
      return;
    }

    if (type === "pc_window_action") {
      const ok = enableSystemBridge ? await controlWindowByPid(payload.pid, String(payload.action || "focus")) : true;
      sendToPeer(peer, "pc_window_ack", { pid: payload.pid, action: payload.action, ok });
      if (enableSystemBridge) {
        setTimeout(async () => {
          const items = await listOpenWindows();
          sendToPeer(peer, "pc_windows", { items });
        }, 350);
      }
      return;
    }

    // Quick Snippets Sync
    if (type === "snippets_req") {
      sendToPeer(peer, "snippets_list", { items: cfg.snippets });
      return;
    }

    // Focus / Do-Not-Disturb Mode Sync
    if (type === "focus_mode_set") {
      cfg.automations.focusMode = Boolean(payload.enabled);
      saveConfig();
      sendToActiveOrAll("focus_mode_sync", { enabled: cfg.automations.focusMode }, true);
      addActivity("Focus Sync", cfg.automations.focusMode ? "Focus Mode enabled (notifications muted)" : "Focus Mode disabled");
      pushSse();
      return;
    }

    if (type === "presenter") {
      const act = String(payload.action || "");
      const map = { next: "presenter_next", prev: "presenter_prev", start: "presenter_start", exit: "presenter_exit" };
      const mapped = map[act];
      if (mapped) {
        const ok = enableSystemBridge ? await triggerMediaAction(mapped) : true;
        sendToPeer(peer, "presenter_ack", { action: act, ok });
        addActivity("Remote Input", `Presenter: ${act}`, "", { kind: "remote" });
        pushSse();
      }
      return;
    }

    if (type === "peek_screen_req") {
      const jpgB64 = enableSystemBridge ? await capturePcScreenJpeg(1080, 60) : null;
      sendToPeer(peer, "pc_screen_frame", {
        ok: Boolean(jpgB64 || !enableSystemBridge),
        jpg_b64: jpgB64 || "",
        ts: Date.now(),
      });
      addActivity("Remote Screen", "PC screen snapshot sent to phone", "", { kind: "remote" });
      pushSse();
      return;
    }

    if (type === "quick_action") {
      const act = String(payload.action || "");
      let ok = false;
      if (act === "screen_off") {
        ok = enableSystemBridge ? await turnOffMonitor() : true;
        addActivity("Quick Action", "Monitor turned off remotely");
      } else if (act === "shutdown_60") {
        ok = enableSystemBridge ? await scheduleShutdownPc(60) : true;
        addActivity("Power", "Shutdown scheduled in 60s");
      } else if (act === "cancel_shutdown") {
        ok = enableSystemBridge ? await cancelShutdownPc() : true;
        addActivity("Power", "Scheduled shutdown canceled");
      }
      sendToPeer(peer, "security_ack", { action: act, ok });
      pushSse();
      return;
    }

    if (type === "call_state") {
      const st = String(payload.state || "");
      const caller = String(payload.caller || "Incoming call").slice(0, 80);
      if (st === "ringing") {
        if (enableSystemBridge) {
          await triggerMediaAction("play_pause");
          showWindowsToast("Call Sync", caller, "Auto-paused PC media on incoming call");
        }
        addActivity("Call Sync", "Auto-paused media on incoming call", caller, { kind: "call" });
        pushSse();
      }
      return;
    }

    if (type === "photos_list") {
      const items = Array.isArray(payload.items) ? payload.items.slice(0, 24) : [];
      state.phonePhotos = items.map((p) => ({
        id: String(p.id || ""),
        name: sanitizeFilename(p.name || "photo.jpg"),
        size: Number(p.size || 0),
        date_ts: Number(p.date_ts || 0),
        thumb_b64: typeof p.thumb_b64 === "string" && p.thumb_b64.length < 180000 ? p.thumb_b64 : "",
      }));
      state.phonePhotosTotal = Number(payload.total ?? state.phonePhotos.length);
      // Local Automation: Auto Photo Backup over LAN
      if (cfg.automations.autoPhotoBackup && transport === "LAN") {
        const backed = new Set(cfg.backedUpPhotoIds);
        const pending = state.phonePhotos.filter((p) => p.id && !backed.has(p.id)).slice(0, 5);
        for (const p of pending) {
          cfg.backedUpPhotoIds.push(p.id);
          sendToPeer(peer, "photo_fetch_req", { id: p.id, name: p.name, backup: true });
        }
        if (pending.length > 0) {
          if (cfg.backedUpPhotoIds.length > 500) cfg.backedUpPhotoIds = cfg.backedUpPhotoIds.slice(-500);
          saveConfig();
          addActivity("Auto Backup", `Backing up ${pending.length} new photo(s) from phone`);
        }
      }
      pushSse();
      return;
    }

    if (type === "phone_files_list") {
      const items = Array.isArray(payload.items) ? payload.items.slice(0, 120) : [];
      state.phoneFilesDir = String(payload.dir || "Download").slice(0, 240);
      state.phoneFilesParent = String(payload.parent || "").slice(0, 240);
      state.phoneFiles = items.map((f) => ({
        name: String(f.name || "").slice(0, 140),
        path: String(f.path || "").slice(0, 260),
        is_dir: Boolean(f.is_dir),
        size: Number(f.size || 0),
        date_ts: Number(f.date_ts || 0),
      }));
      state.phoneFilesTotal = Number(payload.total ?? state.phoneFiles.length);
      pushSse();
      return;
    }

    if (type === "cloud_file_drop") {
      const rawName = String(payload.name || `cloud-drop-${Date.now()}.bin`);
      const dataB64 = String(payload.data_b64 || "");
      const buf = Buffer.from(dataB64, "base64");
      if (buf.length > MAX_CLOUD_FILE_BYTES) {
        sendToPeer(peer, "error", { code: 413, error: "Cloud file exceeds 1.4 MB limit" });
        return;
      }
      const { safeName, fullPath } = resolveSafeChild(dropDir, rawName);
      fs.writeFileSync(fullPath, buf);
      const rec = { name: safeName, size: buf.length, saved_path: fullPath, ts: Date.now() };
      state.receivedFiles.unshift(rec);
      addActivity("Received (Cloud)", safeName, `${Math.max(1, Math.round(buf.length / 1024))} KB`);
      sendToPeer(peer, "file_received", { name: safeName, size: buf.length, ts: rec.ts });
      pushSse();
      return;
    }

    if (type === "media_control") {
      const action = String(payload.action || "");
      state.lastMediaAction = { action, ts: Date.now() };
      const executed = enableSystemBridge && action ? await triggerMediaAction(action) : true;
      sendToPeer(peer, "media_ack", { action, ok: executed });
      addActivity("Remote Input", `Media: ${action}`, "", { kind: "remote" });
      pushSse();
      return;
    }

    if (type === "ring_pc") {
      state.isRingingPc = true;
      const ok = enableSystemBridge ? ringPc(15) : true;
      if (enableSystemBridge) showWindowsToast("Kairo", "Find My PC Alarm", "Triggered from your phone");
      sendToPeer(peer, "find_ack", { action: "ring_pc", ok });
      addActivity("Find PC", "Alarm triggered from phone");
      pushSse();
      return;
    }

    if (type === "stop_ring_pc") {
      state.isRingingPc = false;
      const ok = enableSystemBridge ? stopRingPc() : true;
      sendToPeer(peer, "find_ack", { action: "stop_ring_pc", ok });
      addActivity("Find PC", "Alarm stopped");
      pushSse();
      return;
    }

    if (type === "lock_pc") {
      const ok = enableSystemBridge ? await lockPc() : true;
      sendToPeer(peer, "security_ack", { action: "lock_pc", ok });
      addActivity("Security", "PC locked remotely");
      pushSse();
      return;
    }

    if (type === "sleep_pc") {
      sendToPeer(peer, "security_ack", { action: "sleep_pc", ok: true });
      addActivity("Power", "PC sleep triggered remotely");
      pushSse();
      if (enableSystemBridge) setTimeout(() => sleepPc(), 400);
      return;
    }

    if (type === "pc_stats_req") {
      const stats = enableSystemBridge ? await getExtendedSystemStats() : getSystemStats();
      sendToPeer(peer, "pc_stats", stats);
      return;
    }

    if (type === "media_info_req") {
      const [media, master] = enableSystemBridge
        ? await Promise.all([getNowPlayingMedia(), getMasterAudio()])
        : [{ title: "", artist: "", app: "", playing: false }, { volume: 50, muted: false }];
      sendToPeer(peer, "media_info", { ...media, master_volume: master.volume, master_muted: master.muted });
      return;
    }

    if (type === "master_audio_set") {
      const ok = enableSystemBridge ? await setMasterAudio(payload.volume, payload.muted) : true;
      const master = enableSystemBridge ? await getMasterAudio() : { volume: Number(payload.volume ?? 50), muted: Boolean(payload.muted) };
      sendToPeer(peer, "master_audio_ack", { ok, volume: master.volume, muted: master.muted });
      return;
    }

    if (type === "screenshot_to_phone") {
      const jpgB64 = enableSystemBridge ? await capturePcScreenJpeg(1440, 82) : null;
      if (jpgB64) {
        const buf = Buffer.from(jpgB64, "base64");
        pushBufferToActivePhone(`PC_Screenshot_${Date.now()}.jpg`, buf, "PC Screenshot");
      }
      sendToPeer(peer, "screenshot_ack", { ok: Boolean(jpgB64 || !enableSystemBridge) });
      return;
    }

    if (type === "notes_sync") {
      cfg.sharedNotes = String(payload.text || "").slice(0, 65536);
      saveConfig();
      sendToPeer(peer, "notes_ack", { ok: true, length: cfg.sharedNotes.length });
      pushSse();
      return;
    }

    if (type === "macros_req") {
      sendToPeer(peer, "macros_list", { items: cfg.customMacros });
      return;
    }

    if (type === "run_macro") {
      const id = String(payload.id || "");
      const macro = cfg.customMacros.find((m) => m.id === id);
      let ok = false;
      if (macro) {
        if (macro.action === "screenshot_to_phone") {
          const jpgB64 = enableSystemBridge ? await capturePcScreenJpeg(1440, 82) : null;
          if (jpgB64) {
            pushBufferToActivePhone(`PC_Screenshot_${Date.now()}.jpg`, Buffer.from(jpgB64, "base64"), "Macro Screenshot");
            ok = true;
          } else {
            ok = !enableSystemBridge;
          }
        } else {
          ok = enableSystemBridge ? await runSafePcMacro(macro) : true;
        }
        addActivity("Macro", `Executed: ${macro.label}`, "", { kind: "remote" });
        pushSse();
      }
      sendToPeer(peer, "macro_ack", { id, ok, label: macro?.label || "" });
      return;
    }

    if (type === "screen_frame") {
      const jpgB64 = typeof payload.jpg_b64 === "string" ? payload.jpg_b64 : "";
      if (jpgB64 && jpgB64.length < 900000) {
        latestMirrorJpeg = Buffer.from(jpgB64, "base64");
        state.screenMirrorActive = true;
        state.screenMirrorSeq += 1;
        pushSse();
      }
      return;
    }

    if (type === "screen_mirror_stopped") {
      state.screenMirrorActive = false;
      latestMirrorJpeg = null;
      pushSse();
      return;
    }

    if (type === "phone_telemetry") {
      state.phoneTelemetry = {
        free_gb: Number(payload.free_gb ?? 0),
        total_gb: Number(payload.total_gb ?? 0),
        wifi_ssid: String(payload.wifi_ssid || "").slice(0, 64),
        torch_on: Boolean(payload.torch_on),
        ringer_mode: String(payload.ringer_mode || "normal").slice(0, 16),
        media_vol: Number(payload.media_vol ?? 50),
        ts: Date.now(),
      };
      pushSse();
      return;
    }

    // AnyDesk-style Live Remote Desktop (Phone -> PC or PC -> PC)
    if (type === "pc_remote_start") {
      remoteViewers.add(peer);
      updateIncomingRemoteStream();
      if (enableSystemBridge) showWindowsToast("Kairo Remote Desktop", "Remote control active", `Controlled by ${auth.deviceName}`);
      addActivity("Remote Desktop", `Live remote control started by ${auth.deviceName}`, "", { kind: "remote" });
      sendToPeer(peer, "pc_remote_ack", { ok: true, host_name: hostName });
      pushSse();
      return;
    }

    if (type === "pc_remote_stop") {
      remoteViewers.delete(peer);
      updateIncomingRemoteStream();
      pushSse();
      return;
    }

    if (type === "pc_monitors_req") {
      const mons = enableSystemBridge ? await listPcMonitors() : state.monitors;
      state.monitors = mons;
      sendToPeer(peer, "pc_monitors", { monitors: mons, active_index: state.remoteStreamConfig.monitorIndex });
      return;
    }

    if (type === "pc_remote_config") {
      const rc = state.remoteStreamConfig;
      if (typeof payload.monitor_index === "number") rc.monitorIndex = Math.max(0, Math.min(8, Math.round(payload.monitor_index)));
      if (typeof payload.fps === "number") rc.fps = Math.max(5, Math.min(30, Math.round(payload.fps)));
      if (typeof payload.quality === "number") rc.quality = Math.max(30, Math.min(85, Math.round(payload.quality)));
      if (typeof payload.max_width === "number") rc.maxWidth = Math.max(480, Math.min(1600, Math.round(payload.max_width)));
      if (remoteViewers.size > 0) updateIncomingRemoteStream();
      sendToPeer(peer, "pc_monitors", { monitors: state.monitors, active_index: rc.monitorIndex });
      pushSse();
      return;
    }

    if (type === "pc_remote_move_norm") {
      if (enableSystemBridge) sendNormalizedMouseMove(payload.x, payload.y, getCachedMonitor(state.remoteStreamConfig.monitorIndex));
      return;
    }

    if (type === "pc_remote_click_norm") {
      if (enableSystemBridge) sendNormalizedMouseClick(payload.x, payload.y, payload.button || "left", getCachedMonitor(state.remoteStreamConfig.monitorIndex));
      return;
    }

    // Live Screen Annotation (Draw / Clear on PC Desktop Overlay)
    if (type === "annotate_stroke") {
      if (enableSystemBridge && Array.isArray(payload.points)) {
        sendAnnotationStroke(payload.color || "#EF4444", payload.points, state.remoteStreamConfig.monitorIndex);
      }
      return;
    }

    if (type === "annotate_clear") {
      if (enableSystemBridge) clearAnnotations();
      return;
    }

    // Bidirectional Audio: PC Audio -> Phone (WASAPI Loopback)
    if (type === "pc_audio_start") {
      pcAudioViewers.add(peer);
      updatePcAudioStream();
      addActivity("PC Audio", `Streaming PC audio to ${auth.deviceName}`);
      pushSse();
      return;
    }

    if (type === "pc_audio_stop") {
      pcAudioViewers.delete(peer);
      updatePcAudioStream();
      pushSse();
      return;
    }

    // Bidirectional Audio: Phone Mic -> PC Wireless Microphone
    if (type === "mic_audio_chunk") {
      const pcmB64 = typeof payload.pcm_b64 === "string" ? payload.pcm_b64 : "";
      const rms = Number(payload.rms || 0);
      if (pcmB64 && pcmB64.length < 120000) {
        const wasActive = state.micActive;
        state.micActive = true;
        state.micLevel = Math.max(0, Math.min(1, rms));
        const sseLine = `data: ${JSON.stringify({ pcm_b64: pcmB64, rms: state.micLevel })}\n\n`;
        for (const res of Array.from(micAudioClients)) {
          if (res.writableEnded) {
            micAudioClients.delete(res);
            continue;
          }
          try { res.write(sseLine); } catch { micAudioClients.delete(res); }
        }
        if (!wasActive) pushSse();
      }
      return;
    }

    if (type === "mic_stopped") {
      state.micActive = false;
      state.micLevel = 0;
      pushSse();
      return;
    }

    // Instant In-App Phone File Preview (RAM cached, no download clutter)
    if (type === "phone_preview_data") {
      const b64 = typeof payload.data_b64 === "string" ? payload.data_b64 : "";
      const name = sanitizeFilename(payload.name || "preview.bin");
      if (b64 && b64.length < 12 * 1024 * 1024) {
        const buf = Buffer.from(b64, "base64");
        const mime = String(payload.mime || guessMimeType(name));
        state.phonePreviewSeq += 1;
        latestPhonePreview = { seq: state.phonePreviewSeq, name, path: String(payload.path || ""), mime, buf };
        state.phonePreviewMeta = { seq: state.phonePreviewSeq, name, mime, size: buf.length };
        pushSse();
      }
      return;
    }

    // Kairo Auto-Sync Folder Manifest Exchange (SHA-256 loop-safe bidirectional sync)
    if (type === "sync_manifest") {
      const remoteItems = Array.isArray(payload.items) ? payload.items.slice(0, 100) : [];
      const localItems = scanLocalSyncManifest();
      const localByName = new Map(localItems.map((x) => [x.name, x]));
      const remoteByName = new Map(remoteItems.map((x) => [String(x.name || ""), x]));
      let pulled = 0;
      let pushed = 0;
      for (const r of remoteItems) {
        const safe = sanitizeFilename(r.name || "");
        const loc = localByName.get(safe);
        const recent = syncRecentlyWritten.get(safe);
        if (recent && recent.sha256 === r.sha256 && Date.now() - recent.ts < 8000) continue;
        if (!loc || (loc.sha256 !== r.sha256 && Number(r.mtime || 0) > loc.mtime + 1500)) {
          sendToPeer(peer, "sync_pull_req", { name: safe });
          pulled++;
        }
      }
      for (const l of localItems) {
        const rem = remoteByName.get(l.name);
        if (!rem || (rem.sha256 !== l.sha256 && l.mtime > Number(rem.mtime || 0) + 1500)) {
          sendToPeer(peer, "sync_fetch_pc", { name: l.name, size: l.size, sha256: l.sha256 });
          pushed++;
        }
      }
      state.syncFolder.lastSyncTs = Date.now();
      if (pulled > 0 || pushed > 0) {
        addActivity("Auto-Sync", `Synced folder (${pulled} from phone, ${pushed} to phone)`);
      }
      pushSse();
      return;
    }

    if (type === "sync_file_data") {
      const rawName = String(payload.name || "");
      const b64 = typeof payload.data_b64 === "string" ? payload.data_b64 : "";
      if (rawName && b64 && b64.length < 28 * 1024 * 1024) {
        try {
          const buf = Buffer.from(b64, "base64");
          const { safeName, fullPath } = resolveSafeChild(syncDir, rawName);
          const h = crypto.createHash("sha256").update(buf).digest("hex");
          syncRecentlyWritten.set(safeName, { sha256: h, ts: Date.now() });
          fs.writeFileSync(fullPath, buf);
          scanLocalSyncManifest();
          state.syncFolder.lastSyncTs = Date.now();
          addActivity("Auto-Sync", `Received ${safeName} into Sync folder`);
          pushSse();
        } catch {}
      }
      return;
    }

    if (type === "phone_fs_ack") {
      if (payload.dir) sendToPeer(peer, "phone_ls_req", { dir: String(payload.dir).slice(0, 240) });
      addActivity("Phone Files", payload.ok ? String(payload.message || "Updated") : String(payload.error || "Action failed"));
      pushSse();
      return;
    }

    // Wireless Phone Webcam -> MJPEG stream
    if (type === "cam_frame") {
      const jpgB64 = typeof payload.jpg_b64 === "string" ? payload.jpg_b64 : "";
      if (jpgB64 && jpgB64.length < 900000) {
        const buf = Buffer.from(jpgB64, "base64");
        const wasActive = state.webcamActive;
        latestCamJpeg = buf;
        state.webcamActive = true;
        state.webcamSeq += 1;
        for (const res of Array.from(mjpegClients)) {
          if (res.writableEnded) {
            mjpegClients.delete(res);
            continue;
          }
          try {
            res.write(`--kairoframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`);
            res.write(buf);
            res.write("\r\n");
          } catch {
            mjpegClients.delete(res);
          }
        }
        if (!wasActive) pushSse();
      }
      return;
    }

    if (type === "cam_stopped") {
      state.webcamActive = false;
      latestCamJpeg = null;
      pushSse();
      return;
    }

    // Opt-in 2-Way SMS Threads
    if (type === "sms_threads") {
      const items = Array.isArray(payload.items) ? payload.items.slice(0, 40) : [];
      state.smsThreads = items.map((s) => ({
        address: String(s.address || "").slice(0, 48),
        name: String(s.name || s.address || "").slice(0, 64),
        body: String(s.body || "").slice(0, 280),
        date_ts: Number(s.date_ts || 0),
        is_incoming: Boolean(s.is_incoming),
      }));
      pushSse();
      return;
    }

    if (type === "sms_send_ack") {
      const ok = Boolean(payload.ok);
      const addr = String(payload.address || "").slice(0, 48);
      const err = String(payload.error || "").slice(0, 140);
      state.lastSmsStatus = { ok, address: addr, error: err, ts: Date.now() };
      addActivity("SMS", ok ? `Sent SMS to ${addr}` : `SMS failed${err ? ": " + err : ""}`);
      pushSse();
      if (ok) {
        setTimeout(() => {
          sendToPeer(peer, "sms_threads_req", { limit: 30 });
        }, 1500);
      }
      return;
    }

    if (type === "notification") {
      const appName = String(payload.app_name || "Phone").slice(0, 48);
      if (cfg.mutedNotificationApps.includes(appName.trim().toLowerCase())) {
        return;
      }
      const title = String(payload.title || "").slice(0, 120);
      const body = String(payload.body || "").slice(0, 240);
      const key = String(payload.key || "").slice(0, 160);
      const canReply = Boolean(payload.can_reply);
      addActivity(appName, title, body, { key, can_reply: canReply, kind: "notification" });

      // Auto-OTP / 2FA code capture (respects Focus Mode & Windows fullscreen game/presentation detection)
      const suppressToast =
        Boolean(cfg.automations.focusMode) ||
        (enableSystemBridge && cfg.automations.autoFocusFullscreen && (await isFullscreenFocusActive()));
      const otp = cfg.autoOtp ? extractOtpCode(title, body) : null;
      if (otp) {
        pushClipboardHistory(otp, `${appName} OTP`);
        lastPolledWinClip = otp;
        if (enableSystemBridge) {
          await writeSystemClipboard(otp);
          if (!suppressToast) showWindowsToast("OTP Copied", `Code ${otp} copied`, "Press Ctrl+V to paste");
        }
        addActivity("OTP Auto-Copy", `Code ${otp} copied to PC clipboard`, appName, { kind: "clipboard" });
      } else if (enableSystemBridge && !suppressToast && (title || body)) {
        showWindowsToast(appName, title, body);
      }
      pushSse();
      return;
    }

    if (type === "ping_device") {
      sendToPeer(peer, "pong_device", { host_name: hostName, pc_stats: getSystemStats() });
      addActivity("Kairo", "Ping received from phone", String(payload.message || "").slice(0, 80));
      pushSse();
    }
  }

  // 0. Zero-Knowledge Cloud Relay Client
  function stopCloudRelay() {
    if (relayReconnectTimer) {
      clearTimeout(relayReconnectTimer);
      relayReconnectTimer = null;
    }
    relayConnected = false;
    relayPeerOnline = false;
    const oldCloudAuth = authenticatedSockets.get(cloudPeerId);
    if (oldCloudAuth) {
      authenticatedSockets.delete(cloudPeerId);
      state.pairedDevices.delete(oldCloudAuth.deviceId);
      ensureActiveDeviceId();
    }
    if (relayWs) {
      try {
        relayWs.close();
      } catch {}
      relayWs = null;
    }
  }

  function startCloudRelay() {
    stopCloudRelay();
    if (stopped || !cfg.relayUrl) {
      pushSse();
      return;
    }
    if (typeof globalThis.WebSocket !== "function") return;

    let connectUrl = cfg.relayUrl.trim();
    try {
      const u = new URL(connectUrl);
      u.searchParams.set("room", cfg.roomId);
      connectUrl = u.toString();
    } catch {
      return;
    }

    try {
      const ws = new globalThis.WebSocket(connectUrl);
      relayWs = ws;

      ws.addEventListener("open", () => {
        if (relayWs !== ws) return;
        ws.send(
          JSON.stringify({
            type: "join_room",
            room_id: cfg.roomId,
            role: "pc",
            auth_tag: computeRoomAuthTag(cfg.roomSecret, cfg.roomId),
          })
        );
      });

      ws.addEventListener("message", (ev) => {
        if (relayWs !== ws) return;
        let msg;
        try {
          msg = JSON.parse(String(ev.data || ""));
        } catch {
          return;
        }
        if (msg.type === "joined") {
          relayConnected = true;
          relayPeerOnline = Boolean(msg.peer_online);
          pushSse();
          return;
        }
        if (msg.type === "peer_status") {
          relayPeerOnline = Boolean(msg.peer_online);
          if (!relayPeerOnline) {
            const auth = authenticatedSockets.get(cloudPeerId);
            if (auth) {
              authenticatedSockets.delete(cloudPeerId);
              state.pairedDevices.delete(auth.deviceId);
              ensureActiveDeviceId();
              addActivity("Cloud E2E", `${auth.deviceName} disconnected`);
            }
          }
          pushSse();
          return;
        }
        if (msg.type === "relay_enc") {
          try {
            const inner = decryptEnvelope(cfg.roomSecret, cfg.roomId, msg);
            relayPeerOnline = true;
            if (!authenticatedSockets.has(cloudPeerId) && inner?.type !== "cloud_hello") {
              authenticatedSockets.set(cloudPeerId, {
                deviceId: "cloud-phone",
                deviceName: "Phone (Cloud)",
                token: null,
                transport: "CLOUD",
              });
              state.pairedDevices.set("cloud-phone", {
                device_id: "cloud-phone",
                device_name: "Phone (Cloud)",
                platform: "android",
                transport: "CLOUD",
                battery_percent: 100,
                is_charging: false,
                pairedAt: Date.now(),
              });
              activeDeviceId = "cloud-phone";
            }
            handleMessage(cloudPeerId, inner, "CLOUD");
          } catch {
            addActivity("Security", "Blocked invalid or tampered Cloud E2E payload");
            pushSse();
          }
        }
      });

      const scheduleReconnect = () => {
        if (relayWs !== ws) return;
        relayWs = null;
        relayConnected = false;
        relayPeerOnline = false;
        const auth = authenticatedSockets.get(cloudPeerId);
        if (auth) {
          authenticatedSockets.delete(cloudPeerId);
          state.pairedDevices.delete(auth.deviceId);
          ensureActiveDeviceId();
        }
        pushSse();
        if (!stopped && cfg.relayUrl) relayReconnectTimer = setTimeout(startCloudRelay, 4000);
      };

      ws.addEventListener("close", scheduleReconnect);
      ws.addEventListener("error", scheduleReconnect);
    } catch {
      if (!stopped && cfg.relayUrl) relayReconnectTimer = setTimeout(startCloudRelay, 5000);
    }
  }

  // 1. Local LAN WebSocket Control Server
  const wsServer = http.createServer((_req, res) => {
    res.writeHead(426, { ...SECURITY_HEADERS, "Content-Type": "text/plain" });
    res.end("WebSocket Upgrade Required");
  });

  wsServer.on("upgrade", (req, socket) => {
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
    clients.add(socket);

    let pendingBuf = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      pendingBuf = Buffer.concat([pendingBuf, chunk]);
      const { messages, remaining } = decodeWsFrames(pendingBuf);
      pendingBuf = remaining;
      for (const m of messages) {
        if (m.opcode === 0x08) {
          socket.end();
          return;
        }
        if (m.opcode === 0x09) {
          socket.write(Buffer.from([0x8a, 0x00]));
          continue;
        }
        if (m.opcode === 0x01) {
          try {
            let parsed = JSON.parse(m.data);
            if (parsed?.type === "lan_enc" && typeof parsed.iv === "string" && typeof parsed.ct === "string") {
              const auth = authenticatedSockets.get(socket);
              if (auth?.token) {
                parsed = decryptEnvelope(auth.token, deviceId, parsed);
                auth.lanEncrypted = true;
              } else {
                continue;
              }
            }
            handleMessage(socket, parsed, "LAN");
          } catch {}
        }
      }
    });

    const cleanupSocket = () => {
      clients.delete(socket);
      if (remoteViewers.delete(socket)) updateIncomingRemoteStream();
      const auth = authenticatedSockets.get(socket);
      if (auth) {
        authenticatedSockets.delete(socket);
        if (auth.token) activeTokens.delete(auth.token);
        state.pairedDevices.delete(auth.deviceId);
        ensureActiveDeviceId();
        if (state.pairedDevices.size === 0) {
          state.lastHeartbeat = null;
          scheduleProximityLockCountdown();
        }
        addActivity("Pairing", `${auth.deviceName} disconnected`);
        pushSse();
      }
    };
    socket.on("close", cleanupSocket);
    socket.on("error", cleanupSocket);
  });

  function streamBodyToFile(req, destPath, maxBytes) {
    return new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(destPath);
      let total = 0;
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        ws.destroy();
        try { fs.unlinkSync(destPath); } catch {}
        reject(err);
      };
      req.on("data", (chunk) => {
        if (settled) return;
        total += chunk.length;
        if (total > maxBytes) {
          fail(Object.assign(new Error("Payload Too Large"), { statusCode: 413 }));
          return;
        }
        if (!ws.write(chunk)) {
          req.pause();
          ws.once("drain", () => req.resume());
        }
      });
      req.on("end", () => {
        if (settled) return;
        ws.end(() => {
          settled = true;
          resolve(total);
        });
      });
      req.on("error", fail);
      ws.on("error", fail);
    });
  }

  function readBodyWithLimit(req, maxBytes) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      let aborted = false;
      req.on("data", (c) => {
        if (aborted) return;
        total += c.length;
        if (total > maxBytes) {
          aborted = true;
          reject(Object.assign(new Error("Payload Too Large"), { statusCode: 413 }));
          return;
        }
        chunks.push(c);
      });
      req.on("end", () => {
        if (!aborted) resolve(Buffer.concat(chunks));
      });
      req.on("error", (err) => {
        if (!aborted) reject(err);
      });
    });
  }

  function requireLoopback(req, res) {
    if (!enforceLoopbackDashboard) return true;
    const remote = req.socket?.remoteAddress || "";
    if (!isLoopbackAddress(remote)) {
      res.writeHead(403, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "Forbidden: localhost only" }));
      return false;
    }
    return true;
  }

  function requireRemoteToken(req, res) {
    const token = String(req.headers["x-mintu-token"] || "");
    if (!isValidToken(token)) {
      res.writeHead(401, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "Unauthorized: valid session token required" }));
      return false;
    }
    return true;
  }

  // 2. HTTP Server
  const httpServer = http.createServer(async (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];

    if (req.method === "GET" && urlPath === "/health") {
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          protocol_rev: PROTOCOL_REV,
          version: PKG_VERSION,
          host_name: hostName,
          paired: state.pairedDevices.size,
          cloud_connected: relayConnected,
        })
      );
      return;
    }

    // Bidirectional Browser Companion PWA (iPhone / Mac / Linux — 128-bit ID + 4-digit Guest PIN)
    if (urlPath.startsWith("/guest/")) {
      const activeGuest = getActiveGuest();
      const parts = urlPath.slice("/guest/".length).split("/");
      const reqGuestId = parts[0] || "";
      if (!activeGuest || !timingSafeEqualStr(reqGuestId, activeGuest.id)) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end("Guest session expired or not found");
        return;
      }
      if (req.method === "GET" && parts.length === 1) {
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/html; charset=utf-8" });
        res.end(renderCompanionPwaHtml({ hostName, guestId: activeGuest.id, expiresAt: activeGuest.expiresAt }));
        return;
      }
      const fullUrl = new URL(req.url || "/", `http://127.0.0.1:${httpPort}`);
      const pinHdr = String(req.headers["x-guest-pin"] || fullUrl.searchParams.get("pin") || "");
      if (!timingSafeEqualStr(pinHdr, activeGuest.pin)) {
        res.writeHead(401, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Invalid Guest PIN" }));
        return;
      }
      if (req.method === "GET" && parts[1] === "state") {
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify({
          ok: true,
          hostName,
          lastClipboard: state.lastClipboard,
          sharedNotes: cfg.sharedNotes,
          sentFiles: state.sentFilesList.slice(0, 12),
        }));
        return;
      }
      if (req.method === "GET" && parts[1] === "download" && parts[2]) {
        const item = sentFiles.get(path.basename(parts[2]));
        if (item && fs.existsSync(item.fullPath)) {
          res.writeHead(200, {
            ...SECURITY_HEADERS,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": `attachment; filename="${item.name}"`,
            "Content-Length": String(item.size),
          });
          fs.createReadStream(item.fullPath).pipe(res);
          return;
        }
        res.writeHead(404, SECURITY_HEADERS);
        res.end("Not found");
        return;
      }
      if (req.method === "POST" && parts[1] === "clipboard") {
        try {
          const body = JSON.parse((await readBodyWithLimit(req, MAX_JSON_BYTES)).toString("utf8"));
          const text = String(body.text || "").trim().slice(0, 65536);
          if (text) {
            pushClipboardHistory(text, "Web Companion");
            if (enableSystemBridge) await writeSystemClipboard(text);
            addActivity("Web Companion", "Clipboard received", text.slice(0, 80), { kind: "clipboard" });
            pushSse();
          }
          res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400, SECURITY_HEADERS);
          res.end("Bad JSON");
        }
        return;
      }
      if (req.method === "POST" && parts[1] === "notes") {
        try {
          const body = JSON.parse((await readBodyWithLimit(req, MAX_JSON_BYTES)).toString("utf8"));
          cfg.sharedNotes = String(body.text || "").slice(0, 65536);
          saveConfig();
          sendToActiveOrAll("notes_sync", { text: cfg.sharedNotes }, true);
          pushSse();
          res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400, SECURITY_HEADERS);
          res.end("Bad JSON");
        }
        return;
      }
      if (req.method === "POST" && parts[1] === "remote") {
        try {
          const body = JSON.parse((await readBodyWithLimit(req, 16384)).toString("utf8"));
          if (enableSystemBridge) {
            if (body.kind === "media") await triggerMediaAction(String(body.action || "play_pause"));
            else if (body.kind === "click") sendMouseClick(String(body.button || "left"));
            else if (body.kind === "move") sendMouseMove(body.dx, body.dy);
          }
          res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400, SECURITY_HEADERS);
          res.end("Bad JSON");
        }
        return;
      }
      if (req.method === "POST" && parts[1] === "upload") {
        try {
          const rawName = decodeURIComponent(String(req.headers["x-file-name"] || `guest-${Date.now()}.bin`));
          const { safeName, fullPath } = resolveSafeChild(dropDir, rawName);
          const size = await streamBodyToFile(req, fullPath, MAX_STREAM_UPLOAD_BYTES);
          const rec = { name: safeName, size, saved_path: fullPath, ts: Date.now() };
          state.receivedFiles.unshift(rec);
          addActivity("Web Companion", safeName, `${Math.max(1, Math.round(size / 1024))} KB`);
          pushSse();
          res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, name: safeName, size }));
        } catch (err) {
          res.writeHead(err?.statusCode || 400, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: err?.message || "Upload failed" }));
        }
        return;
      }
    }

    if (req.method === "POST" && urlPath === "/upload") {
      if (!requireRemoteToken(req, res)) return;
      try {
        const rawName = decodeURIComponent(String(req.headers["x-file-name"] || `drop-${Date.now()}.bin`));
        const isBackup = String(req.headers["x-kairo-backup"] || "") === "1";
        const targetDir = isBackup ? photoBackupDir : dropDir;
        const { safeName, fullPath } = resolveSafeChild(targetDir, rawName);
        const size = await streamBodyToFile(req, fullPath, MAX_STREAM_UPLOAD_BYTES);
        const rec = { name: safeName, size, saved_path: fullPath, ts: Date.now() };
        state.receivedFiles.unshift(rec);
        addActivity(isBackup ? "Photo Backup" : "Received", safeName, `${Math.max(1, Math.round(size / 1024))} KB`);
        sendToActiveOrAll("file_received", { name: safeName, size, ts: rec.ts }, true);
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, name: safeName, size }));
      } catch (err) {
        const code = err?.statusCode || 400;
        res.writeHead(code, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err?.message || "Upload failed" }));
      }
      return;
    }

    if (req.method === "GET" && urlPath.startsWith("/pc-drop/")) {
      if (!requireRemoteToken(req, res)) return;
      const id = path.basename(urlPath.slice("/pc-drop/".length));
      const item = sentFiles.get(id);
      if (item && fs.existsSync(item.fullPath)) {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": "application/octet-stream",
          "Content-Disposition": `attachment; filename="${item.name}"`,
          "Content-Length": String(item.size),
        });
        fs.createReadStream(item.fullPath).pipe(res);
        return;
      }
      res.writeHead(404, SECURITY_HEADERS);
      res.end("Not Found");
      return;
    }

    if (req.method === "GET" && urlPath.startsWith("/sync-file/")) {
      if (!requireRemoteToken(req, res)) return;
      try {
        const raw = decodeURIComponent(urlPath.slice("/sync-file/".length));
        const { fullPath, safeName } = resolveSafeChild(syncDir, raw);
        if (!fs.existsSync(fullPath)) {
          res.writeHead(404, SECURITY_HEADERS);
          res.end("Not found");
          return;
        }
        const st = fs.statSync(fullPath);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": "application/octet-stream",
          "Content-Disposition": `attachment; filename="${safeName}"`,
          "Content-Length": String(st.size),
        });
        fs.createReadStream(fullPath).pipe(res);
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Invalid");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/sync-upload") {
      if (!requireRemoteToken(req, res)) return;
      try {
        const rawName = decodeURIComponent(String(req.headers["x-file-name"] || `sync-${Date.now()}.bin`));
        const buf = await readBodyWithLimit(req, 20 * 1024 * 1024);
        const { safeName, fullPath } = resolveSafeChild(syncDir, rawName);
        const h = crypto.createHash("sha256").update(buf).digest("hex");
        syncRecentlyWritten.set(safeName, { sha256: h, ts: Date.now() });
        fs.writeFileSync(fullPath, buf);
        scanLocalSyncManifest();
        state.syncFolder.lastSyncTs = Date.now();
        addActivity("Auto-Sync", `Synced ${safeName} from phone`);
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, name: safeName }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Sync upload failed");
      }
      return;
    }

    if (!requireLoopback(req, res)) return;

    if (req.method === "GET" && urlPath === "/") {
      const info = getPairInfo();
      const qrSvg = generateQrSvg(info.pairUri);
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/html; charset=utf-8" });
      res.end(
        renderDashboardHtml({
          ...info,
          version: PKG_VERSION,
          trayActive: trayMode,
          theme: cfg.theme,
          lang: cfg.lang,
          qrSvg,
        })
      );
      return;
    }

    if (req.method === "GET" && urlPath.startsWith("/fonts/")) {
      const key = path.basename(urlPath);
      const fontPath = FONT_FILES[key];
      if (fontPath && fs.existsSync(fontPath)) {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": "font/woff2",
          "Cache-Control": "public, max-age=31536000, immutable",
        });
        fs.createReadStream(fontPath).pipe(res);
        return;
      }
    }

    if (req.method === "GET" && urlPath === "/logo.png") {
      const logoPath = path.resolve(__dirname, "..", "assets", "kairo-logo.png");
      if (fs.existsSync(logoPath)) {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=86400",
        });
        fs.createReadStream(logoPath).pipe(res);
        return;
      }
    }

    if (req.method === "GET" && urlPath === "/qr.svg") {
      const info = getPairInfo();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
      res.end(generateQrSvg(info.pairUri));
      return;
    }

    if (req.method === "GET" && urlPath === "/guest-qr.svg") {
      const g = getActiveGuest();
      if (!g) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end("No guest session");
        return;
      }
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
      res.end(g.qrSvg);
      return;
    }

    if (req.method === "GET" && urlPath === "/events") {
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(`data: ${JSON.stringify(getSnapshot())}\n\n`);
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    if (req.method === "GET" && urlPath === "/pair-info") {
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(getPairInfo()));
      return;
    }

    if (req.method === "GET" && urlPath.startsWith("/files/")) {
      try {
        const rawReq = decodeURIComponent(urlPath.slice("/files/".length));
        if (rawReq.includes("..") || rawReq.includes("/") || rawReq.includes("\\")) {
          res.writeHead(400, SECURITY_HEADERS);
          res.end("Invalid filename");
          return;
        }
        const { safeName, fullPath } = resolveSafeChild(dropDir, rawReq);
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          res.writeHead(200, {
            ...SECURITY_HEADERS,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": `attachment; filename="${safeName}"`,
          });
          fs.createReadStream(fullPath).pipe(res);
          return;
        }
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Invalid filename");
        return;
      }
    }

    const readJson = async () => JSON.parse((await readBodyWithLimit(req, MAX_JSON_BYTES)).toString("utf8"));

    if (req.method === "POST" && urlPath === "/api/prefs") {
      try {
        const body = await readJson();
        if (body.theme === "light" || body.theme === "dark") cfg.theme = body.theme;
        if (body.lang && isSupportedLanguage(body.lang)) cfg.lang = String(body.lang).toLowerCase();
        if (typeof body.autoOtp === "boolean") cfg.autoOtp = body.autoOtp;
        saveConfig();
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, theme: cfg.theme, lang: cfg.lang, autoOtp: cfg.autoOtp }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/select-device") {
      try {
        const body = await readJson();
        const id = String(body.deviceId || "");
        if (state.pairedDevices.has(id)) {
          activeDeviceId = id;
          sendToActiveOrAll("photos_list_req", { limit: 18 }, false);
          sendToActiveOrAll("phone_ls_req", { dir: state.phoneFilesDir }, false);
          pushSse();
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, activeDeviceId }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/guest-session") {
      const info = getPairInfo();
      const id = crypto.randomBytes(16).toString("hex");
      const pin = generatePin(4);
      const url = `http://${info.lanIp}:${info.httpPort}/guest/${id}`;
      guestSession = {
        id,
        pin,
        url,
        expiresAt: Date.now() + GUEST_TTL_MS,
        qrSvg: generateQrSvg(url),
      };
      addActivity("Guest Drop", "Temporary 5-min guest link created", `PIN ${pin}`);
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, id, pin, url, expiresAt: guestSession.expiresAt }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/guest-close") {
      guestSession = null;
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/send-clipboard") {
      try {
        const body = await readJson();
        const text = String(body.text || "").trim().slice(0, 65536);
        const ephemeralSec = Math.max(0, Math.min(300, Math.round(Number(body.ephemeralSec || 0))));
        const sendAll = Boolean(body.sendAll);
        if (text) {
          if (ephemeralSec > 0) {
            sendToActiveOrAll("clipboard_sync", { text, ephemeral_sec: ephemeralSec, source_device: hostName }, sendAll);
            addActivity("Vault (Burn-After-Read)", `Sent secret (${ephemeralSec}s auto-wipe)${sendAll ? " to all devices" : ""}`, "", { kind: "clipboard" });
          } else {
            pushClipboardHistory(text, hostName);
            sendToActiveOrAll("clipboard_sync", { text, source_device: hostName }, sendAll);
            addActivity("Clipboard", sendAll ? "Broadcasted text to all devices" : "Copied 1 item to phone clipboard", text.slice(0, 80), { kind: "clipboard" });
          }
          pushSse();
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/copy-local") {
      try {
        const body = await readJson();
        const text = String(body.text || "").slice(0, 65536);
        if (text && enableSystemBridge) await writeSystemClipboard(text);
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/auto-clipboard") {
      try {
        const body = await readJson();
        cfg.autoClipboard = Boolean(body.enabled);
        saveConfig();
        startAutoClipboardWatcher();
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, enabled: cfg.autoClipboard }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/open-url") {
      try {
        const body = await readJson();
        const url = String(body.url || "").trim();
        if (!isValidHttpUrl(url)) {
          res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Only http:// and https:// URLs allowed" }));
          return;
        }
        sendToActiveOrAll("open_url", { url }, false);
        addActivity("Open URL", "Sent link to open on phone", url.slice(0, 90));
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/take-photo") {
      sendToActiveOrAll("take_photo_req", { source: hostName }, false);
      addActivity("Continuity Camera", "Requested photo capture from phone");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/notif-reply") {
      try {
        const body = await readJson();
        const key = String(body.key || "").trim();
        const text = String(body.text || "").trim().slice(0, 2000);
        if (key && text) {
          sendToActiveOrAll("notif_reply", { key, text }, false);
          addActivity("Quick Reply", "Sent reply to phone", text.slice(0, 80));
          pushSse();
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/notif-dismiss") {
      try {
        const body = await readJson();
        const key = String(body.key || "").trim();
        if (key) {
          sendToActiveOrAll("notif_dismiss", { key }, false);
          state.recentNotifications = state.recentNotifications.filter((n) => n.key !== key);
          pushSse();
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/request-photos") {
      sendToActiveOrAll("photos_list_req", { limit: 24 }, false);
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/fetch-photo") {
      try {
        const body = await readJson();
        sendToActiveOrAll(
          "photo_fetch_req",
          { id: String(body.id || ""), name: sanitizeFilename(body.name || "photo.jpg") },
          false
        );
        addActivity("Photos", "Downloading full photo from phone", String(body.name || ""));
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/browse-phone") {
      try {
        const body = await readJson();
        const rawDir = String(body.dir || "Download").replace(/\\/g, "/").trim().slice(0, 240);
        const safeDir = rawDir.includes("..") ? "Download" : rawDir;
        sendToActiveOrAll("phone_ls_req", { dir: safeDir }, false);
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/pull-phone-file") {
      try {
        const body = await readJson();
        sendToActiveOrAll(
          "phone_pull_req",
          { path: String(body.path || "").slice(0, 260), name: sanitizeFilename(body.name || "file.bin") },
          false
        );
        addActivity("Phone Files", "Pulling file from phone", String(body.name || ""));
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "GET" && urlPath === "/api/phone-screen.jpg") {
      if (!latestMirrorJpeg) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end("No screen frame");
        return;
      }
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
        "Content-Length": String(latestMirrorJpeg.length),
      });
      res.end(latestMirrorJpeg);
      return;
    }

    if (req.method === "GET" && urlPath === "/api/qr-text") {
      const fullUrl = new URL(req.url || "/", `http://127.0.0.1:${httpPort}`);
      const text = String(fullUrl.searchParams.get("text") || "").trim().slice(0, 2048);
      if (!text) {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Empty text");
        return;
      }
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
      res.end(generateQrSvg(text));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/send-current-clipboard") {
      const text = enableSystemBridge ? (await readSystemClipboard()).trim().slice(0, 65536) : "";
      if (text) {
        pushClipboardHistory(text, hostName);
        sendToActiveOrAll("clipboard_sync", { text, source_device: hostName }, false);
        addActivity("Hotkey Clipboard", "Sent PC clipboard to phone", text.slice(0, 80), { kind: "clipboard" });
        if (enableSystemBridge) showWindowsToast("Kairo", "Sent to Phone", text.slice(0, 90));
        pushSse();
      }
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: Boolean(text), length: text.length }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/send-clipboard-image") {
      const pngBuf = enableSystemBridge ? await readClipboardImagePng() : null;
      if (!pngBuf || pngBuf.length === 0) {
        res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "No image found in Windows clipboard" }));
        return;
      }
      const resFile = pushBufferToActivePhone(`Clipboard_${Date.now()}.png`, pngBuf, "Clipboard Image");
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, ...resFile }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/copy-image-to-clipboard") {
      try {
        const body = await readJson();
        const { fullPath } = resolveSafeChild(dropDir, String(body.name || ""));
        const ok = enableSystemBridge ? await writeClipboardImage(fullPath) : true;
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Invalid file");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/screen-mirror") {
      try {
        const body = await readJson();
        const action = body.action === "stop" ? "stop" : "start";
        if (action === "stop") {
          state.screenMirrorActive = false;
          latestMirrorJpeg = null;
        }
        sendToActiveOrAll("screen_mirror_cmd", { action }, false);
        addActivity("Screen Mirror", action === "start" ? "Requested live phone screen" : "Stopped phone mirror");
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, action }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/notes") {
      try {
        const body = await readJson();
        cfg.sharedNotes = String(body.text || "").slice(0, 65536);
        saveConfig();
        sendToActiveOrAll("notes_sync", { text: cfg.sharedNotes }, false);
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, length: cfg.sharedNotes.length }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/macros") {
      try {
        const body = await readJson();
        const mode = String(body.mode || "");
        const allowedActions = new Set(["open_app", "open_url", "media_key", "lock_pc", "turn_off_screen", "mute_master", "set_volume", "screenshot_to_phone"]);
        if (mode === "add") {
          const label = String(body.label || "").trim().slice(0, 48);
          const action = String(body.action || "").trim();
          const arg = String(body.arg || "").trim().slice(0, 260);
          if (label && allowedActions.has(action)) {
            cfg.customMacros.push({ id: "m-" + crypto.randomBytes(4).toString("hex"), label, action, arg });
            if (cfg.customMacros.length > 24) cfg.customMacros.length = 24;
            saveConfig();
            sendToActiveOrAll("macros_list", { items: cfg.customMacros }, true);
            pushSse();
          }
        } else if (mode === "delete") {
          const id = String(body.id || "");
          cfg.customMacros = cfg.customMacros.filter((m) => m.id !== id);
          saveConfig();
          sendToActiveOrAll("macros_list", { items: cfg.customMacros }, true);
          pushSse();
        } else if (mode === "run") {
          const macro = cfg.customMacros.find((m) => m.id === String(body.id || ""));
          if (macro) {
            if (macro.action === "screenshot_to_phone") {
              const jpgB64 = enableSystemBridge ? await capturePcScreenJpeg(1440, 82) : null;
              if (jpgB64) pushBufferToActivePhone(`PC_Screenshot_${Date.now()}.jpg`, Buffer.from(jpgB64, "base64"), "Macro Screenshot");
            } else if (enableSystemBridge) {
              await runSafePcMacro(macro);
            }
            addActivity("Macro", `Executed: ${macro.label}`, "", { kind: "remote" });
            pushSse();
          }
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, items: cfg.customMacros }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/phone-control") {
      try {
        const body = await readJson();
        const action = String(body.action || "").trim();
        const value = String(body.value ?? "").trim().slice(0, 80);
        const allowed = new Set(["torch_toggle", "ringer_mode", "volume_set", "dial"]);
        if (!allowed.has(action)) {
          res.writeHead(400, SECURITY_HEADERS);
          res.end("Invalid action");
          return;
        }
        sendToActiveOrAll("phone_control", { action, value }, false);
        addActivity("Phone Control", action === "dial" ? `Dial ${value}` : `Control: ${action}`, value);
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/trusted-devices/rename") {
      try {
        const body = await readJson();
        const devId = String(body.deviceId || "");
        const customName = String(body.name || "").trim().slice(0, 48);
        const entry = cfg.trustedDevices.find((d) => d.device_id === devId);
        if (entry && customName) {
          entry.custom_name = customName;
          entry.device_name = customName;
          const live = state.pairedDevices.get(devId);
          if (live) live.device_name = customName;
          saveConfig();
          pushSse();
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, trustedDevices: cfg.trustedDevices }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/trusted-devices/revoke") {
      try {
        const body = await readJson();
        const devId = String(body.deviceId || "");
        cfg.trustedDevices = cfg.trustedDevices.filter((d) => d.device_id !== devId);
        saveConfig();
        for (const [peer, meta] of authenticatedSockets.entries()) {
          if (meta.deviceId === devId) {
            if (meta.token) activeTokens.delete(meta.token);
            authenticatedSockets.delete(peer);
            if (peer !== cloudPeerId) {
              try {
                peer.end();
              } catch {}
            }
          }
        }
        state.pairedDevices.delete(devId);
        if (activeDeviceId === devId) ensureActiveDeviceId();
        addActivity("Security", "Device revoked from Trusted Devices", devId.slice(0, 24));
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, trustedDevices: cfg.trustedDevices }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/clear-sent-cache") {
      try {
        for (const entry of fs.readdirSync(sentDir)) {
          fs.rmSync(path.join(sentDir, entry), { force: true });
        }
        sentFiles.clear();
        state.sentFilesList = [];
        addActivity("Storage", "Cleared temporary sent cache");
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(500, SECURITY_HEADERS);
        res.end("Failed");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/push-file") {
      try {
        const rawName = decodeURIComponent(String(req.headers["x-file-name"] || `pc-file-${Date.now()}.bin`));
        const sendAll = String(req.headers["x-send-all"] || "") === "1";
        const buf = await readBodyWithLimit(req, MAX_UPLOAD_BYTES);
        const resFile = pushBufferToActivePhone(rawName, buf, sendAll ? "Broadcast File (All)" : "Sent File", "", sendAll);
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...resFile }));
      } catch (err) {
        const code = err?.statusCode || 400;
        res.writeHead(code, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err?.message || "Push failed" }));
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/cloud-config") {
      try {
        const body = await readJson();
        const nextUrl = String(body.relayUrl || "").trim();
        if (!isValidRelayUrl(nextUrl)) {
          res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Relay URL must start with wss:// or ws://" }));
          return;
        }
        cfg.relayUrl = nextUrl;
        saveConfig();
        startCloudRelay();
        sendToActiveOrAll(
          "cloud_config_sync",
          { relay_url: cfg.relayUrl, room_id: cfg.roomId, room_secret: cfg.roomSecret },
          true
        );
        addActivity("Cloud E2E", nextUrl ? "Relay configured" : "Cloud Relay disabled");
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, relayUrl: cfg.relayUrl, roomId: cfg.roomId }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/cloud-rotate") {
      const fresh = generateRoomCredentials();
      cfg.roomId = fresh.roomId;
      cfg.roomSecret = fresh.roomSecret;
      saveConfig();
      disconnectDevices(null, true);
      startCloudRelay();
      addActivity("Security", "Cloud E2E key rotated (old devices revoked)");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, roomId: cfg.roomId }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/disconnect") {
      let targetId = null;
      try {
        const buf = await readBodyWithLimit(req, MAX_JSON_BYTES);
        if (buf.length > 0) targetId = JSON.parse(buf.toString("utf8")).deviceId || null;
      } catch {}
      disconnectDevices(targetId, true);
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, pin: currentPin }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/ring-phone") {
      sendToActiveOrAll("ring_phone", { duration_sec: 15, message: `Ring from ${hostName}` }, false);
      addActivity("Find Phone", "Alarm sent to phone");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/stop-ring-phone") {
      sendToActiveOrAll("stop_ring_phone", {}, false);
      addActivity("Find Phone", "Alarm stop requested");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/lock-phone") {
      sendToActiveOrAll("lock_phone", { source: hostName }, false);
      addActivity("Security", "Lock screen sent to phone");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/stop-ring-pc") {
      state.isRingingPc = false;
      if (enableSystemBridge) stopRingPc();
      addActivity("Find PC", "Alarm stopped from PC");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/open-drops") {
      if (enableSystemBridge) openDropFolder(dropDir);
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, dropDir }));
      return;
    }

    // Stop incoming remote control session immediately (safety kill switch)
    if (req.method === "POST" && urlPath === "/api/stop-remote-control") {
      remoteViewers.clear();
      updateIncomingRemoteStream();
      addActivity("Security", "Stopped incoming remote desktop session");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // Interactive Phone Control (PC -> Phone AccessibilityService)
    if (req.method === "POST" && urlPath === "/api/phone-input") {
      try {
        const body = await readJson();
        sendToActiveOrAll("phone_input", body, false);
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    // Wireless Phone Webcam (OBS-ready MJPEG stream + Snapshot + Controls)
    if (req.method === "GET" && urlPath === "/api/phone-cam.jpg") {
      if (!latestCamJpeg) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end("No webcam frame");
        return;
      }
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
      res.end(latestCamJpeg);
      return;
    }

    if (req.method === "GET" && urlPath === "/api/phone-cam.mjpeg") {
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": "multipart/x-mixed-replace; boundary=kairoframe",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
      });
      mjpegClients.add(res);
      if (latestCamJpeg) {
        res.write(`--kairoframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${latestCamJpeg.length}\r\n\r\n`);
        res.write(latestCamJpeg);
        res.write("\r\n");
      }
      req.on("close", () => mjpegClients.delete(res));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/phone-webcam") {
      try {
        const body = await readJson();
        const action = String(body.action || "start");
        if (action === "stop") {
          state.webcamActive = false;
          latestCamJpeg = null;
        }
        sendToActiveOrAll("phone_webcam_cmd", { action, facing: String(body.facing || "back") }, false);
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    // Opt-in 2-Way SMS
    if (req.method === "POST" && urlPath === "/api/sms-refresh") {
      sendToActiveOrAll("sms_threads_req", { limit: 30 }, false);
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/sms-send") {
      try {
        const body = await readJson();
        const address = String(body.address || "").trim().slice(0, 48);
        const text = String(body.body || "").trim().slice(0, 1000);
        if (address && text) {
          sendToActiveOrAll("sms_send", { address, body: text }, false);
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    // Local Smart Automation Rules
    if (req.method === "POST" && urlPath === "/api/automations") {
      try {
        const body = await readJson();
        if (typeof body.batteryFullAlert === "boolean") cfg.automations.batteryFullAlert = body.batteryFullAlert;
        if (typeof body.autoPhotoBackup === "boolean") cfg.automations.autoPhotoBackup = body.autoPhotoBackup;
        if (typeof body.autoSyncFolder === "boolean") {
          cfg.automations.autoSyncFolder = body.autoSyncFolder;
          startSyncFolderWatcher();
          if (body.autoSyncFolder) triggerAutoSyncNow();
        }
        if (typeof body.proximityAutoLock === "boolean") {
          cfg.automations.proximityAutoLock = body.proximityAutoLock;
          if (!body.proximityAutoLock) cancelProximityLockCountdown();
        }
        if (typeof body.focusMode === "boolean") {
          cfg.automations.focusMode = body.focusMode;
          sendToActiveOrAll("focus_mode_sync", { enabled: cfg.automations.focusMode }, true);
        }
        if (typeof body.autoFocusFullscreen === "boolean") cfg.automations.autoFocusFullscreen = body.autoFocusFullscreen;
        if (typeof body.lanEncryption === "boolean") cfg.automations.lanEncryption = body.lanEncryption;
        saveConfig();
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, automations: cfg.automations }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/cancel-proximity-lock") {
      cancelProximityLockCountdown();
      addActivity("Proximity Lock", "Auto-lock canceled by user");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // Quick Snippets (Ready Templates)
    if (req.method === "POST" && urlPath === "/api/snippets") {
      try {
        const body = await readJson();
        const mode = String(body.mode || "add");
        if (mode === "add") {
          const label = String(body.label || "").trim().slice(0, 48);
          const text = String(body.text || "").trim().slice(0, 4000);
          if (label && text) {
            cfg.snippets.unshift({ id: crypto.randomUUID(), label, text });
            if (cfg.snippets.length > 30) cfg.snippets.length = 30;
            saveConfig();
            sendToActiveOrAll("snippets_list", { items: cfg.snippets }, true);
          }
        } else if (mode === "delete") {
          cfg.snippets = cfg.snippets.filter((s) => s.id !== String(body.id || ""));
          saveConfig();
          sendToActiveOrAll("snippets_list", { items: cfg.snippets }, true);
        } else if (mode === "send") {
          const sn = cfg.snippets.find((s) => s.id === String(body.id || ""));
          if (sn) {
            pushClipboardHistory(sn.text, hostName);
            sendToActiveOrAll("clipboard_sync", { text: sn.text, source_device: hostName }, Boolean(body.sendAll));
            addActivity("Snippet", `Sent "${sn.label}" to phone`, "", { kind: "clipboard" });
          }
        }
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, snippets: cfg.snippets }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    // USB Ultra-Fast Wired Tunnel trigger
    if (req.method === "POST" && urlPath === "/api/usb-connect") {
      await refreshUsbTunnel();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: state.usbBridge.active, ...state.usbBridge }));
      return;
    }

    // Settings: Custom Download Folder, Native Folder Picker, Muted Notification Apps, System Integration & Firewall
    if (req.method === "GET" && urlPath === "/api/system-settings") {
      if (enableSystemBridge) state.systemSettings = await getSystemIntegrationStatus();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, ...state.systemSettings, autoOtp: cfg.autoOtp, dropDir }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/system-settings") {
      try {
        const body = await readJson();
        if (typeof body.autostart === "boolean" && enableSystemBridge) {
          await setSystemAutostart(body.autostart);
        }
        if (typeof body.contextMenu === "boolean" && enableSystemBridge) {
          await setExplorerContextMenu(body.contextMenu);
        }
        if (typeof body.autoOtp === "boolean") {
          cfg.autoOtp = body.autoOtp;
          saveConfig();
        }
        if (enableSystemBridge) state.systemSettings = await getSystemIntegrationStatus();
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...state.systemSettings, autoOtp: cfg.autoOtp }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/pick-folder") {
      const chosen = enableSystemBridge ? await pickDownloadFolderDialog(dropDir) : "";
      if (chosen) applyCustomDropDir(chosen);
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: Boolean(chosen), dropDir }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/download-dir") {
      try {
        const body = await readJson();
        const ok = applyCustomDropDir(body.dir);
        res.writeHead(ok ? 200 : 400, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok, dropDir }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/muted-apps") {
      try {
        const body = await readJson();
        const mode = String(body.mode || "add");
        const appName = String(body.appName || "").trim().toLowerCase().slice(0, 64);
        if (appName) {
          if (mode === "add") {
            if (!cfg.mutedNotificationApps.includes(appName)) {
              cfg.mutedNotificationApps.push(appName);
              if (cfg.mutedNotificationApps.length > 60) cfg.mutedNotificationApps.length = 60;
            }
          } else if (mode === "remove") {
            cfg.mutedNotificationApps = cfg.mutedNotificationApps.filter((a) => a !== appName);
          }
          saveConfig();
          pushSse();
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, mutedNotificationApps: cfg.mutedNotificationApps }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/allow-firewall") {
      const ok = enableSystemBridge ? triggerFirewallAllow() : true;
      addActivity("Security", "Requested Windows Firewall LAN rule");
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok }));
      return;
    }

    // GitHub Releases Auto-Update Checker (non-blocking, privacy-clean)
    if (req.method === "GET" && urlPath === "/api/check-update") {
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch("https://api.github.com/repos/HuseynDeveloper/Kairo/releases/latest", {
          headers: { "User-Agent": `Kairo/${PKG_VERSION}`, Accept: "application/vnd.github+json" },
          signal: ctrl.signal,
        });
        clearTimeout(to);
        if (r.ok) {
          const data = await r.json();
          const latestTag = String(data.tag_name || "").replace(/^v/i, "").trim();
          const newer = latestTag && latestTag !== PKG_VERSION && latestTag.localeCompare(PKG_VERSION, undefined, { numeric: true }) > 0;
          state.updateInfo = {
            current: PKG_VERSION,
            latest: latestTag || PKG_VERSION,
            hasUpdate: Boolean(newer),
            status: newer ? "update_available" : "up_to_date",
            url: String(data.html_url || "https://github.com/HuseynDeveloper/Kairo/releases"),
            checkedAt: Date.now(),
          };
          pushSse();
          res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, ...state.updateInfo }));
          return;
        }
        state.updateInfo = {
          current: PKG_VERSION,
          latest: PKG_VERSION,
          hasUpdate: false,
          status: r.status === 404 ? "up_to_date" : "offline",
          url: "https://github.com/HuseynDeveloper/Kairo/releases",
          checkedAt: Date.now(),
        };
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...state.updateInfo }));
        return;
      } catch {}
      state.updateInfo = {
        current: PKG_VERSION,
        latest: PKG_VERSION,
        hasUpdate: false,
        status: "offline",
        url: "https://github.com/HuseynDeveloper/Kairo/releases",
        checkedAt: Date.now(),
      };
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, ...state.updateInfo }));
      return;
    }

    // Kairo Auto-Sync Folder Dashboard Controls
    if (req.method === "POST" && urlPath === "/api/sync-now") {
      const target = getActivePeer();
      if (target && target.meta.transport === "LAN") {
        const localItems = scanLocalSyncManifest();
        sendToPeer(target.peer, "sync_manifest_req", { local_items: localItems });
      }
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/open-sync-folder") {
      if (enableSystemBridge) openDropFolder(syncDir);
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, syncDir }));
      return;
    }

    // Direct Upload, Rename & Create Folder in Phone Storage
    if (req.method === "POST" && urlPath === "/api/phone-mkdir") {
      try {
        const body = await readJson();
        const dir = String(body.dir || "Download").replace(/\\/g, "/").trim().slice(0, 240);
        const name = String(body.name || "").trim().slice(0, 120);
        if (name && !dir.includes("..")) {
          sendToActiveOrAll("phone_mkdir_req", { dir, name }, false);
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/phone-rename") {
      try {
        const body = await readJson();
        const relPath = String(body.path || "").replace(/\\/g, "/").trim().slice(0, 260);
        const newName = String(body.newName || "").trim().slice(0, 120);
        const dir = String(body.dir || "Download").replace(/\\/g, "/").trim().slice(0, 240);
        if (relPath && newName && !relPath.includes("..")) {
          sendToActiveOrAll("phone_rename_req", { path: relPath, new_name: newName, dir }, false);
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/phone-upload-to-dir") {
      try {
        const rawName = decodeURIComponent(String(req.headers["x-file-name"] || `pc-file-${Date.now()}.bin`));
        const targetDir = decodeURIComponent(String(req.headers["x-target-dir"] || "Download")).replace(/\\/g, "/").slice(0, 240);
        const buf = await readBodyWithLimit(req, MAX_UPLOAD_BYTES);
        const resFile = pushBufferToActivePhone(rawName, buf, `Uploaded to ${targetDir}`, targetDir);
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...resFile }));
      } catch (err) {
        res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err?.message || "Upload failed" }));
      }
      return;
    }

    // Instant In-App File Previewer (PC received files + on-demand Phone file preview)
    if (req.method === "GET" && urlPath === "/api/preview-local") {
      try {
        const fullUrl = new URL(req.url || "/", `http://127.0.0.1:${httpPort}`);
        const name = String(fullUrl.searchParams.get("name") || "");
        const { fullPath, safeName } = resolveSafeChild(dropDir, name);
        if (!fs.existsSync(fullPath)) {
          res.writeHead(404, SECURITY_HEADERS);
          res.end("File not found");
          return;
        }
        const mime = guessMimeType(safeName);
        const st = fs.statSync(fullPath);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": mime,
          "Content-Disposition": `inline; filename="${safeName}"`,
          "Content-Length": String(st.size),
          "Cache-Control": "no-store",
        });
        fs.createReadStream(fullPath).pipe(res);
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Invalid preview request");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/preview-phone-file") {
      try {
        const body = await readJson();
        const relPath = String(body.path || "").slice(0, 260);
        const name = sanitizeFilename(body.name || "file.bin");
        if (relPath && !relPath.includes("..")) {
          sendToActiveOrAll("phone_preview_req", { path: relPath, name }, false);
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "GET" && urlPath === "/api/phone-preview-blob") {
      if (!latestPhonePreview || !latestPhonePreview.buf) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end("No preview ready");
        return;
      }
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": latestPhonePreview.mime,
        "Content-Disposition": `inline; filename="${latestPhonePreview.name}"`,
        "Content-Length": String(latestPhonePreview.buf.length),
        "Cache-Control": "no-store",
      });
      res.end(latestPhonePreview.buf);
      return;
    }

    // Bidirectional Audio: Phone Mic SSE PCM Stream + Controls
    if (req.method === "GET" && urlPath === "/api/mic-audio-stream") {
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      micAudioClients.add(res);
      req.on("close", () => micAudioClients.delete(res));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/phone-mic") {
      try {
        const body = await readJson();
        const action = body.action === "stop" ? "stop" : "start";
        if (action === "stop") {
          state.micActive = false;
          state.micLevel = 0;
        }
        sendToActiveOrAll("phone_mic_cmd", { action }, false);
        pushSse();
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "GET" && urlPath === "/api/monitors") {
      const mons = enableSystemBridge ? await listPcMonitors() : state.monitors;
      state.monitors = mons;
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, monitors: mons, active: state.remoteStreamConfig.monitorIndex }));
      return;
    }

    // AnyDesk-Style PC-to-PC Remote Desktop Client Endpoints
    if (req.method === "GET" && urlPath === "/api/p2p-frame.jpg") {
      if (!latestP2pJpeg) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end("No P2P frame");
        return;
      }
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
      res.end(latestP2pJpeg);
      return;
    }

    if (req.method === "POST" && urlPath === "/api/p2p-discover") {
      const found = [];
      const seenIps = new Set();
      const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
      await new Promise((resolve) => {
        sock.on("message", (buf, rinfo) => {
          try {
            const m = JSON.parse(buf.toString("utf8"));
            if (m.type === "mintu_connect_announce" && m.device_id !== deviceId && !seenIps.has(rinfo.address)) {
              seenIps.add(rinfo.address);
              found.push({
                host_name: String(m.host_name || rinfo.address),
                lan_ip: rinfo.address,
                ws_port: Number(m.ws_port || 48101),
                http_port: Number(m.http_port || 48102),
              });
            }
          } catch {}
        });
        sock.bind(0, () => {
          try {
            sock.setBroadcast(true);
            sock.send(Buffer.from("KAIRO_DISCOVER"), 48100, "255.255.255.255");
          } catch {}
          setTimeout(() => {
            try { sock.close(); } catch {}
            resolve();
          }, 900);
        });
      });
      state.p2p.discovered = found;
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, hosts: found }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/p2p-connect") {
      try {
        const body = await readJson();
        const remoteHost = String(body.host || "").trim();
        const remoteWsPort = Number(body.wsPort || 48101);
        const remoteHttpPort = Number(body.httpPort || 48102);
        const pin = String(body.pin || "").trim();
        if (!remoteHost || pin.length < 6) {
          res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Host IP and 6-digit PIN required" }));
          return;
        }
        if (p2pWs) {
          try { p2pWs.close(); } catch {}
          p2pWs = null;
        }
        latestP2pJpeg = null;
        const wsClient = new globalThis.WebSocket(`ws://${remoteHost}:${remoteWsPort}`);
        p2pWs = wsClient;
        p2pMeta = { host: remoteHost, wsPort: remoteWsPort, httpPort: remoteHttpPort, token: "", remoteDeviceId: "", hostName: remoteHost, connected: false };

        wsClient.addEventListener("open", () => {
          wsClient.send(JSON.stringify({
            v: 1,
            type: "pair_req",
            payload: { device_id: `pc-${deviceId}`, device_name: hostName, platform: "windows-pc", pin },
          }));
        });
        wsClient.addEventListener("message", (ev) => {
          try {
            let msg = JSON.parse(String(ev.data));
            if (msg?.type === "lan_enc" && p2pMeta?.token && p2pMeta?.remoteDeviceId) {
              msg = decryptEnvelope(p2pMeta.token, p2pMeta.remoteDeviceId, msg);
            }
            if (msg.type === "pair_ack" && msg.payload?.ok) {
              p2pMeta.token = String(msg.payload.session_token || "");
              p2pMeta.remoteDeviceId = String(msg.payload.device_id || "");
              p2pMeta.hostName = String(msg.payload.host_name || remoteHost);
              p2pMeta.connected = true;
              state.p2p = { ...state.p2p, connected: true, hostName: p2pMeta.hostName, host: remoteHost };
              const startObj = { v: 1, type: "pc_remote_start", payload: {} };
              if (p2pMeta.token && p2pMeta.remoteDeviceId) {
                const env = encryptEnvelope(p2pMeta.token, p2pMeta.remoteDeviceId, startObj);
                wsClient.send(JSON.stringify({ type: "lan_enc", iv: env.iv, ct: env.ct }));
              } else {
                wsClient.send(JSON.stringify(startObj));
              }
              addActivity("Remote PC", `Connected to ${p2pMeta.hostName} (AES-256-GCM)`);
              pushSse();
            } else if (msg.type === "pc_remote_frame" && msg.payload?.jpg_b64) {
              latestP2pJpeg = Buffer.from(msg.payload.jpg_b64, "base64");
              state.p2p.frameSeq += 1;
              pushSse();
            } else if (msg.type === "pc_monitors" && Array.isArray(msg.payload?.monitors)) {
              state.p2p.monitors = msg.payload.monitors;
              state.p2p.activeMonitor = Number(msg.payload.active_index || 0);
              pushSse();
            }
          } catch {}
        });
        const onP2pClose = () => {
          if (p2pWs === wsClient) {
            p2pWs = null;
            p2pMeta = null;
            latestP2pJpeg = null;
            state.p2p = { ...state.p2p, connected: false, hostName: "", host: "", frameSeq: 0 };
            pushSse();
          }
        };
        wsClient.addEventListener("close", onP2pClose);
        wsClient.addEventListener("error", onP2pClose);
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/p2p-disconnect") {
      if (p2pWs) {
        try { p2pWs.close(); } catch {}
        p2pWs = null;
      }
      p2pMeta = null;
      latestP2pJpeg = null;
      state.p2p = { ...state.p2p, connected: false, hostName: "", host: "", frameSeq: 0 };
      pushSse();
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && urlPath === "/api/p2p-input") {
      try {
        const body = await readJson();
        if (p2pWs && p2pWs.readyState === 1 && p2pMeta?.connected) {
          const obj = { v: 1, type: String(body.type || ""), payload: body.payload || {} };
          if (p2pMeta.token && p2pMeta.remoteDeviceId) {
            const env = encryptEnvelope(p2pMeta.token, p2pMeta.remoteDeviceId, obj);
            p2pWs.send(JSON.stringify({ type: "lan_enc", iv: env.iv, ct: env.ct }));
          } else {
            p2pWs.send(JSON.stringify(obj));
          }
        }
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, SECURITY_HEADERS);
        res.end("Bad JSON");
      }
      return;
    }

    if (req.method === "POST" && urlPath === "/api/p2p-send-file") {
      if (!p2pMeta?.connected || !p2pMeta.token) {
        res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "No Remote PC connected" }));
        return;
      }
      try {
        const rawName = decodeURIComponent(String(req.headers["x-file-name"] || `pc-drop-${Date.now()}.bin`));
        const buf = await readBodyWithLimit(req, MAX_UPLOAD_BYTES);
        const r = await fetch(`http://${p2pMeta.host}:${p2pMeta.httpPort}/upload`, {
          method: "POST",
          headers: { "x-file-name": encodeURIComponent(rawName), "x-mintu-token": p2pMeta.token },
          body: buf,
        });
        addActivity("PC -> PC Drop", rawName, `Sent to ${p2pMeta.hostName}`);
        pushSse();
        res.writeHead(r.ok ? 200 : 502, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: r.ok }));
      } catch (err) {
        res.writeHead(500, { ...SECURITY_HEADERS, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err?.message || "P2P file error" }));
      }
      return;
    }

    res.writeHead(404, SECURITY_HEADERS);
    res.end("Not Found");
  });

  // 3. UDP LAN Auto-Discovery Responder (:48100)
  let udpSocket = null;

  return {
    get pin() {
      return currentPin;
    },
    get roomId() {
      return cfg.roomId;
    },
    get roomSecret() {
      return cfg.roomSecret;
    },
    state,
    start: () =>
      new Promise((resolve) => {
        wsServer.listen(wsPort, "0.0.0.0", () => {
          httpServer.listen(httpPort, "0.0.0.0", () => {
            const finish = (boundUdpPort) => {
              if (cfg.relayUrl) startCloudRelay();
              startAutoClipboardWatcher();
              startSyncFolderWatcher();
              if (enableSystemBridge) {
                listPcMonitors().then((m) => { state.monitors = m; });
                getSystemIntegrationStatus().then((s) => { state.systemSettings = s; pushSse(); });
                refreshUsbTunnel();
                usbPollTimer = setInterval(refreshUsbTunnel, 12000);
              }
              const info = getPairInfo();
              resolve({ ...info, udpPort: boundUdpPort });
            };
            if (udpPort === null) {
              finish(0);
              return;
            }
            udpSocket = dgram.createSocket({ type: "udp4", reuseAddr: true });
            udpSocket.on("message", (buf, rinfo) => {
              const text = buf.toString("utf8").trim();
              if (text === "KAIRO_DISCOVER" || text === "MINTU_CONNECT_DISCOVER") {
                const info = getPairInfo();
                const reply = Buffer.from(
                  JSON.stringify({
                    type: "mintu_connect_announce",
                    device_id: info.deviceId,
                    host_name: info.hostName,
                    lan_ip: info.lanIp,
                    ws_port: info.wsPort,
                    http_port: info.httpPort,
                  })
                );
                udpSocket.send(reply, rinfo.port, rinfo.address);
              }
            });
            udpSocket.on("error", () => {});
            udpSocket.bind(udpPort, "0.0.0.0", () => {
              try {
                udpSocket.setBroadcast(true);
              } catch {}
              finish(udpSocket.address().port);
            });
          });
        });
      }),
    stop: () =>
      new Promise((resolve) => {
        stopped = true;
        if (clipPollTimer) clearInterval(clipPollTimer);
        if (usbPollTimer) clearInterval(usbPollTimer);
        if (proximityLockTimer) clearTimeout(proximityLockTimer);
        if (vaultClearTimer) clearTimeout(vaultClearTimer);
        if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
        if (syncWatcher) {
          try { syncWatcher.close(); } catch {}
          syncWatcher = null;
        }
        stopCloudRelay();
        stopRingPc();
        stopScreenStream();
        stopPcAudioStream();
        stopAnnotationOverlay();
        stopInputHelper();
        if (p2pWs) {
          try { p2pWs.close(); } catch {}
          p2pWs = null;
        }
        for (const r of mjpegClients) r.end();
        for (const r of micAudioClients) r.end();
        for (const s of clients) s.destroy();
        for (const r of sseClients) r.end();
        const closeHttp = () =>
          wsServer.close(() => {
            httpServer.closeAllConnections?.();
            httpServer.close(resolve);
          });
        if (udpSocket) {
          const u = udpSocket;
          udpSocket = null;
          try {
            u.close(closeHttp);
          } catch {
            closeHttp();
          }
        } else {
          closeHttp();
        }
      }),
  };
}

export { createMintuConnectHost as createKairoHost };

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  const host = createMintuConnectHost();
  host.start().then((info) => {
    console.log("Kairo PC Host v2.0 (rev 6) is running!");
    console.log(`  Dashboard + QR: http://127.0.0.1:${info.httpPort}/`);
    console.log(`  LAN Address:    ${info.lanIp} (WS: ${info.wsPort}, Drop: ${info.httpPort}, UDP: ${info.udpPort})`);
    if (info.macAddress) console.log(`  MAC (WoL):      ${info.macAddress}`);
    console.log(`  Pairing PIN:    ${info.pin}`);
    if (info.relayUrl) console.log(`  Cloud Relay:    ${info.relayUrl} (E2E AES-256-GCM)`);
  });
}
