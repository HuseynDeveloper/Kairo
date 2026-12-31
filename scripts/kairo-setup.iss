; Inno Setup Script for Kairo v1.2.0 (Optional alternative to native Rust Kairo-Setup.exe)
[Setup]
AppName=Kairo
AppVersion=1.2.0
AppPublisher=Kairo Open Source
DefaultDirName={autopf}\Kairo
DefaultGroupName=Kairo
OutputDir=..\release
OutputBaseFilename=Kairo-Inno-Setup
SetupIconFile=..\desktop\assets\icon.ico
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=lowest

[Files]
Source: "..\release\Kairo.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\assets\kairo-logo.png"; DestDir: "{app}\assets"; Flags: ignoreversion
Source: "..\pc-host\*.mjs"; DestDir: "{app}\pc-host"; Excludes: "test_protocol.mjs"; Flags: ignoreversion
Source: "..\pc-host\package.json"; DestDir: "{app}\pc-host"; Flags: ignoreversion
Source: "..\pc-host\package-lock.json"; DestDir: "{app}\pc-host"; Flags: ignoreversion
Source: "..\pc-host\node_modules\*"; DestDir: "{app}\pc-host\node_modules"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{group}\Kairo"; Filename: "{app}\Kairo.exe"
Name: "{autodesktop}\Kairo"; Filename: "{app}\Kairo.exe"

[Run]
Filename: "{app}\Kairo.exe"; Description: "Launch Kairo"; Flags: nowait postinstall skipifsilent
