#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::Write;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::thread;
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Icon as WindowIcon, WindowBuilder};
use tray_icon::menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon as TrayIconData, MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use wry::{WebContext, WebViewBuilder};

const HOST_PORT: u16 = 48102;
const HOST_URL: &str = "http://127.0.0.1:48102/";
const ICON_32_RGBA: &[u8] = include_bytes!("../assets/icon_32.rgba");

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

enum UserEvent {
    TrayClick,
    MenuOpen,
    MenuToggleAutoStart,
    MenuToggleContextMenu,
    MenuAllowFirewall,
    HotkeyToggleWindow,
    MenuQuit,
}

#[cfg(target_os = "windows")]
mod win_capture {
    use std::ffi::c_void;
    use std::io::{self, Write};
    use std::ptr;
    use std::slice;
    use std::thread;
    use std::time::{Duration, Instant};

    const SM_CXSCREEN: i32 = 0;
    const SM_CYSCREEN: i32 = 1;
    const SRCCOPY: u32 = 0x00CC_0020;
    const PIXEL_FORMAT_24BPP_RGB: i32 = 0x0002_1808;
    const INTERPOLATION_MODE_BILINEAR: i32 = 3;
    const ENCODER_PARAM_TYPE_LONG: u32 = 4;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    const CLSID_JPEG: Guid = Guid {
        data1: 0x557C_F401,
        data2: 0x1A04,
        data3: 0x11D3,
        data4: [0x9A, 0x73, 0x00, 0x00, 0xF8, 0x1E, 0xF3, 0x2E],
    };

    const ENCODER_QUALITY: Guid = Guid {
        data1: 0x1D5B_E4B5,
        data2: 0xFA4A,
        data3: 0x452D,
        data4: [0x9C, 0xDD, 0x5D, 0xB3, 0x51, 0x05, 0xE7, 0xEB],
    };

    #[repr(C)]
    struct GdiplusStartupInput {
        gdiplus_version: u32,
        debug_event_callback: usize,
        suppress_background_thread: i32,
        suppress_external_codecs: i32,
    }

    #[repr(C)]
    struct EncoderParameter {
        guid: Guid,
        number_of_values: u32,
        value_type: u32,
        value: *const u32,
    }

    #[repr(C)]
    struct EncoderParameters {
        count: u32,
        parameter: [EncoderParameter; 1],
    }

    #[link(name = "user32")]
    extern "system" {
        fn SetProcessDPIAware() -> i32;
        fn GetSystemMetrics(n_index: i32) -> i32;
        fn GetDC(hwnd: isize) -> isize;
        fn ReleaseDC(hwnd: isize, hdc: isize) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateCompatibleDC(hdc: isize) -> isize;
        fn CreateCompatibleBitmap(hdc: isize, cx: i32, cy: i32) -> isize;
        fn SelectObject(hdc: isize, h: isize) -> isize;
        fn BitBlt(
            hdc_dest: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            hdc_src: isize,
            x1: i32,
            y1: i32,
            rop: u32,
        ) -> i32;
        fn DeleteObject(ho: isize) -> i32;
        fn DeleteDC(hdc: isize) -> i32;
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CreateStreamOnHGlobal(
            h_global: isize,
            f_delete_on_release: i32,
            ppstm: *mut *mut c_void,
        ) -> i32;
        fn GetHGlobalFromStream(pstm: *mut c_void, phglobal: *mut isize) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalLock(h_mem: isize) -> *const u8;
        fn GlobalUnlock(h_mem: isize) -> i32;
        fn GlobalSize(h_mem: isize) -> usize;
    }

