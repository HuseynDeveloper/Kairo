import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BRIDGE_DIR = path.dirname(fileURLToPath(import.meta.url));

function findKairoExe() {
  const candidates = [
    process.env.KAIRO_EXE_PATH,
    path.resolve(BRIDGE_DIR, "..", "Kairo.exe"),
    path.resolve(BRIDGE_DIR, "..", "release", "Kairo.exe"),
    path.resolve(BRIDGE_DIR, "..", "..", "release", "Kairo.exe"),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return null;
}

const VK_MAP = {
  play_pause: 0xb3,
  next: 0xb0,
  previous: 0xb1,
  vol_up: 0xaf,
  vol_down: 0xae,
  mute: 0xad,
  presenter_next: 0x27, // Right Arrow
  presenter_prev: 0x25, // Left Arrow
  presenter_start: 0x74, // F5
  presenter_exit: 0x1b, // Escape
};

let activeRingProc = null;
let inputHelperProc = null;

function runEncodedPs(script, timeout = 5000) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve({ ok: false, stdout: "" });
      return;
    }
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
      { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        resolve({ ok: !err, stdout: String(stdout || "") });
      }
    );
  });
}

/**
 * Persistent low-latency Win32 input helper for wireless touchpad (move/click/scroll)
 * and remote keyboard typing. Reads strictly allowlisted command lines from stdin.
 */
