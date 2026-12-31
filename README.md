<p align="center">
  <img src="assets/kairo-logo.png" alt="Kairo" width="104" height="104" />
</p>

<h1 align="center">Kairo</h1>

<p align="center">
  <strong>Open-Source, Privacy-First Continuity Suite, AnyDesk-Style Remote Desktop, Wireless Webcam/Mic &amp; Multi-Device Workspace</strong><br />
  Connect Android, Windows, macOS, Linux, and any Browser (iPhone/iPad) over encrypted Local Wi-Fi, 100+ MB/s USB Cable, or Zero-Knowledge Cloud E2E — with zero accounts, zero tracking, and zero vendor lock-in.
</p>

<p align="center">
  <a href="https://kairobridge.pages.dev"><img src="https://img.shields.io/badge/website-kairobridge.pages.dev-0A66FF?style=flat-square" alt="Official Website" /></a>
  <a href="https://github.com/HuseynDeveloper/Kairo/releases"><img src="https://img.shields.io/badge/version-v1.2.0-0A66FF?style=flat-square" alt="Version v1.2.0" /></a>
  <img src="https://img.shields.io/badge/protocol-KCP%2F1.0%20Rev%207-1F9D55?style=flat-square" alt="Protocol Rev 7" />
  <img src="https://img.shields.io/badge/encryption-AES--256--GCM-1D1D1F?style=flat-square" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/languages-25%20(incl.%20RTL)-0A66FF?style=flat-square" alt="25 Languages" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6E6E73?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <strong>Official Website:</strong> <a href="https://kairobridge.pages.dev">https://kairobridge.pages.dev</a> &nbsp;|&nbsp;
  <a href="https://github.com/HuseynDeveloper/Kairo/releases/latest">Download v1.2.0</a> &nbsp;|&nbsp;
  <a href="https://buy.polar.sh/polar_cl_2SJQHejfoYWTWvDrAV0KkDpIc6B6d3pOP2qPq4H155b">Support Kairo</a> &nbsp;|&nbsp;
  <a href="PRIVACY_POLICY.md">Privacy Policy</a>
</p>

---

## Preview

| Light Mode | Dark Mode (Matte Charcoal — Zero Neon) |
| :---: | :---: |
| ![Kairo Desktop Light](assets/screenshot-desktop-light.png) | ![Kairo Desktop Dark](assets/screenshot-desktop-dark.png) |

---

## Why Kairo?

Most continuity tools force you into one ecosystem, require cloud accounts, throttle file sizes, or split remote desktop, webcam, clipboard, and file sharing across five separate paid apps. **Kairo unifies everything into one fast, local-first, open-source suite**:

| Capability | Kairo v1.2.0 | Microsoft Phone Link | KDE Connect | LocalSend | AnyDesk (Free) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **No Account / Zero Telemetry** | Yes | No | Yes | Yes | No |
| **Local Wi-Fi AES-256-GCM Encryption** | Yes | Partial | TLS | TLS | Proprietary |
| **3-Way Remote Desktop (`Phone->PC`, `PC->PC`, `PC->Phone`)** | Yes (20-30 FPS) | No | Partial | No | Yes (nag limits) |
| **Multi-Monitor Selector & Live Screen Annotation** | Yes | No | No | No | Paid / Limited |
| **Bidirectional Audio (Phone as PC Mic + PC Audio on Phone)** | Yes | No | No | No | Partial |
| **Wireless Phone Webcam (OBS MJPEG Ready)** | Yes | Limited | No | No | No |
| **8 GB Streaming Transfers + Auto-Sync Folder** | Yes | No | Basic | Yes | Limited |
| **Nested Phone Storage Browser (Upload / Mkdir / Rename / Preview)** | Yes | No | SFTP | No | No |
| **Stream Deck 3x4 Macro Pad & Live PC Window Switcher** | Yes | No | No | No | No |
| **Burn-After-Read Vault (30s Auto-Wipe) & Proximity Auto-Lock** | Yes | No | No | No | No |
| **USB Ultra-Fast Mode (`adb reverse`, Wi-Fi Free)** | Yes | No | No | No | No |
| **App-Free Browser Companion PWA (iPhone / iPad / Mac)** | Yes | No | No | App needed | No |
| **Optional Zero-Knowledge Cloud Relay (Away From Home)** | Yes | Cloud-only | No | No | Closed servers |

---

## Complete Feature Overview (v1.2.0)

