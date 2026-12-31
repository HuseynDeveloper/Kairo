import { SUPPORTED_LANGUAGES, TRANSLATIONS } from "./i18n.mjs";

export function renderDashboardHtml({
  hostName,
  lanIp,
  wsPort,
  httpPort,
  udpPort = 48100,
  pin,
  version = "1.1.0",
  trayActive = false,
  theme = "light",
  lang = "en",
  qrSvg,
}) {
  const esc = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const pinStr = String(pin || "000000");
  const pinA = pinStr.slice(0, 3);
  const pinB = pinStr.slice(3);
  const langButtonsHtml = SUPPORTED_LANGUAGES.map(
    (l) => `<button type="button" class="lang-item${l.code === lang ? " active" : ""}" data-lang="${esc(l.code)}">${esc(l.name)}</button>`
  ).join("");
  const currentLangName = (SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0]).name;
  const rtlCodes = SUPPORTED_LANGUAGES.filter((l) => l.rtl).map((l) => l.code);

  return `<!doctype html>
<html lang="${esc(lang)}" data-theme="${esc(theme === "dark" ? "dark" : "light")}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Kairo</title>
<link rel="icon" type="image/png" href="/logo.png" />
<style>
  @font-face {
    font-family: "Inter";
    font-style: normal;
    font-weight: 400;
    font-display: swap;
    src: url("/fonts/inter-400.woff2") format("woff2");
  }
  @font-face {
    font-family: "Inter";
    font-style: normal;
    font-weight: 500;
    font-display: swap;
    src: url("/fonts/inter-500.woff2") format("woff2");
  }
  @font-face {
    font-family: "Inter";
    font-style: normal;
    font-weight: 600;
    font-display: swap;
    src: url("/fonts/inter-600.woff2") format("woff2");
  }

  :root {
    --bg: #FFFFFF;
    --sidebar: #F5F5F7;
    --elevated: #FFFFFF;
    --hover-bg: rgba(29, 29, 31, 0.05);
    --active-bg: rgba(29, 29, 31, 0.09);
    --line: #E5E5EA;
    --text: #1D1D1F;
    --secondary: #6E6E73;
    --accent: #0A66FF;
    --accent-hover: #0052D9;
    --accent-soft: rgba(10, 102, 255, 0.10);
    --connected: #1F9D55;
    --radius: 8px;
  }

  /* Premium restrained charcoal dark mode — strictly zero neon */
  [data-theme="dark"] {
    --bg: #141416;
    --sidebar: #1B1B1E;
    --elevated: #222226;
    --hover-bg: rgba(255, 255, 255, 0.06);
    --active-bg: rgba(255, 255, 255, 0.11);
    --line: #2C2C31;
    --text: #F2F2F4;
    --secondary: #98989F;
    --accent: #3B82F6;
    --accent-hover: #2563EB;
    --accent-soft: rgba(59, 130, 246, 0.15);
    --connected: #2E9E5B;
  }

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 13.5px;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
  }

  .hidden {
    display: none !important;
  }

  .app-shell {
    display: flex;
    flex-direction: column;
    width: 100vw;
    height: 100vh;
    min-width: 980px;
    min-height: 600px;
    background: var(--bg);
  }

  .workspace-row {
    flex: 1;
    min-height: 0;
    display: flex;
  }

  /* 240px SIDEBAR */
  .sidebar {
    width: 240px;
    flex-shrink: 0;
    background: var(--sidebar);
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .device-card {
    padding: 20px 18px 18px;
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }

  .status-line {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 12.5px;
    color: var(--secondary);
    font-weight: 500;
  }

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #B0B0B8;
    flex-shrink: 0;
  }

  .status-dot.online {
    background: var(--connected);
  }

  .device-name {
    margin-top: 6px;
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .device-meta {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--secondary);
    min-width: 0;
  }

  .device-meta span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .device-meta svg {
    flex-shrink: 0;
    color: var(--secondary);
  }

  .text-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: transparent;
    border: none;
    padding: 2px 0;
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    color: var(--accent);
    cursor: pointer;
    border-radius: 4px;
  }

  .text-link:hover {
    color: var(--accent-hover);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .text-link:active {
    opacity: 0.78;
  }

  .text-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .text-link:disabled {
    color: var(--secondary);
    opacity: 0.5;
    cursor: not-allowed;
    text-decoration: none;
  }

  .disconnect-wrap {
    margin-top: 12px;
  }

  /* SIDEBAR NAV */
  .sidebar-nav {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .nav-btn {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    border: 1px solid transparent;
    border-radius: var(--radius);
    background: transparent;
    color: var(--text);
    font-family: inherit;
    font-size: 13.5px;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease;
  }

  .nav-btn:hover {
    background: var(--hover-bg);
  }

  .nav-btn:active {
    background: var(--active-bg);
  }

  .nav-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .nav-btn.active {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .nav-btn.active .nav-sub,
  .nav-btn.active .nav-count {
    color: var(--accent);
  }

  .nav-btn svg {
    width: 17px;
    height: 17px;
    flex-shrink: 0;
  }

  .nav-label-wrap {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .nav-sub {
    font-size: 11px;
    font-weight: 400;
    color: var(--secondary);
    line-height: 1.2;
    margin-top: 1px;
  }

  .nav-count {
    font-size: 12px;
    font-weight: 500;
    color: var(--secondary);
    padding: 1px 6px;
    border-radius: 999px;
  }

  .nav-count.pill {
    background: rgba(29, 29, 31, 0.07);
    color: var(--text);
  }

  /* SIDEBAR 4 ACTION BUTTONS */
  .sidebar-actions {
    padding: 12px;
    border-top: 1px solid var(--line);
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    flex-shrink: 0;
  }

  .action-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 36px;
    padding: 0 8px;
    background: var(--elevated);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    color: var(--text);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: background 120ms ease, border-color 120ms ease;
  }

  .action-btn svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    color: var(--secondary);
  }

  .action-btn:hover:not(:disabled) {
    background: var(--hover-bg);
    border-color: var(--secondary);
  }

  .action-btn:active:not(:disabled) {
    background: var(--active-bg);
  }

  .action-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .action-btn:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }

  .device-select {
    margin-top: 8px;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--elevated);
    color: var(--text);
    font-family: inherit;
    font-size: 12px;
  }

  .status-select {
    height: 22px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--elevated);
    color: var(--text);
    font-family: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .guest-panel {
    padding: 12px 24px;
    background: var(--sidebar);
    border-top: 1px solid var(--line);
    display: flex;
    align-items: center;
    gap: 16px;
    flex-shrink: 0;
  }

  .guest-qr {
    width: 76px;
    height: 76px;
    padding: 4px;
    background: #FFFFFF;
    border: 1px solid var(--line);
    border-radius: 6px;
    flex-shrink: 0;
  }

  .guest-qr svg { width: 100%; height: 100%; display: block; }

  /* MAIN AREA */
  .main-area {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg);
  }

  .alert-bar {
    padding: 10px 24px;
    background: #FEF2F2;
    border-bottom: 1px solid #FECACA;
    color: #991B1B;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    font-weight: 500;
    flex-shrink: 0;
  }

  /* SEND TO PHONE SECTION */
  .send-section {
    padding: 20px 28px 16px;
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }

  .send-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .section-title {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--text);
  }

  .send-tools {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .subtle-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: transparent;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 4px 9px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    color: var(--secondary);
    cursor: pointer;
  }

  .subtle-toggle:hover {
    background: var(--sidebar);
    color: var(--text);
  }

  .subtle-toggle.on {
    border-color: rgba(10, 102, 255, 0.35);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .composer-box {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg);
    transition: border-color 120ms ease;
  }

  .composer-box:focus-within {
    border-color: var(--accent);
    outline: 2px solid rgba(10, 102, 255, 0.14);
  }

  .composer-box.drag-over {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .composer-input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    font-family: inherit;
    font-size: 14px;
    color: var(--text);
    padding: 7px 0;
  }

  .composer-input::placeholder {
    color: var(--secondary);
  }

  .attach-btn {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 7px 10px;
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    color: var(--text);
    cursor: pointer;
    flex-shrink: 0;
  }

  .attach-btn:hover:not(:disabled) {
    background: var(--sidebar);
  }

  .attach-btn:active:not(:disabled) {
    background: var(--line);
  }

  .attach-btn:focus-visible {
    outline: 2px solid var(--accent);
  }

  .attach-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .primary-btn {
    background: var(--accent);
    color: #FFFFFF;
    border: 1px solid var(--accent);
    border-radius: 6px;
    height: 34px;
    padding: 0 18px;
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 120ms ease;
  }

  .primary-btn:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .primary-btn:active:not(:disabled) {
    background: #0043B3;
  }

  .primary-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .primary-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .last-synced-row {
    margin-top: 10px;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12.5px;
    color: var(--secondary);
    min-width: 0;
  }

  .last-synced-text {
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    flex: 0 1 auto;
  }

  .history-popover {
    margin-top: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--sidebar);
    padding: 8px 12px;
    max-height: 150px;
    overflow-y: auto;
  }

  .history-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 5px 0;
    border-top: 1px solid var(--line);
    font-size: 12.5px;
  }

  .history-item:first-child {
    border-top: none;
  }

  .history-text {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text);
  }

  /* INLINE PAIRING BAR (SHOWN WHEN DISCONNECTED) */
  .pair-banner {
    padding: 16px 28px;
    border-bottom: 1px solid var(--line);
    background: var(--sidebar);
    display: flex;
    align-items: center;
    gap: 20px;
    flex-shrink: 0;
  }

  .qr-box {
    width: 112px;
    height: 112px;
    padding: 6px;
    background: #FFFFFF;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .qr-box svg {
    width: 100%;
    height: 100%;
    display: block;
  }

  .pair-info {
    flex: 1;
    min-width: 0;
  }

  .pair-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }

  .pair-desc {
    margin-top: 3px;
    font-size: 13px;
    color: var(--secondary);
  }

  .pair-pin-row {
    margin-top: 10px;
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .pair-pin-label {
    font-size: 12px;
    font-weight: 500;
    color: var(--secondary);
  }

  .pair-pin-code {
    font-size: 22px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: var(--text);
    font-variant-numeric: tabular-nums;
    display: inline-flex;
    gap: 10px;
    user-select: all;
  }

  /* VIEWS CONTAINER */
  .view-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  /* OVERVIEW TWO COLUMNS */
  .two-cols {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .col-pane {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 20px 28px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .col-left {
    border-right: 1px solid var(--line);
  }

  .sub-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .empty-line {
    font-size: 13px;
    color: var(--secondary);
  }

  /* RECENT PHOTOS STRIP */
  .photo-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }

  .photo-grid-full {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
    gap: 12px;
  }

  .photo-tile {
    display: flex;
    flex-direction: column;
    gap: 5px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    padding: 0;
    min-width: 0;
  }

  .photo-tile:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: var(--radius);
  }

  .photo-thumb {
    width: 100%;
    aspect-ratio: 1 / 1;
    object-fit: cover;
    border-radius: var(--radius);
    border: 1px solid var(--line);
    background: var(--sidebar);
    display: block;
    transition: opacity 120ms ease;
  }

  .photo-tile:hover .photo-thumb {
    opacity: 0.88;
  }

  .photo-caption {
    font-size: 11.5px;
    color: var(--secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* RECEIVED FILES ROWS */
  .file-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
    border-top: 1px solid var(--line);
    min-width: 0;
  }

  .file-row:first-child {
    border-top: none;
    padding-top: 2px;
  }

  .file-icon {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    background: var(--sidebar);
    border: 1px solid var(--line);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--secondary);
    flex-shrink: 0;
  }

  .file-info {
    flex: 1;
    min-width: 0;
  }

  .file-name {
    font-size: 13.5px;
    font-weight: 500;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .file-meta {
    font-size: 12px;
    color: var(--secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ACTIVITY & NOTIFICATIONS ROWS */
  .act-row {
    padding: 12px 0;
    border-top: 1px solid var(--line);
    min-width: 0;
  }

  .act-row:first-child {
    border-top: none;
    padding-top: 2px;
  }

  .act-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .act-app {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--secondary);
    min-width: 0;
  }

  .act-app svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
  }

  .act-time {
    font-size: 12px;
    color: var(--secondary);
    flex-shrink: 0;
  }

  .act-body {
    margin-top: 4px;
    font-size: 13.5px;
    color: var(--text);
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .reply-form {
    margin-top: 10px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .reply-input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg);
    font-family: inherit;
    font-size: 12.5px;
    color: var(--text);
    outline: none;
  }

  .reply-input:focus {
    border-color: var(--accent);
  }

  /* SINGLE-COLUMN TAB VIEWS */
  .tab-pane {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 20px 28px;
  }

  .dir-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 14px;
    flex-wrap: wrap;
  }

  .dir-chip {
    background: var(--sidebar);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 5px 10px;
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--text);
    cursor: pointer;
  }

  .dir-chip.active {
    background: var(--accent-soft);
    border-color: rgba(10, 102, 255, 0.35);
    color: var(--accent);
  }

  /* INLINE MODAL / DRAWER (OPEN URL & CLOUD) */
  .inline-bar {
    padding: 10px 24px;
    background: var(--sidebar);
    border-top: 1px solid var(--line);
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }

  .inline-bar input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg);
    font-family: inherit;
    font-size: 12.5px;
    color: var(--text);
    outline: none;
  }

  .inline-bar input:focus {
    border-color: var(--accent);
  }

  .secondary-btn {
    height: 32px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
  }

  .secondary-btn:hover {
    background: #EFEFF2;
  }

  /* BOTTOM STATUS BAR */
  .status-bar {
    height: 34px;
    padding: 0 18px;
    background: var(--sidebar);
    border-top: 1px solid var(--line);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    font-size: 11.5px;
    color: var(--secondary);
    flex-shrink: 0;
    white-space: nowrap;
  }

  .status-left {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .status-right {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-shrink: 0;
  }

  .status-link {
    background: transparent;
    border: none;
    padding: 2px 4px;
    font-family: inherit;
    font-size: 11.5px;
    color: var(--secondary);
    cursor: pointer;
    border-radius: 4px;
  }

  .status-link:hover {
    color: var(--text);
    background: var(--hover-bg);
  }

  /* Custom bullet-proof upward 25-language menu (never closes on SSE tick!) */
  .lang-wrap {
    position: relative;
  }

  .lang-popover {
    position: absolute;
    right: 0;
    bottom: 30px;
    width: 220px;
    max-height: 290px;
    overflow-y: auto;
    background: var(--elevated);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 6px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
    z-index: 60;
    display: grid;
    grid-template-columns: 1fr;
    gap: 2px;
  }

  .lang-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    text-align: left;
    padding: 6px 9px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text);
    font-family: inherit;
    font-size: 12.5px;
    cursor: pointer;
  }

  .lang-item:hover {
    background: var(--hover-bg);
  }

  .lang-item.active {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }

  /* Full-window drag-and-drop overlay */
  .drop-overlay {
    position: fixed;
    inset: 12px;
    z-index: 90;
    border: 2px dashed var(--accent);
    border-radius: 12px;
    background: rgba(10, 102, 255, 0.08);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .drop-overlay-card {
    padding: 16px 24px;
    border-radius: 10px;
    background: var(--elevated);
    border: 1px solid var(--line);
    color: var(--text);
    font-size: 15px;
    font-weight: 600;
  }

  /* Transfer progress bar */
  .progress-wrap {
    margin-top: 8px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: var(--secondary);
  }

  .progress-track {
    flex: 1;
    height: 5px;
    border-radius: 99px;
    background: var(--line);
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    width: 0%;
    background: var(--accent);
    transition: width 0.12s linear;
  }

  /* Search & filter bar */
  .filter-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 10px;
    flex-wrap: wrap;
  }

  .filter-input {
    flex: 1;
    min-width: 120px;
    padding: 5px 9px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--elevated);
    color: var(--text);
    font-family: inherit;
    font-size: 12px;
    outline: none;
  }

  .filter-input:focus {
    border-color: var(--accent);
  }

  /* Quick phone telemetry & controls strip */
  .phone-controls-strip {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 8px;
  }

  .mini-pill {
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--elevated);
    color: var(--text);
    font-family: inherit;
    font-size: 11.5px;
    cursor: pointer;
  }

  .mini-pill:hover:not(:disabled) {
    background: var(--hover-bg);
  }

  .mini-pill:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .mini-pill.on {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
  }

  /* Mirror, Notes, Macros, Devices panels */
  .mirror-stage {
    flex: 1;
    min-height: 260px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--sidebar);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    padding: 12px;
  }

  .mirror-img {
    max-width: 100%;
    max-height: 460px;
    border-radius: 8px;
    border: 1px solid var(--line);
    object-fit: contain;
  }

  .notes-area {
    width: 100%;
    min-height: 150px;
    resize: vertical;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--elevated);
    color: var(--text);
    font-family: inherit;
    font-size: 13px;
    line-height: 1.5;
    outline: none;
  }

  .notes-area:focus {
    border-color: var(--accent);
  }

  .macro-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 8px;
    margin-top: 8px;
  }

  .macro-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--elevated);
  }

  .macro-form {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 10px;
  }

  .macro-form input, .macro-form select {
    padding: 7px 10px;
    height: 36px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--elevated);
    color: var(--text);
    font-family: inherit;
    font-size: 13px;
    outline: none;
    user-select: text;
    -webkit-user-select: text;
  }

  .macro-form input:focus, .macro-form select:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }

  .path-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 12px;
    padding: 7px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--sidebar);
    font-size: 12.5px;
    flex-wrap: wrap;
  }

  .crumb-btn {
    border: none;
    background: transparent;
    color: var(--accent);
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    padding: 2px 4px;
    border-radius: 4px;
  }

  .crumb-btn:hover {
    background: var(--hover-bg);
  }

  .file-row.folder-row {
    cursor: pointer;
  }

  .file-row.folder-row:hover {
    background: var(--hover-bg);
  }

  .sms-status-line {
    font-size: 12px;
    margin-bottom: 10px;
    color: var(--secondary);
  }

  .sms-status-line.ok {
    color: var(--connected);
  }

  .sms-status-line.err {
    color: #DC2626;
  }

  .preview-modal-card {
    width: min(880px, 92vw);
    max-height: 86vh;
    background: var(--elevated);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .preview-body {
    flex: 1;
    min-height: 240px;
    max-height: 68vh;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--sidebar);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .preview-body img {
    max-width: 100%;
    max-height: 66vh;
    object-fit: contain;
  }

  .preview-body iframe {
    width: 100%;
    height: 66vh;
    border: none;
    background: #FFFFFF;
  }

  .preview-body pre {
    width: 100%;
    height: 100%;
    padding: 14px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12.5px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
    color: var(--text);
    align-self: flex-start;
  }

  .vu-track {
    flex: 1;
    height: 8px;
    border-radius: 99px;
    background: var(--line);
    overflow: hidden;
    min-width: 100px;
  }

  .vu-fill {
    height: 100%;
    width: 0%;
    background: var(--connected);
    transition: width 70ms linear;
  }

  .p2p-stage-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    max-width: 100%;
  }

  .p2p-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    border-radius: 8px;
  }

  .p2p-canvas.drawing {
    pointer-events: auto;
    cursor: crosshair;
  }

  /* QR Modal */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 95;
  }

  .modal-card {
    width: 340px;
    background: var(--elevated);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .modal-qr-box {
    width: 220px;
    height: 220px;
    background: #FFFFFF;
    padding: 10px;
    border-radius: 8px;
    border: 1px solid var(--line);
  }

  .modal-qr-box svg {
    width: 100%;
    height: 100%;
  }

  @media (max-width: 1100px) {
    .sidebar { width: 220px; }
    .send-section { padding: 16px 20px 14px; }
    .col-pane, .tab-pane { padding: 16px 20px; }
    .pair-banner { padding: 14px 20px; }
  }

  @media (max-height: 700px) {
    .device-card { padding: 14px 16px; }
    .send-section { padding: 14px 22px 12px; }
    .pair-banner { padding: 12px 22px; }
    .qr-box { width: 96px; height: 96px; }
  }
</style>
</head>
<body>
  <div class="app-shell">
    <div class="workspace-row">
      <!-- 240px SIDEBAR -->
      <aside class="sidebar">
        <div class="device-card">
          <div class="status-line">
            <span class="status-dot" id="sidebar-dot"></span>
            <span id="sidebar-status">Waiting for phone</span>
          </div>
          <div class="device-name" id="sidebar-device">Not paired</div>
          <select class="device-select hidden" id="device-select" aria-label="Active device"></select>
          <div class="device-meta" id="sidebar-meta">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="10" x="2" y="7" rx="2"/><line x1="22" x2="22" y1="11" y2="13"/></svg>
            <span id="sidebar-meta-text">Scan QR or enter PIN to connect</span>
          </div>
          <div class="disconnect-wrap">
            <button type="button" class="text-link hidden" id="btn-disconnect">Disconnect</button>
          </div>
        </div>

        <nav class="sidebar-nav" aria-label="Primary">
          <button type="button" class="nav-btn active" data-tab="overview">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
            <span class="nav-label-wrap"><span>Overview</span></span>
          </button>
          <button type="button" class="nav-btn" data-tab="photos">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
            <span class="nav-label-wrap"><span>Photos</span></span>
            <span class="nav-count hidden" id="count-photos">0</span>
          </button>
          <button type="button" class="nav-btn" data-tab="files">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
            <span class="nav-label-wrap">
              <span>Files</span>
              <span class="nav-sub">Browse phone</span>
            </span>
            <span class="nav-count hidden" id="count-files">0</span>
          </button>
          <button type="button" class="nav-btn" data-tab="messages">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>
            <span class="nav-label-wrap"><span>Messages</span></span>
            <span class="nav-count pill hidden" id="count-messages">0</span>
          </button>
          <button type="button" class="nav-btn" data-tab="mirror">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/></svg>
            <span class="nav-label-wrap"><span>Screen Mirror</span></span>
          </button>
          <button type="button" class="nav-btn" data-tab="remote-pc">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>
            <span class="nav-label-wrap"><span>Remote PC</span></span>
          </button>
          <button type="button" class="nav-btn" data-tab="webcam">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2"/></svg>
            <span class="nav-label-wrap"><span>Webcam</span></span>
          </button>
          <button type="button" class="nav-btn" data-tab="notes">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            <span class="nav-label-wrap"><span>Notes &amp; Macros</span></span>
          </button>
          <button type="button" class="nav-btn" data-tab="devices">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="10" x="4" y="4" rx="2"/><path d="M2 18h20"/></svg>
            <span class="nav-label-wrap"><span>Devices</span></span>
          </button>
          <button type="button" class="nav-btn" data-tab="settings">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            <span class="nav-label-wrap"><span>Settings</span></span>
          </button>
        </nav>

        <div class="sidebar-actions">
          <button type="button" class="action-btn" id="btn-ring-phone" disabled>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
            <span>Ring Phone</span>
          </button>
          <button type="button" class="action-btn" id="btn-lock-phone" disabled>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>Lock Phone</span>
          </button>
          <button type="button" class="action-btn" id="btn-take-photo" disabled>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
            <span>Take Photo</span>
          </button>
          <button type="button" class="action-btn" id="btn-open-url" disabled>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
            <span>Open URL</span>
          </button>
        </div>
      </aside>

      <!-- MAIN CONTENT -->
      <main class="main-area">
        <div class="alert-bar hidden" id="pc-ring-banner">
          <span>Find My PC alarm is ringing.</span>
          <button type="button" class="secondary-btn" id="btn-stop-ring-pc">Stop alarm</button>
        </div>
        <div class="alert-bar hidden" id="remote-active-banner" style="background:rgba(220,38,38,0.12);border-bottom:1px solid rgba(220,38,38,0.28);color:#DC2626;">
          <span id="remote-active-text">Remote desktop control is active.</span>
          <button type="button" class="secondary-btn" id="btn-stop-remote-control">Stop Remote Control</button>
        </div>
        <div class="alert-bar hidden" id="prox-lock-banner" style="background:rgba(217,119,6,0.12);border-bottom:1px solid rgba(217,119,6,0.28);color:#B45309;">
          <span id="prox-lock-text">Phone left — locking PC in 15s...</span>
          <button type="button" class="secondary-btn" id="btn-cancel-prox-lock">Cancel Lock</button>
        </div>

        <!-- PAIRING BANNER (VISIBLE WHEN DISCONNECTED) -->
        <section class="pair-banner" id="pair-banner">
          <div class="qr-box" id="qr-container">${qrSvg}</div>
          <div class="pair-info">
            <div class="pair-title" id="pair-title-el">Pair your phone with ${esc(hostName)}</div>
            <div class="pair-desc" id="pair-desc-el">Scan the QR code or enter the 6-digit PIN in the Kairo Android app.</div>
            <div class="pair-pin-row">
              <span class="pair-pin-label" id="pair-pin-label-el">Pairing PIN</span>
              <span class="pair-pin-code" id="pin-display" data-pin="${esc(pinStr)}">
                <span id="pin-a">${esc(pinA)}</span><span id="pin-b">${esc(pinB)}</span>
              </span>
            </div>
          </div>
        </section>

        <!-- SEND TO PHONE -->
        <section class="send-section">
          <div class="send-header">
            <h2 class="section-title">Send to phone</h2>
            <div class="send-tools">
              <button type="button" class="subtle-toggle" id="btn-vault-mode" title="Auto-wipe secret from clipboard after 30 seconds">Vault 30s: Off</button>
              <button type="button" class="subtle-toggle hidden" id="btn-send-all" title="Broadcast text and files to all connected devices">Send All: Off</button>
              <button type="button" class="subtle-toggle" id="btn-send-clip-img" disabled>Clipboard Image</button>
              <button type="button" class="subtle-toggle" id="btn-show-qr">Show as QR</button>
              <button type="button" class="subtle-toggle" id="btn-auto-clip">Auto-Clipboard: Off</button>
              <button type="button" class="text-link" id="btn-toggle-history">History</button>
            </div>
          </div>

          <form class="composer-box" id="clip-form">
            <input
              type="text"
              class="composer-input"
              id="clip-input"
              autocomplete="off"
              placeholder="Type text, paste a link, or drop a file to send..."
            />
            <input type="file" id="pc-file-input" class="hidden" multiple />
            <button type="button" class="attach-btn" id="btn-attach-file" disabled>Attach file</button>
            <button type="submit" class="primary-btn" id="btn-send-clip" disabled>Send</button>
          </form>

          <div class="progress-wrap hidden" id="upload-progress">
            <div class="progress-track"><div class="progress-fill" id="upload-progress-fill"></div></div>
            <span id="upload-progress-text">0%</span>
          </div>

          <div class="phone-controls-strip">
            <button type="button" class="mini-pill" id="btn-torch" disabled>Flashlight</button>
            <button type="button" class="mini-pill" id="btn-ringer" disabled>Ringer: Normal</button>
            <button type="button" class="mini-pill" id="btn-dial-toggle" disabled>Dial</button>
            <span style="font-size:11.5px;color:var(--secondary);" id="phone-telemetry-text"></span>
          </div>

          <div class="last-synced-row" id="last-synced-row">
            <span id="last-synced-label">Last synced</span>
            <span class="last-synced-text" id="clip-latest">No items synced yet.</span>
            <button type="button" class="text-link hidden" id="btn-copy-latest">Copy</button>
          </div>

          <div class="history-popover hidden" id="history-popover"></div>
        </section>

        <!-- TAB 1: OVERVIEW -->
        <div class="view-body" id="view-overview">
          <div class="two-cols">
            <div class="col-pane col-left">
              <div>
                <div class="sub-header">
                  <h3 class="section-title" id="title-recent-photos">Recent Photos</h3>
                  <button type="button" class="text-link hidden" id="btn-view-all-photos">See all</button>
                </div>
                <div id="overview-photos">
                  <p class="empty-line">No phone photos loaded yet.</p>
                </div>
              </div>

              <div>
                <div class="sub-header">
                  <h3 class="section-title" id="title-received-files">Received files</h3>
                  <button type="button" class="text-link" id="btn-open-folder">Open folder</button>
                </div>
                <div class="filter-bar">
                  <input type="text" class="filter-input" id="files-search" placeholder="Search files..." />
                  <button type="button" class="dir-chip active" data-file-filter="all">All</button>
                  <button type="button" class="dir-chip" data-file-filter="images">Images</button>
                  <button type="button" class="dir-chip" data-file-filter="docs">Docs</button>
                  <button type="button" class="dir-chip" data-file-filter="archives">Archives</button>
                </div>
                <div id="overview-files">
                  <p class="empty-line">No files received yet.</p>
                </div>
              </div>
            </div>

            <div class="col-pane">
              <div>
                <div class="sub-header">
                  <h3 class="section-title" id="title-activity">Activity &amp; Notifications</h3>
                </div>
                <div id="overview-activity">
                  <p class="empty-line">No recent activity yet.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 2: PHOTOS -->
        <div class="view-body hidden" id="view-photos">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title">Phone Photos</h3>
              <button type="button" class="secondary-btn" id="btn-refresh-photos">Refresh</button>
            </div>
            <div id="full-photos">
              <p class="empty-line">Connect your phone and allow Photos access to browse recent photos.</p>
            </div>
          </div>
        </div>

        <!-- TAB 3: FILES (BROWSE PHONE + UPLOAD / MKDIR / RENAME / PREVIEW + AUTO-SYNC) -->
        <div class="view-body hidden" id="view-files">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title">Browse Phone Storage</h3>
              <div style="display:flex;gap:8px;align-items:center;">
                <input type="file" id="phone-upload-input" class="hidden" multiple />
                <button type="button" class="primary-btn" id="btn-phone-upload" disabled>Upload Here</button>
                <button type="button" class="secondary-btn" id="btn-phone-mkdir" disabled>New Folder</button>
                <button type="button" class="text-link" id="btn-open-folder-2">Open PC Drops</button>
              </div>
            </div>
            <div class="macro-card" style="margin-bottom:12px;">
              <div style="min-width:0;">
                <div style="font-size:12.5px;font-weight:600;">Kairo Auto-Sync Folder</div>
                <div style="font-size:11.5px;color:var(--secondary);" id="sync-folder-meta">Downloads/Kairo/Sync &middot; Off</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-shrink:0;">
                <button type="button" class="secondary-btn" id="btn-sync-now" disabled>Sync Now</button>
                <button type="button" class="secondary-btn" id="btn-open-sync">Open Sync Folder</button>
              </div>
            </div>
            <div class="dir-bar" id="phone-dir-bar">
              <button type="button" class="dir-chip active" data-dir="Download">Download</button>
              <button type="button" class="dir-chip" data-dir="DCIM">DCIM</button>
              <button type="button" class="dir-chip" data-dir="Documents">Documents</button>
              <button type="button" class="dir-chip" data-dir="Pictures">Pictures</button>
            </div>
            <div class="path-bar" id="phone-path-bar">
              <span style="color:var(--secondary);">Download</span>
            </div>
            <div id="phone-files-list">
              <p class="empty-line">Connect your phone to browse storage folders.</p>
            </div>
          </div>
        </div>

        <!-- TAB 4: MESSAGES & OPT-IN 2-WAY SMS -->
        <div class="view-body hidden" id="view-messages">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title" id="title-sms">SMS Messages</h3>
              <button type="button" class="secondary-btn" id="btn-sms-refresh" disabled>Refresh SMS</button>
            </div>
            <form class="macro-form" id="sms-send-form" style="margin-top:0;margin-bottom:8px;">
              <input type="text" inputmode="tel" autocomplete="off" id="sms-addr" placeholder="Phone number (+994...)" style="width:190px;min-width:160px;" />
              <input type="text" autocomplete="off" id="sms-body" placeholder="Type SMS message..." style="flex:1;min-width:180px;" />
              <button type="submit" class="primary-btn" id="btn-sms-send" disabled>Send SMS</button>
            </form>
            <div class="sms-status-line hidden" id="sms-status"></div>
            <div id="sms-list" style="margin-bottom:18px;">
              <p class="empty-line">Grant SMS permission on your phone and click Refresh SMS.</p>
            </div>

            <div class="sub-header">
              <h3 class="section-title">Notifications</h3>
            </div>
            <div id="full-messages">
              <p class="empty-line">Enable Notification Sync on your phone to view and reply here.</p>
            </div>
          </div>
        </div>

        <!-- TAB 5: INTERACTIVE PHONE SCREEN MIRROR & REMOTE CONTROL -->
        <div class="view-body hidden" id="view-mirror">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title" id="title-mirror">Screen Mirror</h3>
              <div style="display:flex;gap:8px;">
                <button type="button" class="primary-btn" id="btn-start-mirror" disabled>Start Mirror</button>
                <button type="button" class="secondary-btn" id="btn-stop-mirror" disabled>Stop Mirror</button>
                <a class="secondary-btn hidden" id="btn-save-mirror" href="/api/phone-screen.jpg" download="KairoPhoneScreen.jpg" style="text-decoration:none;display:inline-flex;align-items:center;">Save Snapshot</a>
              </div>
            </div>
            <div class="mirror-stage" id="mirror-stage" style="flex-direction:column;gap:10px;">
              <p class="empty-line" id="mirror-empty">Start Screen Mirror to view &amp; control your phone interactively from PC (enable Kairo Remote Control in Android Accessibility settings for touch control).</p>
              <img class="mirror-img hidden" id="mirror-img" alt="Phone Screen" style="cursor:pointer;user-select:none;" draggable="false" />
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;">
                <button type="button" class="secondary-btn" id="btn-phone-back" disabled>Back</button>
                <button type="button" class="secondary-btn" id="btn-phone-home" disabled>Home</button>
                <button type="button" class="secondary-btn" id="btn-phone-recents" disabled>Recents</button>
                <form id="phone-type-form" style="display:flex;gap:6px;">
                  <input type="text" id="phone-type-input" class="filter-input" placeholder="Type on phone..." style="width:170px;" />
                  <button type="submit" class="primary-btn" id="btn-phone-type" disabled>Type</button>
                </form>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 5B: ANYDESK-STYLE REMOTE PC (PC -> PC CONTROL) -->
        <div class="view-body hidden" id="view-remote-pc">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title" id="title-remote-pc">Remote PC (AnyDesk Mode)</h3>
              <div style="display:flex;gap:8px;">
                <button type="button" class="secondary-btn" id="btn-p2p-discover">Find PCs on Wi-Fi</button>
                <input type="file" id="p2p-file-input" class="hidden" />
                <button type="button" class="secondary-btn hidden" id="btn-p2p-file">Send File to PC</button>
                <button type="button" class="secondary-btn hidden" id="btn-p2p-disconnect">Disconnect</button>
              </div>
            </div>
            <form class="macro-form" id="p2p-connect-form" style="margin-top:0;margin-bottom:10px;">
              <input type="text" id="p2p-host" placeholder="Remote PC IP (e.g. 192.168.1.50)" style="width:190px;" />
              <input type="text" id="p2p-pin" placeholder="6-digit PIN" maxlength="6" style="width:110px;" />
              <button type="submit" class="primary-btn" id="btn-p2p-connect">Connect PC</button>
              <span style="font-size:12px;color:var(--secondary);align-self:center;" id="p2p-status-text">Not connected · AES-256-GCM encrypted</span>
            </form>
            <div id="p2p-discovered-bar" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;"></div>
            <div id="p2p-toolbar" class="hidden" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
              <div id="p2p-monitor-bar" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
              <select id="p2p-fps-select" class="filter-input" style="flex:0 0 auto;width:130px;">
                <option value="10">Eco (10 FPS)</option>
                <option value="20" selected>Smooth (20 FPS)</option>
                <option value="30">Turbo (30 FPS)</option>
              </select>
              <button type="button" class="mini-pill" id="btn-p2p-annotate">Annotate: Off</button>
              <button type="button" class="mini-pill on" data-ann-color="#EF4444" style="color:#EF4444;">Red</button>
              <button type="button" class="mini-pill" data-ann-color="#3B82F6" style="color:#3B82F6;">Blue</button>
              <button type="button" class="mini-pill" data-ann-color="#F59E0B" style="color:#D97706;">Amber</button>
              <button type="button" class="mini-pill" id="btn-p2p-clear-ann">Clear Drawing</button>
            </div>
            <div id="p2p-shortcuts" class="hidden" style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
              <button type="button" class="mini-pill" data-p2p-combo="alt+tab">Alt+Tab</button>
              <button type="button" class="mini-pill" data-p2p-combo="win">Win</button>
              <button type="button" class="mini-pill" data-p2p-combo="win+d">Win+D</button>
              <button type="button" class="mini-pill" data-p2p-combo="ctrl+c">Ctrl+C</button>
              <button type="button" class="mini-pill" data-p2p-combo="ctrl+v">Ctrl+V</button>
              <button type="button" class="mini-pill" data-p2p-combo="ctrl+z">Ctrl+Z</button>
              <button type="button" class="mini-pill" data-p2p-combo="esc">Esc</button>
              <button type="button" class="mini-pill" data-p2p-combo="f5">F5</button>
              <button type="button" class="mini-pill" data-p2p-combo="ctrl+shift+esc">TaskMgr</button>
            </div>
            <div class="mirror-stage" id="p2p-stage" style="flex-direction:column;gap:8px;">
              <p class="empty-line" id="p2p-empty">Discover another Kairo PC on LAN or enter its IP + 6-digit PIN for live interactive remote desktop control.</p>
              <div class="p2p-stage-wrap">
                <img class="mirror-img hidden" id="p2p-img" alt="Remote PC Screen" style="cursor:crosshair;max-height:420px;user-select:none;" draggable="false" />
                <canvas class="p2p-canvas hidden" id="p2p-canvas"></canvas>
              </div>
              <form id="p2p-type-form" class="hidden" style="display:flex;gap:6px;width:100%;max-width:520px;">
                <input type="text" id="p2p-type-input" class="filter-input" placeholder="Type text onto remote PC..." />
                <button type="submit" class="primary-btn">Type</button>
                <button type="button" class="secondary-btn" id="btn-p2p-enter">Enter</button>
                <button type="button" class="secondary-btn" id="btn-p2p-bs">Backspace</button>
              </form>
            </div>
          </div>
        </div>

        <!-- TAB 5C: WIRELESS PHONE WEBCAM (OBS / BROWSER MJPEG) -->
        <div class="view-body hidden" id="view-webcam">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title" id="title-webcam">Wireless Phone Webcam</h3>
              <div style="display:flex;gap:8px;">
                <button type="button" class="primary-btn" id="btn-cam-start" disabled>Start Camera</button>
                <button type="button" class="secondary-btn" id="btn-cam-flip" disabled>Flip Front/Back</button>
                <button type="button" class="secondary-btn" id="btn-cam-stop" disabled>Stop</button>
              </div>
            </div>
            <div style="font-size:12px;color:var(--secondary);margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <span>OBS / Browser MJPEG Stream URL: <code style="color:var(--accent);">http://127.0.0.1:${httpPort}/api/phone-cam.mjpeg</code></span>
              <span id="webcam-fps" style="font-weight:500;"></span>
            </div>
            <div class="mirror-stage" style="min-height:220px;">
              <p class="empty-line" id="webcam-empty">Click Start Camera to stream your phone camera wirelessly to PC or OBS.</p>
              <img class="mirror-img hidden" id="webcam-img" alt="Phone Webcam" />
            </div>

            <div class="sub-header" style="margin-top:18px;">
              <h3 class="section-title">Wireless Phone Microphone &amp; PC Audio</h3>
              <div style="display:flex;gap:8px;">
                <button type="button" class="primary-btn" id="btn-mic-start" disabled>Start Phone Mic</button>
                <button type="button" class="secondary-btn" id="btn-mic-stop" disabled>Stop Mic</button>
              </div>
            </div>
            <div class="macro-card" style="gap:12px;flex-wrap:wrap;">
              <span style="font-size:12.5px;font-weight:500;" id="mic-status-label">Mic idle</span>
              <div class="vu-track"><div class="vu-fill" id="mic-vu-fill"></div></div>
              <select id="mic-sink-select" class="filter-input" style="flex:0 0 auto;width:210px;" title="Output device (choose VB-Cable to route into Discord/OBS)">
                <option value="">Default PC Output</option>
              </select>
            </div>
            <div style="font-size:11.5px;color:var(--secondary);margin-top:6px;">
              Tip: Select VB-Cable / Virtual Audio Input above to use your phone as a live microphone in Discord, Zoom, or OBS. To listen to PC audio on your phone, enable Listen to PC Audio in the Kairo Android app.
            </div>
          </div>
        </div>

        <!-- TAB 6: SHARED NOTES & CUSTOM PC MACROS -->
        <div class="view-body hidden" id="view-notes">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title" id="title-shared-notes">Shared Notes</h3>
              <div style="display:flex;gap:8px;">
                <button type="button" class="secondary-btn" id="btn-note-qr">Show as QR</button>
                <button type="button" class="primary-btn" id="btn-save-notes">Save</button>
              </div>
            </div>
            <textarea class="notes-area" id="shared-notes-input" placeholder="Write notes, links, or code snippets synced live between PC and phone..."></textarea>

            <div class="sub-header" style="margin-top:18px;">
              <h3 class="section-title">Quick Snippets (Ready Templates)</h3>
            </div>
            <div class="macro-grid" id="snippets-list"></div>
            <form class="macro-form" id="snippet-add-form">
              <input type="text" id="snippet-label" placeholder="Label (e.g. IBAN, Email, Address)" style="width:180px;" required />
              <input type="text" id="snippet-text" placeholder="Template text to send in 1 click..." style="flex:1;" required />
              <button type="submit" class="primary-btn">Save Snippet</button>
            </form>

            <div class="sub-header" style="margin-top:18px;">
              <h3 class="section-title" id="title-custom-macros">PC Quick Macros</h3>
            </div>
            <div class="macro-grid" id="macros-list"></div>
            <form class="macro-form" id="macro-add-form">
              <input type="text" id="macro-label" placeholder="Macro label (e.g. Open Notepad)" required />
              <select id="macro-action">
                <option value="open_app">Open App (vscode/notepad/calc/terminal/explorer/taskmgr)</option>
                <option value="open_url">Open URL (https://...)</option>
                <option value="screenshot_to_phone">Screenshot to Phone</option>
                <option value="mute_master">Toggle PC Mute</option>
                <option value="set_volume">Set PC Volume (0-100)</option>
                <option value="lock_pc">Lock PC</option>
                <option value="turn_off_screen">Turn Off Display</option>
              </select>
              <input type="text" id="macro-arg" placeholder="Argument (e.g. notepad or 50)" />
              <button type="submit" class="primary-btn" id="btn-add-macro">Add Macro</button>
            </form>
          </div>
        </div>

        <!-- TAB 7: TRUSTED DEVICES, AUTOMATIONS & SECURITY -->
        <div class="view-body hidden" id="view-devices">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title" id="title-automations">Automations &amp; Security</h3>
            </div>
            <div class="macro-grid" style="margin-bottom:18px;">
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Local Wi-Fi AES-256-GCM</span>
                <input type="checkbox" id="chk-lan-e2e" checked />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Auto Photo Backup</span>
                <input type="checkbox" id="chk-auto-backup" />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Auto-Sync Folder (Downloads/Kairo/Sync)</span>
                <input type="checkbox" id="chk-auto-sync" />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Battery 100% Full Alert</span>
                <input type="checkbox" id="chk-bat-full" checked />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Proximity Auto-Lock (15s after disconnect)</span>
                <input type="checkbox" id="chk-prox-lock" />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Focus Mode (Mute Phone Popups)</span>
                <input type="checkbox" id="chk-focus-mode" />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Auto-Focus on Fullscreen Games / Slides</span>
                <input type="checkbox" id="chk-auto-focus" checked />
              </label>
            </div>
            <div class="sub-header">
              <h3 class="section-title" id="title-trusted-devices">Trusted Devices</h3>
              <button type="button" class="secondary-btn" id="btn-clear-cache">Clear Cache</button>
            </div>
            <div id="trusted-devices-list">
              <p class="empty-line">Paired devices will appear here.</p>
            </div>
          </div>
        </div>

        <!-- TAB 8: DEDICATED SETTINGS CENTER -->
        <div class="view-body hidden" id="view-settings">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title" id="title-set-general">General &amp; Appearance</h3>
            </div>
            <div class="macro-grid" style="margin-bottom:18px;">
              <div class="macro-card">
                <span style="font-size:12.5px;font-weight:500;">Theme</span>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="mini-pill" id="btn-set-light">Light</button>
                  <button type="button" class="mini-pill" id="btn-set-dark">Dark</button>
                </div>
              </div>
              <div class="macro-card">
                <span style="font-size:12.5px;font-weight:500;">Language</span>
                <button type="button" class="secondary-btn" id="btn-set-lang" style="height:30px;padding:0 10px;font-size:12px;">${esc(currentLangName)} &#9662;</button>
              </div>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Start with Windows</span>
                <input type="checkbox" id="chk-sys-autostart" />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Explorer Right-Click Send</span>
                <input type="checkbox" id="chk-sys-ctx" />
              </label>
            </div>
            <div id="settings-lang-grid" class="hidden" style="display:flex;gap:6px;flex-wrap:wrap;padding:12px;margin-top:-10px;margin-bottom:18px;border:1px solid var(--line);border-radius:8px;background:var(--sidebar);">
              ${SUPPORTED_LANGUAGES.map((l) => `<button type="button" class="mini-pill${l.code === lang ? " on" : ""}" data-set-lang="${esc(l.code)}">${esc(l.name)}</button>`).join("")}
            </div>

            <div class="sub-header">
              <h3 class="section-title" id="title-set-storage">Storage &amp; Download Folder</h3>
            </div>
            <form class="macro-form" id="settings-dir-form" style="margin-top:0;margin-bottom:18px;">
              <input type="text" id="settings-drop-dir" placeholder="Download folder path..." style="flex:1;min-width:220px;" />
              <button type="button" class="secondary-btn" id="btn-pick-folder">Browse</button>
              <button type="submit" class="primary-btn" id="btn-save-dir">Save</button>
              <button type="button" class="secondary-btn" id="btn-set-open-folder">Open Folder</button>
            </form>

            <div class="sub-header">
              <h3 class="section-title" id="title-set-notif">Notifications &amp; App Filter</h3>
            </div>
            <div class="macro-grid" style="margin-bottom:10px;">
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;">Auto-OTP 2FA Copy</span>
                <input type="checkbox" id="chk-sys-otp" checked />
              </label>
              <label class="macro-card" style="cursor:pointer;">
                <span style="font-size:12.5px;font-weight:500;" id="lbl-set-focus">Focus Mode (Mute Popups)</span>
                <input type="checkbox" id="chk-set-focus" />
              </label>
            </div>
            <form class="macro-form" id="muted-app-form" style="margin-top:0;margin-bottom:8px;">
              <input type="text" id="muted-app-input" placeholder="Block app notifications (e.g. YouTube, Instagram)..." style="flex:1;" />
              <button type="submit" class="secondary-btn">Mute App</button>
            </form>
            <div id="muted-apps-list" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:18px;"></div>

            <div class="sub-header">
              <h3 class="section-title" id="title-set-system">System &amp; Updates</h3>
            </div>
            <div class="macro-grid">
              <div class="macro-card">
                <div>
                  <div style="font-size:12.5px;font-weight:600;">Windows Firewall</div>
                  <div style="font-size:11px;color:var(--secondary);">Allow LAN ports 48100-48102</div>
                </div>
                <button type="button" class="secondary-btn" id="btn-set-firewall">Allow LAN</button>
              </div>
              <div class="macro-card">
                <div>
                  <div style="font-size:12.5px;font-weight:600;">USB Ultra-Fast Mode</div>
                  <div style="font-size:11px;color:var(--secondary);" id="set-usb-meta">Standby</div>
                </div>
                <button type="button" class="secondary-btn" id="btn-set-usb">Enable USB</button>
              </div>
              <div class="macro-card">
                <div>
                  <div style="font-size:12.5px;font-weight:600;">Kairo v${esc(version)}</div>
                  <div style="font-size:11px;color:var(--secondary);" id="set-update-meta">Open-Source · MIT License</div>
                </div>
                <button type="button" class="primary-btn" id="btn-set-update">Check Updates</button>
              </div>
            </div>
          </div>
        </div>

        <!-- DIAL NUMBER INLINE BAR -->
        <div class="inline-bar hidden" id="dial-bar">
          <input type="tel" id="dial-input" placeholder="+994..." />
          <button type="button" class="primary-btn" id="btn-send-dial">Dial</button>
          <button type="button" class="secondary-btn" id="btn-close-dial">Cancel</button>
        </div>

        <!-- OPEN URL INLINE BAR -->
        <div class="inline-bar hidden" id="open-url-bar">
          <input type="url" id="open-url-input" placeholder="https://example.com" />
          <button type="button" class="primary-btn" id="btn-send-url">Open on Phone</button>
          <button type="button" class="secondary-btn" id="btn-close-url">Cancel</button>
        </div>

        <!-- GUEST WEB DROP BAR -->
        <div class="guest-panel hidden" id="guest-bar">
          <div class="guest-qr" id="guest-qr-box"></div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:13px;font-weight:600;color:var(--text);">Guest Drop (App-free · iPhone / Mac / Android)</div>
            <div style="font-size:12px;color:var(--secondary);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" id="guest-url-text"></div>
            <div style="font-size:12.5px;font-weight:600;color:var(--accent);margin-top:4px;" id="guest-pin-text"></div>
          </div>
          <button type="button" class="secondary-btn" id="btn-close-guest">End Guest</button>
        </div>

        <!-- CLOUD E2E INLINE BAR -->
        <div class="inline-bar hidden" id="cloud-bar">
          <input type="text" id="cloud-relay-input" placeholder="wss://kairo-relay.yourname.workers.dev (blank = off)" />
          <button type="button" class="primary-btn" id="btn-save-cloud">Save</button>
          <button type="button" class="secondary-btn" id="btn-rotate-cloud">Rotate Key</button>
          <button type="button" class="secondary-btn" id="btn-close-cloud">Close</button>
        </div>
      </main>
    </div>

    <!-- BOTTOM STATUS BAR -->
    <footer class="status-bar">
      <div class="status-left" id="status-net">
        LAN: ${esc(lanIp)} &middot; Control Port: ${wsPort} &middot; Drop Port: ${httpPort} &middot; UDP Auto-Discovery: ${udpPort}
      </div>
      <div class="status-right">
        <button type="button" class="status-link" id="btn-usb-mode" title="Enable USB Ultra-Fast wired tunnel (adb reverse)">USB: Standby</button>
        <button type="button" class="status-link" id="btn-check-update" title="Check GitHub Releases for newer Kairo versions">v${esc(version)}</button>
        <button type="button" class="status-link" id="btn-guest-drop">Guest Drop</button>
        <button type="button" class="status-link" id="btn-cloud-status">Cloud E2E: Off</button>
        <button type="button" class="status-link" id="btn-theme-toggle">${theme === "dark" ? "Dark" : "Light"}</button>
        <div class="lang-wrap">
          <button type="button" class="status-link" id="btn-lang-picker" aria-haspopup="listbox">${esc(currentLangName)} &#9662;</button>
          <div class="lang-popover hidden" id="lang-popover" role="listbox">${langButtonsHtml}</div>
        </div>
        <span id="tray-status">System Tray: ${trayActive ? "Active" : "Standby"}</span>
      </div>
    </footer>
  </div>

  <!-- FULL-WINDOW DRAG-DROP OVERLAY -->
  <div class="drop-overlay hidden" id="drop-overlay">
    <div class="drop-overlay-card" id="drop-overlay-text">Drop files anywhere to send to phone</div>
  </div>

  <!-- INSTANT IN-APP FILE PREVIEW MODAL -->
  <div class="modal-backdrop hidden" id="preview-modal">
    <div class="preview-modal-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <div style="font-size:14px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" id="preview-modal-title">Preview</div>
        <div style="display:flex;gap:8px;flex-shrink:0;">
          <a class="secondary-btn hidden" id="preview-modal-download" href="#" download style="text-decoration:none;display:inline-flex;align-items:center;">Download</a>
          <button type="button" class="secondary-btn" id="btn-close-preview-modal">Close</button>
        </div>
      </div>
      <div class="preview-body" id="preview-modal-body">
        <p class="empty-line">Loading preview...</p>
      </div>
    </div>
  </div>

  <!-- SHOW-AS-QR MODAL -->
  <div class="modal-backdrop hidden" id="qr-modal">
    <div class="modal-card">
      <div style="font-size:14px;font-weight:600;color:var(--text);" id="qr-modal-title">Show as QR</div>
      <div class="modal-qr-box" id="qr-modal-box"></div>
      <div style="font-size:12px;color:var(--secondary);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" id="qr-modal-preview"></div>
      <button type="button" class="secondary-btn" id="btn-close-qr-modal">Close</button>
    </div>
  </div>

  <script>
    const sidebarDot = document.getElementById("sidebar-dot");
    const sidebarStatus = document.getElementById("sidebar-status");
    const sidebarDevice = document.getElementById("sidebar-device");
    const sidebarMetaText = document.getElementById("sidebar-meta-text");
    const btnDisconnect = document.getElementById("btn-disconnect");
    const pairBanner = document.getElementById("pair-banner");
    const qrContainer = document.getElementById("qr-container");
    const pinDisplay = document.getElementById("pin-display");
    const pinAEl = document.getElementById("pin-a");
    const pinBEl = document.getElementById("pin-b");
    const pcRingBanner = document.getElementById("pc-ring-banner");

    const clipForm = document.getElementById("clip-form");
    const clipInput = document.getElementById("clip-input");
    const btnAttach = document.getElementById("btn-attach-file");
    const btnSendClip = document.getElementById("btn-send-clip");
    const fileInput = document.getElementById("pc-file-input");
    const clipLatest = document.getElementById("clip-latest");
    const btnCopyLatest = document.getElementById("btn-copy-latest");
    const btnAutoClip = document.getElementById("btn-auto-clip");
    const historyPopover = document.getElementById("history-popover");

    const overviewPhotos = document.getElementById("overview-photos");
    const fullPhotos = document.getElementById("full-photos");
    const btnViewAllPhotos = document.getElementById("btn-view-all-photos");
    const overviewFiles = document.getElementById("overview-files");
    const overviewActivity = document.getElementById("overview-activity");
    const fullMessages = document.getElementById("full-messages");
    const phoneFilesList = document.getElementById("phone-files-list");

    const countPhotos = document.getElementById("count-photos");
    const countFiles = document.getElementById("count-files");
    const countMessages = document.getElementById("count-messages");

    const btnRingPhone = document.getElementById("btn-ring-phone");
    const btnLockPhone = document.getElementById("btn-lock-phone");
    const btnTakePhoto = document.getElementById("btn-take-photo");
    const btnOpenUrl = document.getElementById("btn-open-url");

    const openUrlBar = document.getElementById("open-url-bar");
    const openUrlInput = document.getElementById("open-url-input");
    const cloudBar = document.getElementById("cloud-bar");
    const cloudRelayInput = document.getElementById("cloud-relay-input");
    const btnCloudStatus = document.getElementById("btn-cloud-status");
    const deviceSelect = document.getElementById("device-select");
    const guestBar = document.getElementById("guest-bar");
    const guestQrBox = document.getElementById("guest-qr-box");
    const guestUrlText = document.getElementById("guest-url-text");
    const guestPinText = document.getElementById("guest-pin-text");
    const btnGuestDrop = document.getElementById("btn-guest-drop");
    const btnThemeToggle = document.getElementById("btn-theme-toggle");
    const btnLangPicker = document.getElementById("btn-lang-picker");
    const langPopover = document.getElementById("lang-popover");

    const btnSendClipImg = document.getElementById("btn-send-clip-img");
    const btnShowQr = document.getElementById("btn-show-qr");
    const uploadProgress = document.getElementById("upload-progress");
    const uploadProgressFill = document.getElementById("upload-progress-fill");
    const uploadProgressText = document.getElementById("upload-progress-text");
    const dropOverlay = document.getElementById("drop-overlay");
    const dropOverlayText = document.getElementById("drop-overlay-text");

    const btnTorch = document.getElementById("btn-torch");
    const btnRinger = document.getElementById("btn-ringer");
    const btnDialToggle = document.getElementById("btn-dial-toggle");
    const phoneTelemetryText = document.getElementById("phone-telemetry-text");
    const dialBar = document.getElementById("dial-bar");
    const dialInput = document.getElementById("dial-input");

    const filesSearch = document.getElementById("files-search");
    const btnStartMirror = document.getElementById("btn-start-mirror");
    const btnStopMirror = document.getElementById("btn-stop-mirror");
    const btnSaveMirror = document.getElementById("btn-save-mirror");
    const mirrorEmpty = document.getElementById("mirror-empty");
    const mirrorImg = document.getElementById("mirror-img");

    const sharedNotesInput = document.getElementById("shared-notes-input");
    const macrosListEl = document.getElementById("macros-list");
    const trustedDevicesList = document.getElementById("trusted-devices-list");

    const qrModal = document.getElementById("qr-modal");
    const qrModalBox = document.getElementById("qr-modal-box");
    const qrModalPreview = document.getElementById("qr-modal-preview");

    const remoteActiveBanner = document.getElementById("remote-active-banner");
    const remoteActiveText = document.getElementById("remote-active-text");
    const btnStopRemoteControl = document.getElementById("btn-stop-remote-control");
    const btnSmsRefresh = document.getElementById("btn-sms-refresh");
    const btnSmsSend = document.getElementById("btn-sms-send");
    const smsAddrInput = document.getElementById("sms-addr");
    const smsBodyInput = document.getElementById("sms-body");
    const smsStatusEl = document.getElementById("sms-status");
    const smsListEl = document.getElementById("sms-list");
    const phonePathBar = document.getElementById("phone-path-bar");
    const btnPhoneBack = document.getElementById("btn-phone-back");
    const btnPhoneHome = document.getElementById("btn-phone-home");
    const btnPhoneRecents = document.getElementById("btn-phone-recents");
    const btnPhoneType = document.getElementById("btn-phone-type");
    const btnCamStart = document.getElementById("btn-cam-start");
    const btnCamFlip = document.getElementById("btn-cam-flip");
    const btnCamStop = document.getElementById("btn-cam-stop");
    const webcamEmpty = document.getElementById("webcam-empty");
    const webcamImg = document.getElementById("webcam-img");
    const p2pImg = document.getElementById("p2p-img");
    const p2pEmpty = document.getElementById("p2p-empty");
    const p2pStatusText = document.getElementById("p2p-status-text");
    const p2pDiscoveredBar = document.getElementById("p2p-discovered-bar");
    const p2pTypeForm = document.getElementById("p2p-type-form");
    const btnP2pDisconnect = document.getElementById("btn-p2p-disconnect");
    const btnP2pFile = document.getElementById("btn-p2p-file");
    const p2pFileInput = document.getElementById("p2p-file-input");
    const chkLanE2e = document.getElementById("chk-lan-e2e");
    const chkAutoBackup = document.getElementById("chk-auto-backup");
    const chkAutoSync = document.getElementById("chk-auto-sync");
    const chkBatFull = document.getElementById("chk-bat-full");
    const chkProxLock = document.getElementById("chk-prox-lock");
    const chkFocusMode = document.getElementById("chk-focus-mode");
    const chkAutoFocus = document.getElementById("chk-auto-focus");
    const proxLockBanner = document.getElementById("prox-lock-banner");
    const proxLockText = document.getElementById("prox-lock-text");
    const btnCancelProxLock = document.getElementById("btn-cancel-prox-lock");
    const btnVaultMode = document.getElementById("btn-vault-mode");
    const btnSendAll = document.getElementById("btn-send-all");
    const btnUsbMode = document.getElementById("btn-usb-mode");
    const btnCheckUpdate = document.getElementById("btn-check-update");
    const snippetsListEl = document.getElementById("snippets-list");
    const p2pShortcutsBar = document.getElementById("p2p-shortcuts");
    const btnSetLang = document.getElementById("btn-set-lang");
    const settingsLangGrid = document.getElementById("settings-lang-grid");
    const chkSysAutostart = document.getElementById("chk-sys-autostart");
    const chkSysCtx = document.getElementById("chk-sys-ctx");
    const chkSysOtp = document.getElementById("chk-sys-otp");
    const chkSetFocus = document.getElementById("chk-set-focus");
    const settingsDropDirInput = document.getElementById("settings-drop-dir");
    const mutedAppsListEl = document.getElementById("muted-apps-list");
    const setUsbMeta = document.getElementById("set-usb-meta");
    const setUpdateMeta = document.getElementById("set-update-meta");
    const btnPhoneUpload = document.getElementById("btn-phone-upload");
    const phoneUploadInput = document.getElementById("phone-upload-input");
    const btnPhoneMkdir = document.getElementById("btn-phone-mkdir");
    const btnSyncNow = document.getElementById("btn-sync-now");
    const btnOpenSync = document.getElementById("btn-open-sync");
    const syncFolderMeta = document.getElementById("sync-folder-meta");
    const previewModal = document.getElementById("preview-modal");
    const previewModalTitle = document.getElementById("preview-modal-title");
    const previewModalBody = document.getElementById("preview-modal-body");
    const previewModalDownload = document.getElementById("preview-modal-download");
    const btnMicStart = document.getElementById("btn-mic-start");
    const btnMicStop = document.getElementById("btn-mic-stop");
    const micStatusLabel = document.getElementById("mic-status-label");
    const micVuFill = document.getElementById("mic-vu-fill");
    const micSinkSelect = document.getElementById("mic-sink-select");
    const webcamFpsEl = document.getElementById("webcam-fps");
    const p2pToolbar = document.getElementById("p2p-toolbar");
    const p2pMonitorBar = document.getElementById("p2p-monitor-bar");
    const p2pFpsSelect = document.getElementById("p2p-fps-select");
    const btnP2pAnnotate = document.getElementById("btn-p2p-annotate");
    const btnP2pClearAnn = document.getElementById("btn-p2p-clear-ann");
    const p2pCanvas = document.getElementById("p2p-canvas");

    const I18N = ${JSON.stringify(TRANSLATIONS)};
    const LANG_LIST = ${JSON.stringify(SUPPORTED_LANGUAGES)};
    const RTL_LANGS = new Set(${JSON.stringify(rtlCodes)});
    let currentLang = "${esc(lang)}";
    let currentTheme = "${esc(theme === "dark" ? "dark" : "light")}";
    let lastGuestId = "";
    let activeTab = "overview";
    let renderedPin = pinDisplay.getAttribute("data-pin") || "";
    let lastState = null;
    let fileFilter = "all";
    let lastMirrorSeq = 0;
    let lastP2pSeq = 0;
    let lastWebcamActive = false;
    let webcamPullTimer = null;
    let webcamFrameCount = 0;
    let webcamFpsStart = Date.now();
    let lastSmsStatusTs = 0;
    let lastPhonePreviewSeq = 0;
    let waitingPhonePreview = false;
    let p2pAnnotateMode = false;
    let p2pAnnotateColor = "#EF4444";
    let p2pStrokePoints = [];
    let p2pAllStrokes = [];
    let vaultModeOn = false;
    let sendAllOn = false;
    let micAudioEs = null;
    let micAudioCtx = null;
    let micNextTime = 0;
    let currentRinger = "normal";
    let webcamFacing = "back";

    function isPreviewable(name) {
      return /\.(png|jpe?g|webp|gif|bmp|svg|pdf|txt|md|json|js|mjs|ts|py|rs|kt|dart|html|css|csv|log|xml|ya?ml)$/i.test(String(name || ""));
    }

    async function renderPreviewInModal(url, name, mimeHint) {
      previewModalTitle.textContent = name || "Preview";
      previewModalDownload.href = url;
      previewModalDownload.setAttribute("download", name || "file");
      previewModalDownload.classList.remove("hidden");
      previewModal.classList.remove("hidden");
      const lower = String(name || "").toLowerCase();
      const mime = String(mimeHint || "");
      if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(lower)) {
        previewModalBody.innerHTML = '<img src="' + esc(url) + '" alt="' + esc(name) + '" />';
      } else if (mime === "application/pdf" || lower.endsWith(".pdf")) {
        previewModalBody.innerHTML = '<iframe src="' + esc(url) + '"></iframe>';
      } else {
        previewModalBody.innerHTML = '<p class="empty-line">Loading text...</p>';
        try {
          const r = await fetch(url);
          const txt = await r.text();
          previewModalBody.innerHTML = "<pre>" + esc(txt.slice(0, 120000)) + "</pre>";
        } catch {
          previewModalBody.innerHTML = '<p class="empty-line">Unable to preview this file.</p>';
        }
      }
    }

    function scheduleWebcamPull(delayMs) {
      if (webcamPullTimer) {
        clearTimeout(webcamPullTimer);
        webcamPullTimer = null;
      }
      if (!lastWebcamActive) return;
      webcamPullTimer = setTimeout(() => {
        if (!lastWebcamActive) return;
        webcamImg.src = "/api/phone-cam.jpg?t=" + Date.now();
      }, delayMs);
    }
    webcamImg.addEventListener("load", () => {
      if (!lastWebcamActive) return;
      webcamFrameCount += 1;
      const dt = (Date.now() - webcamFpsStart) / 1000;
      if (dt >= 1.0) {
        if (webcamFpsEl) webcamFpsEl.textContent = Math.round(webcamFrameCount / dt) + " FPS";
        webcamFrameCount = 0;
        webcamFpsStart = Date.now();
      }
      scheduleWebcamPull(25);
    });
    webcamImg.addEventListener("error", () => {
      if (lastWebcamActive) scheduleWebcamPull(220);
    });

    function startMicAudioPlayback() {
      if (micAudioEs) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        micAudioCtx = new AudioCtx({ sampleRate: 16000 });
        if (micSinkSelect && micSinkSelect.value && typeof micAudioCtx.setSinkId === "function") {
          micAudioCtx.setSinkId(micSinkSelect.value).catch(() => {});
        }
        micNextTime = micAudioCtx.currentTime;
        micAudioEs = new EventSource("/api/mic-audio-stream");
        micAudioEs.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (micVuFill) micVuFill.style.width = Math.min(100, Math.round((msg.rms || 0) * 180)) + "%";
            if (!msg.pcm_b64 || !micAudioCtx) return;
            const bin = atob(msg.pcm_b64);
            const len = bin.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
            const view = new DataView(bytes.buffer);
            const samples = Math.floor(len / 2);
            const audioBuf = micAudioCtx.createBuffer(1, samples, 16000);
            const ch = audioBuf.getChannelData(0);
            for (let i = 0; i < samples; i++) ch[i] = view.getInt16(i * 2, true) / 32768;
            const src = micAudioCtx.createBufferSource();
            src.buffer = audioBuf;
            src.connect(micAudioCtx.destination);
            const now = micAudioCtx.currentTime;
            if (micNextTime < now || micNextTime > now + 0.35) micNextTime = now + 0.02;
            src.start(micNextTime);
            micNextTime += audioBuf.duration;
          } catch {}
        };
      } catch {}
    }

    function stopMicAudioPlayback() {
      if (micAudioEs) {
        try { micAudioEs.close(); } catch {}
        micAudioEs = null;
      }
      if (micAudioCtx) {
        try { micAudioCtx.close(); } catch {}
        micAudioCtx = null;
      }
      if (micVuFill) micVuFill.style.width = "0%";
    }

    if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === "function") {
      navigator.mediaDevices.enumerateDevices().then((devs) => {
        const outs = devs.filter((d) => d.kind === "audiooutput");
        if (outs.length > 0 && micSinkSelect) {
          micSinkSelect.innerHTML = '<option value="">Default PC Output</option>' +
            outs.map((d) => '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Audio Output") + "</option>").join("");
        }
      }).catch(() => {});
    }

    function tr(key) {
      return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
    }

    function applyTranslations() {
      document.documentElement.lang = currentLang;
      document.documentElement.dir = RTL_LANGS.has(currentLang) ? "rtl" : "ltr";
      const setTabTxt = (tab, key) => {
        const el = document.querySelector('[data-tab="' + tab + '"] .nav-label-wrap span');
        if (el) el.textContent = tr(key);
      };
      setTabTxt("overview", "overview");
      setTabTxt("photos", "photos");
      const fileSpans = document.querySelectorAll('[data-tab="files"] .nav-label-wrap span');
      if (fileSpans[0]) fileSpans[0].textContent = tr("files");
      if (fileSpans[1]) fileSpans[1].textContent = tr("browse_phone");
      setTabTxt("messages", "messages");
      setTabTxt("mirror", "screen_mirror");
      setTabTxt("remote-pc", "remote_pc");
      setTabTxt("webcam", "webcam");
      setTabTxt("notes", "notes_macros");
      setTabTxt("devices", "devices");
      setTabTxt("settings", "settings");
      const setIdTxt = (id, key) => { const e = document.getElementById(id); if (e) e.textContent = tr(key); };
      setIdTxt("title-remote-pc", "remote_pc");
      setIdTxt("title-webcam", "webcam");
      setIdTxt("title-automations", "automations");
      setIdTxt("title-sms", "sms_title");
      setIdTxt("btn-stop-remote-control", "stop_remote");
      setIdTxt("title-set-general", "general_appearance");
      setIdTxt("title-set-storage", "storage_folder");
      setIdTxt("title-set-notif", "notif_filter");
      setIdTxt("title-set-system", "system_health");
      setIdTxt("btn-pick-folder", "browse_folder");
      setIdTxt("btn-set-firewall", "allow_firewall");
      setIdTxt("btn-set-update", "check_updates");
      setIdTxt("lbl-set-focus", "focus_mode");
      const activeLangMeta = LANG_LIST.find((l) => l.code === currentLang) || LANG_LIST[0];
      if (btnSetLang) btnSetLang.textContent = activeLangMeta.name + " \u25BE";
      if (settingsLangGrid) {
        settingsLangGrid.querySelectorAll("[data-set-lang]").forEach((b) => {
          b.classList.toggle("on", b.getAttribute("data-set-lang") === currentLang);
        });
      }
      btnRingPhone.querySelector("span").textContent = tr("ring_phone");
      btnLockPhone.querySelector("span").textContent = tr("lock_phone");
      btnTakePhoto.querySelector("span").textContent = tr("take_photo");
      btnOpenUrl.querySelector("span").textContent = tr("open_url");
      btnDisconnect.textContent = tr("disconnect");
      document.querySelector(".send-header .section-title").textContent = tr("send_to_phone");
      clipInput.placeholder = tr("placeholder_send");
      btnAttach.textContent = tr("attach_file");
      btnSendClip.textContent = tr("send");
      btnSendClipImg.textContent = tr("send_clip_img");
      btnShowQr.textContent = tr("show_qr");
      btnCopyLatest.textContent = tr("copy");
      btnTorch.textContent = tr("flashlight");
      btnDialToggle.textContent = tr("dial_phone");
      filesSearch.placeholder = tr("search_files");
      dropOverlayText.textContent = tr("drop_anywhere");
      document.getElementById("btn-toggle-history").textContent = tr("history");
      document.getElementById("btn-open-folder").textContent = tr("open_folder");
      document.getElementById("pair-title-el").textContent = tr("pair_title") + " ${esc(hostName)}";
      document.getElementById("pair-desc-el").textContent = tr("pair_desc");
      document.getElementById("pair-pin-label-el").textContent = tr("pairing_pin");
      document.getElementById("last-synced-label").textContent = tr("last_synced");
      document.getElementById("title-recent-photos").textContent = tr("recent_photos");
      document.getElementById("title-received-files").textContent = tr("received_files");
      document.getElementById("title-activity").textContent = tr("activity_title");
      document.getElementById("title-mirror").textContent = tr("screen_mirror");
      btnStartMirror.textContent = tr("start_mirror");
      btnStopMirror.textContent = tr("stop_mirror");
      btnSaveMirror.textContent = tr("save_snapshot");
      document.getElementById("title-shared-notes").textContent = tr("shared_notes");
      document.getElementById("title-custom-macros").textContent = tr("custom_macros");
      document.getElementById("btn-add-macro").textContent = tr("add_macro");
      document.getElementById("btn-save-notes").textContent = tr("save");
      document.getElementById("btn-note-qr").textContent = tr("show_qr");
      document.getElementById("title-trusted-devices").textContent = tr("trusted_devices");
      document.getElementById("btn-clear-cache").textContent = tr("clear_cache");
      document.getElementById("qr-modal-title").textContent = tr("show_qr");
      document.querySelectorAll("[data-file-filter]").forEach((b) => {
        const f = b.getAttribute("data-file-filter");
        b.textContent = tr("filter_" + f);
      });
      btnAutoClip.textContent = (lastState && lastState.autoClipboard) ? tr("auto_clip_on") : tr("auto_clip_off");
      if (!lastState || !lastState.pairedCount) sidebarMetaText.textContent = tr("scan_hint");
      if (!lastState || !lastState.lastClipboard) clipLatest.textContent = tr("no_synced");
      if (!lastState || !(lastState.phonePhotos && lastState.phonePhotos.length)) overviewPhotos.innerHTML = '<p class="empty-line">' + esc(tr("no_photos")) + '</p>';
      if (!lastState || !(lastState.receivedFiles && lastState.receivedFiles.length)) overviewFiles.innerHTML = '<p class="empty-line">' + esc(tr("no_files")) + '</p>';
      if (!lastState || !(lastState.recentNotifications && lastState.recentNotifications.length)) overviewActivity.innerHTML = '<p class="empty-line">' + esc(tr("no_activity")) + '</p>';
      btnGuestDrop.textContent = tr("guest_drop");
      btnThemeToggle.textContent = currentTheme === "dark" ? tr("theme_dark") : tr("theme_light");
      const meta = LANG_LIST.find((l) => l.code === currentLang) || LANG_LIST[0];
      btnLangPicker.textContent = meta.name + " \u25BE";
      langPopover.querySelectorAll(".lang-item").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-lang") === currentLang);
      });
    }

    function applyTheme(t) {
      currentTheme = t === "dark" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", currentTheme);
      btnThemeToggle.textContent = currentTheme === "dark" ? tr("theme_dark") : tr("theme_light");
    }
    applyTranslations();

    function esc(s) {
      return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function fmtSize(bytes) {
      if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
      return Math.max(1, Math.round(bytes / 1024)) + " KB";
    }

    function fmtTime(ts) {
      if (!ts) return "";
      const d = new Date(ts);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }

    function switchTab(tab) {
      activeTab = tab;
      document.querySelectorAll(".nav-btn").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-tab") === tab);
      });
      ["overview", "photos", "files", "messages", "mirror", "remote-pc", "webcam", "notes", "devices", "settings"].forEach((t) => {
        const el = document.getElementById("view-" + t);
        if (el) el.classList.toggle("hidden", t !== tab);
      });
      if (tab === "settings") {
        fetch("/api/system-settings").catch(() => {});
      }
      if (tab === "messages" && lastState && (lastState.pairedCount || 0) > 0) {
        fetch("/api/sms-refresh", { method: "POST" });
      }
      if (tab === "files" && lastState && (lastState.pairedCount || 0) > 0 && (!lastState.phoneFiles || lastState.phoneFiles.length === 0)) {
        fetch("/api/browse-phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dir: lastState.phoneFilesDir || "Download" }),
        });
      }
    }

    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.addEventListener("click", () => switchTab(b.getAttribute("data-tab")));
    });
    btnViewAllPhotos.addEventListener("click", () => switchTab("photos"));

    function iconForActivity(kind) {
      if (kind === "notification") {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>';
      }
      if (kind === "remote") {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/></svg>';
      }
      if (kind === "call") {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
      }
      if (kind === "clipboard") {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>';
      }
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l2 2"/></svg>';
    }

    async function refreshQrIfPinChanged(newPin) {
      if (!newPin || newPin === renderedPin) return;
      renderedPin = newPin;
      pinDisplay.setAttribute("data-pin", newPin);
      pinAEl.textContent = newPin.slice(0, 3);
      pinBEl.textContent = newPin.slice(3);
      try {
        const resp = await fetch("/qr.svg?t=" + Date.now());
        if (resp.ok) qrContainer.innerHTML = await resp.text();
      } catch {}
    }

    function renderActivityList(container, items) {
      if (!items || items.length === 0) {
        container.innerHTML = '<p class="empty-line">No recent activity yet.</p>';
        return;
      }
      container.innerHTML = items
        .map((n) => {
          const text = n.title + (n.body ? ": " + n.body : "");
          const replyHtml =
            n.can_reply && n.key
              ? '<form class="reply-form" data-reply-key="' + esc(n.key) + '">' +
                '<input type="text" class="reply-input" placeholder="Reply..." />' +
                '<button type="submit" class="text-link">Send</button>' +
                "</form>"
              : "";
          const muteBtn =
            n.kind === "notification"
              ? '<button type="button" class="text-link" style="font-size:11px;color:var(--secondary);" data-mute-app="' + esc(n.app_name) + '">Mute</button>'
              : "";
          return (
            '<div class="act-row">' +
            '<div class="act-top">' +
            '<span class="act-app">' + iconForActivity(n.kind) + "<span>" + esc(n.app_name) + "</span></span>" +
            '<span style="display:inline-flex;align-items:center;gap:8px;">' + muteBtn + '<span class="act-time">' + esc(fmtTime(n.ts)) + "</span></span>" +
            "</div>" +
            '<div class="act-body" title="' + esc(text) + '">' + esc(text) + "</div>" +
            replyHtml +
            "</div>"
          );
        })
        .join("");

      container.querySelectorAll("[data-mute-app]").forEach((btn) => {
        btn.addEventListener("click", () => {
          fetch("/api/muted-apps", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "add", appName: btn.getAttribute("data-mute-app") }),
          });
        });
      });

      container.querySelectorAll(".reply-form").forEach((form) => {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const key = form.getAttribute("data-reply-key");
          const inp = form.querySelector("input");
          const text = inp.value.trim();
          if (!text) return;
          await fetch("/api/notif-reply", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key, text }),
          });
          inp.value = "";
        });
      });
    }

    function renderPhotos(container, photos, limit) {
      const slice = limit ? photos.slice(0, limit) : photos;
      if (!slice.length) {
        container.innerHTML = '<p class="empty-line">No phone photos loaded yet.</p>';
        return;
      }
      const cls = limit ? "photo-grid-3" : "photo-grid-full";
      container.innerHTML =
        '<div class="' +
        cls +
        '">' +
        slice
          .map(
            (p) =>
              '<button type="button" class="photo-tile" data-photo-id="' +
              esc(p.id) +
              '" data-photo-name="' +
              esc(p.name) +
              '" title="Download ' +
              esc(p.name) +
              '">' +
              '<img class="photo-thumb" src="data:image/jpeg;base64,' +
              esc(p.thumb_b64) +
              '" alt="' +
              esc(p.name) +
              '" />' +
              '<span class="photo-caption">' +
              esc(p.name) +
              (p.date_ts ? " &middot; " + esc(fmtTime(p.date_ts)) : "") +
              "</span></button>"
          )
          .join("") +
        "</div>";

      container.querySelectorAll(".photo-tile").forEach((btn) => {
        btn.addEventListener("click", () => {
          fetch("/api/fetch-photo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: btn.getAttribute("data-photo-id"),
              name: btn.getAttribute("data-photo-name"),
            }),
          });
        });
      });
    }

    function renderState(st) {
      lastState = st;
      const isOnline = (st.pairedCount || 0) > 0;
      const phoneName = st.connectedDeviceName || "Phone";

      if (st.pin) refreshQrIfPinChanged(st.pin);
      pcRingBanner.classList.toggle("hidden", !st.isRingingPc);
      pairBanner.classList.toggle("hidden", isOnline);

      if (st.theme && st.theme !== currentTheme) applyTheme(st.theme);
      if (st.lang && st.lang !== currentLang) {
        currentLang = st.lang;
        applyTranslations();
      }

      // Multi-device selector & Broadcast toggle when 2+ devices are connected
      const devs = st.devices || [];
      if (devs.length > 1) {
        deviceSelect.classList.remove("hidden");
        if (btnSendAll) btnSendAll.classList.remove("hidden");
        deviceSelect.innerHTML = devs
          .map((d) => '<option value="' + esc(d.device_id) + '"' + (d.device_id === st.activeDeviceId ? " selected" : "") + ">" + esc(d.device_name) + " (" + esc(d.transport) + ")</option>")
          .join("");
      } else {
        deviceSelect.classList.add("hidden");
        if (btnSendAll) btnSendAll.classList.add("hidden");
      }

      // Proximity Auto-Lock countdown banner
      if (proxLockBanner) {
        if (st.proximityLockAt && st.proximityLockAt > Date.now()) {
          proxLockBanner.classList.remove("hidden");
          const sec = Math.max(1, Math.ceil((st.proximityLockAt - Date.now()) / 1000));
          proxLockText.textContent = "Phone left — locking PC in " + sec + "s";
        } else {
          proxLockBanner.classList.add("hidden");
        }
      }

      // USB Ultra-Fast Mode pill
      if (btnUsbMode && st.usbBridge) {
        btnUsbMode.textContent = st.usbBridge.active
          ? "USB: Active (" + st.usbBridge.deviceCount + ")"
          : "USB: Standby";
      }

      // Auto-Update badge
      if (btnCheckUpdate && st.updateInfo && st.updateInfo.hasUpdate) {
        btnCheckUpdate.textContent = "Update v" + st.updateInfo.latest;
        btnCheckUpdate.style.color = "var(--accent)";
      }

      // Guest Web Drop panel
      if (st.guest) {
        guestBar.classList.remove("hidden");
        guestUrlText.textContent = st.guest.url;
        guestPinText.textContent = "Guest PIN: " + st.guest.pin;
        if (st.guest.id !== lastGuestId) {
          lastGuestId = st.guest.id;
          fetch("/guest-qr.svg?t=" + Date.now()).then((r) => (r.ok ? r.text() : "")).then((svg) => {
            if (svg) guestQrBox.innerHTML = svg;
          });
        }
      } else {
        lastGuestId = "";
        guestBar.classList.add("hidden");
      }

      // Sidebar device section
      sidebarDot.classList.toggle("online", isOnline);
      sidebarStatus.textContent = isOnline ? tr("connected") : tr("waiting");
      sidebarDevice.textContent = isOnline ? phoneName : tr("not_paired");
      btnDisconnect.classList.toggle("hidden", !isOnline);

      if (isOnline) {
        const mode = st.connectionMode === "CLOUD" ? "Cloud E2E" : "Wi-Fi Direct";
        if (st.lastHeartbeat) {
          const ch = st.lastHeartbeat.is_charging ? " · Charging" : "";
          sidebarMetaText.textContent = st.lastHeartbeat.battery_percent + "%" + ch + " · " + mode;
        } else {
          sidebarMetaText.textContent = mode;
        }
      } else {
        sidebarMetaText.textContent = "Scan QR or enter PIN to connect";
      }

      // Enable/disable phone actions strictly based on real connection
      [
        btnRingPhone, btnLockPhone, btnTakePhoto, btnOpenUrl,
        btnAttach, btnSendClip, btnSendClipImg, btnTorch, btnRinger,
        btnDialToggle, btnStartMirror, btnStopMirror,
        btnSmsRefresh, btnSmsSend, btnPhoneBack, btnPhoneHome, btnPhoneRecents, btnPhoneType,
        btnCamStart, btnCamFlip, btnCamStop, btnMicStart, btnMicStop,
        btnPhoneUpload, btnPhoneMkdir, btnSyncNow
      ].forEach((b) => {
        if (b) b.disabled = !isOnline;
      });

      // Remote desktop safety kill-switch banner
      if (st.remoteControlBy) {
        remoteActiveBanner.classList.remove("hidden");
        remoteActiveText.textContent = "Remote desktop control active: " + st.remoteControlBy;
      } else {
        remoteActiveBanner.classList.add("hidden");
      }

      // Settings tab live bindings
      if (st.systemSettings) {
        if (chkSysAutostart) chkSysAutostart.checked = Boolean(st.systemSettings.autostart);
        if (chkSysCtx) chkSysCtx.checked = Boolean(st.systemSettings.contextMenu);
      }
      if (chkSysOtp) chkSysOtp.checked = st.autoOtp !== false;
      if (chkSetFocus && st.automations) chkSetFocus.checked = Boolean(st.automations.focusMode);
      if (settingsDropDirInput && st.dropDir && document.activeElement !== settingsDropDirInput) {
        settingsDropDirInput.value = st.dropDir;
      }
      if (setUsbMeta && st.usbBridge) {
        setUsbMeta.textContent = st.usbBridge.active ? "Active (" + st.usbBridge.deviceCount + " USB device)" : "Standby (connect USB cable)";
      }
      if (setUpdateMeta && st.updateInfo) {
        if (st.updateInfo.hasUpdate) {
          setUpdateMeta.textContent = "New version v" + st.updateInfo.latest + " available on GitHub!";
          setUpdateMeta.style.color = "var(--accent)";
        } else if (st.updateInfo.status === "offline") {
          setUpdateMeta.textContent = "Offline or GitHub unreachable (Current: v" + st.updateInfo.current + ")";
          setUpdateMeta.style.color = "var(--secondary)";
        } else {
          setUpdateMeta.textContent = "You are up to date (v" + st.updateInfo.current + ")";
          setUpdateMeta.style.color = "var(--connected)";
        }
      }
      if (mutedAppsListEl) {
        const muted = st.mutedNotificationApps || [];
        if (muted.length === 0) {
          mutedAppsListEl.innerHTML = '<span style="font-size:12px;color:var(--secondary);">No blocked apps. Click Mute on any notification or add one above.</span>';
        } else {
          mutedAppsListEl.innerHTML = muted
            .map((a) => '<button type="button" class="mini-pill" data-unmute-app="' + esc(a) + '">' + esc(a) + " &times;</button>")
            .join("");
          mutedAppsListEl.querySelectorAll("[data-unmute-app]").forEach((b) => {
            b.addEventListener("click", () => {
              fetch("/api/muted-apps", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mode: "remove", appName: b.getAttribute("data-unmute-app") }),
              });
            });
          });
        }
      }

      // Automations checkboxes
      if (st.automations) {
        chkLanE2e.checked = Boolean(st.automations.lanEncryption);
        chkAutoBackup.checked = Boolean(st.automations.autoPhotoBackup);
        if (chkAutoSync) chkAutoSync.checked = Boolean(st.automations.autoSyncFolder);
        chkBatFull.checked = Boolean(st.automations.batteryFullAlert);
        if (chkProxLock) chkProxLock.checked = Boolean(st.automations.proximityAutoLock);
        if (chkFocusMode) chkFocusMode.checked = Boolean(st.automations.focusMode);
        if (chkAutoFocus) chkAutoFocus.checked = Boolean(st.automations.autoFocusFullscreen);
      }

      // Sync folder card meta
      if (st.syncFolder && syncFolderMeta) {
        const s = st.syncFolder;
        syncFolderMeta.textContent = "Downloads/Kairo/Sync · " + (s.enabled ? "Active" : "Off") + " · " + (s.fileCount || 0) + " file(s)" + (s.lastSyncTs ? " · " + fmtTime(s.lastSyncTs) : "");
      }

      // Phone Mic Live Playback + Status
      if (st.micActive) {
        if (micStatusLabel) micStatusLabel.textContent = "Phone Mic Live (16 kHz PCM)";
        startMicAudioPlayback();
      } else {
        if (micStatusLabel) micStatusLabel.textContent = st.pcAudioActive ? "Streaming PC Audio to Phone" : "Mic idle";
        stopMicAudioPlayback();
      }

      // Instant Phone File Preview modal update
      if (waitingPhonePreview && st.phonePreviewSeq && st.phonePreviewSeq !== lastPhonePreviewSeq && st.phonePreviewMeta) {
        lastPhonePreviewSeq = st.phonePreviewSeq;
        waitingPhonePreview = false;
        renderPreviewInModal("/api/phone-preview-blob?s=" + st.phonePreviewSeq, st.phonePreviewMeta.name, st.phonePreviewMeta.mime);
      }

      // SMS status feedback
      if (st.lastSmsStatus && st.lastSmsStatus.ts && st.lastSmsStatus.ts !== lastSmsStatusTs) {
        lastSmsStatusTs = st.lastSmsStatus.ts;
        smsStatusEl.classList.remove("hidden", "ok", "err");
        if (st.lastSmsStatus.ok) {
          smsStatusEl.classList.add("ok");
          smsStatusEl.textContent = "SMS sent to " + (st.lastSmsStatus.address || "");
        } else {
          smsStatusEl.classList.add("err");
          smsStatusEl.textContent = "SMS failed" + (st.lastSmsStatus.error ? ": " + st.lastSmsStatus.error : " (check SIM & SMS permission)");
        }
      }

      // SMS list (clickable rows fill phone number)
      const sms = st.smsThreads || [];
      if (sms.length > 0) {
        smsListEl.innerHTML = sms
          .map(
            (s) =>
              '<div class="act-row" style="cursor:pointer;" data-sms-pick="' + esc(s.address) + '">' +
              '<div class="act-top"><span class="act-app"><span>' +
              esc(s.name || s.address) +
              (s.name && s.name !== s.address ? ' <span style="color:var(--secondary);font-weight:400;">(' + esc(s.address) + ')</span>' : "") +
              '</span></span><span style="display:inline-flex;align-items:center;gap:10px;"><button type="button" class="text-link" data-sms-fill="' + esc(s.address) + '">Reply</button><span class="act-time">' +
              esc(fmtTime(s.date_ts)) +
              '</span></span></div><div class="act-body">' +
              esc(s.body) +
              "</div></div>"
          )
          .join("");
        smsListEl.querySelectorAll("[data-sms-pick]").forEach((row) => {
          row.addEventListener("click", () => {
            const addr = row.getAttribute("data-sms-pick") || "";
            if (addr) {
              smsAddrInput.value = addr;
              smsBodyInput.focus();
            }
          });
        });
      }

      // Wireless Phone Webcam (zero-lag onload-chained fresh JPEG loop in WebView2; /api/phone-cam.mjpeg remains live for OBS)
      if (st.webcamActive && !lastWebcamActive) {
        lastWebcamActive = true;
        webcamEmpty.classList.add("hidden");
        webcamImg.classList.remove("hidden");
        webcamImg.src = "/api/phone-cam.jpg?t=" + Date.now();
      } else if (!st.webcamActive && lastWebcamActive) {
        lastWebcamActive = false;
        if (webcamPullTimer) {
          clearTimeout(webcamPullTimer);
          webcamPullTimer = null;
        }
        webcamImg.classList.add("hidden");
        webcamImg.removeAttribute("src");
        webcamEmpty.classList.remove("hidden");
      }

      // AnyDesk PC -> PC Remote Desktop viewer (with Multi-Monitor + FPS + Live Annotation)
      if (st.p2p) {
        const p2pOn = Boolean(st.p2p.connected);
        btnP2pDisconnect.classList.toggle("hidden", !p2pOn);
        btnP2pFile.classList.toggle("hidden", !p2pOn);
        p2pTypeForm.classList.toggle("hidden", !p2pOn);
        if (p2pToolbar) p2pToolbar.classList.toggle("hidden", !p2pOn);
        if (p2pShortcutsBar) p2pShortcutsBar.classList.toggle("hidden", !p2pOn);
        if (p2pCanvas) p2pCanvas.classList.toggle("hidden", !p2pOn);
        p2pStatusText.textContent = p2pOn
          ? "Connected to " + st.p2p.hostName + " (" + st.p2p.host + ") · AES-256-GCM"
          : "Not connected · AES-256-GCM encrypted";
        if (p2pOn && Array.isArray(st.p2p.monitors) && p2pMonitorBar) {
          p2pMonitorBar.innerHTML = st.p2p.monitors
            .map((m) => '<button type="button" class="mini-pill' + (m.index === st.p2p.activeMonitor ? " on" : "") + '" data-p2p-mon="' + m.index + '">' + esc(m.name || ("Monitor " + (m.index + 1))) + "</button>")
            .join("");
          p2pMonitorBar.querySelectorAll("[data-p2p-mon]").forEach((b) => {
            b.addEventListener("click", () => {
              sendP2p("pc_remote_config", { monitor_index: Number(b.getAttribute("data-p2p-mon")) });
            });
          });
        }
        if (p2pOn && st.p2p.frameSeq && st.p2p.frameSeq !== lastP2pSeq) {
          lastP2pSeq = st.p2p.frameSeq;
          p2pEmpty.classList.add("hidden");
          p2pImg.classList.remove("hidden");
          p2pImg.src = "/api/p2p-frame.jpg?s=" + st.p2p.frameSeq;
        } else if (!p2pOn) {
          p2pImg.classList.add("hidden");
          p2pEmpty.classList.remove("hidden");
          p2pAllStrokes = [];
        }
        const disc = st.p2p.discovered || [];
        if (disc.length > 0) {
          p2pDiscoveredBar.innerHTML = disc
            .map(
              (h) =>
                '<button type="button" class="mini-pill" data-p2p-pick="' +
                esc(h.lan_ip) +
                '">' +
                esc(h.host_name) +
                " (" +
                esc(h.lan_ip) +
                ")</button>"
            )
            .join("");
          p2pDiscoveredBar.querySelectorAll("[data-p2p-pick]").forEach((b) => {
            b.addEventListener("click", () => {
              document.getElementById("p2p-host").value = b.getAttribute("data-p2p-pick");
              document.getElementById("p2p-pin").focus();
            });
          });
        }
      }

      // Phone Quick Telemetry
      if (st.phoneTelemetry && isOnline) {
        const t = st.phoneTelemetry;
        currentRinger = t.ringer_mode || "normal";
        btnTorch.classList.toggle("on", Boolean(t.torch_on));
        btnRinger.textContent = "Ringer: " + currentRinger.charAt(0).toUpperCase() + currentRinger.slice(1);
        const parts = [];
        if (t.free_gb) parts.push(t.free_gb + " GB free");
        if (t.wifi_ssid) parts.push("Wi-Fi: " + t.wifi_ssid);
        phoneTelemetryText.textContent = parts.join(" · ");
      } else {
        btnTorch.classList.remove("on");
        phoneTelemetryText.textContent = "";
      }

      // Nav counts (only real counts, hidden when 0)
      const pCount = st.phonePhotosTotal || (st.phonePhotos ? st.phonePhotos.length : 0);
      countPhotos.textContent = String(pCount);
      countPhotos.classList.toggle("hidden", pCount === 0);

      const fCount = (st.phoneFilesTotal || 0) + (st.receivedFiles ? st.receivedFiles.length : 0);
      countFiles.textContent = String(fCount);
      countFiles.classList.toggle("hidden", fCount === 0);

      const mCount = st.unreadMessages || 0;
      countMessages.textContent = String(mCount);
      countMessages.classList.toggle("hidden", mCount === 0);

      // Auto-Clipboard toggle
      btnAutoClip.classList.toggle("on", Boolean(st.autoClipboard));
      btnAutoClip.textContent = st.autoClipboard ? "Auto-Clipboard: On" : "Auto-Clipboard: Off";

      // Last synced clipboard + history
      if (st.lastClipboard) {
        clipLatest.textContent = st.lastClipboard + (st.lastClipboardTs ? " · " + fmtTime(st.lastClipboardTs) : "");
        clipLatest.title = st.lastClipboard;
        btnCopyLatest.classList.remove("hidden");
      } else {
        clipLatest.textContent = "No items synced yet.";
        clipLatest.title = "";
        btnCopyLatest.classList.add("hidden");
      }

      if (st.clipboardHistory && st.clipboardHistory.length > 0) {
        historyPopover.innerHTML = st.clipboardHistory
          .map(
            (h, idx) =>
              '<div class="history-item">' +
              '<span class="history-text" title="' + esc(h.text) + '">' + esc(h.text) + "</span>" +
              '<button type="button" class="text-link" data-hist-idx="' + idx + '">Copy</button>' +
              "</div>"
          )
          .join("");
        historyPopover.querySelectorAll("[data-hist-idx]").forEach((b) => {
          b.addEventListener("click", () => {
            const item = st.clipboardHistory[Number(b.getAttribute("data-hist-idx"))];
            if (item) {
              fetch("/api/copy-local", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: item.text }),
              });
            }
          });
        });
      } else {
        historyPopover.innerHTML = '<p class="empty-line">Clipboard history is empty.</p>';
      }

      // Photos
      const photos = st.phonePhotos || [];
      btnViewAllPhotos.classList.toggle("hidden", photos.length <= 3);
      renderPhotos(overviewPhotos, photos, 3);
      renderPhotos(fullPhotos, photos, 0);

      // Received files (with search + type filter + Copy Img to Clipboard)
      renderReceivedFilesList(st.receivedFiles || []);

      // Live Phone Screen Mirror
      if (st.screenMirrorActive && st.screenMirrorSeq && st.screenMirrorSeq !== lastMirrorSeq) {
        lastMirrorSeq = st.screenMirrorSeq;
        mirrorEmpty.classList.add("hidden");
        mirrorImg.classList.remove("hidden");
        btnSaveMirror.classList.remove("hidden");
        mirrorImg.src = "/api/phone-screen.jpg?s=" + st.screenMirrorSeq;
      } else if (!st.screenMirrorActive) {
        mirrorImg.classList.add("hidden");
        btnSaveMirror.classList.add("hidden");
        mirrorEmpty.classList.remove("hidden");
      }

      // Shared Notes
      if (typeof st.sharedNotes === "string" && document.activeElement !== sharedNotesInput) {
        sharedNotesInput.value = st.sharedNotes;
      }

      // Quick Snippets (Ready Templates)
      const snips = st.snippets || [];
      if (snippetsListEl) {
        if (snips.length === 0) {
          snippetsListEl.innerHTML = '<p class="empty-line">Save IBAN, email, address, or code snippets to send in 1 click.</p>';
        } else {
          snippetsListEl.innerHTML = snips
            .map(
              (s) =>
                '<div class="macro-card">' +
                '<div style="min-width:0;overflow:hidden;"><div style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(s.label) + '</div>' +
                '<div style="font-size:11px;color:var(--secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(s.text) + '</div></div>' +
                '<div style="display:flex;gap:8px;flex-shrink:0;">' +
                '<button type="button" class="text-link" data-snip-send="' + esc(s.id) + '">Send</button>' +
                '<button type="button" class="text-link" data-snip-del="' + esc(s.id) + '">&times;</button>' +
                '</div></div>'
            )
            .join("");
          snippetsListEl.querySelectorAll("[data-snip-send]").forEach((b) => {
            b.addEventListener("click", () => {
              fetch("/api/snippets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "send", id: b.getAttribute("data-snip-send"), sendAll: sendAllOn }) });
            });
          });
          snippetsListEl.querySelectorAll("[data-snip-del]").forEach((b) => {
            b.addEventListener("click", () => {
              fetch("/api/snippets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "delete", id: b.getAttribute("data-snip-del") }) });
            });
          });
        }
      }

      // Custom PC Macros
      const macros = st.customMacros || [];
      macrosListEl.innerHTML = macros
        .map(
          (m) =>
            '<div class="macro-card">' +
            '<div style="min-width:0;overflow:hidden;"><div style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(m.label) + '</div>' +
            '<div style="font-size:11px;color:var(--secondary);">' + esc(m.action) + (m.arg ? " · " + esc(m.arg) : "") + '</div></div>' +
            '<div style="display:flex;gap:6px;flex-shrink:0;">' +
            '<button type="button" class="text-link" data-macro-run="' + esc(m.id) + '">Run</button>' +
            '<button type="button" class="text-link" data-macro-del="' + esc(m.id) + '">&times;</button>' +
            '</div></div>'
        )
        .join("");
      macrosListEl.querySelectorAll("[data-macro-run]").forEach((b) => {
        b.addEventListener("click", () => {
          fetch("/api/macros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "run", id: b.getAttribute("data-macro-run") }) });
        });
      });
      macrosListEl.querySelectorAll("[data-macro-del]").forEach((b) => {
        b.addEventListener("click", () => {
          fetch("/api/macros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "delete", id: b.getAttribute("data-macro-del") }) });
        });
      });

      // Trusted Devices
      const trusted = st.trustedDevices || [];
      if (trusted.length === 0) {
        trustedDevicesList.innerHTML = '<p class="empty-line">Paired devices will appear here.</p>';
      } else {
        trustedDevicesList.innerHTML = trusted
          .map(
            (d) =>
              '<div class="file-row">' +
              '<div class="file-info">' +
              '<div class="file-name">' + esc(d.device_name || d.device_id) + '</div>' +
              '<div class="file-meta">' + (d.last_ip ? esc(d.last_ip) + " · " : "") + esc(fmtTime(d.last_seen)) + '</div>' +
              '</div>' +
              '<button type="button" class="text-link" data-dev-rename="' + esc(d.device_id) + '">' + esc(tr("rename")) + '</button>' +
              '<button type="button" class="text-link" data-dev-revoke="' + esc(d.device_id) + '">' + esc(tr("revoke")) + '</button>' +
              '</div>'
          )
          .join("");
        trustedDevicesList.querySelectorAll("[data-dev-rename]").forEach((b) => {
          b.addEventListener("click", () => {
            const devId = b.getAttribute("data-dev-rename");
            const next = window.prompt("New device name:");
            if (next && next.trim()) {
              fetch("/api/trusted-devices/rename", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId: devId, name: next.trim() }) });
            }
          });
        });
        trustedDevicesList.querySelectorAll("[data-dev-revoke]").forEach((b) => {
          b.addEventListener("click", () => {
            fetch("/api/trusted-devices/revoke", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId: b.getAttribute("data-dev-revoke") }) });
          });
        });
      }

      // Phone Files browser (with nested subfolder navigation + breadcrumb + Up button)
      const pFiles = st.phoneFiles || [];
      const curDir = st.phoneFilesDir || "Download";
      const curRoot = curDir.split("/")[0];
      const curParent = st.phoneFilesParent || (curDir.includes("/") ? curDir.slice(0, curDir.lastIndexOf("/")) : "");
      document.querySelectorAll(".dir-chip").forEach((c) => {
        c.classList.toggle("active", c.getAttribute("data-dir") === curRoot);
      });
      if (phonePathBar) {
        const segs = curDir.split("/").filter(Boolean);
        let acc = "";
        const crumbHtml = segs
          .map((seg, i) => {
            acc = acc ? acc + "/" + seg : seg;
            return (
              (i > 0 ? '<span style="color:var(--secondary);">/</span>' : "") +
              '<button type="button" class="crumb-btn" data-open-dir="' + esc(acc) + '">' + esc(seg) + "</button>"
            );
          })
          .join("");
        phonePathBar.innerHTML =
          (curParent
            ? '<button type="button" class="secondary-btn" style="height:26px;padding:0 9px;font-size:12px;" data-open-dir="' + esc(curParent) + '">&larr; Up</button>'
            : "") + crumbHtml;
        phonePathBar.querySelectorAll("[data-open-dir]").forEach((b) => {
          b.addEventListener("click", () => {
            fetch("/api/browse-phone", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ dir: b.getAttribute("data-open-dir") }),
            });
          });
        });
      }
      if (!isOnline) {
        phoneFilesList.innerHTML = '<p class="empty-line">Connect your phone to browse storage folders.</p>';
      } else if (pFiles.length === 0) {
        phoneFilesList.innerHTML = '<p class="empty-line">Folder is empty or storage permission not granted.</p>';
      } else {
        const folderSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
        const fileSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/></svg>';
        phoneFilesList.innerHTML = pFiles
          .map(
            (f) =>
              '<div class="file-row' + (f.is_dir ? " folder-row" : "") + '"' + (f.is_dir ? ' data-open-dir="' + esc(f.path) + '"' : "") + '>' +
              '<div class="file-icon">' + (f.is_dir ? folderSvg : fileSvg) + "</div>" +
              '<div class="file-info">' +
              '<div class="file-name" title="' + esc(f.name) + '">' + esc(f.name) + "</div>" +
              '<div class="file-meta">' + (f.is_dir ? "Folder" : esc(fmtSize(f.size))) + "</div>" +
              "</div>" +
              (f.is_dir
                ? '<div style="display:flex;gap:10px;flex-shrink:0;"><button type="button" class="text-link" data-open-dir="' + esc(f.path) + '">Open</button><button type="button" class="text-link" data-rename-path="' + esc(f.path) + '" data-rename-old="' + esc(f.name) + '">Rename</button></div>'
                : '<div style="display:flex;gap:10px;flex-shrink:0;">' +
                  (isPreviewable(f.name) ? '<button type="button" class="text-link" data-preview-phone="' + esc(f.path) + '" data-preview-name="' + esc(f.name) + '">Preview</button>' : "") +
                  '<button type="button" class="text-link" data-rename-path="' + esc(f.path) + '" data-rename-old="' + esc(f.name) + '">Rename</button>' +
                  '<button type="button" class="text-link" data-pull-path="' + esc(f.path) + '" data-pull-name="' + esc(f.name) + '">Download</button></div>') +
              "</div>"
          )
          .join("");
        phoneFilesList.querySelectorAll("[data-open-dir]").forEach((el) => {
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            const targetDir = el.getAttribute("data-open-dir");
            if (!targetDir) return;
            fetch("/api/browse-phone", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ dir: targetDir }),
            });
          });
        });
        phoneFilesList.querySelectorAll("[data-preview-phone]").forEach((b) => {
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            const p = b.getAttribute("data-preview-phone");
            const n = b.getAttribute("data-preview-name");
            waitingPhonePreview = true;
            previewModalTitle.textContent = n || "Preview";
            previewModalDownload.classList.add("hidden");
            previewModalBody.innerHTML = '<p class="empty-line">Loading preview from phone...</p>';
            previewModal.classList.remove("hidden");
            fetch("/api/preview-phone-file", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ path: p, name: n }),
            });
          });
        });
        phoneFilesList.querySelectorAll("[data-rename-path]").forEach((b) => {
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            const p = b.getAttribute("data-rename-path");
            const oldName = b.getAttribute("data-rename-old") || "";
            const next = window.prompt("New name:", oldName);
            if (!next || !next.trim() || next.trim() === oldName) return;
            fetch("/api/phone-rename", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ path: p, newName: next.trim(), dir: curDir }),
            });
          });
        });
        phoneFilesList.querySelectorAll("[data-pull-path]").forEach((b) => {
          b.addEventListener("click", () => {
            fetch("/api/pull-phone-file", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                path: b.getAttribute("data-pull-path"),
                name: b.getAttribute("data-pull-name"),
              }),
            });
          });
        });
      }

      // Activity & Messages
      const acts = st.recentNotifications || [];
      renderActivityList(overviewActivity, acts.slice(0, 20));
      renderActivityList(fullMessages, acts.filter((n) => n.kind === "notification"));

      // Cloud status
      if (st.cloud) {
        if (document.activeElement !== cloudRelayInput && st.cloud.relayUrl !== undefined) {
          cloudRelayInput.value = st.cloud.relayUrl || "";
        }
        btnCloudStatus.textContent = !st.cloud.enabled
          ? "Cloud E2E: Off"
          : st.cloud.peerOnline
          ? "Cloud E2E: Linked"
          : st.cloud.connected
          ? "Cloud E2E: Ready"
          : "Cloud E2E: Connecting";
      }
    }

    function startEventsStream() {
      const es = new EventSource("/events");
      es.onmessage = (ev) => {
        try {
          renderState(JSON.parse(ev.data));
        } catch (err) {
          console.error("renderState error:", err);
        }
      };
    }
    if (document.readyState === "complete") {
      startEventsStream();
    } else {
      window.addEventListener("load", startEventsStream);
    }

    // Send text or URL (supports Burn-After-Read Vault 30s & Multi-Device Send All)
    clipForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = clipInput.value.trim();
      if (!text) return;
      await fetch("/api/send-clipboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, ephemeralSec: vaultModeOn ? 30 : 0, sendAll: sendAllOn }),
      });
      clipInput.value = "";
      clipInput.focus();
    });

    btnVaultMode.addEventListener("click", () => {
      vaultModeOn = !vaultModeOn;
      btnVaultMode.classList.toggle("on", vaultModeOn);
      btnVaultMode.textContent = vaultModeOn ? "Vault 30s: On" : "Vault 30s: Off";
    });
    if (btnSendAll) {
      btnSendAll.addEventListener("click", () => {
        sendAllOn = !sendAllOn;
        btnSendAll.classList.toggle("on", sendAllOn);
        btnSendAll.textContent = sendAllOn ? "Send All: On" : "Send All: Off";
      });
    }
    if (btnCancelProxLock) {
      btnCancelProxLock.addEventListener("click", () => fetch("/api/cancel-proximity-lock", { method: "POST" }));
    }
    if (btnUsbMode) {
      btnUsbMode.addEventListener("click", async () => {
        btnUsbMode.textContent = "USB: Checking...";
        const r = await fetch("/api/usb-connect", { method: "POST" });
        const d = await r.json().catch(() => ({}));
        btnUsbMode.textContent = d.ok ? "USB: Active (" + (d.deviceCount || 1) + ")" : (d.adbFound ? "USB: No Phone" : "USB: Standby");
      });
    }
    if (btnCheckUpdate) {
      btnCheckUpdate.addEventListener("click", async () => {
        const orig = btnCheckUpdate.textContent;
        btnCheckUpdate.textContent = "Checking...";
        const r = await fetch("/api/check-update");
        const d = await r.json().catch(() => ({}));
        if (d.hasUpdate) {
          btnCheckUpdate.textContent = "Update v" + d.latest;
          btnCheckUpdate.style.color = "var(--accent)";
        } else {
          btnCheckUpdate.textContent = "Up to date (v" + (d.current || "1.2.0") + ")";
          setTimeout(() => { btnCheckUpdate.textContent = orig; }, 2200);
        }
      });
    }
    document.getElementById("snippet-add-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const label = document.getElementById("snippet-label").value.trim();
      const text = document.getElementById("snippet-text").value.trim();
      if (!label || !text) return;
      await fetch("/api/snippets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "add", label, text }) });
      document.getElementById("snippet-label").value = "";
      document.getElementById("snippet-text").value = "";
    });
    document.querySelectorAll("[data-p2p-combo]").forEach((b) => {
      b.addEventListener("click", () => sendP2p("key_combo", { combo: b.getAttribute("data-p2p-combo") }));
    });

    // Dedicated Settings tab actions
    const setThemeFromSettings = (t) => {
      applyTheme(t);
      fetch("/api/prefs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: t }) });
    };
    const btnSetLight = document.getElementById("btn-set-light");
    const btnSetDark = document.getElementById("btn-set-dark");
    if (btnSetLight) btnSetLight.addEventListener("click", () => setThemeFromSettings("light"));
    if (btnSetDark) btnSetDark.addEventListener("click", () => setThemeFromSettings("dark"));
    if (btnSetLang && settingsLangGrid) {
      btnSetLang.addEventListener("click", (e) => {
        e.stopPropagation();
        settingsLangGrid.classList.toggle("hidden");
      });
      settingsLangGrid.querySelectorAll("[data-set-lang]").forEach((b) => {
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          currentLang = b.getAttribute("data-set-lang") || "en";
          settingsLangGrid.classList.add("hidden");
          applyTranslations();
          fetch("/api/prefs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: currentLang }) });
        });
      });
    }
    if (chkSysAutostart) {
      chkSysAutostart.addEventListener("change", () => {
        fetch("/api/system-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autostart: chkSysAutostart.checked }) });
      });
    }
    if (chkSysCtx) {
      chkSysCtx.addEventListener("change", () => {
        fetch("/api/system-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contextMenu: chkSysCtx.checked }) });
      });
    }
    if (chkSysOtp) {
      chkSysOtp.addEventListener("change", () => {
        fetch("/api/system-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autoOtp: chkSysOtp.checked }) });
      });
    }
    if (chkSetFocus) {
      chkSetFocus.addEventListener("change", () => {
        if (chkFocusMode) chkFocusMode.checked = chkSetFocus.checked;
        pushAutomations();
      });
    }
    const btnPickFolder = document.getElementById("btn-pick-folder");
    if (btnPickFolder) btnPickFolder.addEventListener("click", () => fetch("/api/pick-folder", { method: "POST" }));
    const settingsDirForm = document.getElementById("settings-dir-form");
    if (settingsDirForm) {
      settingsDirForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const dir = (settingsDropDirInput?.value || "").trim();
        if (dir) fetch("/api/download-dir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dir }) });
      });
    }
    const btnSetOpenFolder = document.getElementById("btn-set-open-folder");
    if (btnSetOpenFolder) btnSetOpenFolder.addEventListener("click", () => fetch("/api/open-drops", { method: "POST" }));
    const mutedAppForm = document.getElementById("muted-app-form");
    if (mutedAppForm) {
      mutedAppForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const inp = document.getElementById("muted-app-input");
        const val = (inp?.value || "").trim();
        if (!val) return;
        fetch("/api/muted-apps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "add", appName: val }) });
        inp.value = "";
      });
    }
    const btnSetFirewall = document.getElementById("btn-set-firewall");
    if (btnSetFirewall) btnSetFirewall.addEventListener("click", () => fetch("/api/allow-firewall", { method: "POST" }));
    const btnSetUsb = document.getElementById("btn-set-usb");
    if (btnSetUsb) {
      btnSetUsb.addEventListener("click", async () => {
        if (setUsbMeta) setUsbMeta.textContent = "Checking USB cable...";
        const r = await fetch("/api/usb-connect", { method: "POST" });
        const d = await r.json().catch(() => ({}));
        if (setUsbMeta) {
          setUsbMeta.textContent = d.ok
            ? "Active (" + (d.deviceCount || 1) + " USB device)"
            : (d.adbFound ? "No Android USB device detected" : "ADB not found (Wi-Fi mode active)");
        }
      });
    }
    const btnSetUpdate = document.getElementById("btn-set-update");
    if (btnSetUpdate) {
      btnSetUpdate.addEventListener("click", async () => {
        const orig = btnSetUpdate.textContent;
        btnSetUpdate.disabled = true;
        btnSetUpdate.textContent = "Checking...";
        if (setUpdateMeta) {
          setUpdateMeta.textContent = "Checking GitHub Releases...";
          setUpdateMeta.style.color = "var(--secondary)";
        }
        try {
          const r = await fetch("/api/check-update");
          const d = await r.json().catch(() => ({}));
          if (setUpdateMeta) {
            if (d.hasUpdate) {
              setUpdateMeta.textContent = "New version v" + d.latest + " available on GitHub!";
              setUpdateMeta.style.color = "var(--accent)";
            } else if (d.status === "offline") {
              setUpdateMeta.textContent = "Could not reach GitHub (offline). Current: v" + (d.current || "1.2.0");
              setUpdateMeta.style.color = "var(--secondary)";
            } else {
              setUpdateMeta.textContent = "You are on the latest version (v" + (d.current || "1.2.0") + ")";
              setUpdateMeta.style.color = "var(--connected)";
            }
          }
        } catch {
          if (setUpdateMeta) setUpdateMeta.textContent = "Update check failed. Check internet connection.";
        } finally {
          btnSetUpdate.disabled = false;
          btnSetUpdate.textContent = orig;
        }
      });
    }

    function fileMatchesFilter(name) {
      const q = (filesSearch.value || "").trim().toLowerCase();
      const lower = String(name || "").toLowerCase();
      if (q && !lower.includes(q)) return false;
      if (fileFilter === "images") return /\.(png|jpe?g|webp|gif|bmp|heic)$/.test(lower);
      if (fileFilter === "docs") return /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv)$/.test(lower);
      if (fileFilter === "archives") return /\.(zip|rar|7z|tar|gz)$/.test(lower);
      return true;
    }

    function renderReceivedFilesList(recFiles) {
      const filtered = (recFiles || []).filter((f) => fileMatchesFilter(f.name));
      if (filtered.length > 0) {
        overviewFiles.innerHTML = filtered
          .map((f) => {
            const isImg = /\.(png|jpe?g|bmp|gif)$/i.test(f.name);
            return (
              '<div class="file-row">' +
              '<div class="file-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg></div>' +
              '<div class="file-info">' +
              '<div class="file-name" title="' + esc(f.name) + '">' + esc(f.name) + "</div>" +
              '<div class="file-meta">' + esc(fmtSize(f.size)) + (f.ts ? " &middot; " + esc(fmtTime(f.ts)) : "") + "</div>" +
              "</div>" +
              (isPreviewable(f.name) ? '<button type="button" class="text-link" data-preview-local="' + esc(f.name) + '">Preview</button>' : "") +
              (isImg ? '<button type="button" class="text-link" data-copy-img="' + esc(f.name) + '">Copy Img</button>' : "") +
              '<a class="text-link" href="/files/' + encodeURIComponent(f.name) + '" download>' + esc(tr("save")) + "</a>" +
              "</div>"
            );
          })
          .join("");
        overviewFiles.querySelectorAll("[data-preview-local]").forEach((b) => {
          b.addEventListener("click", () => {
            const name = b.getAttribute("data-preview-local") || "";
            renderPreviewInModal("/api/preview-local?name=" + encodeURIComponent(name), name, "");
          });
        });
        overviewFiles.querySelectorAll("[data-copy-img]").forEach((b) => {
          b.addEventListener("click", () => {
            fetch("/api/copy-image-to-clipboard", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: b.getAttribute("data-copy-img") }),
            });
          });
        });
      } else {
        overviewFiles.innerHTML = '<p class="empty-line">' + esc(tr("no_files")) + "</p>";
      }
    }

    // Full-Window Drag & Drop Overlay + Multi-File Transfer with Live Progress & MB/s
    let dragDepth = 0;
    window.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragDepth += 1;
      dropOverlay.classList.remove("hidden");
    });
    window.addEventListener("dragover", (e) => {
      e.preventDefault();
    });
    window.addEventListener("dragleave", (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropOverlay.classList.add("hidden");
    });
    window.addEventListener("drop", async (e) => {
      e.preventDefault();
      dragDepth = 0;
      dropOverlay.classList.add("hidden");
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length > 0) await pushFilesBatch(files);
    });

    function uploadSingleWithProgress(f, index, total) {
      return new Promise((resolve) => {
        const started = Date.now();
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/push-file");
        xhr.setRequestHeader("x-file-name", encodeURIComponent(f.name));
        if (sendAllOn) xhr.setRequestHeader("x-send-all", "1");
        xhr.upload.onprogress = (ev) => {
          if (!ev.lengthComputable) return;
          const pct = Math.round((ev.loaded / Math.max(1, ev.total)) * 100);
          const sec = Math.max(0.05, (Date.now() - started) / 1000);
          const mbps = (ev.loaded / (1024 * 1024) / sec).toFixed(1);
          uploadProgress.classList.remove("hidden");
          uploadProgressFill.style.width = pct + "%";
          uploadProgressText.textContent = (total > 1 ? "[" + (index + 1) + "/" + total + "] " : "") + pct + "% · " + mbps + " MB/s";
        };
        xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
        xhr.onerror = () => resolve(false);
        xhr.send(f);
      });
    }

    async function pushFilesBatch(files) {
      btnAttach.textContent = "Sending...";
      try {
        for (let i = 0; i < files.length; i++) {
          await uploadSingleWithProgress(files[i], i, files.length);
        }
      } finally {
        btnAttach.textContent = tr("attach_file");
        fileInput.value = "";
        setTimeout(() => uploadProgress.classList.add("hidden"), 900);
      }
    }

    btnAttach.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const files = Array.from(fileInput.files || []);
      if (files.length > 0) pushFilesBatch(files);
    });

    btnSendClipImg.addEventListener("click", async () => {
      const orig = btnSendClipImg.textContent;
      btnSendClipImg.textContent = "...";
      try {
        const r = await fetch("/api/send-clipboard-image", { method: "POST" });
        if (!r.ok) btnSendClipImg.textContent = "No image";
      } finally {
        setTimeout(() => { btnSendClipImg.textContent = orig; }, 900);
      }
    });

    async function openQrModalFor(text) {
      const clean = String(text || "").trim();
      if (!clean) return;
      const resp = await fetch("/api/qr-text?text=" + encodeURIComponent(clean));
      if (!resp.ok) return;
      qrModalBox.innerHTML = await resp.text();
      qrModalPreview.textContent = clean;
      qrModal.classList.remove("hidden");
    }

    btnShowQr.addEventListener("click", () => {
      const txt = clipInput.value.trim() || (lastState && lastState.lastClipboard) || "";
      openQrModalFor(txt);
    });
    document.getElementById("btn-note-qr").addEventListener("click", () => openQrModalFor(sharedNotesInput.value));
    document.getElementById("btn-close-qr-modal").addEventListener("click", () => qrModal.classList.add("hidden"));
    qrModal.addEventListener("click", (e) => { if (e.target === qrModal) qrModal.classList.add("hidden"); });

    document.getElementById("btn-close-preview-modal").addEventListener("click", () => {
      waitingPhonePreview = false;
      previewModal.classList.add("hidden");
      previewModalBody.innerHTML = "";
    });
    previewModal.addEventListener("click", (e) => {
      if (e.target === previewModal) {
        waitingPhonePreview = false;
        previewModal.classList.add("hidden");
        previewModalBody.innerHTML = "";
      }
    });

    // Direct Upload, New Folder & Auto-Sync Folder controls
    btnPhoneUpload.addEventListener("click", () => phoneUploadInput.click());
    phoneUploadInput.addEventListener("change", async () => {
      const files = Array.from(phoneUploadInput.files || []);
      const curDir = (lastState && lastState.phoneFilesDir) || "Download";
      for (const f of files) {
        await fetch("/api/phone-upload-to-dir", {
          method: "POST",
          headers: {
            "x-file-name": encodeURIComponent(f.name),
            "x-target-dir": encodeURIComponent(curDir),
          },
          body: f,
        });
      }
      phoneUploadInput.value = "";
      setTimeout(() => {
        fetch("/api/browse-phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dir: curDir }),
        });
      }, 900);
    });
    btnPhoneMkdir.addEventListener("click", () => {
      const name = window.prompt("New folder name:");
      if (!name || !name.trim()) return;
      const curDir = (lastState && lastState.phoneFilesDir) || "Download";
      fetch("/api/phone-mkdir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dir: curDir, name: name.trim() }),
      });
    });
    btnSyncNow.addEventListener("click", () => fetch("/api/sync-now", { method: "POST" }));
    btnOpenSync.addEventListener("click", () => fetch("/api/open-sync-folder", { method: "POST" }));

    // Wireless Phone Microphone controls
    btnMicStart.addEventListener("click", () => {
      startMicAudioPlayback();
      fetch("/api/phone-mic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }) });
    });
    btnMicStop.addEventListener("click", () => {
      stopMicAudioPlayback();
      fetch("/api/phone-mic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stop" }) });
    });
    micSinkSelect.addEventListener("change", () => {
      if (micAudioCtx && typeof micAudioCtx.setSinkId === "function") {
        micAudioCtx.setSinkId(micSinkSelect.value || "").catch(() => {});
      }
    });

    // AnyDesk PC -> PC FPS & Live Screen Annotation Canvas
    function redrawP2pCanvas() {
      if (!p2pCanvas) return;
      const rect = p2pImg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (p2pCanvas.width !== Math.round(rect.width) || p2pCanvas.height !== Math.round(rect.height)) {
        p2pCanvas.width = Math.round(rect.width);
        p2pCanvas.height = Math.round(rect.height);
      }
      const ctx = p2pCanvas.getContext("2d");
      ctx.clearRect(0, 0, p2pCanvas.width, p2pCanvas.height);
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const s of p2pAllStrokes) {
        if (!s.points || s.points.length < 2) continue;
        ctx.strokeStyle = s.color || "#EF4444";
        ctx.beginPath();
        ctx.moveTo(s.points[0].x * p2pCanvas.width, s.points[0].y * p2pCanvas.height);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x * p2pCanvas.width, s.points[i].y * p2pCanvas.height);
        }
        ctx.stroke();
      }
    }
    p2pFpsSelect.addEventListener("change", () => {
      sendP2p("pc_remote_config", { fps: Number(p2pFpsSelect.value || 20) });
    });
    btnP2pAnnotate.addEventListener("click", () => {
      p2pAnnotateMode = !p2pAnnotateMode;
      btnP2pAnnotate.classList.toggle("on", p2pAnnotateMode);
      btnP2pAnnotate.textContent = p2pAnnotateMode ? "Annotate: On" : "Annotate: Off";
      p2pCanvas.classList.toggle("drawing", p2pAnnotateMode);
      redrawP2pCanvas();
    });
    document.querySelectorAll("[data-ann-color]").forEach((b) => {
      b.addEventListener("click", () => {
        p2pAnnotateColor = b.getAttribute("data-ann-color") || "#EF4444";
        document.querySelectorAll("[data-ann-color]").forEach((x) => x.classList.toggle("on", x === b));
      });
    });
    btnP2pClearAnn.addEventListener("click", () => {
      p2pAllStrokes = [];
      redrawP2pCanvas();
      sendP2p("annotate_clear", {});
    });
    let isDrawingAnn = false;
    p2pCanvas.addEventListener("pointerdown", (e) => {
      if (!p2pAnnotateMode) return;
      isDrawingAnn = true;
      const r = p2pCanvas.getBoundingClientRect();
      p2pStrokePoints = [{ x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) }];
      p2pAllStrokes.push({ color: p2pAnnotateColor, points: p2pStrokePoints });
      redrawP2pCanvas();
    });
    p2pCanvas.addEventListener("pointermove", (e) => {
      if (!isDrawingAnn) return;
      const r = p2pCanvas.getBoundingClientRect();
      p2pStrokePoints.push({ x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) });
      redrawP2pCanvas();
    });
    const finishAnnStroke = () => {
      if (!isDrawingAnn) return;
      isDrawingAnn = false;
      if (p2pStrokePoints.length >= 2) {
        sendP2p("annotate_stroke", { color: p2pAnnotateColor, points: p2pStrokePoints });
      }
      p2pStrokePoints = [];
    };
    p2pCanvas.addEventListener("pointerup", finishAnnStroke);
    p2pCanvas.addEventListener("pointerleave", finishAnnStroke);

    filesSearch.addEventListener("input", () => renderReceivedFilesList(lastState ? lastState.receivedFiles : []));
    document.querySelectorAll("[data-file-filter]").forEach((b) => {
      b.addEventListener("click", () => {
        fileFilter = b.getAttribute("data-file-filter") || "all";
        document.querySelectorAll("[data-file-filter]").forEach((x) => x.classList.toggle("active", x === b));
        renderReceivedFilesList(lastState ? lastState.receivedFiles : []);
      });
    });

    btnTorch.addEventListener("click", () => {
      fetch("/api/phone-control", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "torch_toggle", value: "" }) });
    });
    btnRinger.addEventListener("click", () => {
      const next = currentRinger === "normal" ? "vibrate" : currentRinger === "vibrate" ? "silent" : "normal";
      fetch("/api/phone-control", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ringer_mode", value: next }) });
    });
    btnDialToggle.addEventListener("click", () => {
      openUrlBar.classList.add("hidden");
      cloudBar.classList.add("hidden");
      dialBar.classList.toggle("hidden");
      if (!dialBar.classList.contains("hidden")) dialInput.focus();
    });
    document.getElementById("btn-close-dial").addEventListener("click", () => dialBar.classList.add("hidden"));
    document.getElementById("btn-send-dial").addEventListener("click", async () => {
      const num = dialInput.value.trim();
      if (!num) return;
      await fetch("/api/phone-control", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "dial", value: num }) });
      dialInput.value = "";
      dialBar.classList.add("hidden");
    });

    btnStartMirror.addEventListener("click", () => {
      fetch("/api/screen-mirror", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }) });
    });
    btnStopMirror.addEventListener("click", () => {
      fetch("/api/screen-mirror", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stop" }) });
    });

    document.getElementById("btn-save-notes").addEventListener("click", () => {
      fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: sharedNotesInput.value }) });
    });
    document.getElementById("macro-add-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const label = document.getElementById("macro-label").value.trim();
      const action = document.getElementById("macro-action").value;
      const arg = document.getElementById("macro-arg").value.trim();
      if (!label) return;
      await fetch("/api/macros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "add", label, action, arg }) });
      document.getElementById("macro-label").value = "";
      document.getElementById("macro-arg").value = "";
    });
    document.getElementById("btn-clear-cache").addEventListener("click", () => {
      fetch("/api/clear-sent-cache", { method: "POST" });
    });

    // Safety kill switch for incoming remote desktop control
    btnStopRemoteControl.addEventListener("click", () => {
      fetch("/api/stop-remote-control", { method: "POST" });
    });

    // Interactive Phone Screen Mirror Touch/Swipe + Nav + Type
    let phoneDragStart = null;
    mirrorImg.addEventListener("pointerdown", (e) => {
      const r = mirrorImg.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      phoneDragStart = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    });
    mirrorImg.addEventListener("pointerup", (e) => {
      if (!phoneDragStart) return;
      const r = mirrorImg.getBoundingClientRect();
      const ex = (e.clientX - r.left) / Math.max(1, r.width);
      const ey = (e.clientY - r.top) / Math.max(1, r.height);
      const dist = Math.hypot(ex - phoneDragStart.x, ey - phoneDragStart.y);
      const payload = dist > 0.04
        ? { action: "swipe", x1: phoneDragStart.x, y1: phoneDragStart.y, x2: ex, y2: ey }
        : { action: "tap", x: ex, y: ey };
      phoneDragStart = null;
      fetch("/api/phone-input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    });
    btnPhoneBack.addEventListener("click", () => fetch("/api/phone-input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "back" }) }));
    btnPhoneHome.addEventListener("click", () => fetch("/api/phone-input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "home" }) }));
    btnPhoneRecents.addEventListener("click", () => fetch("/api/phone-input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "recents" }) }));
    document.getElementById("phone-type-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("phone-type-input");
      if (!inp.value) return;
      fetch("/api/phone-input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "type", text: inp.value }) });
      inp.value = "";
    });

    // AnyDesk-Style PC -> PC Remote Control
    document.getElementById("btn-p2p-discover").addEventListener("click", () => fetch("/api/p2p-discover", { method: "POST" }));
    document.getElementById("p2p-connect-form").addEventListener("submit", (e) => {
      e.preventDefault();
      fetch("/api/p2p-connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          host: document.getElementById("p2p-host").value.trim(),
          pin: document.getElementById("p2p-pin").value.trim(),
        }),
      });
    });
    btnP2pDisconnect.addEventListener("click", () => fetch("/api/p2p-disconnect", { method: "POST" }));
    btnP2pFile.addEventListener("click", () => p2pFileInput.click());
    p2pFileInput.addEventListener("change", async () => {
      const f = p2pFileInput.files && p2pFileInput.files[0];
      if (!f) return;
      await fetch("/api/p2p-send-file", { method: "POST", headers: { "x-file-name": encodeURIComponent(f.name) }, body: f });
      p2pFileInput.value = "";
    });
    const sendP2p = (type, payload) => fetch("/api/p2p-input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, payload }) });
    p2pImg.addEventListener("click", (e) => {
      const r = p2pImg.getBoundingClientRect();
      sendP2p("pc_remote_click_norm", { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height), button: "left" });
    });
    p2pImg.addEventListener("dblclick", (e) => {
      const r = p2pImg.getBoundingClientRect();
      sendP2p("pc_remote_click_norm", { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height), button: "double" });
    });
    p2pImg.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const r = p2pImg.getBoundingClientRect();
      sendP2p("pc_remote_click_norm", { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height), button: "right" });
    });
    p2pImg.addEventListener("wheel", (e) => {
      e.preventDefault();
      sendP2p("mouse_scroll", { dy: e.deltaY < 0 ? 160 : -160 });
    });
    p2pTypeForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("p2p-type-input");
      if (!inp.value) return;
      sendP2p("key_type", { text: inp.value });
      inp.value = "";
    });
    document.getElementById("btn-p2p-enter").addEventListener("click", () => sendP2p("key_special", { key: "enter" }));
    document.getElementById("btn-p2p-bs").addEventListener("click", () => sendP2p("key_special", { key: "backspace" }));

    // Wireless Phone Webcam controls
    btnCamStart.addEventListener("click", () => fetch("/api/phone-webcam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start", facing: webcamFacing }) }));
    btnCamStop.addEventListener("click", () => fetch("/api/phone-webcam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stop" }) }));
    btnCamFlip.addEventListener("click", () => {
      webcamFacing = webcamFacing === "back" ? "front" : "back";
      fetch("/api/phone-webcam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start", facing: webcamFacing }) });
    });

    // Opt-in 2-Way SMS
    btnSmsRefresh.addEventListener("click", () => {
      smsStatusEl.classList.remove("hidden", "ok", "err");
      smsStatusEl.textContent = "Loading SMS threads from phone...";
      fetch("/api/sms-refresh", { method: "POST" });
    });
    document.getElementById("sms-send-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const addr = smsAddrInput.value.trim();
      const body = smsBodyInput.value.trim();
      if (!addr || !body) {
        smsStatusEl.classList.remove("hidden", "ok");
        smsStatusEl.classList.add("err");
        smsStatusEl.textContent = "Enter both phone number and message text.";
        return;
      }
      smsStatusEl.classList.remove("hidden", "ok", "err");
      smsStatusEl.textContent = "Sending SMS to " + addr + "...";
      await fetch("/api/sms-send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: addr, body }) });
      smsBodyInput.value = "";
    });

    // Local Smart Automations & LAN E2E
    const pushAutomations = () => fetch("/api/automations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lanEncryption: chkLanE2e.checked,
        autoPhotoBackup: chkAutoBackup.checked,
        autoSyncFolder: chkAutoSync ? chkAutoSync.checked : false,
        proximityAutoLock: chkProxLock ? chkProxLock.checked : false,
        focusMode: chkFocusMode ? chkFocusMode.checked : false,
        autoFocusFullscreen: chkAutoFocus ? chkAutoFocus.checked : true,
        batteryFullAlert: chkBatFull.checked,
      }),
    });
    chkLanE2e.addEventListener("change", pushAutomations);
    chkAutoBackup.addEventListener("change", pushAutomations);
    if (chkAutoSync) chkAutoSync.addEventListener("change", pushAutomations);
    if (chkProxLock) chkProxLock.addEventListener("change", pushAutomations);
    if (chkFocusMode) chkFocusMode.addEventListener("change", pushAutomations);
    if (chkAutoFocus) chkAutoFocus.addEventListener("change", pushAutomations);
    chkBatFull.addEventListener("change", pushAutomations);

    btnCopyLatest.addEventListener("click", () => {
      if (lastState?.lastClipboard) {
        fetch("/api/copy-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: lastState.lastClipboard }),
        });
      }
    });

    btnAutoClip.addEventListener("click", () => {
      fetch("/api/auto-clipboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !(lastState && lastState.autoClipboard) }),
      });
    });

    document.getElementById("btn-toggle-history").addEventListener("click", () => {
      historyPopover.classList.toggle("hidden");
    });

    document.getElementById("btn-open-folder").addEventListener("click", () => fetch("/api/open-drops", { method: "POST" }));
    document.getElementById("btn-open-folder-2").addEventListener("click", () => fetch("/api/open-drops", { method: "POST" }));
    document.getElementById("btn-refresh-photos").addEventListener("click", () => fetch("/api/request-photos", { method: "POST" }));
    document.getElementById("btn-stop-ring-pc").addEventListener("click", () => fetch("/api/stop-ring-pc", { method: "POST" }));

    document.querySelectorAll(".dir-chip").forEach((c) => {
      c.addEventListener("click", () => {
        fetch("/api/browse-phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dir: c.getAttribute("data-dir") }),
        });
      });
    });

    btnDisconnect.addEventListener("click", () => fetch("/api/disconnect", { method: "POST" }));
    btnRingPhone.addEventListener("click", () => fetch("/api/ring-phone", { method: "POST" }));
    btnLockPhone.addEventListener("click", () => fetch("/api/lock-phone", { method: "POST" }));
    btnTakePhoto.addEventListener("click", () => fetch("/api/take-photo", { method: "POST" }));

    btnOpenUrl.addEventListener("click", () => {
      cloudBar.classList.add("hidden");
      openUrlBar.classList.toggle("hidden");
      if (!openUrlBar.classList.contains("hidden")) openUrlInput.focus();
    });
    document.getElementById("btn-close-url").addEventListener("click", () => openUrlBar.classList.add("hidden"));
    document.getElementById("btn-send-url").addEventListener("click", async () => {
      const url = openUrlInput.value.trim();
      if (!url) return;
      const r = await fetch("/api/open-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (r.ok) {
        openUrlInput.value = "";
        openUrlBar.classList.add("hidden");
      }
    });

    btnCloudStatus.addEventListener("click", () => {
      openUrlBar.classList.add("hidden");
      cloudBar.classList.toggle("hidden");
      if (!cloudBar.classList.contains("hidden")) cloudRelayInput.focus();
    });
    document.getElementById("btn-close-cloud").addEventListener("click", () => cloudBar.classList.add("hidden"));
    document.getElementById("btn-save-cloud").addEventListener("click", async () => {
      const relayUrl = cloudRelayInput.value.trim();
      const r = await fetch("/api/cloud-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ relayUrl }),
      });
      if (r.ok) cloudBar.classList.add("hidden");
    });
    document.getElementById("btn-rotate-cloud").addEventListener("click", () => {
      fetch("/api/cloud-rotate", { method: "POST" });
    });

    btnThemeToggle.addEventListener("click", () => {
      const next = currentTheme === "dark" ? "light" : "dark";
      applyTheme(next);
      fetch("/api/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next }),
      });
    });

    // Custom upward 25-language popover (never closes on SSE updates!)
    btnLangPicker.addEventListener("click", (e) => {
      e.stopPropagation();
      langPopover.classList.toggle("hidden");
    });
    langPopover.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest ? e.target.closest("[data-lang]") : null;
      if (!btn) return;
      currentLang = btn.getAttribute("data-lang");
      langPopover.classList.add("hidden");
      applyTranslations();
      fetch("/api/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang: currentLang }),
      });
    });
    document.addEventListener("click", () => {
      langPopover.classList.add("hidden");
    });

    deviceSelect.addEventListener("change", () => {
      fetch("/api/select-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: deviceSelect.value }),
      });
    });

    btnGuestDrop.addEventListener("click", () => {
      fetch("/api/guest-session", { method: "POST" });
    });

    document.getElementById("btn-close-guest").addEventListener("click", () => {
      fetch("/api/guest-close", { method: "POST" });
    });
  </script>
</body>
</html>`;
}
