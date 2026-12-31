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