function ensureInputHelper() {
  if (process.platform !== "win32") return null;
  if (inputHelperProc && !inputHelperProc.killed && inputHelperProc.stdin?.writable) {
    return inputHelperProc;
  }
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class MintuInput {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $parts = $line.Split('|', 3)
  $cmd = $parts[0]
  try {
    if ($cmd -eq 'M' -and $parts.Length -ge 3) {
      $dx = [int]$parts[1]; $dy = [int]$parts[2]
      $pt = New-Object MintuInput+POINT
      [MintuInput]::GetCursorPos([ref]$pt) | Out-Null
      [MintuInput]::SetCursorPos($pt.X + $dx, $pt.Y + $dy) | Out-Null
    } elseif ($cmd -eq 'ABSPX' -and $parts.Length -ge 3) {
      [MintuInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
    } elseif ($cmd -eq 'ABSPXLC' -and $parts.Length -ge 3) {
      [MintuInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'ABSPXRC' -and $parts.Length -ge 3) {
      [MintuInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [MintuInput]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'ABSPXDC' -and $parts.Length -ge 3) {
      [MintuInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 40
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'ABS' -and $parts.Length -ge 3) {
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $nx = [Math]::Max(0, [Math]::Min(10000, [int]$parts[1])) / 10000.0
      $ny = [Math]::Max(0, [Math]::Min(10000, [int]$parts[2])) / 10000.0
      [MintuInput]::SetCursorPos([int]($b.X + $b.Width * $nx), [int]($b.Y + $b.Height * $ny)) | Out-Null
    } elseif ($cmd -eq 'ABSLC' -and $parts.Length -ge 3) {
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $nx = [Math]::Max(0, [Math]::Min(10000, [int]$parts[1])) / 10000.0
      $ny = [Math]::Max(0, [Math]::Min(10000, [int]$parts[2])) / 10000.0
      [MintuInput]::SetCursorPos([int]($b.X + $b.Width * $nx), [int]($b.Y + $b.Height * $ny)) | Out-Null
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'ABSRC' -and $parts.Length -ge 3) {
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $nx = [Math]::Max(0, [Math]::Min(10000, [int]$parts[1])) / 10000.0
      $ny = [Math]::Max(0, [Math]::Min(10000, [int]$parts[2])) / 10000.0
      [MintuInput]::SetCursorPos([int]($b.X + $b.Width * $nx), [int]($b.Y + $b.Height * $ny)) | Out-Null
      [MintuInput]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'ABSDC' -and $parts.Length -ge 3) {
      $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $nx = [Math]::Max(0, [Math]::Min(10000, [int]$parts[1])) / 10000.0
      $ny = [Math]::Max(0, [Math]::Min(10000, [int]$parts[2])) / 10000.0
      [MintuInput]::SetCursorPos([int]($b.X + $b.Width * $nx), [int]($b.Y + $b.Height * $ny)) | Out-Null
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 40
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'LC') {
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'MC') {
      [MintuInput]::mouse_event(0x0020, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0040, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'MD') {
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'MU') {
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'DC') {
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 40
      [MintuInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'RC') {
      [MintuInput]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'SC' -and $parts.Length -ge 2) {
      $delta = [int]$parts[1]
      [MintuInput]::mouse_event(0x0800, 0, 0, $delta, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'VK' -and $parts.Length -ge 2) {
      $vk = [byte]([int]$parts[1])
      [MintuInput]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
      [MintuInput]::keybd_event($vk, 0, 2, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'COMBO' -and $parts.Length -ge 2) {
      $vks = $parts[1].Split(',') | ForEach-Object { [byte]([int]$_) }
      foreach ($k in $vks) { [MintuInput]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }
      Start-Sleep -Milliseconds 35
      for ($i = $vks.Length - 1; $i -ge 0; $i--) { [MintuInput]::keybd_event($vks[$i], 0, 2, [UIntPtr]::Zero) }
    } elseif ($cmd -eq 'TXT' -and $parts.Length -ge 2) {
      $txt = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[1]))
      $escaped = $txt -replace '([+^%~(){}\\[\\]])','{$1}'
      [System.Windows.Forms.SendKeys]::SendWait($escaped)
    }
  } catch {}
}
`;
  const encoded = Buffer.from(ps, "utf16le").toString("base64");
  const child = spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
    { stdio: ["pipe", "ignore", "ignore"], windowsHide: true }
  );
  inputHelperProc = child;
  child.on("exit", () => {
    if (inputHelperProc === child) inputHelperProc = null;
  });
  return child;
}

export function stopInputHelper() {
  if (inputHelperProc && !inputHelperProc.killed) {
    try {
      inputHelperProc.kill();
    } catch {}
    inputHelperProc = null;
  }
}

export function sendMouseMove(dx, dy) {
  const helper = ensureInputHelper();
  if (!helper) return false;
  const cx = Math.max(-400, Math.min(400, Math.round(Number(dx) || 0)));
  const cy = Math.max(-400, Math.min(400, Math.round(Number(dy) || 0)));
  helper.stdin.write(`M|${cx}|${cy}\n`);
  return true;
}

export function sendMouseClick(button = "left") {
  const helper = ensureInputHelper();
  if (!helper) return false;
  if (button === "right") helper.stdin.write("RC\n");
  else if (button === "middle") helper.stdin.write("MC\n");
  else if (button === "double") helper.stdin.write("DC\n");
  else if (button === "down") helper.stdin.write("MD\n");
  else if (button === "up") helper.stdin.write("MU\n");
  else helper.stdin.write("LC\n");
  return true;
}

export function sendNormalizedMouseMove(xPct, yPct, monitorBounds = null) {
  const helper = ensureInputHelper();
  if (!helper) return false;
  const nx = Math.max(0, Math.min(1, Number(xPct) || 0));
  const ny = Math.max(0, Math.min(1, Number(yPct) || 0));
  if (monitorBounds && monitorBounds.width > 0 && monitorBounds.height > 0) {
    const px = Math.round(monitorBounds.x + monitorBounds.width * nx);
    const py = Math.round(monitorBounds.y + monitorBounds.height * ny);
    helper.stdin.write(`ABSPX|${px}|${py}\n`);
    return true;
  }
  const x = Math.round(nx * 10000);
  const y = Math.round(ny * 10000);
  helper.stdin.write(`ABS|${x}|${y}\n`);
  return true;
}

export function sendNormalizedMouseClick(xPct, yPct, button = "left", monitorBounds = null) {
  const helper = ensureInputHelper();
  if (!helper) return false;
  const nx = Math.max(0, Math.min(1, Number(xPct) || 0));
  const ny = Math.max(0, Math.min(1, Number(yPct) || 0));
  if (monitorBounds && monitorBounds.width > 0 && monitorBounds.height > 0) {
    const px = Math.round(monitorBounds.x + monitorBounds.width * nx);
    const py = Math.round(monitorBounds.y + monitorBounds.height * ny);
    const cmd = button === "right" ? "ABSPXRC" : button === "double" ? "ABSPXDC" : "ABSPXLC";
    helper.stdin.write(`${cmd}|${px}|${py}\n`);
    return true;
  }
  const x = Math.round(nx * 10000);
  const y = Math.round(ny * 10000);
  const cmd = button === "right" ? "ABSRC" : button === "double" ? "ABSDC" : "ABSLC";
  helper.stdin.write(`${cmd}|${x}|${y}\n`);
  return true;
}

let screenStreamProc = null;
let audioStreamProc = null;
let annotateOverlayProc = null;
let annotateMonitorIdx = -1;
let cachedMonitors = [{ index: 0, name: "Monitor 1 (Primary)", x: 0, y: 0, width: 1920, height: 1080, primary: true }];

export function listPcMonitors() {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve(cachedMonitors);
      return;
    }
    const kairoExe = findKairoExe();
    if (!kairoExe) {
      resolve(cachedMonitors);
      return;
    }
    execFile(kairoExe, ["--list-monitors"], { timeout: 2500, windowsHide: true }, (err, stdout) => {
      if (!err && stdout) {
        try {
          const parsed = JSON.parse(String(stdout).trim());
          if (Array.isArray(parsed) && parsed.length > 0) {
            cachedMonitors = parsed;
          }
        } catch {}
      }
      resolve(cachedMonitors);
    });
  });
}

export function getCachedMonitor(index = 0) {
  return cachedMonitors[index] || cachedMonitors[0] || null;
}

/** Starts a native Win32 GDI+ high-FPS screen-capture stream (up to 30 FPS, multi-monitor, delta skip). */
export function startScreenStream(
  onFrame,
  { maxWidth = 960, quality = 50, intervalMs = 50, monitorIndex = 0 } = {}
) {
  stopScreenStream();
  const w = Math.max(480, Math.min(1600, Math.round(maxWidth)));
  const q = Math.max(30, Math.min(85, Math.round(quality)));
  const delay = Math.max(33, Math.min(1000, Math.round(intervalMs)));
  const monIdx = Math.max(0, Math.min(8, Math.round(monitorIndex)));

  if (process.platform !== "win32") {
    // Cross-platform fallback for macOS (screencapture) & Linux (scrot/grim)
    let alive = true;
    const tmpFile = path.join(os.tmpdir(), `kairo-frame-${process.pid}.jpg`);
    const tick = () => {
      if (!alive) return;
      const bin = process.platform === "darwin" ? "screencapture" : "scrot";
      const args = process.platform === "darwin" ? ["-x", "-t", "jpg", tmpFile] : ["-o", "-q", String(q), tmpFile];
      execFile(bin, args, { timeout: 2000 }, (err) => {
        if (!err && alive) {
          try {
            const b64 = fs.readFileSync(tmpFile).toString("base64");
            if (b64.length > 100 && typeof onFrame === "function") onFrame(b64);
          } catch {}
        }
        if (alive) setTimeout(tick, Math.max(120, delay));
      });
    };
    tick();
    screenStreamProc = { killed: false, kill: () => { alive = false; } };
    return true;
  }

  const kairoExe = findKairoExe();
  let child;
  if (kairoExe) {
    child = spawn(kairoExe, ["--capture-stream", String(w), String(q), String(delay), String(monIdx)], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
  } else {
    const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]${q})
while ($true) {
  try {
    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
    $g.Dispose()
    $tw = [Math]::Min(${w}, $bounds.Width)
    $th = [int]([Math]::Round($bounds.Height * ($tw / [double]$bounds.Width)))
    $res = New-Object System.Drawing.Bitmap($tw, $th)
    $g2 = [System.Drawing.Graphics]::FromImage($res)
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
    $g2.DrawImage($bmp, 0, 0, $tw, $th)
    $g2.Dispose(); $bmp.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $res.Save($ms, $enc, $ep)
    $res.Dispose()
    $b64 = [Convert]::ToBase64String($ms.ToArray())
    $ms.Dispose()
    [Console]::Out.WriteLine($b64)
    [Console]::Out.Flush()
  } catch {}
  Start-Sleep -Milliseconds ${delay}
}
`;
    const encoded = Buffer.from(ps, "utf16le").toString("base64");
    child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
      { stdio: ["ignore", "pipe", "ignore"], windowsHide: true }
    );
  }
  screenStreamProc = child;
  let lineBuf = "";
  child.stdout.on("data", (chunk) => {
    lineBuf += chunk.toString("ascii");
    let idx;
    while ((idx = lineBuf.indexOf("\n")) !== -1) {
      const line = lineBuf.slice(0, idx).trim();
      lineBuf = lineBuf.slice(idx + 1);
      if (line.length > 100 && typeof onFrame === "function") {
        onFrame(line);
      }
    }
  });
  child.on("exit", () => {
    if (screenStreamProc === child) screenStreamProc = null;
  });
  return true;
}

export function startPcAudioStream(onPcmB64) {
  stopPcAudioStream();
  if (process.platform !== "win32") return false;
  const kairoExe = findKairoExe();
  if (!kairoExe) return false;
  const child = spawn(kairoExe, ["--capture-audio-stream"], {
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  });
  audioStreamProc = child;
  let lineBuf = "";
  child.stdout.on("data", (chunk) => {
    lineBuf += chunk.toString("ascii");
    let idx;
    while ((idx = lineBuf.indexOf("\n")) !== -1) {
      const line = lineBuf.slice(0, idx).trim();
      lineBuf = lineBuf.slice(idx + 1);
      if (line.length > 40 && typeof onPcmB64 === "function") {
        onPcmB64(line);
      }
    }
  });
  child.on("exit", () => {
    if (audioStreamProc === child) audioStreamProc = null;
  });
  return true;
}

export function stopPcAudioStream() {
  if (audioStreamProc && !audioStreamProc.killed) {
    try { audioStreamProc.kill(); } catch {}
    audioStreamProc = null;
  }
}

function ensureAnnotationOverlay(monitorIndex = 0) {
  if (process.platform !== "win32") return null;
  const idx = Math.max(0, Math.min(8, Math.round(monitorIndex)));
  if (annotateOverlayProc && !annotateOverlayProc.killed && annotateOverlayProc.stdin?.writable && annotateMonitorIdx === idx) {
    return annotateOverlayProc;
  }
  stopAnnotationOverlay();
  const kairoExe = findKairoExe();
  if (!kairoExe) return null;
  const child = spawn(kairoExe, ["--annotate-overlay", String(idx)], {
    stdio: ["pipe", "ignore", "ignore"],
    windowsHide: true,
  });
  annotateOverlayProc = child;
  annotateMonitorIdx = idx;
  child.on("exit", () => {
    if (annotateOverlayProc === child) {
      annotateOverlayProc = null;
      annotateMonitorIdx = -1;
    }
  });
  return child;
}

export function sendAnnotationStroke(color = "#EF4444", points = [], monitorIndex = 0) {
  if (!Array.isArray(points) || points.length < 2) return false;
  const proc = ensureAnnotationOverlay(monitorIndex);
  if (!proc) return false;
  const cleanColor = /^#[0-9a-fA-F]{6}$/.test(String(color)) ? String(color) : "#EF4444";
  const serialized = points
    .slice(0, 120)
    .map((p) => `${Math.max(0, Math.min(1, Number(p.x) || 0)).toFixed(4)},${Math.max(0, Math.min(1, Number(p.y) || 0)).toFixed(4)}`)
    .join(";");
  try {
    proc.stdin.write(`STROKE|${cleanColor}|${serialized}\n`);
    return true;
  } catch {
    return false;
  }
}

export function clearAnnotations() {
  if (annotateOverlayProc && !annotateOverlayProc.killed && annotateOverlayProc.stdin?.writable) {
    try {
      annotateOverlayProc.stdin.write("CLEAR\n");
      return true;
    } catch {}
  }
  return false;
}

export function stopAnnotationOverlay() {
  if (annotateOverlayProc && !annotateOverlayProc.killed) {
    try { annotateOverlayProc.stdin?.write("QUIT\n"); } catch {}
    try { annotateOverlayProc.kill(); } catch {}
    annotateOverlayProc = null;
    annotateMonitorIdx = -1;
  }
}

export function stopScreenStream() {
  if (screenStreamProc && !screenStreamProc.killed) {
    try {
      screenStreamProc.kill();
    } catch {}
    screenStreamProc = null;
  }
}

export function sendMouseScroll(deltaY) {
  const helper = ensureInputHelper();
  if (!helper) return false;
  const d = Math.max(-600, Math.min(600, Math.round(Number(deltaY) || 0)));
  helper.stdin.write(`SC|${d}\n`);
  return true;
}

export function sendKeyboardText(text) {
  const helper = ensureInputHelper();
  if (!helper) return false;
  const clean = String(text || "").slice(0, 500);
  if (!clean) return false;
  const b64 = Buffer.from(clean, "utf8").toString("base64");
  helper.stdin.write(`TXT|${b64}\n`);
  return true;
}

export function sendSpecialKey(keyName) {
  const keyMap = {
    enter: 0x0d,
    backspace: 0x08,
    tab: 0x09,
    escape: 0x1b,
    space: 0x20,
    left: 0x25,
    up: 0x26,
    right: 0x27,
    down: 0x28,
  };
  const vk = keyMap[String(keyName || "").toLowerCase()];
  if (!vk) return false;
  const helper = ensureInputHelper();
  if (!helper) return false;
  helper.stdin.write(`VK|${vk}\n`);
  return true;
}

/** Generates a crisp 16-bit PCM WAV two-tone sonar alarm. */
export function buildAlarmWavBuffer() {
  const sampleRate = 22050;
  const durationSec = 1.2;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let amp = 0;
    let freq = 880;
    if (t < 0.22) {
      freq = 1046.5;
      amp = 0.85 * Math.sin(Math.PI * (t / 0.22));
    } else if (t >= 0.28 && t < 0.56) {
      freq = 1318.5;
      amp = 0.9 * Math.sin(Math.PI * ((t - 0.28) / 0.28));
    } else if (t >= 0.64 && t < 0.92) {
      freq = 1568.0;
      amp = 0.85 * Math.sin(Math.PI * ((t - 0.64) / 0.28));
    }
    const sample = Math.max(-1, Math.min(1, amp * Math.sin(2 * Math.PI * freq * t)));
    buf.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return buf;
}

export async function writeSystemClipboard(text) {
  const b64 = Buffer.from(String(text || ""), "utf8").toString("base64");
  const ps = `
$bytes = [Convert]::FromBase64String('${b64}')
$str = [System.Text.Encoding]::UTF8.GetString($bytes)
Set-Clipboard -Value $str
`;
  const res = await runEncodedPs(ps);
  return res.ok;
}

export async function readSystemClipboard() {
  const ps = `
$v = Get-Clipboard -Raw -ErrorAction SilentlyContinue
if ($null -ne $v) { [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes([string]$v)) }
`;
  const res = await runEncodedPs(ps);
  const raw = res.stdout.trim();
  if (!res.ok || !raw) return "";
  try {
    return Buffer.from(raw, "base64").toString("utf8");
  } catch {
    return "";
  }
}

export async function triggerMediaAction(action) {
  const vk = VK_MAP[action];
  if (!vk) return false;
  const repeat = action === "vol_up" || action === "vol_down" ? 2 : 1;
  const helper = ensureInputHelper();
  if (helper) {
    for (let i = 0; i < repeat; i++) helper.stdin.write(`VK|${vk}\n`);
    return true;
  }
  const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class MintuMediaKey {
  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
for ($i = 0; $i -lt ${repeat}; $i++) {
  [MintuMediaKey]::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero)
  [MintuMediaKey]::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero)
}
`;
  const res = await runEncodedPs(ps);
  return res.ok;
}

export async function openSafeUrlOnPc(rawUrl) {
  if (process.platform !== "win32") return false;
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  const safeHref = parsed.toString();
  const b64 = Buffer.from(safeHref, "utf8").toString("base64");
  const ps = `
$u = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))
Start-Process -FilePath $u
`;
  const res = await runEncodedPs(ps, 4000);
  return res.ok;
}

export async function capturePcScreenJpeg(maxWidth = 1120, quality = 62) {
  if (process.platform !== "win32") return null;
  const w = Math.max(480, Math.min(1600, Math.round(maxWidth)));
  const q = Math.max(30, Math.min(85, Math.round(quality)));
  const kairoExe = findKairoExe();
  if (kairoExe) {
    const nativeB64 = await new Promise((resolve) => {
      execFile(
        kairoExe,
        ["--capture-frame", String(w), String(q)],
        { timeout: 4000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
        (err, stdout) => {
          const b64 = String(stdout || "").trim();
          resolve(!err && b64.length > 100 ? b64 : null);
        }
      );
    });
    if (nativeB64) return nativeB64;
  }
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$g.Dispose()
$targetW = [Math]::Min(${w}, $bounds.Width)
$targetH = [int]([Math]::Round($bounds.Height * ($targetW / [double]$bounds.Width)))
$resized = New-Object System.Drawing.Bitmap($targetW, $targetH)
$g2 = [System.Drawing.Graphics]::FromImage($resized)
$g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g2.DrawImage($bmp, 0, 0, $targetW, $targetH)
$g2.Dispose()
$bmp.Dispose()
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]${q})
$ms = New-Object System.IO.MemoryStream
$resized.Save($ms, $codec, $ep)
$resized.Dispose()
[Convert]::ToBase64String($ms.ToArray())
$ms.Dispose()
`;
  const res = await runEncodedPs(ps, 6000);
  const b64 = res.stdout.trim();
  return res.ok && b64.length > 100 ? b64 : null;
}

export async function lockPc() {
  if (process.platform !== "win32") return false;
  const ps = `
Add-Type -TypeDefinition @"
using System.Runtime.InteropServices;
public static class MintuLock {
  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool LockWorkStation();
}
"@
[MintuLock]::LockWorkStation() | Out-Null
`;
  const res = await runEncodedPs(ps, 3500);
  if (res.ok) return true;
  return new Promise((resolve) => {
    execFile("rundll32.exe", ["user32.dll,LockWorkStation"], { timeout: 3000 }, (err) => {
      resolve(!err);
    });
  });
}

export async function sleepPc() {
  if (process.platform !== "win32") return false;
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false) | Out-Null
`;
  const res = await runEncodedPs(ps, 5000);
  return res.ok;
}

export async function turnOffMonitor() {
  if (process.platform !== "win32") return false;
  const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class MintuScreen {
  [DllImport("user32.dll")]
  public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
"@
[MintuScreen]::SendMessage([IntPtr]0xFFFF, 0x0112, [IntPtr]0xF170, [IntPtr]2) | Out-Null
`;
  const res = await runEncodedPs(ps, 3500);
  return res.ok;
}