    #[link(name = "gdiplus")]
    extern "system" {
        fn GdiplusStartup(
            token: *mut usize,
            input: *const GdiplusStartupInput,
            output: *mut c_void,
        ) -> i32;
        fn GdiplusShutdown(token: usize);
        fn GdipCreateBitmapFromHBITMAP(
            hbm: isize,
            hpal: isize,
            bitmap: *mut *mut c_void,
        ) -> i32;
        fn GdipCreateBitmapFromScan0(
            width: i32,
            height: i32,
            stride: i32,
            format: i32,
            scan0: *mut u8,
            bitmap: *mut *mut c_void,
        ) -> i32;
        fn GdipGetImageGraphicsContext(
            image: *mut c_void,
            graphics: *mut *mut c_void,
        ) -> i32;
        fn GdipSetInterpolationMode(graphics: *mut c_void, mode: i32) -> i32;
        fn GdipDrawImageRectI(
            graphics: *mut c_void,
            image: *mut c_void,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
        ) -> i32;
        fn GdipSaveImageToStream(
            image: *mut c_void,
            stream: *mut c_void,
            clsid_encoder: *const Guid,
            encoder_params: *const EncoderParameters,
        ) -> i32;
        fn GdipDisposeImage(image: *mut c_void) -> i32;
        fn GdipDeleteGraphics(graphics: *mut c_void) -> i32;
    }

    fn base64_encode(input: &[u8]) -> String {
        const TABLE: &[u8; 64] =
            b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
        for chunk in input.chunks(3) {
            let b0 = chunk[0] as u32;
            let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
            let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
            let triple = (b0 << 16) | (b1 << 8) | b2;
            out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
            if chunk.len() > 1 {
                out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
            } else {
                out.push('=');
            }
            if chunk.len() > 2 {
                out.push(TABLE[(triple & 0x3F) as usize] as char);
            } else {
                out.push('=');
            }
        }
        out
    }

    unsafe fn release_istream(stream: *mut c_void) {
        if stream.is_null() {
            return;
        }
        let vtbl = *(stream as *const *const usize);
        let release_fn: extern "system" fn(*mut c_void) -> u32 =
            std::mem::transmute(*vtbl.add(2));
        release_fn(stream);
    }

    unsafe fn capture_jpeg_bytes(max_width: i32, quality: u32) -> Option<Vec<u8>> {
        let sw = GetSystemMetrics(SM_CXSCREEN);
        let sh = GetSystemMetrics(SM_CYSCREEN);
        if sw <= 0 || sh <= 0 {
            return None;
        }
        let hdc_screen = GetDC(0);
        if hdc_screen == 0 {
            return None;
        }
        let hdc_mem = CreateCompatibleDC(hdc_screen);
        let hbm = CreateCompatibleBitmap(hdc_screen, sw, sh);
        if hdc_mem == 0 || hbm == 0 {
            if hbm != 0 {
                DeleteObject(hbm);
            }
            if hdc_mem != 0 {
                DeleteDC(hdc_mem);
            }
            ReleaseDC(0, hdc_screen);
            return None;
        }

        let old_obj = SelectObject(hdc_mem, hbm);
        let blt_ok = BitBlt(hdc_mem, 0, 0, sw, sh, hdc_screen, 0, 0, SRCCOPY);
        SelectObject(hdc_mem, old_obj);
        DeleteDC(hdc_mem);
        ReleaseDC(0, hdc_screen);

        if blt_ok == 0 {
            DeleteObject(hbm);
            return None;
        }

        let mut src_bmp: *mut c_void = ptr::null_mut();
        let st = GdipCreateBitmapFromHBITMAP(hbm, 0, &mut src_bmp);
        DeleteObject(hbm);
        if st != 0 || src_bmp.is_null() {
            return None;
        }

        let target_w = max_width.clamp(320, 1920).min(sw);
        let target_h = (((sh as f64) * (target_w as f64) / (sw as f64)).round() as i32).max(180);

        let mut dst_bmp: *mut c_void = ptr::null_mut();
        let mut graphics: *mut c_void = ptr::null_mut();
        let mut save_img = src_bmp;

        if target_w < sw {
            if GdipCreateBitmapFromScan0(
                target_w,
                target_h,
                0,
                PIXEL_FORMAT_24BPP_RGB,
                ptr::null_mut(),
                &mut dst_bmp,
            ) == 0
                && !dst_bmp.is_null()
            {
                if GdipGetImageGraphicsContext(dst_bmp, &mut graphics) == 0 && !graphics.is_null() {
                    let _ = GdipSetInterpolationMode(graphics, INTERPOLATION_MODE_BILINEAR);
                    if GdipDrawImageRectI(graphics, src_bmp, 0, 0, target_w, target_h) == 0 {
                        save_img = dst_bmp;
                    }
                    GdipDeleteGraphics(graphics);
                }
            }
        }

        let mut stream: *mut c_void = ptr::null_mut();
        let mut jpeg_out: Option<Vec<u8>> = None;
        if CreateStreamOnHGlobal(0, 1, &mut stream) == 0 && !stream.is_null() {
            let q_val: u32 = quality.clamp(30, 90);
            let params = EncoderParameters {
                count: 1,
                parameter: [EncoderParameter {
                    guid: ENCODER_QUALITY,
                    number_of_values: 1,
                    value_type: ENCODER_PARAM_TYPE_LONG,
                    value: &q_val as *const u32,
                }],
            };
            if GdipSaveImageToStream(save_img, stream, &CLSID_JPEG, &params) == 0 {
                let mut hglobal: isize = 0;
                if GetHGlobalFromStream(stream, &mut hglobal) == 0 && hglobal != 0 {
                    let size = GlobalSize(hglobal);
                    let ptr_data = GlobalLock(hglobal);
                    if !ptr_data.is_null() && size > 0 {
                        jpeg_out = Some(slice::from_raw_parts(ptr_data, size).to_vec());
                        GlobalUnlock(hglobal);
                    }
                }
            }
            release_istream(stream);
        }

        if !dst_bmp.is_null() {
            GdipDisposeImage(dst_bmp);
        }
        GdipDisposeImage(src_bmp);
        jpeg_out
    }