### 1. AnyDesk-Style 3-Way Remote Desktop (Native Win32 GDI+ Engine)
1. **Phone to PC Control (Up to 30 FPS)**: Native Win32 GDI+ screen capture built directly into `Kairo.exe` (zero PowerShell, zero Defender AMSI conflicts, HiDPI-aware) with dirty-frame hash skipping so static screens use near-zero bandwidth. Supports `10 / 20 / 30 FPS` live switching, pixel-accurate tap-to-click, double-tap, long-press right-click, smooth finger drag cursor movement, scroll, floating keyboard, and a dedicated **Shortcut Bar** (`Alt+Tab`, `Win`, `Win+D`, `Ctrl+C`, `Ctrl+V`, `Ctrl+Z`, `Esc`, `F5`, `Ctrl+Shift+Esc`).
2. **PC to PC Remote Control**: Auto-discover other Kairo PCs on LAN or connect via IP + 6-digit PIN over AES-256-GCM encryption, with full mouse, right-click, double-click, wheel scroll, keyboard input, direct file drop, and a prominent red **Stop Remote Control** kill-switch banner on the controlled PC.
3. **Multi-Monitor Selector**: Native Win32 `EnumDisplayMonitors` detects every connected display; switch seamlessly between `Display 1`, `Display 2`, etc. from either Android or another PC, with exact per-monitor cursor coordinate mapping.
4. **Live Screen Annotation (Whiteboard Overlay)**: Draw crisp Red, Blue, or Amber highlights and circles directly onto the controlled Windows desktop via a native click-through transparent Win32 layered overlay (`WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST`), and clear with one tap.
5. **PC to Phone Screen Mirror & Interactive Touch**: Wireless Android Screen Mirror (`MediaProjection`) with optional interactive Tap, Swipe, Back, Home, Recents, and Remote Typing (`AccessibilityService`) — no USB cable required.

### 2. Bidirectional Audio & High-FPS Wireless Webcam
1. **Listen to PC Audio on Phone (WASAPI Loopback)**: Native Windows WASAPI Loopback audio capture streams your PC's live audio (16 kHz 16-bit PCM) directly to your Android phone's `AudioTrack` — ideal for watching movies or listening to desktop music through phone headphones.
2. **Phone as Wireless PC Microphone**: Stream your Android microphone (`AudioRecord`, `VOICE_COMMUNICATION`) to Kairo Desktop with a live VU level meter and selectable Windows audio output device (`setSinkId`) — select **VB-Cable / Virtual Audio Input** to use your phone as a crisp wireless mic in Discord, Zoom, Teams, or OBS.
3. **Low-Lag Wireless Phone Webcam (OBS & Browser Ready)**: Hardware Camera2 JPEG stream (`<= 480x360`, upright auto-orientation, strict in-flight frame-drop gate for <200ms latency) with front/rear camera flip, live FPS counter, and an OBS-ready MJPEG endpoint at `http://127.0.0.1:48102/api/phone-cam.mjpeg`.

### 3. Unlimited File Transfers, Phone Storage Manager, Previewer & Auto-Sync
1. **8 GB Streaming Transfers & Full-Window Drag-and-Drop**: Multi-gigabyte files stream directly to disk (`POST /upload`) with minimal RAM usage, live transfer progress bar, `MB/s` throughput readout, multi-file batch sending, Android Share Sheet (`Share -> Kairo`), and Windows Explorer right-click **Send to Phone (Kairo)**.
2. **Full Nested Phone Storage Browser**: Browse `Download`, `DCIM`, `Documents`, and `Pictures` recursively with clickable Breadcrumbs, `Up` navigation, Folder icons, **Upload Here** (upload straight into the open phone subfolder), **New Folder**, **Rename**, and **Download** — all protected by canonical-path traversal validation.
3. **Instant In-App File Previewer**: Preview images (`PNG`, `JPG`, `WEBP`, `GIF`, `SVG`), embedded **PDFs**, and formatted source code / text / Markdown / JSON / CSV files directly inside Kairo's modal viewer — works for both PC received files and remote phone files (RAM-cached on demand without cluttering your Downloads folder).
4. **Kairo Auto-Sync Folder**: Opt-in automatic two-way synchronization between PC and Phone (`Downloads\Kairo\Sync`) using debounced `fs.watch` and SHA-256 hash loop prevention so files stay effortlessly in sync without ping-ponging.
5. **Auto Photo Backup & Persistent File History**: Automatically back up new camera photos over LAN to `Downloads\Kairo\PhotoBackup`, choose any custom download directory in Settings, and keep your received files history intact across restarts.
6. **Multi-Device Broadcast (`Send All`)**: When 2 or more devices are paired, enable `Send All` to broadcast text, snippets, or files to every connected device simultaneously.