export async function scheduleShutdownPc(delaySec = 60) {
  if (process.platform !== "win32") return false;
  const secs = Math.max(15, Math.min(300, Math.round(delaySec)));
  return new Promise((resolve) => {
    execFile("shutdown.exe", ["/s", "/t", String(secs)], { timeout: 3000 }, (err) => resolve(!err));
  });
}

export async function cancelShutdownPc() {
  if (process.platform !== "win32") return false;
  return new Promise((resolve) => {
    execFile("shutdown.exe", ["/a"], { timeout: 3000 }, (err) => resolve(!err));
  });
}

export function stopRingPc() {
  if (activeRingProc && !activeRingProc.killed) {
    try {
      activeRingProc.kill();
    } catch {}
    activeRingProc = null;
    return true;
  }
  return false;
}

export function ringPc(durationSec = 15) {
  if (process.platform !== "win32") return false;
  stopRingPc();
  const secs = Math.max(3, Math.min(30, Math.round(durationSec)));
  const wavPath = path.join(os.tmpdir(), "kairo-alarm.wav");
  try {
    fs.writeFileSync(wavPath, buildAlarmWavBuffer());
  } catch {
    return false;
  }
  const pathB64 = Buffer.from(wavPath, "utf8").toString("base64");
  const ps = `
$p = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${pathB64}'))
$player = New-Object System.Media.SoundPlayer $p
$player.PlayLooping()
Start-Sleep -Seconds ${secs}
$player.Stop()
$player.Dispose()
`;
  const encoded = Buffer.from(ps, "utf16le").toString("base64");
  const child = spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
    { stdio: "ignore", windowsHide: true }
  );
  activeRingProc = child;
  child.on("exit", () => {
    if (activeRingProc === child) activeRingProc = null;
  });
  return true;
}