    pub fn run_capture_cli(stream_mode: bool, max_width: i32, quality: u32, interval_ms: u64) {
        unsafe {
            let _ = SetProcessDPIAware();
            let input = GdiplusStartupInput {
                gdiplus_version: 1,
                debug_event_callback: 0,
                suppress_background_thread: 0,
                suppress_external_codecs: 0,
            };
            let mut token: usize = 0;
            if GdiplusStartup(&mut token, &input, ptr::null_mut()) != 0 {
                return;
            }
            let stdout = io::stdout();
            let mut out = stdout.lock();
            let interval = Duration::from_millis(interval_ms.clamp(60, 1000));
            loop {
                let started = Instant::now();
                if let Some(bytes) = capture_jpeg_bytes(max_width, quality) {
                    let b64 = base64_encode(&bytes);
                    if out.write_all(b64.as_bytes()).is_err()
                        || out.write_all(b"\n").is_err()
                        || out.flush().is_err()
                    {
                        break;
                    }
                }
                if !stream_mode {
                    break;
                }
                let elapsed = started.elapsed();
                if elapsed < interval {
                    thread::sleep(interval - elapsed);
                }
            }
            GdiplusShutdown(token);
        }
    }
}

#[cfg(target_os = "windows")]
mod win_hotkeys {
    use std::io::Write;
    use std::net::{SocketAddr, TcpStream};
    use std::thread;
    use std::time::Duration;
    use tao::event_loop::EventLoopProxy;

    use crate::{UserEvent, HOST_PORT};

    const MOD_ALT: u32 = 0x0001;
    const MOD_CONTROL: u32 = 0x0002;
    const MOD_NOREPEAT: u32 = 0x4000;
    const WM_HOTKEY: u32 = 0x0312;
    const VK_K: u32 = 0x4B;
    const VK_V: u32 = 0x56;
    const ID_TOGGLE_WIN: i32 = 1;
    const ID_SEND_CLIP: i32 = 2;

    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    struct Msg {
        hwnd: isize,
        message: u32,
        w_param: usize,
        l_param: isize,
        time: u32,
        pt: Point,
        l_private: u32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn RegisterHotKey(hwnd: isize, id: i32, fs_modifiers: u32, vk: u32) -> i32;
        fn GetMessageW(lp_msg: *mut Msg, hwnd: isize, min: u32, max: u32) -> i32;
    }

