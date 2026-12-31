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

1. **Instant Pairing & Trusted Devices**: QR code scan, 6-digit timing-safe PIN, automatic LAN discovery, multi-phone switching, and a Trusted Devices manager (rename or revoke phones anytime).
2. **Universal Clipboard, Clipboard Images & Auto-OTP**: Bidirectional text & `Win+Shift+S` clipboard image sync, 10-item history, multi-language 2FA/OTP auto-copy, and 1-click **Show as QR** for any text, link, or note.
3. **Android Share Sheet & Multi-File Drop**: Native **Share -> Kairo** from WhatsApp, Gallery, Chrome, or Files; multi-file batch transfers with live progress bar and `MB/s` speed; full-window drag-and-drop overlay; searchable & filterable transfer history (`All`, `Images`, `Docs`, `Archives`); Windows Explorer right-click **Send to Phone (Kairo)**; plus an app-free 5-minute **Guest Drop** link with 4-digit PIN for iPhone, Mac, or any browser.
4. **Dedicated Touchpad Tab & Full-Screen Magic Trackpad**: Full-height trackpad tab plus 1-tap Full-Screen mode with adjustable cursor speed, 1-finger tap-to-click, 2-finger smooth scroll, Left/Middle/Right click bar, and floating Wireless Keyboard.
5. **Now Playing (SMTC) & Full Audio Desk**: Live Windows media info (song title, artist, app, play/pause/prev/next), Master Windows Volume slider + Mute + quick presets (`20%`, `60%`, `100%`), and per-app Windows Volume Mixer (Core Audio).
6. **Live Phone Screen Mirror & Peek PC Screen**: Stream your Android screen live into Kairo Desktop over local Wi-Fi (`MediaProjection`) with 1-click Snapshot save, or capture & send PC screenshots straight to your phone.
7. **Live PC Hardware Monitor & Custom PC Macros**: Auto-refreshing CPU %, RAM GB, Disk C:, Battery, and Uptime on your phone, plus editable allowlisted 1-tap PC Macros (`Open VS Code`, `Open Terminal`, `Screenshot to Phone`, `Toggle PC Mute`, `Lock PC`, custom URLs).
8. **Shared Notes, Continuity Camera, OCR & Phone Quick Controls**: Real-time synced Scratchpad between PC and Phone, Continuity Camera, on-device ML Kit OCR straight to PC clipboard, notification mirroring with Quick Reply, incoming call auto-pause, plus PC-side Phone Flashlight, Ringer Mode (`Normal / Vibrate / Silent`), Direct Dial, and Phone Storage/Wi-Fi telemetry.
9. **25 Complete Languages, Global Hotkeys & Background Keep-Alive**: Full 25-language localization (including RTL for Arabic & Persian) across both PC and Android, Windows global hotkeys (`Ctrl+Alt+K` Show/Hide Kairo, `Ctrl+Alt+V` Send PC Clipboard to Phone), and Android Foreground Service keep-alive.
10. **Zero-Knowledge Cloud Relay**: Optional away-from-home control over AES-256-GCM encrypted WebSocket relay (self-hostable Node.js or Cloudflare Workers Durable Objects).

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