export async function showWindowsToast(appName, title, body) {
  if (process.platform !== "win32") return false;
  const safeTitle = `${String(appName || "Kairo")} — ${String(title || "Notification")}`.slice(0, 120);
  const safeBody = String(body || "").slice(0, 240);
  const tB64 = Buffer.from(safeTitle, "utf8").toString("base64");
  const bB64 = Buffer.from(safeBody, "utf8").toString("base64");
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$t = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${tB64}'))
$b = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${bB64}'))
if ([string]::IsNullOrWhiteSpace($b)) { $b = 'Kairo' }
$ni = New-Object System.Windows.Forms.NotifyIcon
$ni.Icon = [System.Drawing.SystemIcons]::Information
$ni.Visible = $true
$ni.ShowBalloonTip(4500, $t, $b, [System.Windows.Forms.ToolTipIcon]::Info)
Start-Sleep -Milliseconds 4800
$ni.Dispose()
`;
  const res = await runEncodedPs(ps, 7000);
  return res.ok;
}

export function getSystemStats() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const ramPercent = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;
  const cpus = os.cpus() || [];
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.irq + c.times.idle;
  }
  const cpuPercent = total > 0 ? Math.max(1, Math.min(100, Math.round(((total - idle) / total) * 100))) : 0;
  return {
    host_name: os.hostname(),
    ram_percent: ramPercent,
    ram_used_gb: Number((usedMem / 1024 ** 3).toFixed(1)),
    ram_total_gb: Number((totalMem / 1024 ** 3).toFixed(1)),
    cpu_cores: cpus.length,
    cpu_percent: cpuPercent,
    uptime_min: Math.round(os.uptime() / 60),
  };
}

export async function openDropFolder(dirPath) {
  if (process.platform !== "win32") return false;
  if (!dirPath || !fs.existsSync(dirPath)) return false;
  return new Promise((resolve) => {
    execFile("explorer.exe", [dirPath], () => resolve(true));
  });
}

const AUDIO_COM_CS = `
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class MintuAudioMixer {
  [Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"), ComImport] private class MMDeviceEnumerator {}
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IMMDeviceEnumerator {
    int NotImpl1();
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
  }
  [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IAudioSessionManager2 {
    int NotImpl1(); int NotImpl2();
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
  }
  [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int SessionCount);
    [PreserveSig] int GetSession(int SessionCount, out IAudioSessionControl Session);
  }
  [Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IAudioSessionControl {
    int NotImpl1(); int NotImpl2(); int NotImpl3(); int NotImpl4(); int NotImpl5();
    int NotImpl6(); int NotImpl7(); int NotImpl8(); int NotImpl9();
  }
  [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IAudioSessionControl2 {
    int NotImpl1(); int NotImpl2(); int NotImpl3(); int NotImpl4(); int NotImpl5();
    int NotImpl6(); int NotImpl7(); int NotImpl8(); int NotImpl9();
    [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
    [PreserveSig] int GetProcessId(out uint pRetVal);
  }
  [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float fLevel, ref Guid EventContext);
    [PreserveSig] int GetMasterVolume(out float pfLevel);
    [PreserveSig] int SetMute(bool bMute, ref Guid EventContext);
    [PreserveSig] int GetMute(out bool pbMute);
  }
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IAudioEndpointVolume {
    int NotImpl1(); int NotImpl2(); int NotImpl3(); int NotImpl4();
    [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    int NotImpl6();
    [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
    int NotImpl8(); int NotImpl9(); int NotImpl10(); int NotImpl11();
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
    [PreserveSig] int GetMute(out bool pbMute);
  }

  public static string GetMasterJson() {
    try {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      IMMDevice dev;
      enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
      var iid = typeof(IAudioEndpointVolume).GUID;
      object epObj;
      dev.Activate(ref iid, 23, IntPtr.Zero, out epObj);
      var ep = (IAudioEndpointVolume)epObj;
      float lvl; bool muted;
      ep.GetMasterVolumeLevelScalar(out lvl);
      ep.GetMute(out muted);
      return "{\\"volume\\":" + Math.Round(lvl * 100) + ",\\"muted\\":" + (muted ? "true" : "false") + "}";
    } catch { return "{\\"volume\\":50,\\"muted\\":false}"; }
  }

  public static bool SetMaster(int levelPct, int muteMode) {
    try {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      IMMDevice dev;
      enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
      var iid = typeof(IAudioEndpointVolume).GUID;
      object epObj;
      dev.Activate(ref iid, 23, IntPtr.Zero, out epObj);
      var ep = (IAudioEndpointVolume)epObj;
      var g = Guid.Empty;
      if (levelPct >= 0) {
        float f = Math.Max(0f, Math.Min(1f, levelPct / 100f));
        ep.SetMasterVolumeLevelScalar(f, ref g);
      }
      if (muteMode >= 0) {
        ep.SetMute(muteMode == 1, ref g);
      }
      return true;
    } catch { return false; }
  }

  public static string ListJson() {
    var rows = new List<string>();
    var seen = new HashSet<uint>();
    try {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      IMMDevice dev;
      enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
      var iid = typeof(IAudioSessionManager2).GUID;
      object mgrObj;
      dev.Activate(ref iid, 23, IntPtr.Zero, out mgrObj);
      var mgr = (IAudioSessionManager2)mgrObj;
      IAudioSessionEnumerator sEnum;
      mgr.GetSessionEnumerator(out sEnum);
      int count;
      sEnum.GetCount(out count);
      for (int i = 0; i < count; i++) {
        IAudioSessionControl ctl;
        sEnum.GetSession(i, out ctl);
        var ctl2 = ctl as IAudioSessionControl2;
        var vol = ctl as ISimpleAudioVolume;
        if (ctl2 == null || vol == null) continue;
        uint pid;
        ctl2.GetProcessId(out pid);
        if (pid == 0 || !seen.Add(pid)) continue;
        string name = "App " + pid;
        try { name = Process.GetProcessById((int)pid).ProcessName; } catch {}
        float lvl; bool muted;
        vol.GetMasterVolume(out lvl);
        vol.GetMute(out muted);
        name = name.Replace("\\\\", "").Replace("\\"", "");
        rows.Add("{\\"pid\\":" + pid + ",\\"name\\":\\"" + name + "\\",\\"volume\\":" + Math.Round(lvl * 100) + ",\\"muted\\":" + (muted ? "true" : "false") + "}");
      }
    } catch {}
    return "[" + string.Join(",", rows) + "]";
  }

  public static bool SetVolume(int targetPid, int levelPct, int muteMode) {
    try {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      IMMDevice dev;
      enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
      var iid = typeof(IAudioSessionManager2).GUID;
      object mgrObj;
      dev.Activate(ref iid, 23, IntPtr.Zero, out mgrObj);
      var mgr = (IAudioSessionManager2)mgrObj;
      IAudioSessionEnumerator sEnum;
      mgr.GetSessionEnumerator(out sEnum);
      int count;
      sEnum.GetCount(out count);
      var g = Guid.Empty;
      float f = Math.Max(0f, Math.Min(1f, levelPct / 100f));
      bool hit = false;
      for (int i = 0; i < count; i++) {
        IAudioSessionControl ctl;
        sEnum.GetSession(i, out ctl);
        var ctl2 = ctl as IAudioSessionControl2;
        var vol = ctl as ISimpleAudioVolume;
        if (ctl2 == null || vol == null) continue;
        uint pid;
        ctl2.GetProcessId(out pid);
        if ((int)pid != targetPid) continue;
        if (levelPct >= 0) vol.SetMasterVolume(f, ref g);
        if (muteMode >= 0) vol.SetMute(muteMode == 1, ref g);
        hit = true;
      }
      return hit;
    } catch { return false; }
  }
}
`;

export async function listAudioSessions() {
  if (process.platform !== "win32") return [];
  const ps = `
Add-Type -TypeDefinition @"
${AUDIO_COM_CS}
"@
[MintuAudioMixer]::ListJson()
`;
  const res = await runEncodedPs(ps, 5000);
  if (!res.ok) return [];
  try {
    const parsed = JSON.parse(res.stdout.trim());
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function setAppAudioVolume(pid, volumePct, muted) {
  if (process.platform !== "win32") return false;
  const safePid = Math.max(1, Math.round(Number(pid) || 0));
  const safeVol = volumePct === undefined || volumePct === null ? -1 : Math.max(0, Math.min(100, Math.round(Number(volumePct))));
  const muteMode = muted === undefined || muted === null ? -1 : (muted ? 1 : 0);
  const ps = `
Add-Type -TypeDefinition @"
${AUDIO_COM_CS}
"@
[MintuAudioMixer]::SetVolume(${safePid}, ${safeVol}, ${muteMode}) | Out-Null
`;
  const res = await runEncodedPs(ps, 5000);
  return res.ok;
}

export async function getMasterAudio() {
  if (process.platform !== "win32") return { volume: 50, muted: false };
  const ps = `
Add-Type -TypeDefinition @"
${AUDIO_COM_CS}
"@
[MintuAudioMixer]::GetMasterJson()
`;
  const res = await runEncodedPs(ps, 5000);
  if (!res.ok) return { volume: 50, muted: false };
  try {
    const j = JSON.parse(res.stdout.trim());
    return { volume: Number(j.volume ?? 50), muted: Boolean(j.muted) };
  } catch {
    return { volume: 50, muted: false };
  }
}

export async function setMasterAudio(volumePct, muted) {
  if (process.platform !== "win32") return false;
  const safeVol = volumePct === undefined || volumePct === null ? -1 : Math.max(0, Math.min(100, Math.round(Number(volumePct))));
  const muteMode = muted === undefined || muted === null ? -1 : (muted ? 1 : 0);
  const ps = `
Add-Type -TypeDefinition @"
${AUDIO_COM_CS}
"@
[MintuAudioMixer]::SetMaster(${safeVol}, ${muteMode}) | Out-Null
`;
  const res = await runEncodedPs(ps, 5000);
  return res.ok;
}

let cachedMediaInfo = { title: "", artist: "", app: "", playing: false, ts: 0 };

/** Reads Windows SMTC (System Media Transport Controls) Now Playing info. */
export async function getNowPlayingMedia() {
  if (process.platform !== "win32") return { title: "", artist: "", app: "", playing: false };
  if (Date.now() - cachedMediaInfo.ts < 1800) {
    return {
      title: cachedMediaInfo.title,
      artist: cachedMediaInfo.artist,
      app: cachedMediaInfo.app,
      playing: cachedMediaInfo.playing,
    };
  }
  const ps = `
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
  function AwaitOp($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(2000) | Out-Null
    return $netTask.Result
  }
  $mgrType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
  $propsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
  $mgr = AwaitOp ($mgrType::RequestAsync()) $mgrType
  $sess = $mgr.GetCurrentSession()
  if ($null -eq $sess) { '{"title":"","artist":"","app":"","playing":false}'; exit 0 }
  $props = AwaitOp ($sess.TryGetMediaPropertiesAsync()) $propsType
  $pb = $sess.GetPlaybackInfo()
  $isPlaying = ($pb.PlaybackStatus.ToString() -eq 'Playing')
  $app = [string]$sess.SourceAppUserModelId
  if ($app -match '([^!\\\\]+)$') { $app = $Matches[1] }
  $obj = @{ title = [string]$props.Title; artist = [string]$props.Artist; app = $app; playing = $isPlaying }
  $obj | ConvertTo-Json -Compress
} catch {
  '{"title":"","artist":"","app":"","playing":false}'
}
`;
  const res = await runEncodedPs(ps, 4500);
  let out = { title: "", artist: "", app: "", playing: false };
  if (res.ok && res.stdout.trim()) {
    try {
      const parsed = JSON.parse(res.stdout.trim());
      out = {
        title: String(parsed.title || "").slice(0, 120),
        artist: String(parsed.artist || "").slice(0, 100),
        app: String(parsed.app || "").slice(0, 60),
        playing: Boolean(parsed.playing),
      };
    } catch {}
  }
  cachedMediaInfo = { ...out, ts: Date.now() };
  return out;
}

let cachedHwExtra = { disk_free_gb: 0, disk_total_gb: 0, battery_percent: -1, battery_charging: false, ts: 0 };

export async function getExtendedSystemStats() {
  const base = getSystemStats();
  if (process.platform !== "win32") return { ...base, ...cachedHwExtra };
  if (Date.now() - cachedHwExtra.ts > 8000) {
    const ps = `
$drv = Get-PSDrive -Name C -ErrorAction SilentlyContinue
$freeGb = if ($drv) { [math]::Round($drv.Free / 1GB, 1) } else { 0 }
$totGb = if ($drv) { [math]::Round(($drv.Free + $drv.Used) / 1GB, 1) } else { 0 }
$bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
$bp = if ($bat) { [int]$bat.EstimatedChargeRemaining } else { -1 }
$bc = if ($bat) { $bat.BatteryStatus -eq 2 -or $bat.BatteryStatus -eq 6 } else { $false }
@{ disk_free_gb = $freeGb; disk_total_gb = $totGb; battery_percent = $bp; battery_charging = $bc } | ConvertTo-Json -Compress
`;
    const res = await runEncodedPs(ps, 4000);
    if (res.ok && res.stdout.trim()) {
      try {
        const j = JSON.parse(res.stdout.trim());
        cachedHwExtra = {
          disk_free_gb: Number(j.disk_free_gb || 0),
          disk_total_gb: Number(j.disk_total_gb || 0),
          battery_percent: Number(j.battery_percent ?? -1),
          battery_charging: Boolean(j.battery_charging),
          ts: Date.now(),
        };
      } catch {}
    }
  }
  return {
    ...base,
    disk_free_gb: cachedHwExtra.disk_free_gb,
    disk_total_gb: cachedHwExtra.disk_total_gb,
    battery_percent: cachedHwExtra.battery_percent,
    battery_charging: cachedHwExtra.battery_charging,
  };
}

/** Reads an image (e.g. Win+Shift+S screenshot) from the Windows clipboard as a PNG Buffer. */
export async function readClipboardImagePng() {
  if (process.platform !== "win32") return null;
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
if (-not [System.Windows.Forms.Clipboard]::ContainsImage()) { exit 0 }
$img = [System.Windows.Forms.Clipboard]::GetImage()
if ($null -eq $img) { exit 0 }
$ms = New-Object System.IO.MemoryStream
$img.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$b64 = [Convert]::ToBase64String($ms.ToArray())
$ms.Dispose(); $img.Dispose()
Write-Output $b64
`;
  const res = await runEncodedPs(ps, 6000);
  const b64 = res.stdout.trim();
  if (!res.ok || !b64) return null;
  try {
    return Buffer.from(b64, "base64");
  } catch {
    return null;
  }
}

/** Copies a local image file (PNG/JPG) into the Windows clipboard. */
export async function writeClipboardImage(filePath) {
  if (process.platform !== "win32" || !filePath || !fs.existsSync(filePath)) return false;
  const b64Path = Buffer.from(String(filePath), "utf8").toString("base64");
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$p = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64Path}'))
$img = [System.Drawing.Image]::FromFile($p)
[System.Windows.Forms.Clipboard]::SetImage($img)
$img.Dispose()
`;
  const res = await runEncodedPs(ps, 5000);
  return res.ok;
}

const SAFE_MACRO_APPS = {
  vscode: { file: "cmd.exe", args: ["/c", "start", "", "code"] },
  notepad: { file: "notepad.exe", args: [] },
  calc: { file: "calc.exe", args: [] },
  explorer: { file: "explorer.exe", args: [] },
  terminal: { file: "wt.exe", args: [] },
  taskmgr: { file: "taskmgr.exe", args: [] },
  settings: { file: "cmd.exe", args: ["/c", "start", "", "ms-settings:"] },
  paint: { file: "mspaint.exe", args: [] },
};

/** Executes a strictly allowlisted PC Macro (zero arbitrary shell interpolation). */
export async function runSafePcMacro(macro) {
  if (!macro || typeof macro !== "object") return false;
  const action = String(macro.action || "");
  const arg = String(macro.arg || "").trim();

  if (action === "open_app") {
    const spec = SAFE_MACRO_APPS[arg.toLowerCase()];
    if (!spec || process.platform !== "win32") return false;
    return new Promise((resolve) => {
      execFile(spec.file, spec.args, { windowsHide: true }, () => resolve(true));
    });
  }
  if (action === "open_url") {
    return openSafeUrlOnPc(arg);
  }
  if (action === "media_key") {
    return triggerMediaAction(arg || "play_pause");
  }
  if (action === "lock_pc") {
    return lockPc();
  }
  if (action === "turn_off_screen") {
    return turnOffMonitor();
  }
  if (action === "mute_master") {
    const cur = await getMasterAudio();
    return setMasterAudio(-1, !cur.muted);
  }
  if (action === "set_volume") {
    const v = Math.max(0, Math.min(100, Math.round(Number(arg) || 50)));
    return setMasterAudio(v, false);
  }
  return false;
}

const KEY_COMBO_MAP = {
  "alt+tab": [0x12, 0x09],
  "win": [0x5b],
  "win+d": [0x5b, 0x44],
  "ctrl+c": [0x11, 0x43],
  "ctrl+v": [0x11, 0x56],
  "ctrl+z": [0x11, 0x5a],
  "ctrl+a": [0x11, 0x41],
  "esc": [0x1b],
  "f5": [0x74],
  "alt+f4": [0x12, 0x73],
  "ctrl+shift+esc": [0x11, 0x10, 0x1b],
};

/** Sends a strictly allowlisted Windows keyboard shortcut combo for AnyDesk remote control. */
export function sendKeyCombo(comboName) {
  const vks = KEY_COMBO_MAP[String(comboName || "").toLowerCase().trim()];
  if (!vks) return false;
  const helper = ensureInputHelper();
  if (!helper) return false;
  helper.stdin.write(`COMBO|${vks.join(",")}\n`);
  return true;
}

function findAdbBinary() {
  const bin = process.platform === "win32" ? "adb.exe" : "adb";
  const candidates = [
    process.env.ADB_PATH,
    process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, "platform-tools", bin) : null,
    process.env.ANDROID_SDK_ROOT ? path.join(process.env.ANDROID_SDK_ROOT, "platform-tools", bin) : null,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Android", "Sdk", "platform-tools", bin) : null,
    "D:\\Android\\Sdk\\platform-tools\\adb.exe",
    "C:\\Android\\Sdk\\platform-tools\\adb.exe",
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return bin;
}

/** Auto-configures USB Ultra-Fast wired tunnel via adb reverse (100+ MB/s, zero Wi-Fi needed). */
export function enableUsbReverseTunnel(wsPort = 48101, httpPort = 48102) {
  return new Promise((resolve) => {
    const adb = findAdbBinary();
    execFile(adb, ["devices"], { timeout: 6500, windowsHide: true }, (err, stdout) => {
      if (err) {
        resolve({ ok: false, adbFound: err.code !== "ENOENT", deviceCount: 0 });
        return;
      }
      const lines = String(stdout || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("List of devices") && /\tdevice$/.test(l));
      if (lines.length === 0) {
        resolve({ ok: false, adbFound: true, deviceCount: 0 });
        return;
      }
      execFile(adb, ["reverse", `tcp:${wsPort}`, `tcp:${wsPort}`], { timeout: 4000, windowsHide: true }, (e1) => {
        execFile(adb, ["reverse", `tcp:${httpPort}`, `tcp:${httpPort}`], { timeout: 4000, windowsHide: true }, (e2) => {
          resolve({ ok: !e1 && !e2, adbFound: true, deviceCount: lines.length });
        });
      });
    });
  });
}

/** Lists currently open titled top-level Windows applications for the Live PC Window Switcher. */
export async function listOpenWindows() {
  if (process.platform !== "win32") return [];
  const ps = `
$procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and -not [string]::IsNullOrWhiteSpace($_.MainWindowTitle) } | Select-Object -First 28 Id, ProcessName, MainWindowTitle
$out = @()
foreach ($p in $procs) {
  $out += @{ pid = [int]$p.Id; name = [string]$p.ProcessName; title = [string]$p.MainWindowTitle }
}
ConvertTo-Json -InputObject $out -Compress
`;
  const res = await runEncodedPs(ps, 4500);
  if (!res.ok || !res.stdout.trim()) return [];
  try {
    const parsed = JSON.parse(res.stdout.trim());
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    return arr
      .filter((w) => w && w.pid && w.title)
      .map((w) => ({
        pid: Number(w.pid),
        name: String(w.name || "").slice(0, 48),
        title: String(w.title || "").slice(0, 100),
      }));
  } catch {
    return [];
  }
}

/** Gracefully focuses, minimizes, or closes an open window by PID (never force-kills). */
export async function controlWindowByPid(pid, action = "focus") {
  if (process.platform !== "win32") return false;
  const safePid = Math.round(Number(pid) || 0);
  const safeAct = ["focus", "minimize", "close"].includes(action) ? action : "focus";
  if (safePid <= 4) return false;
  const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class KairoWinCtrl {
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$p = Get-Process -Id ${safePid} -ErrorAction SilentlyContinue
if ($null -eq $p -or $p.MainWindowHandle -eq 0) { exit 1 }
if ('${safeAct}' -eq 'focus') {
  [KairoWinCtrl]::ShowWindowAsync($p.MainWindowHandle, 9) | Out-Null
  [KairoWinCtrl]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
} elseif ('${safeAct}' -eq 'minimize') {
  [KairoWinCtrl]::ShowWindowAsync($p.MainWindowHandle, 6) | Out-Null
} elseif ('${safeAct}' -eq 'close') {
  $p.CloseMainWindow() | Out-Null
}
`;
  const res = await runEncodedPs(ps, 3500);
  return res.ok;
}

let cachedFocusCheck = { busy: false, ts: 0 };

/** Detects fullscreen games, videos, or presentations on Windows via SHQueryUserNotificationState. */
export async function isFullscreenFocusActive() {
  if (process.platform !== "win32") return false;
  if (Date.now() - cachedFocusCheck.ts < 4000) return cachedFocusCheck.busy;
  const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class KairoFocusCheck {
  [DllImport("shell32.dll")]
  public static extern int SHQueryUserNotificationState(out int pquns);
}
"@
$st = 0
[KairoFocusCheck]::SHQueryUserNotificationState([ref]$st) | Out-Null
Write-Output $st
`;
  const res = await runEncodedPs(ps, 2500);
  const code = Number(res.stdout.trim() || 0);
  // 2 = QUNS_BUSY (fullscreen), 3 = QUNS_RUNNING_D3D_FULL_SCREEN, 4 = QUNS_PRESENTATION_MODE
  const busy = code === 2 || code === 3 || code === 4;
  cachedFocusCheck = { busy, ts: Date.now() };
  return busy;
}

/** Opens a native Windows folder browser dialog to select a custom Kairo download directory. */
export async function pickDownloadFolderDialog(initialDir = "") {
  if (process.platform !== "win32") return "";
  const b64Init = Buffer.from(String(initialDir || ""), "utf8").toString("base64");
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = 'Select Kairo Download Folder'
$init = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64Init}'))
if ($init -and (Test-Path $init)) { $dlg.SelectedPath = $init }
$res = $dlg.ShowDialog()
if ($res -eq [System.Windows.Forms.DialogResult]::OK) {
  [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($dlg.SelectedPath))
}
`;
  const res = await runEncodedPs(ps, 120000);
  const raw = res.stdout.trim();
  if (!res.ok || !raw) return "";
  try {
    return Buffer.from(raw, "base64").toString("utf8").trim();
  } catch {
    return "";
  }
}

function runRegCommand(args) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve(false);
      return;
    }
    execFile("reg.exe", args, { timeout: 3000, windowsHide: true }, (err) => resolve(!err));
  });
}