### 4. Productivity, Stream Deck, Window Switcher & Continuity Tools
1. **Stream Deck Mode (3x4 Macro Pad)**: Launch a full-screen 3-column customizable tactile macro grid on Android featuring all your custom PC macros alongside built-in system buttons (Play/Pause, Mute, Screenshot, Lock PC, Display Off, Find PC, Alt+Tab, Desktop, Task Manager).
2. **Live PC Window / App Switcher**: View all open titled desktop windows directly from your phone (`Chrome`, `VS Code`, `Spotify`, games, etc.) and **Focus**, **Minimize**, or gracefully **Close** any window with one tap.
3. **Dedicated Full-Screen Magic Trackpad & Media Desk**: Full-height Touchpad tab + Full-Screen trackpad mode (adjustable sensitivity slider, 2-finger vertical scroll, Left/Middle/Right click, floating wireless keyboard, Presenter remote), live Windows **SMTC Now Playing**, Master Volume + `20% / 60% / 100%` presets, and per-app Windows Core Audio Volume Mixer.
4. **Quick Snippets & Shared Notes**: Save reusable templates (IBAN, email, address, code blocks) in PC Settings/Notes and fire them in 1 tap from either PC or Android, alongside real-time two-way Shared Notes.
5. **Clipboard Power Suite**: Two-way clipboard sync, optional Auto-Clipboard watcher, `Win+Shift+S` Clipboard Image sending, searchable 10-item Clipboard History, **Show as QR** modal, Auto-OTP 2FA code extraction, Continuity Camera, and on-device Google ML Kit OCR text scanner.
6. **2-Way SMS, Notifications & Call Sync**: Opt-in 2-way SMS inbox & multi-part Unicode SMS sending (dual-SIM aware) with 1-click thread reply, Android Notification mirroring with Quick Reply, per-app **Mute / Blacklist** filtering, remote phone dialer, and Call Sync (auto-pauses PC media when your phone rings).

### 5. Security, Privacy & Smart Automations
1. **Burn-After-Read Vault (30s Self-Destructing Secret Share)**: Toggle `Vault 30s` on PC or Android to share passwords, PINs, or sensitive tokens without writing them to clipboard history — automatically wipes the system clipboard on the receiving device after 30 seconds.
2. **Proximity Auto-Lock (15s Cancelable Countdown)**: Optionally auto-lock Windows 15 seconds after your paired phone disconnects (with a visible **Cancel Lock** banner and automatic cancellation if your phone reconnects).
3. **Focus / Do-Not-Disturb Sync**: Two-way Focus Mode toggle synced between PC and Phone, plus automatic Windows fullscreen detection (`SHQueryUserNotificationState`) that silently mutes notification popups during fullscreen games, movies, or presentations.
4. **USB Ultra-Fast Mode (`adb reverse`)**: Automatically detects connected Android USB devices and sets up wired `adb reverse` tunnels (`48101`, `48102`) for 100+ MB/s transfers and zero-latency remote desktop even without Wi-Fi.
5. **Android Quick Settings Tiles & Silent Auto-Reconnect**: Add **Kairo: Lock PC** and **Kairo: Touchpad** directly to the Android notification shade for 1-tap control without opening the app, backed by a Foreground Keep-Alive Service and silent background Auto-Reconnect when Wi-Fi or screen wakes.
6. **Dedicated PC Settings Center & 25 Complete Languages**: Unified Settings tab (Theme, 25 languages including Arabic/Persian RTL, Start with Windows, Explorer Right-Click Send, Native Download Folder Picker, Blocked Notification Apps, Auto-OTP, Focus Mode, Firewall LAN helper, USB Bridge, and live GitHub Auto-Update Checker).
7. **Bidirectional Browser Companion PWA (iPhone / iPad / Mac / Linux)**: Generate a temporary 5-minute Guest Drop QR + 4-digit PIN for completely app-free two-way clipboard, file send/download, Shared Notes, Media Remote, and Touchpad right inside Safari or any mobile/desktop browser.
8. **Find My Device, Wake-on-LAN & Power Controls**: Ring Phone (max alarm volume) or Ring PC (built-in WAV sonar alarm), Remote Lock Phone (Device Admin) or Lock/Sleep/Display Off/60s Cancelable Shutdown PC, plus Wake-on-LAN Magic Packet support.

---

## Architecture

