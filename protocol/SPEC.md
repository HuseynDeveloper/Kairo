# Kairo Protocol (`KCP/1.0`, rev 4)

## 1. Transport & Ports

1. **UDP Discovery**: `0.0.0.0:48100` — broadcasts device presence (`device_id`, `device_name`, `platform`, `ws_port`, `http_port`) on local LAN.
2. **WebSocket Control Channel**: `ws://<host>:48101` — RFC 6455 JSON message channel for pairing, clipboard sync, battery/heartbeat, notifications, and remote controls.
3. **HTTP File Transfer**: `http://<host>:48102` — local LAN file upload/download endpoint (`POST /upload`, `GET /pair-info`, `GET /health`).

## 2. QR Pairing URI

```text
kairo://pair?id=<deviceId>&host=<lanIp>&port=48101&http=48102&pin=<6-digit-pin>
```

## 3. JSON Envelope

```json
{
  "v": 1,
  "type": "clipboard_sync",
  "id": "msg-uuid",
  "ts": 1735550000000,
  "payload": {}
}
```

## 4. Message Types

1. `pair_req`: `{ device_id, device_name, platform, pin }`
2. `pair_ack`: `{ ok, session_token, host_name, error? }`
3. `heartbeat`: `{ battery_percent, is_charging, device_name }`
4. `clipboard_sync`: `{ text, source_device }`
5. `notification`: `{ app_name, title, body, timestamp }`
6. `media_control`: `{ action: "play_pause" | "next" | "previous" | "vol_up" | "vol_down" | "mute" }`
7. `file_received`: `{ name, size, saved_path }`
8. `ping_device`: `{ message }`