export async function getSystemIntegrationStatus() {
  if (process.platform !== "win32") return { autostart: false, contextMenu: false };
  const [autostart, contextMenu] = await Promise.all([
    runRegCommand(["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "Kairo"]),
    runRegCommand(["query", "HKCU\\Software\\Classes\\*\\shell\\KairoSend"]),
  ]);
  return { autostart, contextMenu };
}

export async function setSystemAutostart(enable) {
  if (process.platform !== "win32") return false;
  if (!enable) {
    return runRegCommand(["delete", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "Kairo", "/f"]);
  }
  const exe = findKairoExe();
  if (!exe) return false;
  return runRegCommand([
    "add",
    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    "/v",
    "Kairo",
    "/t",
    "REG_SZ",
    "/d",
    `"${exe}"`,
    "/f",
  ]);
}

export async function setExplorerContextMenu(enable) {
  if (process.platform !== "win32") return false;
  if (!enable) {
    return runRegCommand(["delete", "HKCU\\Software\\Classes\\*\\shell\\KairoSend", "/f"]);
  }
  const exe = findKairoExe();
  if (!exe) return false;
  const ok1 = await runRegCommand([
    "add",
    "HKCU\\Software\\Classes\\*\\shell\\KairoSend",
    "/ve",
    "/t",
    "REG_SZ",
    "/d",
    "Send to Phone (Kairo)",
    "/f",
  ]);
  const ok2 = await runRegCommand([
    "add",
    "HKCU\\Software\\Classes\\*\\shell\\KairoSend\\command",
    "/ve",
    "/t",
    "REG_SZ",
    "/d",
    `"${exe}" --send-file "%1"`,
    "/f",
  ]);
  return ok1 && ok2;
}

export function triggerFirewallAllow() {
  if (process.platform !== "win32") return false;
  const psCmd =
    "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -Command \"netsh advfirewall firewall delete rule name=\\\"Kairo LAN TCP\\\" 2>$null; netsh advfirewall firewall delete rule name=\\\"Kairo LAN UDP\\\" 2>$null; netsh advfirewall firewall add rule name=\\\"Kairo LAN TCP\\\" dir=in action=allow protocol=TCP localport=48101,48102 profile=private,domain; netsh advfirewall firewall add rule name=\\\"Kairo LAN UDP\\\" dir=in action=allow protocol=UDP localport=48100 profile=private,domain\"'";
  spawn("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-Command", psCmd], {
    stdio: "ignore",
    windowsHide: true,
    detached: true,
  }).unref();
  return true;
}
