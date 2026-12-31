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
fn base64_encode_bytes(input: &[u8]) -> String {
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

#[cfg(target_os = "windows")]
mod win_capture {
    use std::ffi::c_void;
    use std::io::{self, Write};
    use std::ptr;
    use std::slice;
    use std::thread;
    use std::time::{Duration, Instant};

    use crate::base64_encode_bytes;

    const SM_CXSCREEN: i32 = 0;
    const SM_CYSCREEN: i32 = 1;
    const SRCCOPY: u32 = 0x00CC_0020;
    const PIXEL_FORMAT_24BPP_RGB: i32 = 0x0002_1808;
    const INTERPOLATION_MODE_BILINEAR: i32 = 3;
    const ENCODER_PARAM_TYPE_LONG: u32 = 4;
    const MONITORINFOF_PRIMARY: u32 = 1;

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct Rect {
        pub left: i32,
        pub top: i32,
        pub right: i32,
        pub bottom: i32,
    }

    #[repr(C)]
    struct MonitorInfo {
        cb_size: u32,
        rc_monitor: Rect,
        rc_work: Rect,
        dw_flags: u32,
    }

    #[derive(Clone)]
    pub struct MonitorRect {
        pub index: usize,
        pub x: i32,
        pub y: i32,
        pub width: i32,
        pub height: i32,
        pub primary: bool,
    }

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

    type MonitorEnumProc = extern "system" fn(isize, isize, *mut Rect, isize) -> i32;

    #[link(name = "user32")]
    extern "system" {
        pub fn SetProcessDPIAware() -> i32;
        fn GetSystemMetrics(n_index: i32) -> i32;
        fn GetDC(hwnd: isize) -> isize;
        fn ReleaseDC(hwnd: isize, hdc: isize) -> i32;
        fn EnumDisplayMonitors(
            hdc: isize,
            lprc_clip: *const Rect,
            lpfn_enum: MonitorEnumProc,
            dw_data: isize,
        ) -> i32;
        fn GetMonitorInfoW(h_monitor: isize, lpmi: *mut MonitorInfo) -> i32;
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

    extern "system" fn enum_mon_cb(
        hmon: isize,
        _hdc: isize,
        _rect: *mut Rect,
        data: isize,
    ) -> i32 {
        unsafe {
            let list = &mut *(data as *mut Vec<MonitorRect>);
            let mut mi = MonitorInfo {
                cb_size: std::mem::size_of::<MonitorInfo>() as u32,
                rc_monitor: Rect { left: 0, top: 0, right: 0, bottom: 0 },
                rc_work: Rect { left: 0, top: 0, right: 0, bottom: 0 },
                dw_flags: 0,
            };
            if GetMonitorInfoW(hmon, &mut mi) != 0 {
                let w = mi.rc_monitor.right - mi.rc_monitor.left;
                let h = mi.rc_monitor.bottom - mi.rc_monitor.top;
                if w > 0 && h > 0 {
                    list.push(MonitorRect {
                        index: list.len(),
                        x: mi.rc_monitor.left,
                        y: mi.rc_monitor.top,
                        width: w,
                        height: h,
                        primary: (mi.dw_flags & MONITORINFOF_PRIMARY) != 0,
                    });
                }
            }
        }
        1
    }

    pub fn enumerate_monitors() -> Vec<MonitorRect> {
        unsafe {
            let _ = SetProcessDPIAware();
            let mut list: Vec<MonitorRect> = Vec::new();
            let _ = EnumDisplayMonitors(
                0,
                ptr::null(),
                enum_mon_cb,
                &mut list as *mut Vec<MonitorRect> as isize,
            );
            if list.is_empty() {
                let sw = GetSystemMetrics(SM_CXSCREEN).max(640);
                let sh = GetSystemMetrics(SM_CYSCREEN).max(480);
                list.push(MonitorRect {
                    index: 0,
                    x: 0,
                    y: 0,
                    width: sw,
                    height: sh,
                    primary: true,
                });
            } else {
                list.sort_by_key(|m| if m.primary { 0 } else { 1 });
                for (i, m) in list.iter_mut().enumerate() {
                    m.index = i;
                }
            }
            list
        }
    }

    pub fn run_list_monitors_cli() {
        let mons = enumerate_monitors();
        let mut json = String::from("[");
        for (i, m) in mons.iter().enumerate() {
            if i > 0 {
                json.push(',');
            }
            json.push_str(&format!(
                "{{\"index\":{},\"name\":\"Monitor {}{}\",\"x\":{},\"y\":{},\"width\":{},\"height\":{},\"primary\":{}}}",
                m.index,
                m.index + 1,
                if m.primary { " (Primary)" } else { "" },
                m.x,
                m.y,
                m.width,
                m.height,
                if m.primary { "true" } else { "false" }
            ));
        }
        json.push_str("]\n");
        let _ = io::stdout().write_all(json.as_bytes());
        let _ = io::stdout().flush();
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

    fn fnv1a_hash(data: &[u8]) -> u64 {
        let mut h: u64 = 0xcbf2_9ce4_8422_2325;
        let step = (data.len() / 512).max(1);
        let mut i = 0;
        while i < data.len() {
            h ^= data[i] as u64;
            h = h.wrapping_mul(0x0000_0100_0000_01b3);
            i += step;
        }
        h ^ (data.len() as u64)
    }

    unsafe fn capture_jpeg_bytes(mon: &MonitorRect, max_width: i32, quality: u32) -> Option<Vec<u8>> {
        let sw = mon.width;
        let sh = mon.height;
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
        let blt_ok = BitBlt(hdc_mem, 0, 0, sw, sh, hdc_screen, mon.x, mon.y, SRCCOPY);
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

    pub fn run_capture_cli(
        stream_mode: bool,
        max_width: i32,
        quality: u32,
        interval_ms: u64,
        monitor_idx: usize,
    ) {
        let mons = enumerate_monitors();
        let mon = mons.get(monitor_idx).unwrap_or(&mons[0]).clone();
        unsafe {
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
            let interval = Duration::from_millis(interval_ms.clamp(33, 1000));
            let mut last_hash: u64 = 0;
            let mut last_sent = Instant::now() - Duration::from_secs(10);
            loop {
                let started = Instant::now();
                if let Some(bytes) = capture_jpeg_bytes(&mon, max_width, quality) {
                    let h = fnv1a_hash(&bytes);
                    let force_keyframe = last_sent.elapsed() >= Duration::from_millis(1800);
                    if !stream_mode || h != last_hash || force_keyframe {
                        last_hash = h;
                        last_sent = Instant::now();
                        let b64 = base64_encode_bytes(&bytes);
                        if out.write_all(b64.as_bytes()).is_err()
                            || out.write_all(b"\n").is_err()
                            || out.flush().is_err()
                        {
                            break;
                        }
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
mod win_audio {
    use std::ffi::c_void;
    use std::io::{self, Write};
    use std::ptr;
    use std::slice;
    use std::thread;
    use std::time::Duration;

    use crate::base64_encode_bytes;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    const CLSID_MMDEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xBCDE_0395,
        data2: 0xE52F,
        data3: 0x467C,
        data4: [0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E],
    };
    const IID_IMMDEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xA956_64D2,
        data2: 0x9614,
        data3: 0x4F35,
        data4: [0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6],
    };
    const IID_IAUDIO_CLIENT: Guid = Guid {
        data1: 0x1CB9_AD4C,
        data2: 0xDBFA,
        data3: 0x4C32,
        data4: [0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2],
    };
    const IID_IAUDIO_CAPTURE_CLIENT: Guid = Guid {
        data1: 0xC8AD_BD64,
        data2: 0xE71E,
        data3: 0x48A0,
        data4: [0xA4, 0xDE, 0x18, 0x5C, 0x39, 0x5C, 0xD3, 0x17],
    };

    const CLSCTX_ALL: u32 = 23;
    const AUDCLNT_SHAREMODE_SHARED: u32 = 0;
    const AUDCLNT_STREAMFLAGS_LOOPBACK: u32 = 0x0002_0000;
    const AUDCLNT_BUFFERFLAGS_SILENT: u32 = 0x0000_0002;
    const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
    const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;

    #[repr(C, packed)]
    struct WaveFormatEx {
        w_format_tag: u16,
        n_channels: u16,
        n_samples_per_sec: u32,
        n_avg_bytes_per_sec: u32,
        n_block_align: u16,
        w_bits_per_sample: u16,
        cb_size: u16,
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_coinit: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    unsafe fn com_release(obj: *mut c_void) {
        if obj.is_null() {
            return;
        }
        let vtbl = *(obj as *const *const usize);
        let f: extern "system" fn(*mut c_void) -> u32 = std::mem::transmute(*vtbl.add(2));
        f(obj);
    }

    pub fn run_audio_loopback_cli() {
        unsafe {
            let _ = CoInitializeEx(ptr::null_mut(), 0);
            let mut enumerator: *mut c_void = ptr::null_mut();
            if CoCreateInstance(
                &CLSID_MMDEVICE_ENUMERATOR,
                ptr::null_mut(),
                CLSCTX_ALL,
                &IID_IMMDEVICE_ENUMERATOR,
                &mut enumerator,
            ) < 0
                || enumerator.is_null()
            {
                CoUninitialize();
                return;
            }

            // IMMDeviceEnumerator::GetDefaultAudioEndpoint (vtable index 4)
            let mut device: *mut c_void = ptr::null_mut();
            let enum_vtbl = *(enumerator as *const *const usize);
            let get_default: extern "system" fn(*mut c_void, u32, u32, *mut *mut c_void) -> i32 =
                std::mem::transmute(*enum_vtbl.add(4));
            if get_default(enumerator, 0 /* eRender */, 0 /* eConsole */, &mut device) < 0
                || device.is_null()
            {
                com_release(enumerator);
                CoUninitialize();
                return;
            }

            // IMMDevice::Activate (vtable index 3)
            let mut audio_client: *mut c_void = ptr::null_mut();
            let dev_vtbl = *(device as *const *const usize);
            let activate: extern "system" fn(
                *mut c_void,
                *const Guid,
                u32,
                *mut c_void,
                *mut *mut c_void,
            ) -> i32 = std::mem::transmute(*dev_vtbl.add(3));
            if activate(
                device,
                &IID_IAUDIO_CLIENT,
                CLSCTX_ALL,
                ptr::null_mut(),
                &mut audio_client,
            ) < 0
                || audio_client.is_null()
            {
                com_release(device);
                com_release(enumerator);
                CoUninitialize();
                return;
            }

            let ac_vtbl = *(audio_client as *const *const usize);
            // IAudioClient::GetMixFormat (vtable index 8)
            let mut mix_fmt_ptr: *mut WaveFormatEx = ptr::null_mut();
            let get_mix: extern "system" fn(*mut c_void, *mut *mut WaveFormatEx) -> i32 =
                std::mem::transmute(*ac_vtbl.add(8));
            if get_mix(audio_client, &mut mix_fmt_ptr) < 0 || mix_fmt_ptr.is_null() {
                com_release(audio_client);
                com_release(device);
                com_release(enumerator);
                CoUninitialize();
                return;
            }

            let src_rate = ptr::read_unaligned(ptr::addr_of!((*mix_fmt_ptr).n_samples_per_sec)) as usize;
            let src_ch = ptr::read_unaligned(ptr::addr_of!((*mix_fmt_ptr).n_channels)) as usize;
            let src_bits = ptr::read_unaligned(ptr::addr_of!((*mix_fmt_ptr).w_bits_per_sample));
            let fmt_tag = ptr::read_unaligned(ptr::addr_of!((*mix_fmt_ptr).w_format_tag));
            let is_float = fmt_tag == WAVE_FORMAT_IEEE_FLOAT || (fmt_tag == WAVE_FORMAT_EXTENSIBLE && src_bits == 32);

            // IAudioClient::Initialize (vtable index 3)
            let init_fn: extern "system" fn(
                *mut c_void,
                u32,
                u32,
                i64,
                i64,
                *const WaveFormatEx,
                *const Guid,
            ) -> i32 = std::mem::transmute(*ac_vtbl.add(3));
            let hr_init = init_fn(
                audio_client,
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK,
                2_000_000, // 200ms buffer
                0,
                mix_fmt_ptr,
                ptr::null(),
            );
            CoTaskMemFree(mix_fmt_ptr as *mut c_void);
            if hr_init < 0 {
                com_release(audio_client);
                com_release(device);
                com_release(enumerator);
                CoUninitialize();
                return;
            }

            // IAudioClient::GetService (vtable index 14)
            let mut capture_client: *mut c_void = ptr::null_mut();
            let get_svc: extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> i32 =
                std::mem::transmute(*ac_vtbl.add(14));
            if get_svc(audio_client, &IID_IAUDIO_CAPTURE_CLIENT, &mut capture_client) < 0
                || capture_client.is_null()
            {
                com_release(audio_client);
                com_release(device);
                com_release(enumerator);
                CoUninitialize();
                return;
            }

            // IAudioClient::Start (vtable index 10)
            let start_fn: extern "system" fn(*mut c_void) -> i32 =
                std::mem::transmute(*ac_vtbl.add(10));
            let stop_fn: extern "system" fn(*mut c_void) -> i32 =
                std::mem::transmute(*ac_vtbl.add(11));
            if start_fn(audio_client) < 0 {
                com_release(capture_client);
                com_release(audio_client);
                com_release(device);
                com_release(enumerator);
                CoUninitialize();
                return;
            }

            let cap_vtbl = *(capture_client as *const *const usize);
            let get_next_pkt: extern "system" fn(*mut c_void, *mut u32) -> i32 =
                std::mem::transmute(*cap_vtbl.add(5));
            let get_buf: extern "system" fn(
                *mut c_void,
                *mut *const u8,
                *mut u32,
                *mut u32,
                *mut u64,
                *mut u64,
            ) -> i32 = std::mem::transmute(*cap_vtbl.add(3));
            let rel_buf: extern "system" fn(*mut c_void, u32) -> i32 =
                std::mem::transmute(*cap_vtbl.add(4));

            let stdout = io::stdout();
            let mut out = stdout.lock();
            let mut pcm_acc: Vec<u8> = Vec::with_capacity(4096);
            let step = (src_rate as f64 / 16000.0).max(1.0);
            let mut phase: f64 = 0.0;
            let ch = src_ch.max(1);

            'outer: loop {
                thread::sleep(Duration::from_millis(25));
                let mut pkt_frames: u32 = 0;
                while get_next_pkt(capture_client, &mut pkt_frames) >= 0 && pkt_frames > 0 {
                    let mut data_ptr: *const u8 = ptr::null();
                    let mut num_frames: u32 = 0;
                    let mut flags: u32 = 0;
                    let mut dev_pos: u64 = 0;
                    let mut qpc_pos: u64 = 0;
                    if get_buf(
                        capture_client,
                        &mut data_ptr,
                        &mut num_frames,
                        &mut flags,
                        &mut dev_pos,
                        &mut qpc_pos,
                    ) < 0
                    {
                        break;
                    }
                    let nf = num_frames as usize;
                    let silent = (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data_ptr.is_null();
                    if !silent && nf > 0 {
                        if is_float {
                            let floats = slice::from_raw_parts(data_ptr as *const f32, nf * ch);
                            while (phase as usize) < nf {
                                let idx = phase as usize;
                                let mut sum = 0.0f32;
                                for c in 0..ch {
                                    sum += floats[idx * ch + c];
                                }
                                let mono = (sum / (ch as f32)).clamp(-1.0, 1.0);
                                let s16 = (mono * 32767.0) as i16;
                                pcm_acc.extend_from_slice(&s16.to_le_bytes());
                                phase += step;
                            }
                            phase -= nf as f64;
                        } else if src_bits == 16 {
                            let ints = slice::from_raw_parts(data_ptr as *const i16, nf * ch);
                            while (phase as usize) < nf {
                                let idx = phase as usize;
                                let mut sum = 0i32;
                                for c in 0..ch {
                                    sum += ints[idx * ch + c] as i32;
                                }
                                let s16 = (sum / (ch as i32)).clamp(-32768, 32767) as i16;
                                pcm_acc.extend_from_slice(&s16.to_le_bytes());
                                phase += step;
                            }
                            phase -= nf as f64;
                        }
                    }
                    let _ = rel_buf(capture_client, num_frames);

                    // Emit ~100ms chunks (1600 samples = 3200 bytes)
                    while pcm_acc.len() >= 3200 {
                        let chunk: Vec<u8> = pcm_acc.drain(..3200).collect();
                        let b64 = base64_encode_bytes(&chunk);
                        if out.write_all(b64.as_bytes()).is_err()
                            || out.write_all(b"\n").is_err()
                            || out.flush().is_err()
                        {
                            break 'outer;
                        }
                    }
                }
            }

            let _ = stop_fn(audio_client);
            com_release(capture_client);
            com_release(audio_client);
            com_release(device);
            com_release(enumerator);
            CoUninitialize();
        }
    }
}

#[cfg(target_os = "windows")]
mod win_annotate {
    use std::io::{self, BufRead};
    use std::ptr;
    use std::sync::{Mutex, OnceLock};
    use std::thread;

    use crate::win_capture::{enumerate_monitors, Rect};

    const WS_POPUP: u32 = 0x8000_0000;
    const WS_VISIBLE: u32 = 0x1000_0000;
    const WS_EX_TOPMOST: u32 = 0x0000_0008;
    const WS_EX_TRANSPARENT: u32 = 0x0000_0020;
    const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
    const WS_EX_LAYERED: u32 = 0x0008_0000;
    const WS_EX_NOACTIVATE: u32 = 0x0800_0000;
    const LWA_COLORKEY: u32 = 0x0000_0001;
    const WM_PAINT: u32 = 0x000F;
    const WM_DESTROY: u32 = 0x0002;
    const WM_CLOSE: u32 = 0x0010;
    const COLORKEY_RGB: u32 = 0x0001_0203;
    const PS_SOLID: i32 = 0;

    #[derive(Clone)]
    struct Stroke {
        colorref: u32,
        points: Vec<(f32, f32)>,
    }

    static STROKES: OnceLock<Mutex<Vec<Stroke>>> = OnceLock::new();
    static OVERLAY_SIZE: OnceLock<(i32, i32)> = OnceLock::new();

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

    #[repr(C)]
    struct PaintStruct {
        hdc: isize,
        f_erase: i32,
        rc_paint: Rect,
        f_restore: i32,
        f_inc_update: i32,
        rgb_reserved: [u8; 32],
    }

    type WndProc = extern "system" fn(isize, u32, usize, isize) -> isize;

    #[repr(C)]
    struct WndClassW {
        style: u32,
        lpfn_wnd_proc: WndProc,
        cb_cls_extra: i32,
        cb_wnd_extra: i32,
        h_instance: isize,
        h_icon: isize,
        h_cursor: isize,
        hbr_background: isize,
        lpsz_menu_name: *const u16,
        lpsz_class_name: *const u16,
    }

    #[link(name = "user32")]
    extern "system" {
        fn RegisterClassW(wc: *const WndClassW) -> u16;
        fn CreateWindowExW(
            dw_ex_style: u32,
            lp_class_name: *const u16,
            lp_window_name: *const u16,
            dw_style: u32,
            x: i32,
            y: i32,
            w: i32,
            h: i32,
            hwnd_parent: isize,
            h_menu: isize,
            h_instance: isize,
            lp_param: isize,
        ) -> isize;
        fn SetLayeredWindowAttributes(hwnd: isize, cr_key: u32, b_alpha: u8, dw_flags: u32) -> i32;
        fn DefWindowProcW(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize;
        fn BeginPaint(hwnd: isize, ps: *mut PaintStruct) -> isize;
        fn EndPaint(hwnd: isize, ps: *const PaintStruct) -> i32;
        fn FillRect(hdc: isize, lprc: *const Rect, hbr: isize) -> i32;
        fn InvalidateRect(hwnd: isize, lp_rect: *const Rect, b_erase: i32) -> i32;
        fn PostMessageW(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> i32;
        fn PostQuitMessage(exit_code: i32);
        fn GetMessageW(lp_msg: *mut Msg, hwnd: isize, min: u32, max: u32) -> i32;
        fn TranslateMessage(lp_msg: *const Msg) -> i32;
        fn DispatchMessageW(lp_msg: *const Msg) -> isize;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateSolidBrush(color: u32) -> isize;
        fn CreatePen(style: i32, width: i32, color: u32) -> isize;
        fn SelectObject(hdc: isize, obj: isize) -> isize;
        fn MoveToEx(hdc: isize, x: i32, y: i32, pt: *mut Point) -> i32;
        fn LineTo(hdc: isize, x: i32, y: i32) -> i32;
        fn DeleteObject(obj: isize) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetModuleHandleW(name: *const u16) -> isize;
    }

    fn parse_hex_colorref(hex: &str) -> u32 {
        let s = hex.trim().trim_start_matches('#');
        if s.len() == 6 {
            if let Ok(v) = u32::from_str_radix(s, 16) {
                let r = (v >> 16) & 0xFF;
                let g = (v >> 8) & 0xFF;
                let b = v & 0xFF;
                return (b << 16) | (g << 8) | r;
            }
        }
        0x0044_44EF // Default vivid red (#EF4444 in BGR)
    }

    extern "system" fn wnd_proc(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize {
        unsafe {
            match msg {
                WM_PAINT => {
                    let mut ps = PaintStruct {
                        hdc: 0,
                        f_erase: 0,
                        rc_paint: Rect { left: 0, top: 0, right: 0, bottom: 0 },
                        f_restore: 0,
                        f_inc_update: 0,
                        rgb_reserved: [0; 32],
                    };
                    let hdc = BeginPaint(hwnd, &mut ps);
                    let (ow, oh) = *OVERLAY_SIZE.get().unwrap_or(&(1920, 1080));
                    let full = Rect { left: 0, top: 0, right: ow, bottom: oh };
                    let bg = CreateSolidBrush(COLORKEY_RGB);
                    FillRect(hdc, &full, bg);
                    DeleteObject(bg);

                    if let Some(lock) = STROKES.get() {
                        if let Ok(strokes) = lock.lock() {
                            for st in strokes.iter() {
                                if st.points.len() < 2 {
                                    continue;
                                }
                                let pen = CreatePen(PS_SOLID, 5, st.colorref);
                                let old = SelectObject(hdc, pen);
                                let (x0, y0) = st.points[0];
                                MoveToEx(
                                    hdc,
                                    (x0 * ow as f32).round() as i32,
                                    (y0 * oh as f32).round() as i32,
                                    ptr::null_mut(),
                                );
                                for &(nx, ny) in st.points.iter().skip(1) {
                                    LineTo(
                                        hdc,
                                        (nx * ow as f32).round() as i32,
                                        (ny * oh as f32).round() as i32,
                                    );
                                }
                                SelectObject(hdc, old);
                                DeleteObject(pen);
                            }
                        }
                    }
                    EndPaint(hwnd, &ps);
                    0
                }
                WM_DESTROY => {
                    PostQuitMessage(0);
                    0
                }
                _ => DefWindowProcW(hwnd, msg, wparam, lparam),
            }
        }
    }

    pub fn run_overlay_cli(monitor_idx: usize) {
        let mons = enumerate_monitors();
        let mon = mons.get(monitor_idx).unwrap_or(&mons[0]).clone();
        let _ = STROKES.set(Mutex::new(Vec::new()));
        let _ = OVERLAY_SIZE.set((mon.width, mon.height));

        unsafe {
            let hinst = GetModuleHandleW(ptr::null());
            let cls: Vec<u16> = "KairoAnnotateOverlay\0".encode_utf16().collect();
            let wc = WndClassW {
                style: 0,
                lpfn_wnd_proc: wnd_proc,
                cb_cls_extra: 0,
                cb_wnd_extra: 0,
                h_instance: hinst,
                h_icon: 0,
                h_cursor: 0,
                hbr_background: 0,
                lpsz_menu_name: ptr::null(),
                lpsz_class_name: cls.as_ptr(),
            };
            let _ = RegisterClassW(&wc);
            let hwnd = CreateWindowExW(
                WS_EX_TOPMOST | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                cls.as_ptr(),
                cls.as_ptr(),
                WS_POPUP | WS_VISIBLE,
                mon.x,
                mon.y,
                mon.width,
                mon.height,
                0,
                0,
                hinst,
                0,
            );
            if hwnd == 0 {
                return;
            }
            SetLayeredWindowAttributes(hwnd, COLORKEY_RGB, 255, LWA_COLORKEY);
            InvalidateRect(hwnd, ptr::null(), 1);

            thread::spawn(move || {
                let stdin = io::stdin();
                for line in stdin.lock().lines() {
                    let Ok(l) = line else { break };
                    let t = l.trim();
                    if t == "QUIT" {
                        break;
                    } else if t == "CLEAR" {
                        if let Some(lock) = STROKES.get() {
                            if let Ok(mut v) = lock.lock() {
                                v.clear();
                            }
                        }
                        InvalidateRect(hwnd, ptr::null(), 1);
                    } else if let Some(rest) = t.strip_prefix("STROKE|") {
                        let mut parts = rest.splitn(2, '|');
                        let color = parse_hex_colorref(parts.next().unwrap_or("#EF4444"));
                        let pts_raw = parts.next().unwrap_or("");
                        let mut pts = Vec::new();
                        for pair in pts_raw.split(';') {
                            let mut xy = pair.split(',');
                            if let (Some(xs), Some(ys)) = (xy.next(), xy.next()) {
                                if let (Ok(x), Ok(y)) = (xs.parse::<f32>(), ys.parse::<f32>()) {
                                    pts.push((x.clamp(0.0, 1.0), y.clamp(0.0, 1.0)));
                                }
                            }
                        }
                        if pts.len() >= 2 {
                            if let Some(lock) = STROKES.get() {
                                if let Ok(mut v) = lock.lock() {
                                    v.push(Stroke { colorref: color, points: pts });
                                    if v.len() > 80 {
                                        v.remove(0);
                                    }
                                }
                            }
                            InvalidateRect(hwnd, ptr::null(), 1);
                        }
                    }
                }
                PostMessageW(hwnd, WM_CLOSE, 0, 0);
            });

            let mut msg = Msg {
                hwnd: 0,
                message: 0,
                w_param: 0,
                l_param: 0,
                time: 0,
                pt: Point { x: 0, y: 0 },
                l_private: 0,
            };
            while GetMessageW(&mut msg, 0, 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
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
                candidates.push(parent.join("Resources").join("pc-host").join("server.mjs"));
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
    let bin_name = if cfg!(target_os = "windows") { "node.exe" } else { "node" };
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let bundled = dir.join("runtime").join(bin_name);
            if bundled.is_file() {
                return bundled;
            }
            let beside = dir.join(bin_name);
            if beside.is_file() {
                return beside;
            }
            if let Some(parent) = dir.parent() {
                let res_bundled = parent.join("Resources").join("runtime").join(bin_name);
                if res_bundled.is_file() {
                    return res_bundled;
                }
                let parent_bundled = parent.join("runtime").join(bin_name);
                if parent_bundled.is_file() {
                    return parent_bundled;
                }
            }
        }
    }
    PathBuf::from("node")
}

fn webview_data_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local).join("Kairo").join("WebView2");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    #[cfg(target_os = "macos")]
    if let Ok(home) = std::env::var("HOME") {
        let dir = PathBuf::from(home).join("Library").join("Application Support").join("Kairo").join("WebView");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    #[cfg(target_os = "linux")]
    if let Ok(home) = std::env::var("HOME") {
        let dir = PathBuf::from(home).join(".local").join("share").join("Kairo").join("WebView");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    std::env::temp_dir().join("Kairo-WebView")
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

#[cfg(target_os = "windows")]
fn allow_lan_firewall() {
    let ps_cmd = "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -Command \"netsh advfirewall firewall delete rule name=\\\"Kairo LAN TCP\\\" 2>$null; netsh advfirewall firewall delete rule name=\\\"Kairo LAN UDP\\\" 2>$null; netsh advfirewall firewall add rule name=\\\"Kairo LAN TCP\\\" dir=in action=allow protocol=TCP localport=48101,48102 profile=private,domain; netsh advfirewall firewall add rule name=\\\"Kairo LAN UDP\\\" dir=in action=allow protocol=UDP localport=48100 profile=private,domain\"'";
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_cmd]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    let _ = cmd.spawn();
}

#[cfg(not(target_os = "windows"))]
fn allow_lan_firewall() {}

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

#[cfg(target_os = "windows")]
fn is_autostart_enabled() -> bool {
    let mut cmd = Command::new("reg");
    cmd.args([
        "query",
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
        "/v",
        "Kairo",
    ]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn is_autostart_enabled() -> bool {
    std::env::var("HOME")
        .map(|h| PathBuf::from(h).join("Library/LaunchAgents/app.kairo.desktop.plist").is_file())
        .unwrap_or(false)
}

#[cfg(target_os = "linux")]
fn is_autostart_enabled() -> bool {
    std::env::var("HOME")
        .map(|h| PathBuf::from(h).join(".config/autostart/kairo.desktop").is_file())
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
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
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn set_autostart(enable: bool) -> bool {
    let Ok(home) = std::env::var("HOME") else { return false };
    let path = PathBuf::from(home).join("Library/LaunchAgents/app.kairo.desktop.plist");
    if !enable {
        return fs::remove_file(path).is_ok();
    }
    let Ok(exe) = std::env::current_exe() else { return false };
    let _ = fs::create_dir_all(path.parent().unwrap());
    let plist = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>Label</key><string>app.kairo.desktop</string><key>ProgramArguments</key><array><string>{}</string></array><key>RunAtLoad</key><true/></dict></plist>\n",
        exe.display()
    );
    fs::write(path, plist).is_ok()
}

#[cfg(target_os = "linux")]
fn set_autostart(enable: bool) -> bool {
    let Ok(home) = std::env::var("HOME") else { return false };
    let path = PathBuf::from(home).join(".config/autostart/kairo.desktop");
    if !enable {
        return fs::remove_file(path).is_ok();
    }
    let Ok(exe) = std::env::current_exe() else { return false };
    let _ = fs::create_dir_all(path.parent().unwrap());
    let desktop = format!(
        "[Desktop Entry]\nType=Application\nName=Kairo\nExec=\"{}\"\nX-GNOME-Autostart-enabled=true\n",
        exe.display()
    );
    fs::write(path, desktop).is_ok()
}

#[cfg(target_os = "windows")]
fn is_context_menu_enabled() -> bool {
    let mut cmd = Command::new("reg");
    cmd.args(["query", r"HKCU\Software\Classes\*\shell\KairoSend"]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn is_context_menu_enabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn set_context_menu(enable: bool) -> bool {
    if !enable {
        let mut del = Command::new("reg");
        del.args(["delete", r"HKCU\Software\Classes\*\shell\KairoSend", "/f"]);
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
        c.creation_flags(CREATE_NO_WINDOW);
        c.output().map(|o| o.status.success()).unwrap_or(false)
    };
    label_ok && cmd_ok
}

#[cfg(not(target_os = "windows"))]
fn set_context_menu(_enable: bool) -> bool {
    false
}

fn main() -> wry::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 3 && args[1] == "--send-file" {
        let _ = send_file_cli(Path::new(&args[2]));
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    if args.len() >= 2 {
        match args[1].as_str() {
            "--list-monitors" => {
                win_capture::run_list_monitors_cli();
                return Ok(());
            }
            "--capture-frame" | "--capture-stream" => {
                let max_w = args.get(2).and_then(|s| s.parse::<i32>().ok()).unwrap_or(960);
                let qual = args.get(3).and_then(|s| s.parse::<u32>().ok()).unwrap_or(52);
                let iv_ms = args.get(4).and_then(|s| s.parse::<u64>().ok()).unwrap_or(50);
                let mon_idx = args.get(5).and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);
                win_capture::run_capture_cli(
                    args[1] == "--capture-stream",
                    max_w,
                    qual,
                    iv_ms,
                    mon_idx,
                );
                return Ok(());
            }
            "--capture-audio-stream" => {
                win_audio::run_audio_loopback_cli();
                return Ok(());
            }
            "--annotate-overlay" => {
                let mon_idx = args.get(2).and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);
                win_annotate::run_overlay_cli(mon_idx);
                return Ok(());
            }
            _ => {}
        }
    }

    let mut host_child = start_local_host_if_needed();

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let tray_menu = Menu::new();
    let item_open = MenuItem::new("Open Kairo", true, None);
    let item_autostart = CheckMenuItem::new("Start with System", true, is_autostart_enabled(), None);
    let item_ctx = CheckMenuItem::new(
        "Explorer Right-Click: Send to Phone",
        cfg!(target_os = "windows"),
        is_context_menu_enabled(),
        None,
    );
    let item_fw = MenuItem::new("Allow LAN in Windows Firewall", cfg!(target_os = "windows"), None);
    let item_quit = MenuItem::new("Quit", true, None);
    let _ = tray_menu.append(&item_open);
    let _ = tray_menu.append(&item_autostart);
    #[cfg(target_os = "windows")]
    {
        let _ = tray_menu.append(&item_ctx);
        let _ = tray_menu.append(&item_fw);
    }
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