    fn trigger_send_current_clipboard() {
        let addr: SocketAddr = ([127, 0, 0, 1], HOST_PORT).into();
        if let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_millis(800)) {
            let req = format!(
                "POST /api/send-current-clipboard HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                HOST_PORT
            );
            let _ = s.write_all(req.as_bytes());
        }
    }

    pub fn spawn(proxy: EventLoopProxy<UserEvent>) {
        thread::spawn(move || unsafe {
            let _ = RegisterHotKey(0, ID_TOGGLE_WIN, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_K);
            let _ = RegisterHotKey(0, ID_SEND_CLIP, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_V);
            let mut msg = Msg {
                hwnd: 0,
                message: 0,
                w_param: 0,
                l_param: 0,
                time: 0,
                pt: Point { x: 0, y: 0 },
                l_private: 0,
            };
            while GetMessageW(&mut msg as *mut Msg, 0, 0, 0) > 0 {
                if msg.message == WM_HOTKEY {
                    match msg.w_param as i32 {
                        ID_TOGGLE_WIN => {
                            let _ = proxy.send_event(UserEvent::HotkeyToggleWindow);
                        }
                        ID_SEND_CLIP => {
                            trigger_send_current_clipboard();
                        }
                        _ => {}
                    }
                }
            }
        });
    }
}

fn is_host_listening() -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], HOST_PORT).into();
    TcpStream::connect_timeout(&addr, Duration::from_millis(120)).is_ok()
}

fn find_server_script() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("pc-host").join("server.mjs"));
            if let Some(parent) = dir.parent() {
                candidates.push(parent.join("pc-host").join("server.mjs"));
                if let Some(grand) = parent.parent() {
                    candidates.push(grand.join("pc-host").join("server.mjs"));
                }
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("pc-host").join("server.mjs"));
        candidates.push(cwd.join("..").join("pc-host").join("server.mjs"));
    }
    candidates.into_iter().find(|p| p.is_file())
}

fn find_node_binary() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let bundled = dir.join("runtime").join("node.exe");
            if bundled.is_file() {
                return bundled;
            }
            let beside = dir.join("node.exe");
            if beside.is_file() {
                return beside;
            }
            if let Some(parent) = dir.parent() {
                let parent_bundled = parent.join("runtime").join("node.exe");
                if parent_bundled.is_file() {
                    return parent_bundled;
                }
            }
        }
    }
    PathBuf::from("node")
}

fn webview_data_dir() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local).join("Kairo").join("WebView2");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    std::env::temp_dir().join("Kairo-WebView2")
}

fn start_local_host_if_needed() -> Option<Child> {
    if is_host_listening() {
        return None;
    }
    let script = find_server_script()?;
    let script_dir = script.parent()?.to_path_buf();
    let node_bin = find_node_binary();

    let mut cmd = Command::new(&node_bin);
    cmd.arg(&script)
        .current_dir(&script_dir)
        .env("MINTU_TRAY_ACTIVE", "1");
    if let Ok(exe_path) = std::env::current_exe() {
        cmd.env("KAIRO_EXE_PATH", exe_path);
    }
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let child = cmd.spawn().ok()?;
    let deadline = Instant::now() + Duration::from_secs(6);
    while Instant::now() < deadline {
        if is_host_listening() {
            break;
        }
        thread::sleep(Duration::from_millis(80));
    }
    Some(child)
}

fn allow_lan_firewall() {
    let ps_cmd = "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -Command \"netsh advfirewall firewall delete rule name=\\\"Kairo LAN TCP\\\" 2>$null; netsh advfirewall firewall delete rule name=\\\"Kairo LAN UDP\\\" 2>$null; netsh advfirewall firewall add rule name=\\\"Kairo LAN TCP\\\" dir=in action=allow protocol=TCP localport=48101,48102 profile=private,domain; netsh advfirewall firewall add rule name=\\\"Kairo LAN UDP\\\" dir=in action=allow protocol=UDP localport=48100 profile=private,domain\"'";
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_cmd]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let _ = cmd.spawn();
}