```text
+-------------------------------------------------------------------+
|  Kairo Desktop (Rust: tao + wry WebView2 + tray-icon)             |
|  - Native Win32 GDI+ Capture (Multi-Monitor, 30 FPS, Delta Skip)  |
|  - Native Win32 WASAPI Loopback Audio Stream                      |
|  - Native Win32 Click-Through Annotation Overlay                  |
|  - Global Hotkeys (Ctrl+Alt+K, Ctrl+Alt+V) & System Tray          |
+-------------------------------+-----------------------------------+
                                | spawns local loopback host (:48102)
+-------------------------------v-----------------------------------+
|  pc-host (Node.js ESM, KCP/1.0 Protocol Rev 7)                    |
|  - Local LAN WebSocket (:48101) with AES-256-GCM (lan_enc)        |
|  - Streaming 8 GB HTTP Drop & Sync Server (:48102)                |
|  - UDP Auto-Discovery Responder (:48100)                          |
|  - Bidirectional Companion PWA (/guest/<id>)                      |
|  - Optional Zero-Knowledge Cloud Relay E2E Client                 |
+---------------+-------------------------------+-------------------+
                | LAN Wi-Fi / USB (127.0.0.1)   | Optional Cloud E2E (WSS)
                v                               v
+-------------------------------+   +-------------------------------+
|  Kairo Android (Flutter +     |   |  cloud-relay (Node.js or       |
|  Native Kotlin)               |   |  Cloudflare Workers DO)       |
|  - Camera2 Webcam & AudioRec  |   |  - Zero-Knowledge Blind Relay |
|  - AudioTrack PC Audio Player |   |  - HMAC Room Auth + AES-GCM   |
|  - MediaProjection & A11y     |   +-------------------------------+
|  - Quick Settings Tiles       |
|  - ML Kit QR & On-Device OCR  |
+-------------------------------+
```

| Directory | Role | Stack |
| :--- | :--- | :--- |
| `desktop/` | Cross-platform native desktop shell (`Kairo.exe` / macOS / Linux) with System Tray, Auto-Start, Hotkeys, Native Screen Capture, WASAPI Loopback, and Annotation Overlay | Rust + `tao` + `wry` + `tray-icon` (zero external capture deps) |
| `installer/` | Standalone 1-click Windows installer (`Kairo-Setup.exe`) embedding runtime, shortcuts, Explorer context menu, and Add/Remove Programs uninstaller | Rust + Win32 API |
| `pc-host/` | Local KCP/1.0 Rev 7 server, AES-256-GCM LAN/Cloud crypto, Windows/macOS/Linux OS bridge, Light/Dark Dashboard UI, Companion PWA, 25-language i18n | Node.js ESM + bundled Inter font |
| `mobile/` | Android companion app (`app.kairo.android` / `Kairo.apk`) | Flutter + Native Kotlin |
| `cloud-relay/` | Zero-knowledge WebSocket relay for away-from-home remote access | Node.js (zero deps) + Cloudflare Workers Durable Objects (`cf-worker/`) |
| `scripts/` | Cross-platform packaging scripts (`build-macos.sh`, `build-linux.sh`, `kairo-setup.iss`) | Bash + Inno Setup |
| `.github/workflows/` | Automated CI & cross-platform build matrix (`Windows`, `macOS`, `Linux`) | GitHub Actions |
| `protocol/` | `KCP/1.0` protocol & security specification | Markdown |

---

## Security & Privacy Model

1. **Zero Accounts & Zero Telemetry**: Kairo never requires registration, never sends analytics, and works 100% offline on local Wi-Fi or USB.
2. **Localhost-Only Admin & Dashboard**: `/`, `/pair-info`, `/qr.svg`, `/events`, and all `/api/*` endpoints enforce strict `127.0.0.1` / `::1` loopback checks; external LAN requests receive `403 Forbidden`.
3. **End-to-End AES-256-GCM on BOTH LAN & Cloud**: Every authenticated LAN WebSocket message is wrapped in `lan_enc` using a random 96-bit IV and session-bound AAD, protecting traffic even on shared office or cafe Wi-Fi. Away-from-home Cloud Relay traffic is client-side encrypted with `AES-256-GCM` and gated by `HMAC-SHA256(roomSecret, "mintu-relay-auth:" + roomId)` — the relay server never sees plaintext or keys.
4. **Timing-Safe PIN + Brute-Force Lockout**: Pairing PIN verification uses SHA-256 `crypto.timingSafeEqual` and automatically locks out any IP for 60 seconds after 5 consecutive failed attempts.
5. **Per-Session 256-bit Bearer Tokens**: File transfers (`POST /upload`, `GET /pc-drop/:id`, `POST /sync-upload`, `GET /sync-file/:name`) require a per-session 256-bit `X-Mintu-Token` immediately invalidated on `Disconnect` or `Revoke`.
6. **Hardened OS Bridge & Safe Storage Containment**: Zero arbitrary shell interpolation; macros execute strictly allowlisted actions; filenames are sanitized against path traversal (`..`), null bytes, and Windows reserved device names; Android storage browsing/writing/renaming validates canonical paths strictly inside `Download`, `DCIM`, `Documents`, and `Pictures`; all sensitive phone permissions (SMS, Notification Sync, Device Admin Lock, Accessibility Remote Control, Microphone, Camera) are strictly opt-in.

