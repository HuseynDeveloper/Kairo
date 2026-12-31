<p align="center">
  <img src="assets/kairo-logo.png" alt="Kairo" width="96" height="96" />
</p>

<h1 align="center">Kairo</h1>

<p align="center">
  Open-source, privacy-first <strong>Phone &lt;-&gt; PC continuity bridge</strong> with direct Local Wi-Fi transport, full-screen Trackpad, Live Phone Screen Mirror, SMTC Now Playing, Android Share Sheet, 25 complete languages, restrained Light &amp; Dark themes, and optional <strong>Zero-Knowledge End-to-End Encrypted (AES-256-GCM) Cloud Relay</strong>.
</p>

## Preview

| Light Mode | Dark Mode |
| :---: | :---: |
| ![Kairo Desktop Light](assets/screenshot-desktop-light.png) | ![Kairo Desktop Dark](assets/screenshot-desktop-dark.png) |

## Features

1. **AnyDesk-Style 3-Way Remote Desktop (`Phone → PC`, `PC → PC`, `PC → Phone`)**:
   1. **Phone → PC**: Live interactive Windows desktop stream on your phone with exact tap-to-click, double-tap, right-click, scroll, and floating keyboard (works on Local Wi-Fi and Cloud E2E).
   2. **PC → PC**: Discover nearby Kairo PCs on LAN or connect via IP + 6-digit PIN with full mouse/keyboard/scroll/file transfer and a visible 1-click safety kill-switch banner on the controlled PC.
   3. **PC → Phone**: Wireless Android Screen Mirror (`MediaProjection`) with opt-in interactive Touch, Swipe, Back/Home/Recents, and Keyboard (`AccessibilityService`) — no USB or ADB required.
2. **Local Wi-Fi AES-256-GCM + Zero-Knowledge Cloud Relay**: End-to-end AES-256-GCM encryption on BOTH Local Wi-Fi (`lan_enc`, safe even on public/cafe Wi-Fi) AND optional away-from-home Cloud Relay (Node.js or Cloudflare Workers Durable Objects).
3. **Unlimited Multi-GB Streaming Transfers & Auto Photo Backup**: Streaming disk uploads up to 8 GB with minimal RAM, multi-file batch transfers with live progress & `MB/s`, full-window drag-drop overlay, searchable transfer history, Android Share Sheet (`Share -> Kairo`), Explorer right-click Send, and automatic LAN Photo Backup (`Downloads\Kairo\PhotoBackup`).
4. **Bidirectional Browser Companion PWA (iPhone / iPad / Mac / Linux)**: Scan the temporary Guest QR in Safari or any browser for app-free bidirectional clipboard, file send & receive, Shared Notes, Media Remote, and Touchpad.
5. **Wireless Phone Webcam (OBS & Browser Ready)**: Stream your Android front or rear camera wirelessly to Kairo Desktop and OBS (`http://127.0.0.1:48102/api/phone-cam.mjpeg`).
6. **Dedicated Full-Screen Magic Trackpad & Now Playing Audio Desk**: Full-height Touchpad tab + Full-Screen mode (speed slider, 2-finger scroll, L/M/R click, keyboard), live Windows SMTC Now Playing, Master Volume + presets (`20% / 60% / 100%`), and per-app Windows Volume Mixer.
7. **2-Way SMS, Notifications, Clipboard Images, OCR & Local Automations**: Opt-in 2-way SMS & Contacts on PC, Notification Quick Reply, `Win+Shift+S` clipboard image send, on-device ML Kit OCR, 1-click **Show as QR**, Custom PC Macros, Shared Notes, Phone Quick Controls (Flashlight / Ringer / Dial / Storage), Battery 100% Full Alert, Trusted Devices, Global Windows Hotkeys (`Ctrl+Alt+K`, `Ctrl+Alt+V`), Android Foreground Service, and **25 complete languages** (including RTL) with Light & matte Dark themes.

## Architecture

| Directory | Role | Stack |
| :--- | :--- | :--- |
| `desktop/` | Native Windows desktop app (`Kairo.exe`) with System Tray, Auto-Start, Global Hotkeys, Explorer Right-Click Send, and Firewall helper | Rust + `tao` + `wry` (WebView2) + `tray-icon` |
| `pc-host/` | Local LAN server (Protocol Rev 5), WebSocket bridge, Light/Dark UI, 25-language i18n, SMTC, Core Audio, Mirror, Notes, Macros, Guest Drop, E2E Cloud client | Node.js ESM + bundled Inter font |
| `mobile/` | Android mobile app (`app.kairo.android` / `Kairo.apk`) | Flutter + Native Kotlin (Share Sheet, Foreground Service, MediaProjection Mirror, ML Kit QR & OCR, AES-GCM, Alarm, Lock, Notifications, MediaStore) |
| `cloud-relay/` | Zero-knowledge WebSocket relay for away-from-home remote access | Node.js (zero deps) + Cloudflare Workers Durable Objects (`cf-worker/`) |
| `protocol/` | `KCP/1.0` (rev 5) message & security specification | Markdown |

## Security Model

1. **Localhost-Only Admin & Dashboard**: `/`, `/pair-info`, `/qr.svg`, `/events`, and `/api/*` strictly require `127.0.0.1` loopback; remote LAN requests return `403 Forbidden`.
2. **Timing-Safe PIN + Brute-Force Protection**: 6-digit pairing PIN uses SHA-256 `timingSafeEqual` and locks out an IP for 60 seconds after 5 consecutive failures.
3. **Per-Session Bearer Tokens**: File upload (`POST /upload`) and PC-to-Phone download (`GET /pc-drop/:id`) require a 256-bit `X-Mintu-Token` issued only after pairing and revoked immediately on `Disconnect` or `Revoke`.
4. **Zero-Knowledge Cloud Relay**: Away-from-home traffic is encrypted client-side with **AES-256-GCM** (random 96-bit IV + room-bound AAD) and room admission uses `HMAC-SHA256(roomSecret, "mintu-relay-auth:" + roomId)`. The relay server never sees plaintext or `roomSecret`.
5. **Hardened OS Bridge & Allowlisted Macros**: Zero arbitrary shell string interpolation; custom macros execute only strictly allowlisted actions; filenames are sanitized against path traversal and Windows reserved names; `Open URL` enforces `http://` / `https://`; Android remote lock and notification sync are strictly opt-in.

## Quick Start

1. **Windows (Standalone Portable Bundle — No Node.js Required)**:
   1. Download and unzip `Kairo-Windows-x64.zip`.
   2. Double-click `Kairo.exe` (runs cleanly in System Tray 24/7; settings are stored in `%APPDATA%\Kairo\config.json`).
   3. Global shortcuts: `Ctrl+Alt+K` toggles the Kairo window; `Ctrl+Alt+V` sends your current Windows clipboard straight to your phone.
   4. If your phone cannot discover your PC over Wi-Fi, right-click the Kairo tray icon and click **Allow LAN in Windows Firewall** (or run `Allow-LAN-Firewall.cmd`).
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
