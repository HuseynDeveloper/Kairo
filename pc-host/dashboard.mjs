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
  const langOptionsHtml = SUPPORTED_LANGUAGES.map(
    (l) => `<option value="${esc(l.code)}"${l.code === lang ? " selected" : ""}>${esc(l.name)}</option>`
  ).join("");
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
    background: rgba(29, 29, 31, 0.06);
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
            <input type="file" id="pc-file-input" class="hidden" />
            <button type="button" class="attach-btn" id="btn-attach-file" disabled>Attach file</button>
            <button type="submit" class="primary-btn" id="btn-send-clip" disabled>Send</button>
          </form>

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

        <!-- TAB 3: FILES (BROWSE PHONE) -->
        <div class="view-body hidden" id="view-files">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title">Browse Phone Storage</h3>
              <button type="button" class="text-link" id="btn-open-folder-2">Open PC Drops</button>
            </div>
            <div class="dir-bar" id="phone-dir-bar">
              <button type="button" class="dir-chip active" data-dir="Download">Download</button>
              <button type="button" class="dir-chip" data-dir="DCIM">DCIM</button>
              <button type="button" class="dir-chip" data-dir="Documents">Documents</button>
              <button type="button" class="dir-chip" data-dir="Pictures">Pictures</button>
            </div>
            <div id="phone-files-list">
              <p class="empty-line">Connect your phone to browse storage folders.</p>
            </div>
          </div>
        </div>

        <!-- TAB 4: MESSAGES -->
        <div class="view-body hidden" id="view-messages">
          <div class="tab-pane">
            <div class="sub-header">
              <h3 class="section-title">Messages &amp; Notifications</h3>
            </div>
            <div id="full-messages">
              <p class="empty-line">Enable Notification Sync on your phone to view and reply here.</p>
            </div>
          </div>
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
        <button type="button" class="status-link" id="btn-guest-drop">Guest Drop</button>
        <button type="button" class="status-link" id="btn-cloud-status">Cloud E2E: Off</button>
        <button type="button" class="status-link" id="btn-theme-toggle">${theme === "dark" ? "Dark" : "Light"}</button>
        <select class="status-select" id="lang-select" aria-label="Language">${langOptionsHtml}</select>
        <span id="tray-status">System Tray: ${trayActive ? "Active" : "Standby"}</span>
      </div>
    </footer>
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
    const langSelect = document.getElementById("lang-select");

    const I18N = ${JSON.stringify(TRANSLATIONS)};
    const RTL_LANGS = new Set(${JSON.stringify(rtlCodes)});
    let currentLang = "${esc(lang)}";
    let currentTheme = "${esc(theme === "dark" ? "dark" : "light")}";
    let lastGuestId = "";
    let activeTab = "overview";
    let renderedPin = pinDisplay.getAttribute("data-pin") || "";
    let lastState = null;

    function tr(key) {
      return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
    }

    function applyTranslations() {
      document.documentElement.lang = currentLang;
      document.documentElement.dir = RTL_LANGS.has(currentLang) ? "rtl" : "ltr";
      document.querySelector('[data-tab="overview"] .nav-label-wrap span').textContent = tr("overview");
      document.querySelector('[data-tab="photos"] .nav-label-wrap span').textContent = tr("photos");
      const fileSpans = document.querySelectorAll('[data-tab="files"] .nav-label-wrap span');
      if (fileSpans[0]) fileSpans[0].textContent = tr("files");
      if (fileSpans[1]) fileSpans[1].textContent = tr("browse_phone");
      document.querySelector('[data-tab="messages"] .nav-label-wrap span').textContent = tr("messages");
      btnRingPhone.querySelector("span").textContent = tr("ring_phone");
      btnLockPhone.querySelector("span").textContent = tr("lock_phone");
      btnTakePhoto.querySelector("span").textContent = tr("take_photo");
      btnOpenUrl.querySelector("span").textContent = tr("open_url");
      btnDisconnect.textContent = tr("disconnect");
      document.querySelector(".send-header .section-title").textContent = tr("send_to_phone");
      clipInput.placeholder = tr("placeholder_send");
      btnAttach.textContent = tr("attach_file");
      btnSendClip.textContent = tr("send");
      btnCopyLatest.textContent = tr("copy");
      document.getElementById("btn-toggle-history").textContent = tr("history");
      document.getElementById("btn-open-folder").textContent = tr("open_folder");
      document.getElementById("pair-title-el").textContent = tr("pair_title") + " ${esc(hostName)}";
      document.getElementById("pair-desc-el").textContent = tr("pair_desc");
      document.getElementById("pair-pin-label-el").textContent = tr("pairing_pin");
      document.getElementById("last-synced-label").textContent = tr("last_synced");
      document.getElementById("title-recent-photos").textContent = tr("recent_photos");
      document.getElementById("title-received-files").textContent = tr("received_files");
      document.getElementById("title-activity").textContent = tr("activity_title");
      btnAutoClip.textContent = (lastState && lastState.autoClipboard) ? tr("auto_clip_on") : tr("auto_clip_off");
      if (!lastState || !lastState.pairedCount) sidebarMetaText.textContent = tr("scan_hint");
      if (!lastState || !lastState.lastClipboard) clipLatest.textContent = tr("no_synced");
      if (!lastState || !(lastState.phonePhotos && lastState.phonePhotos.length)) overviewPhotos.innerHTML = '<p class="empty-line">' + esc(tr("no_photos")) + '</p>';
      if (!lastState || !(lastState.receivedFiles && lastState.receivedFiles.length)) overviewFiles.innerHTML = '<p class="empty-line">' + esc(tr("no_files")) + '</p>';
      if (!lastState || !(lastState.recentNotifications && lastState.recentNotifications.length)) overviewActivity.innerHTML = '<p class="empty-line">' + esc(tr("no_activity")) + '</p>';
      btnGuestDrop.textContent = tr("guest_drop");
      btnThemeToggle.textContent = currentTheme === "dark" ? tr("theme_dark") : tr("theme_light");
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
      ["overview", "photos", "files", "messages"].forEach((t) => {
        document.getElementById("view-" + t).classList.toggle("hidden", t !== tab);
      });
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
          return (
            '<div class="act-row">' +
            '<div class="act-top">' +
            '<span class="act-app">' + iconForActivity(n.kind) + "<span>" + esc(n.app_name) + "</span></span>" +
            '<span class="act-time">' + esc(fmtTime(n.ts)) + "</span>" +
            "</div>" +
            '<div class="act-body" title="' + esc(text) + '">' + esc(text) + "</div>" +
            replyHtml +
            "</div>"
          );
        })
        .join("");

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
        langSelect.value = currentLang;
        applyTranslations();
      }

      // Multi-device selector when 2+ devices are connected
      const devs = st.devices || [];
      if (devs.length > 1) {
        deviceSelect.classList.remove("hidden");
        deviceSelect.innerHTML = devs
          .map((d) => '<option value="' + esc(d.device_id) + '"' + (d.device_id === st.activeDeviceId ? " selected" : "") + ">" + esc(d.device_name) + " (" + esc(d.transport) + ")</option>")
          .join("");
      } else {
        deviceSelect.classList.add("hidden");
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
      [btnRingPhone, btnLockPhone, btnTakePhoto, btnOpenUrl, btnAttach, btnSendClip].forEach((b) => {
        b.disabled = !isOnline;
      });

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

      // Received files
      const recFiles = st.receivedFiles || [];
      if (recFiles.length > 0) {
        overviewFiles.innerHTML = recFiles
          .map(
            (f) =>
              '<div class="file-row">' +
              '<div class="file-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg></div>' +
              '<div class="file-info">' +
              '<div class="file-name" title="' + esc(f.name) + '">' + esc(f.name) + "</div>" +
              '<div class="file-meta">' + esc(fmtSize(f.size)) + (f.ts ? " &middot; " + esc(fmtTime(f.ts)) : "") + "</div>" +
              "</div>" +
              '<a class="text-link" href="/files/' + encodeURIComponent(f.name) + '" download>Save</a>' +
              "</div>"
          )
          .join("");
      } else {
        overviewFiles.innerHTML = '<p class="empty-line">No files received yet.</p>';
      }

      // Phone Files browser
      const pFiles = st.phoneFiles || [];
      document.querySelectorAll(".dir-chip").forEach((c) => {
        c.classList.toggle("active", c.getAttribute("data-dir") === st.phoneFilesDir);
      });
      if (!isOnline) {
        phoneFilesList.innerHTML = '<p class="empty-line">Connect your phone to browse storage folders.</p>';
      } else if (pFiles.length === 0) {
        phoneFilesList.innerHTML = '<p class="empty-line">Folder is empty or storage permission not granted.</p>';
      } else {
        phoneFilesList.innerHTML = pFiles
          .map(
            (f) =>
              '<div class="file-row">' +
              '<div class="file-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/></svg></div>' +
              '<div class="file-info">' +
              '<div class="file-name" title="' + esc(f.name) + '">' + esc(f.name) + "</div>" +
              '<div class="file-meta">' + (f.is_dir ? "Folder" : esc(fmtSize(f.size))) + "</div>" +
              "</div>" +
              (f.is_dir
                ? ""
                : '<button type="button" class="text-link" data-pull-path="' + esc(f.path) + '" data-pull-name="' + esc(f.name) + '">Download</button>') +
              "</div>"
          )
          .join("");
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

    // Send text or URL
    clipForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = clipInput.value.trim();
      if (!text) return;
      await fetch("/api/send-clipboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      clipInput.value = "";
      clipInput.focus();
    });

    // Drag & Drop file onto composer
    clipForm.addEventListener("dragover", (e) => {
      e.preventDefault();
      clipForm.classList.add("drag-over");
    });
    clipForm.addEventListener("dragleave", () => clipForm.classList.remove("drag-over"));
    clipForm.addEventListener("drop", async (e) => {
      e.preventDefault();
      clipForm.classList.remove("drag-over");
      const f = e.dataTransfer?.files?.[0];
      if (f) await pushFileToPhone(f);
    });

    async function pushFileToPhone(f) {
      btnAttach.textContent = "Sending...";
      try {
        await fetch("/api/push-file", {
          method: "POST",
          headers: { "x-file-name": encodeURIComponent(f.name) },
          body: f,
        });
      } finally {
        btnAttach.textContent = "Attach file";
        fileInput.value = "";
      }
    }

    btnAttach.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) pushFileToPhone(f);
    });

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

    langSelect.addEventListener("change", () => {
      currentLang = langSelect.value;
      applyTranslations();
      fetch("/api/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang: currentLang }),
      });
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
