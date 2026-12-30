# Security Policy

Kairo is designed as a privacy-first, open-source continuity bridge.

## Built-In Security Guarantees

1. **Loopback-Only Dashboard & Admin APIs**: `/`, `/qr.svg`, `/pair-info`, `/events`, and `/api/*` reject all non-loopback LAN requests with `403 Forbidden`.
2. **Timing-Safe PIN + Rate Limiting**: Pairing PIN verification uses SHA-256 `crypto.timingSafeEqual` and locks out an IP for 60 seconds after 5 consecutive failures.
3. **Per-Session Bearer Tokens**: Remote uploads (`POST /upload`) and PC-to-Phone downloads (`GET /pc-drop/:id`) require a 256-bit random `X-Mintu-Token` issued after pairing and revoked immediately on `Disconnect`.
4. **Zero-Knowledge End-to-End Encrypted Cloud Relay**: Remote traffic uses AES-256-GCM with random 96-bit IVs and room-bound AAD (`roomId`). Room admission uses `HMAC-SHA256(roomSecret, "mintu-relay-auth:" + roomId)` so the relay server never sees `roomSecret` or plaintext payloads.
5. **Strict Input & Path Validation**: All filenames are sanitized against directory traversal and Windows reserved names; `Open URL` strictly enforces `http://` and `https://`; remote OS commands are strictly allowlisted with zero shell string interpolation.
6. **Least-Privilege Android Permissions**: Notification Sync, Remote Lock (Device Admin `<force-lock />` only — never wipe), and Photos Gallery access are strictly opt-in.

## Reporting a Vulnerability

Please open a private GitHub Security Advisory on the Kairo repository with reproduction steps and affected component (`desktop`, `pc-host`, `mobile`, or `cloud-relay`).