---

## Installation & Quick Start

### Windows (Recommended — 1-Click Installer)
1. Download **`Kairo-Setup.exe`** from [GitHub Releases](https://github.com/HuseynDeveloper/Kairo/releases).
2. Double-click `Kairo-Setup.exe` — installs cleanly to `%LOCALAPPDATA%\Programs\Kairo` with bundled Node.js runtime, Desktop & Start Menu shortcuts, Explorer Right-Click Send, and standard Windows Uninstaller.
3. Global Windows hotkeys: `Ctrl+Alt+K` toggles the Kairo window; `Ctrl+Alt+V` sends your current Windows clipboard straight to your phone.
4. If your phone cannot see your PC on Wi-Fi, open **Settings -> System & Updates** inside Kairo and click **Allow LAN Firewall** (or right-click the Kairo tray icon).

### Windows (Portable — No Install)
1. Download and unzip **`Kairo-Windows-x64.zip`**.
2. Double-click `Kairo.exe` inside the extracted folder. (Keep `pc-host/`, `assets/`, and `runtime/` in the same folder as `Kairo.exe`.)

### Android
1. Download and install **`Kairo.apk`** (`app.kairo.android`) from [GitHub Releases](https://github.com/HuseynDeveloper/Kairo/releases).
2. Ensure both devices are on the same Wi-Fi network (or plug in a USB cable and tap **USB Mode**).
3. Scan the QR code shown in Kairo Desktop, or tap **Enter PIN instead -> Find PC** and enter the 6-digit PIN.

### macOS & Linux (Build From Source)
```bash
# macOS (.app + .dmg)
cd pc-host && npm ci --omit=dev && cd ..
chmod +x scripts/build-macos.sh && ./scripts/build-macos.sh

# Linux (AppDir / .AppImage)
cd pc-host && npm ci --omit=dev && cd ..
chmod +x scripts/build-linux.sh && ./scripts/build-linux.sh
```

### Optional Self-Hosted Cloud Relay (Away-From-Home Access)
1. Run on any Node.js host:
   ```bash
   cd cloud-relay && npm start
   ```
   Or deploy to Cloudflare Workers Durable Objects:
   ```bash
   cd cloud-relay/cf-worker && npx wrangler deploy
   ```
2. In Kairo Desktop, click **Cloud E2E: Off** in the bottom status bar, enter your `wss://...` URL, and click **Save**.
3. Your paired Android device automatically receives the end-to-end room credentials over LAN and seamlessly fails over to Cloud E2E when away from home.

---

## Network Ports Reference

| Port | Protocol | Purpose | Exposure |
| :--- | :--- | :--- | :--- |
| `48100` | UDP | Local LAN Auto-Discovery (`KAIRO_DISCOVER`) | Private LAN only |
| `48101` | TCP / WebSocket | Encrypted Control, Remote Desktop, Audio, Webcam, SMS, Clipboard (`lan_enc`) | Private LAN / USB loopback |
| `48102` | TCP / HTTP | Loopback Dashboard UI (`127.0.0.1` only) + Authenticated Streaming Drop & Companion PWA | Admin: `127.0.0.1` only; Drop/PWA: LAN |

---

## Development & Running Tests

```bash
# 1. PC Host Protocol, Security, Dashboard UI & Rev 7 Automated Tests (7/7)
cd pc-host
npm install
npm test

# 2. Zero-Knowledge Cloud Relay E2E Tests (1/1)
cd ../cloud-relay
npm test

# 3. Android Static Analysis & Widget Tests (2/2)
cd ../mobile
flutter analyze
flutter test

# 4. Build Native Desktop & 1-Click Windows Installer
cd ../desktop && cargo build --release
cd ../installer && cargo build --release
```

Runtime user settings are stored outside the repository in `%APPDATA%\Kairo\config.json` (Windows) or `~/.config/kairo/config.json` (macOS/Linux), and WebView data in `%LOCALAPPDATA%\Kairo\WebView2`.

---

## Contributing & License

Contributions, translations, bug reports, and macOS/Linux testing are welcome! Feel free to open an Issue or Pull Request on [GitHub](https://github.com/HuseynDeveloper/Kairo).

Released under the **MIT License** — see [LICENSE](LICENSE) for details.
