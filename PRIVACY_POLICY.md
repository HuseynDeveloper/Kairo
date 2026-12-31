# Privacy Policy — Kairo (Phone & PC Bridge)

**Last updated:** December 31, 2026  
**Publisher:** PixelGroup (Huseynov Huseyn)  
**Repository:** https://github.com/HuseynDeveloper/Kairo

## 1. Local-First Architecture & Zero Data Collection

Kairo is designed as a **100% local-first, open-source** continuity bridge between your Windows PC and Android phone.

1. **No Accounts or Telemetry:** Kairo does not require user accounts, does not display ads, and does not collect analytics, usage telemetry, crash dumps, or personal identifiers.
2. **Direct Local Communication:** By default, clipboard sync, file transfers, remote desktop streaming, live audio streaming, screen annotations, webcam streaming, SMS management, and device controls happen directly over your local Wi-Fi network or USB (`adb reverse`) between your own devices.
3. **Optional End-to-End Encrypted Cloud Relay:** If you explicitly enable the optional Cloud Relay feature, all payloads are encrypted locally on your devices using **AES-256-GCM** with keys derived solely during QR/PIN pairing. Neither PixelGroup nor any relay server can read, inspect, or store your messages, files, or clipboard contents.

## 2. Local Storage on Your Device

Kairo stores only the following data locally on your own machine:

1. Configuration and paired device tokens inside your local Windows user profile (`%APPDATA%\Kairo\config.json`).
2. WebView2 browser cache inside `%LOCALAPPDATA%\Kairo\WebView2`.
3. Received files, synced folder items, and backups inside your chosen Downloads folder (`Downloads\Kairo` by default).

You can delete all locally stored settings and files at any time by clearing those folders or uninstalling Kairo.

## 3. Permissions Used on Windows & Android

1. **Local Network & USB Access:** Used solely to pair and communicate directly between your PC and phone.
2. **Full Trust Desktop Capability (`runFullTrust`):** Required on Windows to run the local bridge server, capture desktop frames for remote control, stream system audio (WASAPI loopback), control media/volume, and open local files.
3. **Optional Android Permissions (Camera, Microphone, Storage, Notifications, SMS):** Requested only when you enable the corresponding features (Phone Webcam, Wireless Mic, File Browser, Notification Mirroring, or 2-Way SMS). No permission data is ever sent to third parties.

## 4. Third-Party Services

The optional **Check for Updates** button queries the public GitHub Releases API (`https://api.github.com/repos/HuseynDeveloper/Kairo/releases/latest`) only when you click it. No personal data is transmitted in this request.

## 5. Contact

If you have any questions about this Privacy Policy, please open an issue at:  
https://github.com/HuseynDeveloper/Kairo/issues