fn percent_encode_filename(name: &str) -> String {
    let mut out = String::with_capacity(name.len() * 2);
    for b in name.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

/// Handles `Kairo.exe --send-file <path>` invoked from Windows Explorer right-click menu.
fn send_file_cli(file_path: &Path) -> bool {
    if !file_path.is_file() {
        return false;
    }
    let bytes = match fs::read(file_path) {
        Ok(b) if b.len() <= 100 * 1024 * 1024 => b,
        _ => return false,
    };
    let fname = file_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("shared-file.bin");
    let encoded_name = percent_encode_filename(fname);

    let addr: SocketAddr = ([127, 0, 0, 1], HOST_PORT).into();
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_secs(2)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let header = format!(
        "POST /api/push-file HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nX-File-Name: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        HOST_PORT,
        encoded_name,
        bytes.len()
    );
    stream.write_all(header.as_bytes()).is_ok() && stream.write_all(&bytes).is_ok()
}

fn is_autostart_enabled() -> bool {
    let mut cmd = Command::new("reg");
    cmd.args([
        "query",
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
        "/v",
        "Kairo",
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

fn set_autostart(enable: bool) -> bool {
    let mut cmd = Command::new("reg");
    if enable {
        let exe = match std::env::current_exe() {
            Ok(p) => p.to_string_lossy().to_string(),
            Err(_) => return false,
        };
        let quoted = format!("\"{}\"", exe);
        cmd.args([
            "add",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
            "/v",
            "Kairo",
            "/t",
            "REG_SZ",
            "/d",
            &quoted,
            "/f",
        ]);
    } else {
        cmd.args([
            "delete",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
            "/v",
            "Kairo",
            "/f",
        ]);
    }
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

fn is_context_menu_enabled() -> bool {
    let mut cmd = Command::new("reg");
    cmd.args(["query", r"HKCU\Software\Classes\*\shell\KairoSend"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

fn set_context_menu(enable: bool) -> bool {
    if !enable {
        let mut del = Command::new("reg");
        del.args(["delete", r"HKCU\Software\Classes\*\shell\KairoSend", "/f"]);
        #[cfg(target_os = "windows")]
        del.creation_flags(CREATE_NO_WINDOW);
        return del.output().map(|o| o.status.success()).unwrap_or(false);
    }
    let exe = match std::env::current_exe() {
        Ok(p) => p.to_string_lossy().to_string(),
        Err(_) => return false,
    };
    let label_ok = {
        let mut c = Command::new("reg");
        c.args([
            "add",
            r"HKCU\Software\Classes\*\shell\KairoSend",
            "/ve",
            "/t",
            "REG_SZ",
            "/d",
            "Send to Phone (Kairo)",
            "/f",
        ]);
        #[cfg(target_os = "windows")]
        c.creation_flags(CREATE_NO_WINDOW);
        c.output().map(|o| o.status.success()).unwrap_or(false)
    };
    let cmd_val = format!("\"{}\" --send-file \"%1\"", exe);
    let cmd_ok = {
        let mut c = Command::new("reg");
        c.args([
            "add",
            r"HKCU\Software\Classes\*\shell\KairoSend\command",
            "/ve",
            "/t",
            "REG_SZ",
            "/d",
            &cmd_val,
            "/f",
        ]);
        #[cfg(target_os = "windows")]
        c.creation_flags(CREATE_NO_WINDOW);
        c.output().map(|o| o.status.success()).unwrap_or(false)
    };
    label_ok && cmd_ok
}

fn main() -> wry::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 3 && args[1] == "--send-file" {
        let _ = send_file_cli(Path::new(&args[2]));
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    if args.len() >= 2 && (args[1] == "--capture-frame" || args[1] == "--capture-stream") {
        let max_w = args.get(2).and_then(|s| s.parse::<i32>().ok()).unwrap_or(960);
        let qual = args.get(3).and_then(|s| s.parse::<u32>().ok()).unwrap_or(52);
        let iv_ms = args.get(4).and_then(|s| s.parse::<u64>().ok()).unwrap_or(140);
        win_capture::run_capture_cli(args[1] == "--capture-stream", max_w, qual, iv_ms);
        return Ok(());
    }

    let mut host_child = start_local_host_if_needed();

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let tray_menu = Menu::new();
    let item_open = MenuItem::new("Open Kairo", true, None);
    let item_autostart = CheckMenuItem::new("Start with Windows", true, is_autostart_enabled(), None);
    let item_ctx = CheckMenuItem::new(
        "Explorer Right-Click: Send to Phone",
        true,
        is_context_menu_enabled(),
        None,
    );
    let item_fw = MenuItem::new("Allow LAN in Windows Firewall", true, None);
    let item_quit = MenuItem::new("Quit", true, None);
    let _ = tray_menu.append(&item_open);
    let _ = tray_menu.append(&item_autostart);
    let _ = tray_menu.append(&item_ctx);
    let _ = tray_menu.append(&item_fw);
    let _ = tray_menu.append(&PredefinedMenuItem::separator());
    let _ = tray_menu.append(&item_quit);

    let open_id = item_open.id().clone();
    let autostart_id = item_autostart.id().clone();
    let ctx_id = item_ctx.id().clone();
    let fw_id = item_fw.id().clone();
    let quit_id = item_quit.id().clone();

    let proxy_menu = proxy.clone();
    MenuEvent::set_event_handler(Some(move |ev: MenuEvent| {
        if ev.id == open_id {
            let _ = proxy_menu.send_event(UserEvent::MenuOpen);
        } else if ev.id == autostart_id {
            let _ = proxy_menu.send_event(UserEvent::MenuToggleAutoStart);
        } else if ev.id == ctx_id {
            let _ = proxy_menu.send_event(UserEvent::MenuToggleContextMenu);
        } else if ev.id == fw_id {
            let _ = proxy_menu.send_event(UserEvent::MenuAllowFirewall);
        } else if ev.id == quit_id {
            let _ = proxy_menu.send_event(UserEvent::MenuQuit);
        }
    }));

    let proxy_tray = proxy.clone();
    TrayIconEvent::set_event_handler(Some(move |ev: TrayIconEvent| {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = ev
        {
            let _ = proxy_tray.send_event(UserEvent::TrayClick);
        }
    }));

    let tray_icon_img = TrayIconData::from_rgba(ICON_32_RGBA.to_vec(), 32, 32).ok();
    let _tray = tray_icon_img.and_then(|icon| {
        TrayIconBuilder::new()
            .with_menu(Box::new(tray_menu))
            .with_tooltip("Kairo")
            .with_icon(icon)
            .build()
            .ok()
    });

    let win_icon = WindowIcon::from_rgba(ICON_32_RGBA.to_vec(), 32, 32).ok();

    let window = WindowBuilder::new()
        .with_title("Kairo")
        .with_window_icon(win_icon)
        .with_inner_size(LogicalSize::new(1120.0, 680.0))
        .with_min_inner_size(LogicalSize::new(960.0, 600.0))
        .build(&event_loop)
        .expect("Failed to create Kairo window");

    let mut web_context = WebContext::new(Some(webview_data_dir()));
    let _webview = WebViewBuilder::with_web_context(&mut web_context)
        .with_url(HOST_URL)
        .with_devtools(cfg!(debug_assertions))
        .with_navigation_handler(|uri: String| {
            uri.starts_with("http://127.0.0.1:48102/")
                || uri == "http://127.0.0.1:48102"
                || uri.starts_with("blob:http://127.0.0.1:48102/")
        })
        .build(&window)?;

    #[cfg(target_os = "windows")]
    win_hotkeys::spawn(proxy.clone());

    let mut is_shown = true;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::UserEvent(UserEvent::TrayClick) | Event::UserEvent(UserEvent::MenuOpen) => {
                window.set_visible(true);
                window.set_minimized(false);
                window.set_focus();
                is_shown = true;
            }
            Event::UserEvent(UserEvent::HotkeyToggleWindow) => {
                if is_shown {
                    window.set_visible(false);
                    is_shown = false;
                } else {
                    window.set_visible(true);
                    window.set_minimized(false);
                    window.set_focus();
                    is_shown = true;
                }
            }
            Event::UserEvent(UserEvent::MenuToggleAutoStart) => {
                let next = !is_autostart_enabled();
                if set_autostart(next) {
                    item_autostart.set_checked(next);
                }
            }
            Event::UserEvent(UserEvent::MenuToggleContextMenu) => {
                let next = !is_context_menu_enabled();
                if set_context_menu(next) {
                    item_ctx.set_checked(next);
                }
            }
            Event::UserEvent(UserEvent::MenuAllowFirewall) => {
                allow_lan_firewall();
            }
            Event::UserEvent(UserEvent::MenuQuit) => {
                *control_flow = ControlFlow::Exit;
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                window.set_visible(false);
                is_shown = false;
            }
            Event::LoopDestroyed => {
                if let Some(mut child) = host_child.take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
            _ => {}
        }
    });
}
