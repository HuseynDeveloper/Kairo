#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

const PAYLOAD_ZIP: &[u8] = include_bytes!("../../release/Kairo-Windows-x64.zip");
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MB_OK: u32 = 0x0000_0000;
const MB_OKCANCEL: u32 = 0x0000_0001;
const MB_ICONINFORMATION: u32 = 0x0000_0040;
const MB_ICONERROR: u32 = 0x0000_0010;
const IDOK: i32 = 1;

#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(hwnd: isize, text: *const u16, caption: *const u16, utype: u32) -> i32;
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn msg_box(title: &str, body: &str, flags: u32) -> i32 {
    let t = to_wide(title);
    let b = to_wide(body);
    unsafe { MessageBoxW(0, b.as_ptr(), t.as_ptr(), flags) }
}

fn run_ps(script: &str) -> bool {
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.status().map(|s| s.success()).unwrap_or(false)
}

fn main() {
    let silent = std::env::args().any(|a| a == "--silent" || a == "/S");
    let local_app = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| "C:\\Users\\Public".to_string());
    let install_dir = PathBuf::from(&local_app).join("Programs").join("Kairo");

    if !silent {
        let prompt = format!(
            "Install Kairo v1.2.0 to:\n{}\n\nIncludes Desktop shortcut, Start Menu shortcut, Explorer right-click Send, and clean Uninstaller.",
            install_dir.display()
        );
        if msg_box("Kairo Setup", &prompt, MB_OKCANCEL | MB_ICONINFORMATION) != IDOK {
            return;
        }
    }

    let tmp_zip = std::env::temp_dir().join("Kairo-Setup-Payload.zip");
    if fs::write(&tmp_zip, PAYLOAD_ZIP).is_err() {
        if !silent {
            msg_box("Kairo Setup", "Failed to write temporary installation payload.", MB_OK | MB_ICONERROR);
        }
        return;
    }

    let install_str = install_dir.to_string_lossy().replace('\'', "''");
    let zip_str = tmp_zip.to_string_lossy().replace('\'', "''");
    let ps = format!(
        r#"
$ErrorActionPreference = 'Stop'
Stop-Process -Name Kairo -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {{ $_.CommandLine -like '*Kairo*server.mjs*' }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}
Start-Sleep -Milliseconds 350
$dest = '{install_str}'
if (Test-Path $dest) {{ Remove-Item -Recurse -Force $dest }}
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory('{zip_str}', $dest)

$exe = Join-Path $dest 'Kairo.exe'
$ws = New-Object -ComObject WScript.Shell
$desk = [Environment]::GetFolderPath('Desktop')
$sc1 = $ws.CreateShortcut((Join-Path $desk 'Kairo.lnk'))
$sc1.TargetPath = $exe
$sc1.WorkingDirectory = $dest
$sc1.IconLocation = "$exe,0"
$sc1.Save()

$startDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Kairo'
New-Item -ItemType Directory -Force -Path $startDir | Out-Null
$sc2 = $ws.CreateShortcut((Join-Path $startDir 'Kairo.lnk'))
$sc2.TargetPath = $exe
$sc2.WorkingDirectory = $dest
$sc2.IconLocation = "$exe,0"
$sc2.Save()

$uninst = Join-Path $dest 'Uninstall-Kairo.cmd'
$uninstBody = @"
@echo off
taskkill /F /IM Kairo.exe >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v Kairo /f >nul 2>&1
reg delete "HKCU\Software\Classes\*\shell\KairoSend" /f >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Kairo" /f >nul 2>&1
del /F /Q "%USERPROFILE%\Desktop\Kairo.lnk" >nul 2>&1
rmdir /S /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Kairo" >nul 2>&1
start "" /b cmd /c "timeout /t 1 /nobreak >nul & rmdir /S /Q "$dest""
"@
Set-Content -Encoding ASCII -Path $uninst -Value $uninstBody

reg add "HKCU\Software\Classes\*\shell\KairoSend" /ve /t REG_SZ /d "Send to Phone (Kairo)" /f | Out-Null
reg add "HKCU\Software\Classes\*\shell\KairoSend\command" /ve /t REG_SZ /d "`"$exe`" --send-file `"%1`"" /f | Out-Null

$uk = "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Kairo"
reg add $uk /v DisplayName /t REG_SZ /d "Kairo" /f | Out-Null
reg add $uk /v DisplayVersion /t REG_SZ /d "1.2.0" /f | Out-Null
reg add $uk /v Publisher /t REG_SZ /d "Kairo Open Source" /f | Out-Null
reg add $uk /v DisplayIcon /t REG_SZ /d "$exe" /f | Out-Null
reg add $uk /v InstallLocation /t REG_SZ /d "$dest" /f | Out-Null
reg add $uk /v UninstallString /t REG_SZ /d "`"$uninst`"" /f | Out-Null
reg add $uk /v NoModify /t REG_DWORD /d 1 /f | Out-Null
reg add $uk /v NoRepair /t REG_DWORD /d 1 /f | Out-Null
"#
    );

    let ok = run_ps(&ps);
    let _ = fs::remove_file(&tmp_zip);

    if ok {
        let exe = install_dir.join("Kairo.exe");
        let _ = Command::new(&exe).current_dir(&install_dir).spawn();
        if !silent {
            msg_box(
                "Kairo Setup",
                "Kairo v1.2.0 has been installed and launched successfully!",
                MB_OK | MB_ICONINFORMATION,
            );
        }
    } else if !silent {
        msg_box(
            "Kairo Setup",
            "Installation encountered an error. Please close Kairo and try again.",
            MB_OK | MB_ICONERROR,
        );
    }
}
