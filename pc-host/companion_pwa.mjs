/**
 * Bidirectional Browser Companion PWA for iPhone, iPad, macOS, Linux, and any browser.
 * Protected by a 128-bit session ID + 4-digit Guest PIN over local Wi-Fi.
 */
export function renderCompanionPwaHtml({ hostName, guestId, expiresAt }) {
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
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="Kairo" />
<title>Kairo Companion — ${esc(hostName)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #F5F5F7; color: #1D1D1F; padding: 16px; }
  .wrap { max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
  .card { background: #FFFFFF; border: 1px solid #E5E5EA; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
  h1 { font-size: 18px; font-weight: 600; }
  h2 { font-size: 14px; font-weight: 600; }
  p, .sub { font-size: 12.5px; color: #6E6E73; }
  .row { display: flex; gap: 8px; align-items: center; }
  input[type=text], input[type=file], textarea { width: 100%; padding: 9px 11px; border: 1px solid #E5E5EA; border-radius: 8px; font-size: 14px; font-family: inherit; }
  textarea { min-height: 76px; resize: vertical; }
  button { background: #0A66FF; color: #FFFFFF; border: none; border-radius: 8px; padding: 9px 14px; font-size: 13.5px; font-weight: 500; cursor: pointer; }
  button.sec { background: #F5F5F7; color: #1D1D1F; border: 1px solid #E5E5EA; }
  button:disabled { opacity: 0.5; }
  .hidden { display: none !important; }
  .msg { font-size: 12.5px; color: #1F9D55; min-height: 16px; }
  .msg.err { color: #DC2626; }
  .pad { height: 150px; background: #F5F5F7; border: 1px solid #E5E5EA; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #6E6E73; font-size: 12.5px; touch-action: none; user-select: none; }
  .file-item { display: flex; justify-content: space-between; align-items: center; padding: 7px 0; border-top: 1px solid #E5E5EA; font-size: 13px; gap: 8px; }
  .file-item a { color: #0A66FF; text-decoration: none; font-weight: 500; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card" id="auth-card">
    <h1>Kairo Web Companion · ${esc(hostName)}</h1>
    <p>Works on iPhone, iPad, Mac, Linux &amp; Android with no app install (~${remainMin} min session). Enter the 4-digit Guest PIN shown on PC.</p>
    <div class="row">
      <input type="text" id="gpin" inputmode="numeric" maxlength="4" placeholder="4-digit PIN" />
      <button id="btn-unlock">Unlock</button>
    </div>
    <div class="msg" id="auth-msg"></div>
  </div>

  <div id="workspace" class="hidden" style="display:flex;flex-direction:column;gap:12px;">
    <div class="card">
      <h2>Clipboard &amp; Links</h2>
      <div class="row">
        <input type="text" id="clip-in" placeholder="Type text or link to send to PC..." />
        <button id="btn-clip">Send</button>
      </div>
      <div class="sub" id="pc-clip">PC Clipboard: —</div>
    </div>

    <div class="card">
      <h2>Send &amp; Receive Files</h2>
      <input type="file" id="gfile" multiple />
      <button id="gsend">Upload to PC</button>
      <div class="msg" id="gmsg"></div>
      <div id="pc-files"></div>
    </div>

    <div class="card">
      <h2>Shared Notes</h2>
      <textarea id="notes-in" placeholder="Synced live with PC..."></textarea>
      <button class="sec" id="btn-notes">Sync Notes</button>
    </div>

    <div class="card">
      <h2>Media &amp; Touchpad</h2>
      <div class="row">
        <button class="sec" style="flex:1" data-media="previous">Prev</button>
        <button style="flex:1" data-media="play_pause">Play / Pause</button>
        <button class="sec" style="flex:1" data-media="next">Next</button>
      </div>
      <div class="pad" id="touchpad">Drag to move PC cursor · Tap to click</div>
      <div class="row">
        <button class="sec" style="flex:1" data-click="left">Left Click</button>
        <button class="sec" style="flex:1" data-click="right">Right Click</button>
      </div>
    </div>
  </div>
</div>

<script>
  const GID = "${esc(guestId)}";
  let pin = "";
  const authCard = document.getElementById("auth-card");
  const authMsg = document.getElementById("auth-msg");
  const ws = document.getElementById("workspace");
  const gmsg = document.getElementById("gmsg");

  async function api(sub, opts = {}) {
    return fetch("/guest/" + GID + sub, {
      ...opts,
      headers: { "x-guest-pin": pin, ...(opts.headers || {}) },
    });
  }

  async function pollState() {
    if (!pin) return;
    try {
      const r = await api("/state");
      if (!r.ok) return;
      const st = await r.json();
      document.getElementById("pc-clip").textContent = "PC Clipboard: " + (st.lastClipboard || "—");
      const nEl = document.getElementById("notes-in");
      if (document.activeElement !== nEl && typeof st.sharedNotes === "string") nEl.value = st.sharedNotes;
      const fl = document.getElementById("pc-files");
      const files = st.sentFiles || [];
      fl.innerHTML = files.slice(0, 8).map(f =>
        '<div class="file-item"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
        f.name.replace(/</g,"&lt;") + '</span><a href="/guest/' + GID + '/download/' + encodeURIComponent(f.id) + '?pin=' + encodeURIComponent(pin) + '">Download</a></div>'
      ).join("");
    } catch {}
  }

  document.getElementById("btn-unlock").addEventListener("click", async () => {
    pin = document.getElementById("gpin").value.trim();
    if (pin.length < 4) { authMsg.className = "msg err"; authMsg.textContent = "Enter 4-digit PIN"; return; }
    const r = await api("/state");
    if (!r.ok) { authMsg.className = "msg err"; authMsg.textContent = "Invalid PIN or expired"; pin = ""; return; }
    authCard.classList.add("hidden");
    ws.classList.remove("hidden");
    pollState();
    setInterval(pollState, 3000);
  });

  document.getElementById("btn-clip").addEventListener("click", async () => {
    const inp = document.getElementById("clip-in");
    const text = inp.value.trim();
    if (!text) return;
    await api("/clipboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    inp.value = "";
    pollState();
  });

  document.getElementById("btn-notes").addEventListener("click", async () => {
    const text = document.getElementById("notes-in").value;
    await api("/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  });

  document.getElementById("gsend").addEventListener("click", async () => {
    const files = Array.from(document.getElementById("gfile").files || []);
    if (!files.length) { gmsg.className = "msg err"; gmsg.textContent = "Select one or more files."; return; }
    gmsg.className = "msg";
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      gmsg.textContent = "Uploading " + (i + 1) + "/" + files.length + ": " + f.name;
      const r = await api("/upload", { method: "POST", headers: { "x-file-name": encodeURIComponent(f.name) }, body: f });
      if (!r.ok) { gmsg.className = "msg err"; gmsg.textContent = "Failed: " + f.name; return; }
    }
    gmsg.textContent = "Sent " + files.length + " file(s) to PC!";
    document.getElementById("gfile").value = "";
  });

  document.querySelectorAll("[data-media]").forEach(b => {
    b.addEventListener("click", () => api("/remote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "media", action: b.getAttribute("data-media") }) }));
  });
  document.querySelectorAll("[data-click]").forEach(b => {
    b.addEventListener("click", () => api("/remote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "click", button: b.getAttribute("data-click") }) }));
  });

  const pad = document.getElementById("touchpad");
  let lx = 0, ly = 0, moved = 0;
  pad.addEventListener("pointerdown", (e) => { lx = e.clientX; ly = e.clientY; moved = 0; pad.setPointerCapture(e.pointerId); });
  pad.addEventListener("pointermove", (e) => {
    if (!e.buttons) return;
    const dx = Math.round((e.clientX - lx) * 2), dy = Math.round((e.clientY - ly) * 2);
    lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (dx || dy) api("/remote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "move", dx, dy }) });
  });
  pad.addEventListener("pointerup", () => {
    if (moved < 8) api("/remote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "click", button: "left" }) });
  });
</script>
</body>
</html>`;
}
