<p align="center">
  <img src="assets/kairo-logo.png" alt="Kairo" width="96" height="96" />
</p>

<h1 align="center">Kairo</h1>

<p align="center">
  Open-source, privacy-first <strong>Phone &lt;-&gt; PC continuity bridge</strong> with direct Local Wi-Fi transport, 25 languages, restrained Light &amp; Dark themes, and optional <strong>Zero-Knowledge End-to-End Encrypted (AES-256-GCM) Cloud Relay</strong>.
</p>

## Preview

| Light Mode | Dark Mode |
| :---: | :---: |
| ![Kairo Desktop Light](assets/screenshot-desktop-light.png) | ![Kairo Desktop Dark](assets/screenshot-desktop-dark.png) |

## Features

1. **Instant Pairing & Multi-Device**: QR code scan, 6-digit timing-safe PIN, and automatic LAN discovery with multi-phone switching.
2. **Universal Clipboard & Auto-OTP**: Bidirectional clipboard sync, 10-item history, optional Windows auto-clipboard watcher, and multi-language 2FA/OTP auto-copy.
3. **Bidirectional Drop & Guest Web Drop**: Fast LAN file and photo transfers, Windows Explorer right-click **Send to Phone (Kairo)**, plus an app-free 5-minute temporary Guest Drop link with 4-digit PIN for iPhone, Mac, or any browser.
4. **Remote Input & Presentation**: Low-latency Virtual Touchpad, Remote Keyboard, Presenter Slide Remote, App Volume Mixer, Peek PC Screen, Quick Actions (Lock, Sleep, Turn Off Display, Shutdown Timer), and Wake-on-LAN.
5. **Continuity Camera, OCR & Phone Storage**: Snap photos directly onto PC, scan text via on-device ML Kit OCR straight to PC clipboard, browse phone photos/files, mirror notifications with Quick Reply, and auto-pause PC media on incoming calls.
6. **25 Languages & Restrained Themes**: Full localization (including RTL for Arabic and Persian) with clean Light and non-neon Charcoal Dark themes.
7. **Zero-Knowledge Cloud Relay**: Optional away-from-home control over AES-256-GCM encrypted WebSocket relay (self-hostable Node.js or Cloudflare Workers Durable Objects).

## Architecture

| Directory | Role | Stack |
| :--- | :--- | :--- |
| `desktop/` | Native Windows desktop app (`Kairo.exe`) with System Tray, Auto-Start, Explorer Right-Click Send, and Firewall helper | Rust + `tao` + `wry` (WebView2) + `tray-icon` |
| `pc-host/` | Local LAN server, WebSocket bridge, Light/Dark UI, 25-language i18n, Guest Drop, Auto-OTP, App Volume Mixer, E2E Cloud client | Node.js ESM + bundled Inter font |
| `mobile/` | Android mobile app (`app.kairo.android` / `Kairo.apk`) | Flutter + Native Kotlin (ML Kit QR & OCR, AES-GCM, Alarm, Lock, Notifications, MediaStore) |
| `cloud-relay/` | Zero-knowledge WebSocket relay for away-from-home remote access | Node.js (zero deps) + Cloudflare Workers Durable Objects (`cf-worker/`) |
| `protocol/` | `KCP/1.0` (rev 4) message & security specification | Markdown |

## Security Model

1. **Localhost-Only Admin & Dashboard**: `/`, `/pair-info`, `/qr.svg`, `/events`, and `/api/*` strictly require `127.0.0.1` loopback; remote LAN requests return `403 Forbidden`.
2. **Timing-Safe PIN + Brute-Force Protection**: 6-digit pairing PIN uses SHA-256 `timingSafeEqual` and locks out an IP for 60 seconds after 5 consecutive failures.
3. **Per-Session Bearer Tokens**: File upload (`POST /upload`) and PC-to-Phone download (`GET /pc-drop/:id`) require a 256-bit `X-Mintu-Token` issued only after pairing and revoked immediately on `Disconnect`.
4. **Zero-Knowledge Cloud Relay**: Away-from-home traffic is encrypted client-side with **AES-256-GCM** (random 96-bit IV + room-bound AAD) and room admission uses `HMAC-SHA256(roomSecret, "mintu-relay-auth:" + roomId)`. The relay server never sees plaintext or `roomSecret`.
5. **Hardened OS Bridge**: No shell string interpolation; filenames are sanitized against path traversal and Windows reserved names; `Open URL` enforces `http://` / `https://`; Android remote lock and notification sync are strictly opt-in.

## Quick Start

1. **Windows (Standalone Portable Bundle — No Node.js Required)**:
   1. Download and unzip `Kairo-Windows-x64.zip`.
   2. Double-click `Kairo.exe` (runs cleanly in System Tray 24/7; settings are stored in `%APPDATA%\Kairo\config.json`).
   3. If your phone cannot discover your PC over Wi-Fi, right-click the Kairo tray icon and click **Allow LAN in Windows Firewall** (or run `Allow-LAN-Firewall.cmd`).
2. **Android**:
   1. Install `Kairo.apk` (`app.kairo.android`).
   2. Scan the QR code shown in Kairo Desktop or tap **Enter PIN instead** on the same Wi-Fi.
3. **Optional Cloud Relay (Away from Home)**:
   1. Self-host Node relay: `cd cloud-relay && npm start` (or deploy `cloud-relay/cf-worker` via `npx wrangler deploy`).
   2. Click **Cloud E2E: Off** in the bottom-right status bar of Kairo Desktop, paste your `wss://...` URL, and click **Save**.
   3. Your paired phone automatically receives the E2E room key over local Wi-Fi and seamlessly fails over to **Cloud E2E** when away from home.

## Running Tests

```bash
cd pc-host && npm test
cd ../cloud-relay && npm test
cd ../mobile && flutter analyze && flutter test
```

## License

MIT — see [LICENSE](LICENSE).
