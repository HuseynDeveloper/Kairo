import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data' show BytesBuilder, Uint8List;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'l10n.dart';

class MintuPalette {
  final Color bg;
  final Color surface;
  final Color line;
  final Color text;
  final Color secondary;
  final Color accent;
  final Color accentSoft;
  final Color connected;

  const MintuPalette({
    required this.bg,
    required this.surface,
    required this.line,
    required this.text,
    required this.secondary,
    required this.accent,
    required this.accentSoft,
    required this.connected,
  });

  static const light = MintuPalette(
    bg: Color(0xFFFFFFFF),
    surface: Color(0xFFF5F5F7),
    line: Color(0xFFE5E5EA),
    text: Color(0xFF1D1D1F),
    secondary: Color(0xFF6E6E73),
    accent: Color(0xFF0A66FF),
    accentSoft: Color(0x1A0A66FF),
    connected: Color(0xFF1F9D55),
  );

  // Restrained charcoal-slate dark palette — strictly zero neon
  static const dark = MintuPalette(
    bg: Color(0xFF141416),
    surface: Color(0xFF1B1B1E),
    line: Color(0xFF2C2C31),
    text: Color(0xFFF2F2F4),
    secondary: Color(0xFF98989F),
    accent: Color(0xFF3B82F6),
    accentSoft: Color(0x263B82F6),
    connected: Color(0xFF2E9E5B),
  );
}

const Color kDanger = Color(0xFFDC2626);

/// Builds a standard 102-byte IEEE Wake-on-LAN Magic Packet from a MAC address.
Uint8List? buildWolMagicPacket(String mac) {
  final parts = mac.trim().split(RegExp(r'[:-]'));
  if (parts.length != 6) return null;
  final macBytes = <int>[];
  for (final p in parts) {
    final v = int.tryParse(p, radix: 16);
    if (v == null || v < 0 || v > 255) return null;
    macBytes.add(v);
  }
  final packet = Uint8List(6 + 16 * 6);
  for (int i = 0; i < 6; i++) {
    packet[i] = 0xFF;
  }
  for (int r = 0; r < 16; r++) {
    for (int j = 0; j < 6; j++) {
      packet[6 + r * 6 + j] = macBytes[j];
    }
  }
  return packet;
}

const MethodChannel _nativeChannel = MethodChannel('app.kairo.android/native');

void main() {
  runApp(const MintuConnectApp());
}

class DiscoveredHost {
  final String hostName;
  final String lanIp;
  final int wsPort;
  final int httpPort;
  final String? pin;

  const DiscoveredHost({
    required this.hostName,
    required this.lanIp,
    required this.wsPort,
    required this.httpPort,
    this.pin,
  });
}

class PairingParams {
  final String host;
  final int wsPort;
  final int httpPort;
  final String pin;

  const PairingParams({
    required this.host,
    required this.wsPort,
    required this.httpPort,
    required this.pin,
  });
}

class ActivityEntry {
  final String time;
  final String title;
  final String subtitle;

  const ActivityEntry({required this.time, required this.title, required this.subtitle});
}

/// Parses `kairo://pair?host=192.168.1.5&port=48101&http=48102&pin=123456` (also supports legacy `mintu-connect://pair`)
PairingParams? parsePairingUri(String raw) {
  final uri = Uri.tryParse(raw.trim());
  if (uri == null || (uri.scheme != 'kairo' && uri.scheme != 'mintu-connect') || uri.host != 'pair') {
    return null;
  }
  final host = uri.queryParameters['host']?.trim() ?? '';
  final pin = uri.queryParameters['pin']?.trim() ?? '';
  if (host.isEmpty || pin.isEmpty) return null;
  final wsPort = int.tryParse(uri.queryParameters['port'] ?? '') ?? 48101;
  final httpPort = int.tryParse(uri.queryParameters['http'] ?? '') ?? 48102;
  return PairingParams(host: host, wsPort: wsPort, httpPort: httpPort, pin: pin);
}

class MintuConnectApp extends StatefulWidget {
  final bool enableLiveCamera;

  const MintuConnectApp({super.key, this.enableLiveCamera = true});

  @override
  State<MintuConnectApp> createState() => _MintuConnectAppState();
}

class _MintuConnectAppState extends State<MintuConnectApp> {
  bool _darkMode = false;
  String _lang = 'en';

  @override
  void initState() {
    super.initState();
    _loadAppPrefs();
  }

  Future<void> _loadAppPrefs() async {
    try {
      final raw = await _nativeChannel.invokeMethod<String>('loadPrefs');
      if (raw != null && raw.trim().isNotEmpty && mounted) {
        final m = jsonDecode(raw) as Map<String, dynamic>;
        setState(() {
          if (m['dark'] is bool) _darkMode = m['dark'] as bool;
          if (m['lang'] is String && (m['lang'] as String).isNotEmpty) {
            _lang = m['lang'] as String;
          }
        });
      }
    } catch (_) {}
  }

  void _saveAppPrefs() {
    try {
      _nativeChannel.invokeMethod('savePrefs', {
        'json': jsonEncode({'dark': _darkMode, 'lang': _lang}),
      });
    } catch (_) {}
  }

  void _setDarkMode(bool v) {
    setState(() => _darkMode = v);
    _saveAppPrefs();
  }

  void _setLang(String code) {
    setState(() => _lang = code);
    _saveAppPrefs();
  }

  @override
  Widget build(BuildContext context) {
    final pal = _darkMode ? MintuPalette.dark : MintuPalette.light;
    return MaterialApp(
      title: 'Kairo',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: _darkMode ? Brightness.dark : Brightness.light,
        scaffoldBackgroundColor: pal.bg,
        colorScheme: ColorScheme(
          brightness: _darkMode ? Brightness.dark : Brightness.light,
          primary: pal.accent,
          onPrimary: Colors.white,
          secondary: pal.accent,
          onSecondary: Colors.white,
          error: kDanger,
          onError: Colors.white,
          surface: pal.bg,
          onSurface: pal.text,
        ),
        appBarTheme: AppBarTheme(
          backgroundColor: pal.bg,
          foregroundColor: pal.text,
          elevation: 0,
          scrolledUnderElevation: 0,
        ),
        dividerColor: pal.line,
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            backgroundColor: pal.accent,
            foregroundColor: Colors.white,
            elevation: 0,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          ),
        ),
        outlinedButtonTheme: OutlinedButtonThemeData(
          style: OutlinedButton.styleFrom(
            foregroundColor: pal.text,
            backgroundColor: pal.bg,
            side: BorderSide(color: pal.line),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
          ),
        ),
      ),
      home: Directionality(
        textDirection: isMobileRtl(_lang) ? TextDirection.rtl : TextDirection.ltr,
        child: MintuConnectShell(
          enableLiveCamera: widget.enableLiveCamera,
          palette: pal,
          darkMode: _darkMode,
          lang: _lang,
          onDarkModeChanged: _setDarkMode,
          onLangChanged: _setLang,
        ),
      ),
    );
  }
}

enum _PairView { qr, pin }

class MintuConnectShell extends StatefulWidget {
  final bool enableLiveCamera;
  final MintuPalette palette;
  final bool darkMode;
  final String lang;
  final ValueChanged<bool> onDarkModeChanged;
  final ValueChanged<String> onLangChanged;

  const MintuConnectShell({
    super.key,
    this.enableLiveCamera = true,
    required this.palette,
    required this.darkMode,
    required this.lang,
    required this.onDarkModeChanged,
    required this.onLangChanged,
  });

  @override
  State<MintuConnectShell> createState() => _MintuConnectShellState();
}

class _MintuConnectShellState extends State<MintuConnectShell> with WidgetsBindingObserver {
  final _hostCtrl = TextEditingController();
  final _portCtrl = TextEditingController(text: '48101');
  final _httpPortCtrl = TextEditingController(text: '48102');
  final _clipCtrl = TextEditingController();
  final _kbdCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();

  MobileScannerController? _qrCtrl;
  bool _qrHandled = false;
  bool _torchOn = false;

  _PairView _pairView = _PairView.qr;
  int _connectedTab = 0; // 0 Home, 1 Touchpad, 2 Remote, 3 PC Tools, 4 Settings
  String _pinDigits = '';

  WebSocket? _ws;
  Timer? _heartbeatTimer;
  Timer? _livePollTimer;
  String? _sessionToken;
  String _transportMode = ''; // 'LAN' | 'CLOUD'

  String _cloudRelayUrl = '';
  String _cloudRoomId = '';
  String _cloudRoomSecret = '';
  String _savedHostName = '';
  String _savedMacAddress = '';
  String _savedPin = '';
  bool _autoReconnectEnabled = true;
  bool _userInitiatedDisconnect = false;
  Timer? _reconnectTimer;
  int _reconnectAttempts = 0;
  List<Map<String, dynamic>> _audioSessions = [];
  List<Map<String, dynamic>> _macros = [];
  List<Map<String, dynamic>> _snippets = [];
  List<Map<String, dynamic>> _pcWindows = [];
  bool _vaultMode = false;
  bool _focusMode = false;
  Timer? _vaultWipeTimer;
  String? _pendingQuickAction;
  Map<String, dynamic> _nowPlaying = const {'title': '', 'artist': '', 'app': '', 'playing': false};
  double _masterVolume = 60;
  bool _masterMuted = false;
  double _touchpadSpeed = 2.0;
  bool _mirroringScreen = false;
  bool _bgServiceEnabled = true;
  double _uploadProgress = 0.0;
  String _uploadStatusText = '';
  Map<String, dynamic>? _pendingShare;

  MintuPalette get _p => widget.palette;
  Color get kBg => _p.bg;
  Color get kSurface => _p.surface;
  Color get kLine => _p.line;
  Color get kText => _p.text;
  Color get kSecondary => _p.secondary;
  Color get kAccent => _p.accent;
  Color get kAccentSoft => _p.accentSoft;
  Color get kConnected => _p.connected;
  String _t(String key) => trMobile(widget.lang, key);

  bool _connecting = false;
  bool _paired = false;
  bool _scanningLan = false;
  bool _uploading = false;
  bool _alarmRinging = false;
  bool _peekingScreen = false;
  Uint8List? _pcScreenBytes;

  bool _isAdminActive = false;
  bool _isNotifEnabled = false;
  bool _hasPhotosPerm = false;
  bool _isRemoteControlActive = false;
  bool _hasSmsPerm = false;

  String _remotePcDeviceId = '';
  bool _lanE2eActive = false;
  bool _camSending = false;
  bool _mirrorSending = false;
  bool _micSending = false;
  bool _micActive = false;
  bool _pcAudioListening = false;
  final ValueNotifier<Uint8List?> _pcRemoteFrame = ValueNotifier<Uint8List?>(null);
  final ValueNotifier<List<Map<String, dynamic>>> _pcMonitors = ValueNotifier<List<Map<String, dynamic>>>(const []);
  final ValueNotifier<int> _pcActiveMonitor = ValueNotifier<int>(0);

  String _deviceModel = 'Android Phone';
  int _batteryPercent = 100;
  bool _isCharging = false;

  String _hostName = 'PC';
  Map<String, dynamic>? _pcStats;

  final List<DiscoveredHost> _discoveredHosts = [];
  final List<ActivityEntry> _activities = [];

  bool get _hasCloudCreds =>
      _cloudRelayUrl.isNotEmpty && _cloudRoomId.isNotEmpty && _cloudRoomSecret.length == 64;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (widget.enableLiveCamera) {
      _qrCtrl = MobileScannerController(
        detectionSpeed: DetectionSpeed.normal,
        facing: CameraFacing.back,
        formats: const [BarcodeFormat.qrCode],
      );
    }
    _setupNativeBridge();
    _refreshDeviceInfo();
    _loadSavedPc();
    _checkPendingShareIntent();
    _checkPendingQuickAction();
  }

  Future<void> _checkPendingQuickAction() async {
    try {
      final act = await _nativeChannel.invokeMethod<String>('takePendingQuickAction');
      if (act != null && act.isNotEmpty) {
        await _executeQuickTileAction(act);
      }
    } catch (_) {}
  }

  Future<void> _executeQuickTileAction(String action) async {
    if (!_paired) {
      _pendingQuickAction = action;
      return;
    }
    if (action == 'lock_pc') {
      await _send('lock_pc', {});
      _addActivity('Quick Tile', 'PC locked', snack: true);
    } else if (action == 'open_touchpad') {
      if (mounted) {
        setState(() => _connectedTab = 1);
        _openFullScreenTrackpad();
      }
    }
  }

  Future<void> _checkPendingShareIntent() async {
    try {
      final raw = await _nativeChannel.invokeMethod<dynamic>('takePendingShare');
      if (raw is Map) {
        final payload = raw.cast<String, dynamic>();
        if (_paired) {
          await _handleSharedPayload(payload);
        } else {
          _pendingShare = payload;
        }
      }
    } catch (_) {}
  }

  Future<void> _handleSharedPayload(Map<String, dynamic> payload) async {
    if (!_paired) {
      _pendingShare = payload;
      _addActivity('Share queued', 'Connect to PC to send automatically', snack: true);
      return;
    }
    final kind = payload['type'] as String? ?? '';
    if (kind == 'text') {
      final text = (payload['text'] as String?)?.trim() ?? '';
      if (text.isNotEmpty) {
        if (text.startsWith('http://') || text.startsWith('https://')) {
          await _send('open_url', {'url': text});
          _addActivity('Shared link opened on PC', text, snack: true);
        } else {
          await _send('clipboard_sync', {'text': text, 'source_device': _deviceModel});
          _addActivity('Shared text sent to PC', text, snack: true);
        }
      }
    } else if (kind == 'files') {
      final files = (payload['files'] as List?) ?? [];
      for (final item in files) {
        if (item is Map) {
          final name = (item['name'] as String?) ?? 'shared.bin';
          final bytes = item['bytes'] as Uint8List?;
          if (bytes != null && bytes.isNotEmpty) {
            await _uploadBytes(name, bytes);
          }
        }
      }
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _refreshDeviceInfo();
      if (!_paired && !_connecting && _autoReconnectEnabled && !_userInitiatedDisconnect) {
        _reconnectAttempts = 0;
        unawaited(_trySilentAutoReconnect());
      }
    }
  }

  void _scheduleSilentReconnect() {
    _reconnectTimer?.cancel();
    if (!_autoReconnectEnabled || _userInitiatedDisconnect || _paired || _reconnectAttempts >= 6) return;
    _reconnectTimer = Timer(const Duration(seconds: 5), () {
      unawaited(_trySilentAutoReconnect());
    });
  }

  Future<void> _trySilentAutoReconnect() async {
    if (!mounted || _paired || _connecting || !_autoReconnectEnabled || _userInitiatedDisconnect) return;
    _reconnectAttempts += 1;
    final host = _hostCtrl.text.trim();
    final port = int.tryParse(_portCtrl.text.trim()) ?? 48101;
    final pin = _savedPin.length == 6 ? _savedPin : _pinDigits;
    if (host.isNotEmpty && pin.length == 6) {
      await _connectWithHostAndPin(host, port, pin, silent: true);
    } else if (_hasCloudCreds) {
      await _connectViaCloudRelay();
    }
    if (mounted && !_paired && !_userInitiatedDisconnect) {
      _scheduleSilentReconnect();
    }
  }

  String _nowTime() {
    final now = DateTime.now();
    return '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';
  }

  void _addActivity(String title, String subtitle, {bool snack = false, bool isError = false}) {
    if (!mounted) return;
    setState(() {
      _activities.insert(0, ActivityEntry(time: _nowTime(), title: title, subtitle: subtitle));
      if (_activities.length > 30) _activities.removeLast();
    });
    if (snack) {
      ScaffoldMessenger.of(context).hideCurrentSnackBar();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(title),
          backgroundColor: isError ? kDanger : kText,
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          duration: const Duration(seconds: 3),
        ),
      );
    }
  }

  void _setupNativeBridge() {
    _nativeChannel.setMethodCallHandler((call) async {
      if (call.method == 'onNotification' && _paired) {
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        await _send('notification', {
          'app_name': args['app_name'] ?? 'Phone',
          'title': args['title'] ?? '',
          'body': args['body'] ?? '',
          'key': args['key'] ?? '',
          'can_reply': args['can_reply'] == true,
        });
      } else if (call.method == 'onCallState' && _paired) {
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        await _send('call_state', {
          'state': args['state'] ?? 'ringing',
          'caller': args['caller'] ?? 'Incoming call',
        });
      } else if (call.method == 'onCapturedPhoto' && _paired) {
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        final name = (args['name'] as String?) ?? 'KairoCam.jpg';
        final bytes = args['bytes'] as Uint8List?;
        if (bytes != null && bytes.isNotEmpty) {
          await _uploadBytes(name, bytes);
        }
      } else if (call.method == 'onOcrText' && _paired) {
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        final text = (args['text'] as String?)?.trim() ?? '';
        if (text.isNotEmpty) {
          await _send('ocr_text', {'text': text});
          _addActivity('Scanned text sent to PC', text, snack: true);
        } else {
          _addActivity('No text detected in photo', 'Try clearer lighting', snack: true, isError: true);
        }
      } else if (call.method == 'onScreenFrame' && _paired) {
        if (_mirrorSending) return;
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        final b64 = (args['jpg_b64'] as String?) ?? '';
        if (b64.isNotEmpty) {
          _mirrorSending = true;
          try {
            await _send('screen_frame', {'jpg_b64': b64});
          } finally {
            _mirrorSending = false;
          }
        }
      } else if (call.method == 'onScreenMirrorStopped') {
        if (mounted) setState(() => _mirroringScreen = false);
        if (_paired) await _send('screen_mirror_stopped', {});
      } else if (call.method == 'onSharedPayload') {
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        await _handleSharedPayload(args);
      } else if (call.method == 'onCamFrame' && _paired) {
        if (_camSending) return;
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        final b64 = (args['jpg_b64'] as String?) ?? '';
        if (b64.isNotEmpty) {
          _camSending = true;
          try {
            await _send('cam_frame', {'jpg_b64': b64});
          } finally {
            _camSending = false;
          }
        }
      } else if (call.method == 'onMicChunk' && _paired) {
        if (_micSending) return;
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        final b64 = (args['pcm_b64'] as String?) ?? '';
        final rms = (args['rms'] as num?)?.toDouble() ?? 0.0;
        if (b64.isNotEmpty) {
          _micSending = true;
          try {
            await _send('mic_audio_chunk', {'pcm_b64': b64, 'rms': rms});
          } finally {
            _micSending = false;
          }
        }
      } else if (call.method == 'onQuickTileAction') {
        final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? {};
        final act = (args['action'] as String?) ?? '';
        if (act.isNotEmpty) await _executeQuickTileAction(act);
      }
    });
  }

  Future<void> _connectViaUsbCable() async {
    if (_connecting) return;
    final seen = <String>{};
    await _probeUsbLocalhost(seen);
    final usbHost = _discoveredHosts.where((h) => h.lanIp == '127.0.0.1').firstOrNull;
    if (usbHost != null && usbHost.pin != null && usbHost.pin!.length == 6) {
      _hostCtrl.text = '127.0.0.1';
      _portCtrl.text = usbHost.wsPort.toString();
      _httpPortCtrl.text = usbHost.httpPort.toString();
      _pinDigits = usbHost.pin!;
      await _connectWithHostAndPin('127.0.0.1', usbHost.wsPort, usbHost.pin!);
    } else {
      _addActivity('USB Mode unavailable', 'Connect USB cable & tap USB: Standby on Kairo PC', snack: true, isError: true);
    }
  }

  Future<void> _sendWakeOnLan() async {
    final packet = buildWolMagicPacket(_savedMacAddress);
    if (packet == null) {
      _addActivity('Wake-on-LAN unavailable', 'Pair on Wi-Fi once to save PC MAC', snack: true, isError: true);
      return;
    }
    RawDatagramSocket? sock;
    try {
      sock = await RawDatagramSocket.bind(InternetAddress.anyIPv4, 0);
      sock.broadcastEnabled = true;
      final targets = <InternetAddress>{InternetAddress('255.255.255.255')};
      try {
        final ifaces = await NetworkInterface.list(includeLoopback: false, type: InternetAddressType.IPv4);
        for (final iface in ifaces) {
          for (final a in iface.addresses) {
            final parts = a.address.split('.');
            if (parts.length == 4) targets.add(InternetAddress('${parts[0]}.${parts[1]}.${parts[2]}.255'));
          }
        }
      } catch (_) {}
      for (final t in targets) {
        try {
          sock.send(packet, t, 9);
        } catch (_) {}
      }
      _addActivity('Wake-on-LAN packet sent', _savedMacAddress, snack: true);
    } catch (e) {
      _addActivity('WoL error', '$e', snack: true, isError: true);
    } finally {
      sock?.close();
    }
  }

  Future<void> _loadSavedPc() async {
    try {
      final raw = await _nativeChannel.invokeMethod<String>('loadSavedPc');
      if (raw != null && raw.trim().isNotEmpty && mounted) {
        final map = jsonDecode(raw) as Map<String, dynamic>;
        setState(() {
          if ((map['host'] as String?)?.isNotEmpty == true) _hostCtrl.text = map['host'] as String;
          if (map['wsPort'] is num) _portCtrl.text = '${(map['wsPort'] as num).toInt()}';
          if (map['httpPort'] is num) _httpPortCtrl.text = '${(map['httpPort'] as num).toInt()}';
          _savedHostName = (map['hostName'] as String?) ?? '';
          _savedMacAddress = (map['macAddress'] as String?) ?? '';
          _savedPin = (map['pin'] as String?) ?? '';
          if (map['autoReconnect'] is bool) _autoReconnectEnabled = map['autoReconnect'] as bool;
          _cloudRelayUrl = (map['relayUrl'] as String?) ?? '';
          _cloudRoomId = (map['roomId'] as String?) ?? '';
          _cloudRoomSecret = (map['roomSecret'] as String?) ?? '';
        });
        if (map['darkMode'] is bool) widget.onDarkModeChanged(map['darkMode'] as bool);
        if (map['lang'] is String && (map['lang'] as String).isNotEmpty) widget.onLangChanged(map['lang'] as String);
        if (_autoReconnectEnabled && !_paired && _savedPin.length == 6 && _hostCtrl.text.trim().isNotEmpty) {
          unawaited(_trySilentAutoReconnect());
        }
      }
    } catch (_) {}
  }

  Future<void> _persistSavedPc({bool? darkOverride, String? langOverride}) async {
    try {
      await _nativeChannel.invokeMethod('saveSavedPc', {
        'json': jsonEncode({
          'host': _hostCtrl.text.trim(),
          'wsPort': int.tryParse(_portCtrl.text.trim()) ?? 48101,
          'httpPort': int.tryParse(_httpPortCtrl.text.trim()) ?? 48102,
          'hostName': _hostName,
          'macAddress': _savedMacAddress,
          'pin': _savedPin,
          'autoReconnect': _autoReconnectEnabled,
          'relayUrl': _cloudRelayUrl,
          'roomId': _cloudRoomId,
          'roomSecret': _cloudRoomSecret,
          'darkMode': darkOverride ?? widget.darkMode,
          'lang': langOverride ?? widget.lang,
        }),
      });
    } catch (_) {}
  }

  Future<void> _refreshDeviceInfo() async {
    try {
      final res = await _nativeChannel.invokeMethod<Map<dynamic, dynamic>>('getDeviceInfo');
      final remoteAct = await _nativeChannel.invokeMethod<bool>('isRemoteControlActive') ?? false;
      final smsPerm = await _nativeChannel.invokeMethod<bool>('hasSmsPermission') ?? false;
      if (res != null && mounted) {
        setState(() {
          _deviceModel = (res['model'] as String?) ?? _deviceModel;
          _batteryPercent = (res['battery'] as int?) ?? _batteryPercent;
          _isCharging = (res['isCharging'] as bool?) ?? _isCharging;
          _isAdminActive = (res['isAdminActive'] as bool?) ?? false;
          _isNotifEnabled = (res['isNotifListenerEnabled'] as bool?) ?? false;
          _hasPhotosPerm = (res['hasPhotosPermission'] as bool?) ?? false;
          _isRemoteControlActive = remoteAct;
          _hasSmsPerm = smsPerm;
        });
      }
    } catch (_) {}
  }

  Future<void> _sendHeartbeat() async {
    await _refreshDeviceInfo();
    if (!_paired) return;
    await _send('heartbeat', {
      'battery_percent': _batteryPercent,
      'is_charging': _isCharging,
      'device_name': _deviceModel,
    });
  }

  Future<void> _pushPhotosList(int limit) async {
    try {
      final res = await _nativeChannel.invokeMethod<Map<dynamic, dynamic>>('listRecentPhotos', {'limit': limit});
      if (res != null && _paired) {
        await _send('photos_list', {
          'total': res['total'] ?? 0,
          'items': res['items'] ?? [],
        });
      }
    } catch (_) {}
  }

  Future<void> _pushPhoneFolderList(String dir) async {
    try {
      final res = await _nativeChannel.invokeMethod<Map<dynamic, dynamic>>('listPhoneFolder', {'dir': dir});
      if (res != null && _paired) {
        await _send('phone_files_list', {
          'dir': res['dir'] ?? dir,
          'parent': res['parent'] ?? '',
          'total': res['total'] ?? 0,
          'items': res['items'] ?? [],
        });
      }
    } catch (_) {}
  }

  Future<void> _probeUsbLocalhost(Set<String> seen) async {
    final client = HttpClient()..connectionTimeout = const Duration(milliseconds: 600);
    try {
      final req = await client
          .getUrl(Uri.parse('http://127.0.0.1:48102/pair-info'))
          .timeout(const Duration(milliseconds: 600));
      final resp = await req.close().timeout(const Duration(milliseconds: 600));
      if (resp.statusCode == 200) {
        final body = await resp.transform(utf8.decoder).join();
        final map = jsonDecode(body) as Map<String, dynamic>;
        if (seen.add('127.0.0.1') && mounted) {
          final name = (map['hostName'] as String?) ?? 'PC (USB)';
          setState(() {
            _discoveredHosts.add(DiscoveredHost(
              hostName: '$name (USB)',
              lanIp: '127.0.0.1',
              wsPort: (map['wsPort'] as num?)?.toInt() ?? 48101,
              httpPort: (map['httpPort'] as num?)?.toInt() ?? 48102,
              pin: map['pin'] as String?,
            ));
          });
        }
      }
    } catch (_) {
    } finally {
      client.close(force: true);
    }
  }

  Future<void> _scanLanForPcs() async {
    if (_scanningLan) return;
    setState(() {
      _scanningLan = true;
      _discoveredHosts.clear();
    });

    final seen = <String>{};
    final sockets = <RawDatagramSocket>[];
    final subs = <StreamSubscription<RawSocketEvent>>[];
    final broadcastTargets = <InternetAddress>{InternetAddress('255.255.255.255')};
    final bindAddresses = <InternetAddress>[InternetAddress.anyIPv4];

    try {
      final interfaces = await NetworkInterface.list(includeLoopback: false, type: InternetAddressType.IPv4);
      for (final iface in interfaces) {
        for (final addr in iface.addresses) {
          final ip = addr.address;
          if (ip.startsWith('127.') || ip.startsWith('169.254.')) continue;
          bindAddresses.add(addr);
          final parts = ip.split('.');
          if (parts.length == 4) {
            broadcastTargets.add(InternetAddress('${parts[0]}.${parts[1]}.${parts[2]}.255'));
          }
        }
      }
    } catch (_) {}

    unawaited(_probeUsbLocalhost(seen));

    try {
      final probe = utf8.encode('KAIRO_DISCOVER');
      for (final bindAddr in bindAddresses) {
        try {
          final sock = await RawDatagramSocket.bind(bindAddr, 0);
          sock.broadcastEnabled = true;
          sockets.add(sock);
          subs.add(sock.listen((ev) {
            if (ev != RawSocketEvent.read) return;
            final dg = sock.receive();
            if (dg == null) return;
            try {
              final map = jsonDecode(utf8.decode(dg.data)) as Map<String, dynamic>;
              if (map['type'] == 'mintu_connect_announce') {
                final srcIp = dg.address.address.trim();
                final ip = (srcIp.isNotEmpty && !srcIp.startsWith('127.'))
                    ? srcIp
                    : ((map['lan_ip'] as String?) ?? srcIp);
                if (seen.add(ip) && mounted) {
                  setState(() {
                    _discoveredHosts.add(DiscoveredHost(
                      hostName: (map['host_name'] as String?) ?? ip,
                      lanIp: ip,
                      wsPort: (map['ws_port'] as num?)?.toInt() ?? 48101,
                      httpPort: (map['http_port'] as num?)?.toInt() ?? 48102,
                    ));
                  });
                }
              }
            } catch (_) {}
          }));
        } catch (_) {}
      }

      for (int attempt = 0; attempt < 2; attempt++) {
        for (final sock in sockets) {
          for (final target in broadcastTargets) {
            try {
              sock.send(probe, target, 48100);
            } catch (_) {}
          }
        }
        await Future<void>.delayed(const Duration(milliseconds: 850));
      }
    } catch (_) {
    } finally {
      for (final sub in subs) {
        await sub.cancel();
      }
      for (final sock in sockets) {
        sock.close();
      }
      if (mounted) {
        setState(() => _scanningLan = false);
        if (_discoveredHosts.isEmpty) {
          _addActivity('No PCs found on local Wi-Fi', 'Check Kairo Desktop & Firewall', snack: true, isError: true);
        } else if (_hostCtrl.text.trim().isEmpty) {
          final first = _discoveredHosts.first;
          _hostCtrl.text = first.lanIp;
          _portCtrl.text = first.wsPort.toString();
          _httpPortCtrl.text = first.httpPort.toString();
        }
      }
    }
  }

  Future<void> _saveBytesLocally(String name, Uint8List bytes) async {
    final saved = await _nativeChannel.invokeMethod<String>('saveToDownloads', {'name': name, 'bytes': bytes});
    final loc = saved ?? 'Downloads/Kairo/$name';
    _addActivity('Received $name', '${(bytes.length / 1024).ceil()} KB · $loc', snack: true);
  }

  Future<void> _downloadPcFile(String id, String name, {String targetDir = ''}) async {
    final token = _sessionToken;
    final host = _hostCtrl.text.trim();
    final httpPort = int.tryParse(_httpPortCtrl.text.trim()) ?? 48102;
    if (token == null || host.isEmpty) return;

    final client = HttpClient();
    try {
      final req = await client.getUrl(Uri.parse('http://$host:$httpPort/pc-drop/$id'));
      req.headers.set('x-mintu-token', token);
      final resp = await req.close().timeout(const Duration(seconds: 30));
      if (resp.statusCode != 200) {
        _addActivity('Download failed', 'HTTP ${resp.statusCode}', snack: true, isError: true);
        return;
      }
      final builder = BytesBuilder(copy: false);
      await for (final chunk in resp) {
        builder.add(chunk);
      }
      final bytes = builder.takeBytes();
      if (targetDir.isNotEmpty) {
        final ok = await _nativeChannel.invokeMethod<bool>('writeSafeFile', {
              'dir': targetDir,
              'name': name,
              'bytes': bytes,
            }) ??
            false;
        _addActivity(ok ? 'Saved to $targetDir' : 'Save failed', name, snack: true, isError: !ok);
        unawaited(_pushPhoneFolderList(targetDir));
      } else {
        await _saveBytesLocally(name, bytes);
      }
    } catch (e) {
      _addActivity('Download failed', '$e', snack: true, isError: true);
    } finally {
      client.close();
    }
  }

  Future<void> _pushSyncManifest() async {
    try {
      final list = await _nativeChannel.invokeMethod<List<dynamic>>('listSyncFolder') ?? [];
      await _send('sync_manifest', {'items': list});
    } catch (_) {}
  }

  Future<void> _uploadSyncFile(String name) async {
    final token = _sessionToken;
    final host = _hostCtrl.text.trim();
    final httpPort = int.tryParse(_httpPortCtrl.text.trim()) ?? 48102;
    if (token == null || host.isEmpty) return;
    final bytes = await _nativeChannel.invokeMethod<Uint8List>('readSyncFile', {'name': name});
    if (bytes == null) return;
    final client = HttpClient();
    try {
      final req = await client.postUrl(Uri.parse('http://$host:$httpPort/sync-upload'));
      req.headers.set('x-file-name', Uri.encodeComponent(name));
      req.headers.set('x-mintu-token', token);
      req.headers.contentLength = bytes.length;
      req.add(bytes);
      await req.close().timeout(const Duration(seconds: 30));
    } catch (_) {
    } finally {
      client.close();
    }
  }

  Future<void> _downloadSyncFile(String name) async {
    final token = _sessionToken;
    final host = _hostCtrl.text.trim();
    final httpPort = int.tryParse(_httpPortCtrl.text.trim()) ?? 48102;
    if (token == null || host.isEmpty) return;
    final client = HttpClient();
    try {
      final req = await client.getUrl(Uri.parse('http://$host:$httpPort/sync-file/${Uri.encodeComponent(name)}'));
      req.headers.set('x-mintu-token', token);
      final resp = await req.close().timeout(const Duration(seconds: 30));
      if (resp.statusCode != 200) return;
      final builder = BytesBuilder(copy: false);
      await for (final chunk in resp) {
        builder.add(chunk);
      }
      await _nativeChannel.invokeMethod('writeSyncFile', {'name': name, 'bytes': builder.takeBytes()});
    } catch (_) {
    } finally {
      client.close();
    }
  }

  Future<void> _uploadBytes(String fileName, Uint8List bytes, {bool isBackup = false}) async {
    if (_uploading) return;
    setState(() {
      _uploading = true;
      _uploadProgress = 0.0;
      _uploadStatusText = fileName;
    });
    try {
      if (_transportMode == 'CLOUD') {
        if (bytes.length > 1400 * 1024) {
          _addActivity('File too large for Cloud E2E', 'Limit 1.4 MB over Cloud', snack: true, isError: true);
          return;
        }
        await _send('cloud_file_drop', {
          'name': fileName,
          'size': bytes.length,
          'data_b64': base64Encode(bytes),
        });
        _addActivity('Sent $fileName', '${(bytes.length / 1024).ceil()} KB · Cloud E2E', snack: true);
        return;
      }

      final host = _hostCtrl.text.trim();
      final httpPort = int.tryParse(_httpPortCtrl.text.trim()) ?? 48102;
      final token = _sessionToken;
      if (host.isEmpty || token == null) return;
      final client = HttpClient();
      final started = DateTime.now();
      try {
        final req = await client.postUrl(Uri.parse('http://$host:$httpPort/upload'));
        req.headers.set('x-file-name', Uri.encodeComponent(fileName));
        req.headers.set('x-mintu-token', token);
        if (isBackup) req.headers.set('x-kairo-backup', '1');
        req.headers.contentLength = bytes.length;
        const chunkSize = 64 * 1024;
        int sent = 0;
        while (sent < bytes.length) {
          final end = (sent + chunkSize < bytes.length) ? sent + chunkSize : bytes.length;
          req.add(bytes.sublist(sent, end));
          sent = end;
          final elapsedSec = DateTime.now().difference(started).inMilliseconds / 1000.0;
          final mbps = elapsedSec > 0.02 ? (sent / (1024 * 1024) / elapsedSec) : 0.0;
          if (mounted) {
            setState(() {
              _uploadProgress = sent / bytes.length;
              _uploadStatusText = '$fileName · ${(100 * _uploadProgress).round()}% · ${mbps.toStringAsFixed(1)} MB/s';
            });
          }
        }
        final resp = await req.close().timeout(const Duration(seconds: 45));
        if (resp.statusCode == 200) {
          _addActivity('Sent $fileName', '${(bytes.length / 1024).ceil()} KB', snack: true);
        } else {
          _addActivity('Upload failed', 'HTTP ${resp.statusCode}', snack: true, isError: true);
        }
      } finally {
        client.close();
      }
    } catch (e) {
      _addActivity('Upload error', '$e', snack: true, isError: true);
    } finally {
      if (mounted) {
        setState(() {
          _uploading = false;
          _uploadProgress = 0.0;
          _uploadStatusText = '';
        });
      }
    }
  }

  Future<void> _pickAndSend({required bool photosOnly}) async {
    if (_uploading) return;
    final picked = await FilePicker.platform.pickFiles(
      type: photosOnly ? FileType.image : FileType.any,
      allowMultiple: true,
      withData: false,
    );
    if (picked == null || picked.files.isEmpty) return;
    for (final f in picked.files) {
      final filePath = f.path;
      if (filePath == null) continue;
      final bytes = await File(filePath).readAsBytes();
      await _uploadBytes(f.name, bytes);
    }
  }

  Future<void> _pushPhoneTelemetry() async {
    try {
      final raw = await _nativeChannel.invokeMethod<dynamic>('getPhoneTelemetry');
      if (raw is Map) {
        await _send('phone_telemetry', raw.cast<String, dynamic>());
      }
    } catch (_) {}
  }

  void _startLivePollers() {
    _livePollTimer?.cancel();
    _livePollTimer = Timer.periodic(const Duration(seconds: 6), (_) {
      if (!_paired) return;
      if (_connectedTab == 2) {
        unawaited(_send('media_info_req', {}));
      } else if (_connectedTab == 3) {
        unawaited(_send('pc_stats_req', {}));
      }
    });
  }

  Future<void> _handleProtocolMessage(Map<String, dynamic> map) async {
    final type = map['type'] as String? ?? '';
    final payload = (map['payload'] as Map?)?.cast<String, dynamic>() ?? {};

    if (type == 'pair_ack') {
      final ok = payload['ok'] == true;
      final cloud = (payload['cloud'] as Map?)?.cast<String, dynamic>();
      if (mounted) {
        setState(() {
          _paired = ok;
          _connecting = false;
          _qrHandled = false;
          _transportMode = ok ? 'LAN' : '';
          _sessionToken = ok ? (payload['session_token'] as String?) : null;
          _remotePcDeviceId = ok ? ((payload['device_id'] as String?) ?? '') : '';
          _lanE2eActive = ok && payload['lan_e2e_preferred'] == true && _remotePcDeviceId.isNotEmpty;
          _hostName = (payload['host_name'] as String?) ?? _hostCtrl.text.trim();
          if ((payload['mac_address'] as String?)?.isNotEmpty == true) {
            _savedMacAddress = payload['mac_address'] as String;
          }
          _pcStats = (payload['pc_stats'] as Map?)?.cast<String, dynamic>();
          if (payload['shared_notes'] is String) {
            _notesCtrl.text = payload['shared_notes'] as String;
          }
          if (payload['macros'] is List) {
            _macros = (payload['macros'] as List)
                .whereType<Map>()
                .map((m) => m.cast<String, dynamic>())
                .toList();
          }
          if (payload['snippets'] is List) {
            _snippets = (payload['snippets'] as List)
                .whereType<Map>()
                .map((m) => m.cast<String, dynamic>())
                .toList();
          }
          if (payload['focus_mode'] is bool) {
            _focusMode = payload['focus_mode'] as bool;
          }
          if (ok && cloud != null) {
            _cloudRelayUrl = (cloud['relay_url'] as String?) ?? _cloudRelayUrl;
            _cloudRoomId = (cloud['room_id'] as String?) ?? _cloudRoomId;
            _cloudRoomSecret = (cloud['room_secret'] as String?) ?? _cloudRoomSecret;
            _savedHostName = _hostName;
          }
        });
      }
      if (ok) {
        _userInitiatedDisconnect = false;
        _reconnectAttempts = 0;
        _reconnectTimer?.cancel();
        if (_pinDigits.length == 6) _savedPin = _pinDigits;
        unawaited(_persistSavedPc());
        _addActivity('Connected to $_hostName', 'Wi-Fi Direct session started');
        if (_bgServiceEnabled) {
          unawaited(_nativeChannel.invokeMethod('setForegroundService', {
            'enabled': true,
            'title': 'Kairo',
            'text': 'Connected to $_hostName',
          }));
        }
        await _sendHeartbeat();
        unawaited(_pushPhoneTelemetry());
        unawaited(_send('media_info_req', {}));
        unawaited(_send('pc_stats_req', {}));
        _heartbeatTimer?.cancel();
        _heartbeatTimer = Timer.periodic(const Duration(seconds: 20), (_) => _sendHeartbeat());
        _startLivePollers();
        if (_pendingShare != null) {
          final queued = _pendingShare!;
          _pendingShare = null;
          unawaited(_handleSharedPayload(queued));
        }
        if (_pendingQuickAction != null) {
          final qa = _pendingQuickAction!;
          _pendingQuickAction = null;
          unawaited(_executeQuickTileAction(qa));
        }
      } else {
        _addActivity('Pairing failed', '${payload['error']}', snack: true, isError: true);
      }
    } else if (type == 'cloud_ack') {
      if (mounted) {
        setState(() {
          _paired = true;
          _connecting = false;
          _transportMode = 'CLOUD';
          _hostName = (payload['host_name'] as String?) ?? _savedHostName;
          _pcStats = (payload['pc_stats'] as Map?)?.cast<String, dynamic>();
        });
      }
      _addActivity('Connected to $_hostName', 'Cloud E2E session started');
      await _sendHeartbeat();
      _heartbeatTimer?.cancel();
      _heartbeatTimer = Timer.periodic(const Duration(seconds: 25), (_) => _sendHeartbeat());
    } else if (type == 'cloud_config_sync') {
      if (mounted) {
        setState(() {
          _cloudRelayUrl = (payload['relay_url'] as String?) ?? '';
          _cloudRoomId = (payload['room_id'] as String?) ?? _cloudRoomId;
          _cloudRoomSecret = (payload['room_secret'] as String?) ?? _cloudRoomSecret;
        });
      }
      unawaited(_persistSavedPc());
      _addActivity('Cloud E2E updated', _cloudRelayUrl.isNotEmpty ? 'Remote access ready' : 'Disabled');
    } else if (type == 'clipboard_sync') {
      final txt = (payload['text'] as String?) ?? '';
      final eph = (payload['ephemeral_sec'] as num?)?.toInt() ?? 0;
      if (txt.isNotEmpty) {
        await Clipboard.setData(ClipboardData(text: txt));
        if (eph > 0) {
          _vaultWipeTimer?.cancel();
          _vaultWipeTimer = Timer(Duration(seconds: eph), () {
            Clipboard.setData(const ClipboardData(text: ''));
          });
          _addActivity('Vault Secret Copied', 'Auto-wipes from clipboard in ${eph}s', snack: true);
        } else {
          _addActivity('Copied from PC', txt, snack: true);
        }
      }
    } else if (type == 'snippets_list') {
      final raw = (payload['items'] as List?) ?? [];
      if (mounted) {
        setState(() => _snippets = raw.whereType<Map>().map((m) => m.cast<String, dynamic>()).toList());
      }
    } else if (type == 'pc_windows') {
      final raw = (payload['items'] as List?) ?? [];
      if (mounted) {
        setState(() => _pcWindows = raw.whereType<Map>().map((m) => m.cast<String, dynamic>()).toList());
      }
    } else if (type == 'focus_mode_sync') {
      if (mounted) setState(() => _focusMode = payload['enabled'] == true);
    } else if (type == 'open_url') {
      final url = (payload['url'] as String?) ?? '';
      if (url.isNotEmpty) {
        await _nativeChannel.invokeMethod('openUrl', {'url': url});
        _addActivity('Opened link from PC', url);
      }
    } else if (type == 'take_photo_req') {
      await _nativeChannel.invokeMethod('capturePhotoForPc');
      _addActivity('Continuity Camera', 'Opening camera for PC');
    } else if (type == 'notif_reply') {
      await _nativeChannel.invokeMethod('replyNotification', {
        'key': payload['key'] ?? '',
        'text': payload['text'] ?? '',
      });
      _addActivity('Quick Reply sent', '${payload['text'] ?? ''}');
    } else if (type == 'notif_dismiss') {
      await _nativeChannel.invokeMethod('dismissNotification', {'key': payload['key'] ?? ''});
    } else if (type == 'photos_list_req') {
      final lim = (payload['limit'] as num?)?.toInt() ?? 18;
      unawaited(_pushPhotosList(lim));
    } else if (type == 'photo_fetch_req') {
      final id = (payload['id'] as String?) ?? '';
      final name = (payload['name'] as String?) ?? 'photo.jpg';
      final isBackup = payload['backup'] == true;
      final bytes = await _nativeChannel.invokeMethod<Uint8List>('readPhotoBytes', {'id': id});
      if (bytes != null) unawaited(_uploadBytes(name, bytes, isBackup: isBackup));
    } else if (type == 'phone_ls_req') {
      final dir = (payload['dir'] as String?) ?? 'Download';
      unawaited(_pushPhoneFolderList(dir));
    } else if (type == 'phone_pull_req') {
      final rel = (payload['path'] as String?) ?? '';
      final name = (payload['name'] as String?) ?? 'file.bin';
      final bytes = await _nativeChannel.invokeMethod<Uint8List>('readSafeFileBytes', {'path': rel});
      if (bytes != null) unawaited(_uploadBytes(name, bytes));
    } else if (type == 'pc_file_offer') {
      final id = (payload['id'] as String?) ?? '';
      final name = (payload['name'] as String?) ?? 'pc-file.bin';
      final targetDir = (payload['target_dir'] as String?) ?? '';
      if (id.isNotEmpty) unawaited(_downloadPcFile(id, name, targetDir: targetDir));
    } else if (type == 'phone_mkdir_req') {
      final dir = (payload['dir'] as String?) ?? 'Download';
      final name = (payload['name'] as String?) ?? '';
      final ok = await _nativeChannel.invokeMethod<bool>('createSafeFolder', {'dir': dir, 'name': name}) ?? false;
      await _send('phone_fs_ack', {'ok': ok, 'dir': dir, 'message': 'Created folder $name', 'error': 'Could not create folder'});
    } else if (type == 'phone_rename_req') {
      final relPath = (payload['path'] as String?) ?? '';
      final newName = (payload['new_name'] as String?) ?? '';
      final dir = (payload['dir'] as String?) ?? 'Download';
      final ok = await _nativeChannel.invokeMethod<bool>('renameSafeEntry', {'path': relPath, 'newName': newName}) ?? false;
      await _send('phone_fs_ack', {'ok': ok, 'dir': dir, 'message': 'Renamed to $newName', 'error': 'Could not rename item'});
    } else if (type == 'phone_preview_req') {
      final relPath = (payload['path'] as String?) ?? '';
      final name = (payload['name'] as String?) ?? 'file.bin';
      final bytes = await _nativeChannel.invokeMethod<Uint8List>('readSafeFileBytes', {'path': relPath});
      if (bytes != null && bytes.length <= 8 * 1024 * 1024) {
        await _send('phone_preview_data', {
          'path': relPath,
          'name': name,
          'data_b64': base64Encode(bytes),
        });
      }
    } else if (type == 'sync_manifest_req') {
      unawaited(_pushSyncManifest());
    } else if (type == 'sync_pull_req') {
      final name = (payload['name'] as String?) ?? '';
      if (name.isNotEmpty) unawaited(_uploadSyncFile(name));
    } else if (type == 'sync_fetch_pc') {
      final name = (payload['name'] as String?) ?? '';
      if (name.isNotEmpty) unawaited(_downloadSyncFile(name));
    } else if (type == 'pc_monitors') {
      final list = (payload['monitors'] as List?)
              ?.whereType<Map>()
              .map((m) => m.cast<String, dynamic>())
              .toList() ??
          const [];
      _pcMonitors.value = list;
      _pcActiveMonitor.value = (payload['active_index'] as num?)?.toInt() ?? 0;
    } else if (type == 'phone_mic_cmd') {
      final act = (payload['action'] as String?) ?? 'start';
      if (act == 'stop') {
        await _nativeChannel.invokeMethod('stopPhoneMic');
        if (mounted) setState(() => _micActive = false);
        await _send('mic_stopped', {});
      } else {
        final ok = await _nativeChannel.invokeMethod<bool>('startPhoneMic') ?? false;
        if (mounted) setState(() => _micActive = ok);
      }
    } else if (type == 'pc_audio_chunk') {
      final b64 = (payload['pcm_b64'] as String?) ?? '';
      if (b64.isNotEmpty && _pcAudioListening) {
        unawaited(_nativeChannel.invokeMethod('feedPcAudioChunk', {'pcm_b64': b64}));
      }
    } else if (type == 'cloud_file_drop') {
      final name = (payload['name'] as String?) ?? 'cloud-file.bin';
      final b64 = (payload['data_b64'] as String?) ?? '';
      if (b64.isNotEmpty) await _saveBytesLocally(name, base64Decode(b64));
    } else if (type == 'pc_screen_frame') {
      final b64 = (payload['jpg_b64'] as String?) ?? '';
      if (mounted) {
        setState(() {
          _peekingScreen = false;
          if (b64.isNotEmpty) _pcScreenBytes = base64Decode(b64);
        });
      }
    } else if (type == 'ring_phone') {
      final dur = (payload['duration_sec'] as num?)?.toInt() ?? 15;
      setState(() => _alarmRinging = true);
      await _nativeChannel.invokeMethod('startAlarm', {'duration_sec': dur});
    } else if (type == 'stop_ring_phone') {
      setState(() => _alarmRinging = false);
      await _nativeChannel.invokeMethod('stopAlarm');
    } else if (type == 'lock_phone') {
      final ok = await _nativeChannel.invokeMethod<bool>('lockPhone') ?? false;
      if (!ok) _addActivity('Remote Lock blocked', 'Enable permission in Settings', snack: true, isError: true);
    } else if (type == 'pc_stats') {
      if (mounted) setState(() => _pcStats = payload);
    } else if (type == 'audio_sessions') {
      final rawList = (payload['sessions'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _audioSessions = rawList
              .whereType<Map>()
              .map((m) => m.cast<String, dynamic>())
              .toList();
        });
      }
    } else if (type == 'media_info') {
      if (mounted) {
        setState(() {
          _nowPlaying = {
            'title': (payload['title'] as String?) ?? '',
            'artist': (payload['artist'] as String?) ?? '',
            'app': (payload['app'] as String?) ?? '',
            'playing': payload['playing'] == true,
          };
          if (payload['master_volume'] is num) {
            _masterVolume = (payload['master_volume'] as num).toDouble().clamp(0, 100);
          }
          if (payload['master_muted'] is bool) {
            _masterMuted = payload['master_muted'] as bool;
          }
        });
      }
    } else if (type == 'master_audio_ack') {
      if (mounted) {
        setState(() {
          if (payload['volume'] is num) {
            _masterVolume = (payload['volume'] as num).toDouble().clamp(0, 100);
          }
          if (payload['muted'] is bool) {
            _masterMuted = payload['muted'] as bool;
          }
        });
      }
    } else if (type == 'notes_sync') {
      final txt = (payload['text'] as String?) ?? '';
      if (mounted) {
        setState(() => _notesCtrl.text = txt);
      }
    } else if (type == 'macros_list') {
      final raw = (payload['items'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _macros = raw.whereType<Map>().map((m) => m.cast<String, dynamic>()).toList();
        });
      }
    } else if (type == 'macro_ack') {
      final label = (payload['label'] as String?) ?? 'Macro';
      _addActivity('Macro executed', label, snack: true);
    } else if (type == 'screen_mirror_cmd') {
      final act = (payload['action'] as String?) ?? 'start';
      if (act == 'stop') {
        await _nativeChannel.invokeMethod('stopScreenMirror');
        if (mounted) setState(() => _mirroringScreen = false);
      } else {
        final ok = await _nativeChannel.invokeMethod<bool>('startScreenMirror') ?? false;
        if (mounted && ok) setState(() => _mirroringScreen = true);
      }
    } else if (type == 'phone_telemetry_req') {
      unawaited(_pushPhoneTelemetry());
    } else if (type == 'phone_control') {
      final act = (payload['action'] as String?) ?? '';
      final val = (payload['value'] as String?) ?? '';
      if (act == 'torch_toggle') {
        await _nativeChannel.invokeMethod('toggleTorch');
      } else if (act == 'ringer_mode') {
        await _nativeChannel.invokeMethod('setRingerMode', {'mode': val});
      } else if (act == 'volume_set') {
        await _nativeChannel.invokeMethod('setMediaVolume', {'volume': int.tryParse(val) ?? 50});
      } else if (act == 'dial') {
        await _nativeChannel.invokeMethod('dialNumber', {'number': val});
      }
      unawaited(_pushPhoneTelemetry());
    } else if (type == 'pc_remote_frame') {
      final b64 = (payload['jpg_b64'] as String?) ?? '';
      if (b64.isNotEmpty) {
        _pcRemoteFrame.value = base64Decode(b64);
      }
    } else if (type == 'phone_input') {
      await _nativeChannel.invokeMethod('dispatchPhoneInput', payload);
    } else if (type == 'phone_webcam_cmd') {
      final act = (payload['action'] as String?) ?? 'start';
      if (act == 'stop') {
        await _nativeChannel.invokeMethod('stopPhoneWebcam');
        await _send('cam_stopped', {});
      } else {
        await _nativeChannel.invokeMethod('startPhoneWebcam', {'facing': payload['facing'] ?? 'back'});
      }
    } else if (type == 'sms_threads_req') {
      final lim = (payload['limit'] as num?)?.toInt() ?? 30;
      final list = await _nativeChannel.invokeMethod<List<dynamic>>('listSmsThreads', {'limit': lim}) ?? [];
      await _send('sms_threads', {'items': list});
    } else if (type == 'sms_send') {
      final addr = (payload['address'] as String?) ?? '';
      final body = (payload['body'] as String?) ?? '';
      final res = await _nativeChannel.invokeMethod<dynamic>('sendSms', {'address': addr, 'body': body});
      bool ok = false;
      String err = '';
      if (res is Map) {
        ok = res['ok'] == true;
        err = (res['error'] as String?) ?? '';
      } else if (res is bool) {
        ok = res;
      }
      await _send('sms_send_ack', {'address': addr, 'ok': ok, 'error': err});
    } else if (type == 'find_ack' || type == 'security_ack') {
      _addActivity('PC Action: ${payload['action']}', 'Executed', snack: true);
    } else if (type == 'disconnected') {
      _disconnect();
    }
  }

  Future<void> _connectViaCloudRelay() async {
    if (_connecting || !_hasCloudCreds) return;
    setState(() => _connecting = true);
    await _refreshDeviceInfo();

    try {
      _heartbeatTimer?.cancel();
      await _ws?.close();

      final authTag = await _nativeChannel.invokeMethod<String>('hmacSha256', {
        'keyHex': _cloudRoomSecret,
        'message': 'mintu-relay-auth:$_cloudRoomId',
      });
      if (authTag == null || authTag.length != 64) throw StateError('Crypto unavailable');

      final base = Uri.parse(_cloudRelayUrl);
      final targetUri = base.replace(queryParameters: {...base.queryParameters, 'room': _cloudRoomId});
      final socket = await WebSocket.connect(targetUri.toString()).timeout(const Duration(seconds: 7));
      _ws = socket;
      _transportMode = 'CLOUD';

      socket.listen(
        (raw) async {
          try {
            final msg = jsonDecode(raw as String) as Map<String, dynamic>;
            final t = msg['type'] as String? ?? '';
            if (t == 'joined') {
              if (msg['peer_online'] == true) {
                await _send('cloud_hello', {
                  'device_id': 'mobile-cloud',
                  'device_name': _deviceModel,
                  'platform': Platform.operatingSystem,
                });
              } else {
                if (mounted) setState(() => _connecting = false);
                _addActivity('Waiting for PC on Cloud', 'Room joined', snack: true);
              }
            } else if (t == 'peer_status' && msg['peer_online'] == true) {
              await _send('cloud_hello', {
                'device_id': 'mobile-cloud',
                'device_name': _deviceModel,
                'platform': Platform.operatingSystem,
              });
            } else if (t == 'relay_enc') {
              final plain = await _nativeChannel.invokeMethod<String>('aesGcmDecrypt', {
                'keyHex': _cloudRoomSecret,
                'aad': _cloudRoomId,
                'iv': msg['iv'] ?? '',
                'ct': msg['ct'] ?? '',
              });
              if (plain != null) await _handleProtocolMessage(jsonDecode(plain) as Map<String, dynamic>);
            }
          } catch (_) {}
        },
        onDone: _handleSocketClosed,
        onError: (_) => _handleSocketClosed(),
      );

      socket.add(jsonEncode({
        'type': 'join_room',
        'room_id': _cloudRoomId,
        'role': 'phone',
        'auth_tag': authTag,
      }));
    } catch (e) {
      if (mounted) setState(() => _connecting = false);
      _addActivity('Cloud connect failed', '$e', snack: true, isError: true);
    }
  }

  void _handleSocketClosed() {
    _heartbeatTimer?.cancel();
    _livePollTimer?.cancel();
    unawaited(_nativeChannel.invokeMethod('stopScreenMirror'));
    unawaited(_nativeChannel.invokeMethod('stopPhoneWebcam'));
    unawaited(_nativeChannel.invokeMethod('setForegroundService', {'enabled': false}));
    if (!mounted) return;
    final wasPaired = _paired;
    setState(() {
      _connecting = false;
      _paired = false;
      _mirroringScreen = false;
      _lanE2eActive = false;
      _remotePcDeviceId = '';
      _transportMode = '';
      _sessionToken = null;
      _qrHandled = false;
    });
    if (wasPaired && _autoReconnectEnabled && !_userInitiatedDisconnect) {
      _scheduleSilentReconnect();
    }
  }

  Future<void> _disconnect() async {
    _userInitiatedDisconnect = true;
    _reconnectTimer?.cancel();
    _heartbeatTimer?.cancel();
    _livePollTimer?.cancel();
    await _ws?.close();
    _ws = null;
    _handleSocketClosed();
  }

  Future<void> _connectWithHostAndPin(String host, int port, String pin, {bool silent = false}) async {
    if (_connecting) return;
    if (host.isEmpty || pin.length < 6) {
      if (!silent) _addActivity('Enter PC IP and 6-digit PIN', 'Tap Find PC to fill IP', snack: true, isError: true);
      return;
    }

    _userInitiatedDisconnect = false;
    _savedPin = pin;
    setState(() => _connecting = true);
    await _refreshDeviceInfo();

    try {
      _heartbeatTimer?.cancel();
      await _ws?.close();
      final socket = await WebSocket.connect('ws://$host:$port').timeout(Duration(seconds: silent ? 3 : 4));
      _ws = socket;
      _transportMode = 'LAN';

      socket.listen(
        (raw) async {
          try {
            var map = jsonDecode(raw as String) as Map<String, dynamic>;
            if (map['type'] == 'lan_enc' && _sessionToken != null && _remotePcDeviceId.isNotEmpty) {
              final plain = await _nativeChannel.invokeMethod<String>('aesGcmDecrypt', {
                'keyHex': _sessionToken,
                'aad': _remotePcDeviceId,
                'iv': map['iv'] ?? '',
                'ct': map['ct'] ?? '',
              });
              if (plain == null) return;
              map = jsonDecode(plain) as Map<String, dynamic>;
            }
            await _handleProtocolMessage(map);
          } catch (_) {}
        },
        onDone: _handleSocketClosed,
        onError: (_) => _handleSocketClosed(),
      );

      await _send('pair_req', {
        'device_id': 'mobile-${DateTime.now().millisecondsSinceEpoch}',
        'device_name': _deviceModel,
        'platform': Platform.operatingSystem,
        'pin': pin,
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _connecting = false;
          _qrHandled = false;
        });
      }
      if (_hasCloudCreds) {
        await _connectViaCloudRelay();
        return;
      }
      if (!silent) _addActivity('Cannot reach $host:$port', 'Check Wi-Fi & Firewall', snack: true, isError: true);
    }
  }

  Future<void> _send(String type, Map<String, dynamic> payload) async {
    final ws = _ws;
    if (ws == null) return;
    final msg = {'v': 1, 'type': type, 'ts': DateTime.now().millisecondsSinceEpoch, 'payload': payload};
    if (_transportMode == 'CLOUD') {
      try {
        final enc = await _nativeChannel.invokeMethod<Map<dynamic, dynamic>>('aesGcmEncrypt', {
          'keyHex': _cloudRoomSecret,
          'aad': _cloudRoomId,
          'plaintext': jsonEncode(msg),
        });
        if (enc != null) ws.add(jsonEncode({'type': 'relay_enc', 'iv': enc['iv'], 'ct': enc['ct']}));
      } catch (_) {}
      return;
    }
    if (_lanE2eActive && type != 'pair_req' && _sessionToken != null && _remotePcDeviceId.isNotEmpty) {
      try {
        final enc = await _nativeChannel.invokeMethod<Map<dynamic, dynamic>>('aesGcmEncrypt', {
          'keyHex': _sessionToken,
          'aad': _remotePcDeviceId,
          'plaintext': jsonEncode(msg),
        });
        if (enc != null) {
          ws.add(jsonEncode({'type': 'lan_enc', 'iv': enc['iv'], 'ct': enc['ct']}));
          return;
        }
      } catch (_) {}
    }
    ws.add(jsonEncode(msg));
  }

  Future<void> _sendTextOrUrl({bool forceOpenUrl = false}) async {
    var text = _clipCtrl.text.trim();
    if (text.isEmpty) {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      text = data?.text?.trim() ?? '';
    }
    if (text.isEmpty) return;

    if (forceOpenUrl && (text.startsWith('http://') || text.startsWith('https://'))) {
      await _send('open_url', {'url': text});
      _addActivity('Opened link on PC', text, snack: true);
    } else if (_vaultMode) {
      await _send('clipboard_sync', {'text': text, 'ephemeral_sec': 30, 'source_device': _deviceModel});
      _addActivity('Vault Secret Sent (30s)', 'Auto-wipes from PC clipboard in 30s', snack: true);
    } else {
      await _send('clipboard_sync', {'text': text, 'source_device': _deviceModel});
      _addActivity('Sent to PC', text, snack: true);
    }
    _clipCtrl.clear();
  }

  Future<void> _confirmPowerAction(String title, String body, Future<void> Function() action) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: kBg,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        title: Text(title, style: TextStyle(color: kText, fontSize: 17, fontWeight: FontWeight.w600)),
        content: Text(body, style: TextStyle(color: kSecondary, fontSize: 14)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Confirm')),
        ],
      ),
    );
    if (ok == true) await action();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _heartbeatTimer?.cancel();
    _qrCtrl?.dispose();
    _ws?.close();
    _hostCtrl.dispose();
    _portCtrl.dispose();
    _httpPortCtrl.dispose();
    _clipCtrl.dispose();
    _kbdCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_paired) return _buildConnectedWorkspace();
    return _pairView == _PairView.qr ? _buildQrPairingScreen() : _buildPinEntryScreen();
  }

  // SCREEN 1: QR PAIRING (CLEAN WHITE / #F5F5F7 / #0A66FF)
  Widget _buildQrPairingScreen() {
    return Scaffold(
      backgroundColor: kBg,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Text('Kairo', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: kAccent)),
                  const Spacer(),
                  TextButton(
                    onPressed: _connecting ? null : _connectViaUsbCable,
                    child: Text(_t('usb_mode')),
                  ),
                  if (_savedMacAddress.isNotEmpty)
                    TextButton(
                      onPressed: _sendWakeOnLan,
                      child: Text(_t('wake_pc')),
                    ),
                  if (_hasCloudCreds)
                    TextButton(
                      onPressed: _connecting ? null : _connectViaCloudRelay,
                      child: Text('Cloud E2E'),
                    ),
                ],
              ),
              SizedBox(height: 6),
              Text(
                _t('pair_title'),
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: kText),
              ),
              SizedBox(height: 4),
              Text(
                _t('pair_sub'),
                style: TextStyle(fontSize: 13.5, color: kSecondary),
              ),
              SizedBox(height: 16),
              Expanded(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    decoration: BoxDecoration(
                      color: kSurface,
                      border: Border.all(color: kLine),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        if (_qrCtrl != null)
                          MobileScanner(
                            controller: _qrCtrl!,
                            errorBuilder: (ctx, err, _) => Center(
                              child: Padding(
                                padding: const EdgeInsets.all(20),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(Icons.videocam_off_outlined, size: 36, color: kSecondary),
                                    SizedBox(height: 8),
                                    Text(
                                      'Camera unavailable (${err.errorCode.name})',
                                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: kText),
                                    ),
                                    SizedBox(height: 6),
                                    TextButton(
                                      onPressed: () => _qrCtrl?.start(),
                                      child: Text('Retry camera'),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            onDetect: (capture) {
                              if (_qrHandled || _connecting) return;
                              for (final code in capture.barcodes) {
                                final raw = code.rawValue;
                                if (raw == null) continue;
                                final parsed = parsePairingUri(raw);
                                if (parsed != null) {
                                  _qrHandled = true;
                                  _hostCtrl.text = parsed.host;
                                  _portCtrl.text = parsed.wsPort.toString();
                                  _httpPortCtrl.text = parsed.httpPort.toString();
                                  _pinDigits = parsed.pin;
                                  _connectWithHostAndPin(parsed.host, parsed.wsPort, parsed.pin);
                                  return;
                                }
                              }
                            },
                          )
                        else
                          Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.qr_code_scanner_rounded, size: 42, color: kSecondary),
                                SizedBox(height: 8),
                                Text('QR Camera Preview', style: TextStyle(color: kSecondary, fontSize: 13)),
                              ],
                            ),
                          ),
                        if (_qrCtrl != null)
                          Positioned(
                            top: 10,
                            right: 10,
                            child: Row(
                              children: [
                                _iconCircleBtn(
                                  _torchOn ? Icons.flash_on_rounded : Icons.flash_off_rounded,
                                  () async {
                                    await _qrCtrl?.toggleTorch();
                                    if (mounted) setState(() => _torchOn = !_torchOn);
                                  },
                                ),
                                SizedBox(width: 8),
                                _iconCircleBtn(Icons.cameraswitch_outlined, () => _qrCtrl?.switchCamera()),
                              ],
                            ),
                          ),
                        if (_connecting)
                          Container(
                            color: Colors.white.withValues(alpha: 0.85),
                            child: Center(child: CircularProgressIndicator(color: kAccent)),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
              SizedBox(height: 16),
              _stepRow('01', _t('step_01')),
              SizedBox(height: 6),
              _stepRow('02', _t('step_02')),
              SizedBox(height: 6),
              _stepRow('03', _t('step_03')),
              SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                height: 46,
                child: FilledButton(
                  onPressed: () {
                    setState(() => _pairView = _PairView.pin);
                    _scanLanForPcs();
                  },
                  child: Text(_t('enter_pin_instead'), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // SCREEN 2: PIN ENTRY WITH CUSTOM KEYPAD
  Widget _buildPinEntryScreen() {
    return Scaffold(
      backgroundColor: kBg,
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 10, 20, 12),
                children: [
                  Row(
                    children: [
                      IconButton(
                        onPressed: () => setState(() => _pairView = _PairView.qr),
                        icon: Icon(Icons.arrow_back_rounded, size: 22),
                        padding: EdgeInsets.zero,
                        constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                      ),
                      SizedBox(width: 6),
                      Text('Kairo', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: kAccent)),
                      const Spacer(),
                      TextButton.icon(
                        onPressed: _scanningLan ? null : _scanLanForPcs,
                        icon: Icon(Icons.wifi_find_rounded, size: 16),
                        label: Text(_scanningLan ? _t('scanning') : _t('find_pc')),
                      ),
                    ],
                  ),
                  SizedBox(height: 8),
                  Text(
                    'Enter PIN',
                    style: TextStyle(fontSize: 24, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: kText),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'Enter the 6-digit code shown on your PC.',
                    style: TextStyle(fontSize: 13.5, color: kSecondary),
                  ),
                  if (_discoveredHosts.isNotEmpty) ...[
                    SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _discoveredHosts
                          .map((h) => InkWell(
                                borderRadius: BorderRadius.circular(8),
                                onTap: () {
                                  setState(() {
                                    _hostCtrl.text = h.lanIp;
                                    _portCtrl.text = h.wsPort.toString();
                                    _httpPortCtrl.text = h.httpPort.toString();
                                    if (h.pin != null && h.pin!.length == 6) _pinDigits = h.pin!;
                                  });
                                },
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                                  decoration: BoxDecoration(
                                    color: _hostCtrl.text == h.lanIp ? kAccentSoft : kSurface,
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: _hostCtrl.text == h.lanIp ? kAccent : kLine),
                                  ),
                                  child: Text(
                                    '${h.hostName} · ${h.lanIp}',
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w500,
                                      color: _hostCtrl.text == h.lanIp ? kAccent : kText,
                                    ),
                                  ),
                                ),
                              ))
                          .toList(),
                    ),
                  ],
                  SizedBox(height: 12),
                  TextField(
                    controller: _hostCtrl,
                    decoration: InputDecoration(
                      labelText: 'PC IP Address',
                      hintText: '192.168.1.10',
                      isDense: true,
                      filled: true,
                      fillColor: kSurface,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: kLine)),
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: kLine)),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: kAccent)),
                    ),
                  ),
                  SizedBox(height: 20),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      for (int i = 0; i < 6; i++) ...[
                        if (i == 3) SizedBox(width: 14),
                        Container(
                          width: 44,
                          height: 52,
                          margin: const EdgeInsets.symmetric(horizontal: 3),
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: kSurface,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(
                              color: i == _pinDigits.length ? kAccent : kLine,
                              width: i == _pinDigits.length ? 1.6 : 1,
                            ),
                          ),
                          child: Text(
                            i < _pinDigits.length ? _pinDigits[i] : '',
                            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: kText),
                          ),
                        ),
                      ],
                    ],
                  ),
                  SizedBox(height: 8),
                  Center(
                    child: Text(
                      '${_pinDigits.length} of 6 digits',
                      style: TextStyle(fontSize: 12.5, color: kSecondary),
                    ),
                  ),
                  SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    height: 46,
                    child: FilledButton(
                      onPressed: _connecting || _pinDigits.length < 6
                          ? null
                          : () => _connectWithHostAndPin(
                                _hostCtrl.text.trim(),
                                int.tryParse(_portCtrl.text.trim()) ?? 48101,
                                _pinDigits,
                              ),
                      child: Text(_connecting ? 'Connecting...' : 'Connect', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                    ),
                  ),
                ],
              ),
            ),
            // CUSTOM NUMERIC KEYPAD
            Container(
              decoration: BoxDecoration(color: kSurface, border: Border(top: BorderSide(color: kLine))),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final row in [
                    ['1', '2', '3'],
                    ['4', '5', '6'],
                    ['7', '8', '9'],
                    ['', '0', 'BACK'],
                  ])
                    Row(
                      children: row.map((key) {
                        if (key.isEmpty) return const Expanded(child: SizedBox(height: 48));
                        return Expanded(
                          child: InkWell(
                            borderRadius: BorderRadius.circular(8),
                            onTap: () {
                              setState(() {
                                if (key == 'BACK') {
                                  if (_pinDigits.isNotEmpty) {
                                    _pinDigits = _pinDigits.substring(0, _pinDigits.length - 1);
                                  }
                                } else if (_pinDigits.length < 6) {
                                  _pinDigits += key;
                                }
                              });
                            },
                            child: SizedBox(
                              height: 48,
                              child: Center(
                                child: key == 'BACK'
                                    ? Icon(Icons.backspace_outlined, size: 20, color: kText)
                                    : Text(key, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w500, color: kText)),
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // SCREEN 3: CONNECTED WORKSPACE (HOME / REMOTE / SCREEN / SETTINGS)
  Widget _buildConnectedWorkspace() {
    final modeText = _transportMode == 'CLOUD' ? 'Cloud E2E' : 'Wi-Fi Direct';
    return Scaffold(
      backgroundColor: kBg,
      body: SafeArea(
        child: Column(
          children: [
            // COMPACT TOP HEADER
            Container(
              padding: const EdgeInsets.fromLTRB(20, 14, 16, 14),
              decoration: BoxDecoration(color: kSurface, border: Border(bottom: BorderSide(color: kLine))),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _hostName.toLowerCase().endsWith('pc') ? _hostName : "$_hostName's PC",
                          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: kText),
                          overflow: TextOverflow.ellipsis,
                        ),
                        SizedBox(height: 3),
                        Row(
                          children: [
                            Container(
                              width: 7,
                              height: 7,
                              decoration: BoxDecoration(shape: BoxShape.circle, color: kConnected),
                            ),
                            SizedBox(width: 6),
                            Text(
                              '${_t('connected')} · $modeText',
                              style: TextStyle(fontSize: 12.5, color: kSecondary),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: _disconnect,
                    child: Text(_t('disconnect'), style: TextStyle(color: kAccent, fontWeight: FontWeight.w500)),
                  ),
                ],
              ),
            ),

            if (_alarmRinging)
              Container(
                width: double.infinity,
                color: kDanger,
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                child: Row(
                  children: [
                    Icon(Icons.notifications_active_outlined, color: Colors.white, size: 18),
                    SizedBox(width: 8),
                    const Expanded(
                      child: Text('Find Phone alarm ringing', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w500)),
                    ),
                    TextButton(
                      onPressed: () async {
                        setState(() => _alarmRinging = false);
                        await _nativeChannel.invokeMethod('stopAlarm');
                      },
                      child: Text('Stop', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
                    ),
                  ],
                ),
              ),

            Expanded(
              child: IndexedStack(
                index: _connectedTab,
                children: [
                  _buildHomeTab(),
                  _buildTouchpadTab(),
                  _buildRemoteTab(),
                  _buildScreenAndToolsTab(),
                  _buildSettingsTab(),
                ],
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(color: kSurface, border: Border(top: BorderSide(color: kLine))),
        child: NavigationBar(
          height: 62,
          backgroundColor: kSurface,
          indicatorColor: kAccentSoft,
          selectedIndex: _connectedTab,
          onDestinationSelected: (i) {
            setState(() => _connectedTab = i);
            if (i == 2) {
              unawaited(_send('media_info_req', {}));
              unawaited(_send('audio_sessions_req', {}));
            } else if (i == 3) {
              unawaited(_send('pc_stats_req', {}));
              unawaited(_send('macros_req', {}));
              unawaited(_send('pc_windows_req', {}));
            }
          },
          destinations: [
            NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded, color: kAccent), label: _t('tab_home')),
            NavigationDestination(icon: Icon(Icons.mouse_outlined), selectedIcon: Icon(Icons.mouse_rounded, color: kAccent), label: _t('tab_touchpad')),
            NavigationDestination(icon: Icon(Icons.tune_rounded), selectedIcon: Icon(Icons.tune_rounded, color: kAccent), label: _t('tab_remote')),
            NavigationDestination(icon: Icon(Icons.desktop_windows_outlined), selectedIcon: Icon(Icons.desktop_windows_rounded, color: kAccent), label: _t('tab_tools')),
            NavigationDestination(icon: Icon(Icons.settings_outlined), selectedIcon: Icon(Icons.settings_rounded, color: kAccent), label: _t('tab_settings')),
          ],
        ),
      ),
    );
  }

  Widget _buildHomeTab() {
    final text = _clipCtrl.text.trim();
    final isLink = text.startsWith('http://') || text.startsWith('https://');
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Row(
          children: [
            Expanded(child: Text(_t('send_to_pc'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            FilterChip(
              label: Text(_vaultMode ? '${_t('vault_30s')}: On' : _t('vault_30s'), style: TextStyle(fontSize: 11.5)),
              selected: _vaultMode,
              onSelected: (v) => setState(() => _vaultMode = v),
              visualDensity: VisualDensity.compact,
            ),
          ],
        ),
        SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.fromLTRB(12, 4, 5, 4),
          decoration: BoxDecoration(
            color: kBg,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: kLine),
          ),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _clipCtrl,
                  onChanged: (_) => setState(() {}),
                  onSubmitted: (_) => _sendTextOrUrl(),
                  decoration: InputDecoration(
                    border: InputBorder.none,
                    hintText: _t('send_hint'),
                    hintStyle: TextStyle(color: kSecondary, fontSize: 14),
                  ),
                ),
              ),
              if (isLink)
                TextButton(
                  onPressed: () => _sendTextOrUrl(forceOpenUrl: true),
                  child: Text('Open'),
                ),
              FilledButton(
                onPressed: _sendTextOrUrl,
                style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10)),
                child: Text(_t('send')),
              ),
            ],
          ),
        ),
        SizedBox(height: 14),
        Row(
          children: [
            Expanded(
              child: _surfaceActionCard(
                icon: Icons.photo_library_outlined,
                title: _uploading ? 'Sending...' : _t('send_photos'),
                onTap: _uploading ? null : () => _pickAndSend(photosOnly: true),
              ),
            ),
            SizedBox(width: 10),
            Expanded(
              child: _surfaceActionCard(
                icon: Icons.upload_file_outlined,
                title: _uploading ? 'Sending...' : _t('send_files'),
                onTap: _uploading ? null : () => _pickAndSend(photosOnly: false),
              ),
            ),
          ],
        ),
        if (_uploading) ...[
          SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: _uploadProgress > 0 ? _uploadProgress : null,
              color: kAccent,
              backgroundColor: kLine,
              minHeight: 5,
            ),
          ),
          SizedBox(height: 4),
          Text(_uploadStatusText, style: TextStyle(fontSize: 12, color: kSecondary), overflow: TextOverflow.ellipsis),
        ],
        SizedBox(height: 10),
        _surfaceActionCard(
          icon: Icons.document_scanner_outlined,
          title: _t('scan_ocr'),
          onTap: () => _nativeChannel.invokeMethod('scanTextOcrForPc'),
        ),
        if (_snippets.isNotEmpty) ...[
          SizedBox(height: 16),
          Text(_t('quick_snippets'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
          SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _snippets
                .map(
                  (s) => ActionChip(
                    avatar: Icon(Icons.flash_on_rounded, size: 15, color: kAccent),
                    label: Text('${s['label'] ?? 'Snippet'}', style: TextStyle(fontSize: 12.5, color: kText)),
                    backgroundColor: kSurface,
                    side: BorderSide(color: kLine),
                    onPressed: () {
                      final txt = (s['text'] as String?) ?? '';
                      if (txt.isNotEmpty) {
                        _send('clipboard_sync', {'text': txt, 'source_device': _deviceModel});
                        _addActivity('Snippet Sent', '${s['label']}', snack: true);
                      }
                    },
                  ),
                )
                .toList(),
          ),
        ],
        SizedBox(height: 18),
        Row(
          children: [
            Expanded(child: Text(_t('shared_notes'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            TextButton(
              onPressed: () {
                _send('notes_sync', {'text': _notesCtrl.text});
                _addActivity(_t('shared_notes'), _t('save_notes'), snack: true);
              },
              child: Text(_t('save_notes')),
            ),
          ],
        ),
        TextField(
          controller: _notesCtrl,
          maxLines: 3,
          decoration: InputDecoration(
            hintText: _t('notes_hint'),
            hintStyle: TextStyle(color: kSecondary, fontSize: 13),
            filled: true,
            fillColor: kSurface,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: kLine)),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: kLine)),
          ),
        ),
        SizedBox(height: 20),
        Text(_t('recent_activity'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 8),
        if (_activities.isEmpty)
          Text(_t('no_activity'), style: TextStyle(fontSize: 13, color: kSecondary))
        else
          for (final a in _activities.take(15))
            Container(
              padding: const EdgeInsets.symmetric(vertical: 10),
              decoration: BoxDecoration(border: Border(top: BorderSide(color: kLine))),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: 44,
                    child: Text(a.time, style: TextStyle(fontSize: 12, color: kSecondary)),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(a.title, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: kText), overflow: TextOverflow.ellipsis),
                        if (a.subtitle.isNotEmpty)
                          Text(a.subtitle, style: TextStyle(fontSize: 12, color: kSecondary), overflow: TextOverflow.ellipsis),
                      ],
                    ),
                  ),
                ],
              ),
            ),
      ],
    );
  }

  // DEDICATED FULL-HEIGHT TOUCHPAD TAB + 1-TAP FULL-SCREEN TRACKPAD MODE
  Widget _buildTouchpadTab() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
      child: Column(
        children: [
          Row(
            children: [
              Text(_t('touchpad'), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: kText)),
              const Spacer(),
              Text('${_t('sensitivity')} ${_touchpadSpeed.toStringAsFixed(1)}x', style: TextStyle(fontSize: 12, color: kSecondary)),
              SizedBox(width: 8),
              FilledButton.icon(
                onPressed: _openFullScreenTrackpad,
                style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8)),
                icon: Icon(Icons.fullscreen_rounded, size: 17),
                label: Text(_t('fullscreen_pad'), style: TextStyle(fontSize: 12.5)),
              ),
            ],
          ),
          Slider(
            value: _touchpadSpeed,
            min: 0.8,
            max: 3.5,
            activeColor: kAccent,
            onChanged: (v) => setState(() => _touchpadSpeed = v),
          ),
          Expanded(
            child: _KairoTrackpadSurface(
              bgColor: kSurface,
              borderColor: kLine,
              textColor: kSecondary,
              hint: _t('touchpad_hint'),
              sensitivity: _touchpadSpeed,
              onMove: (dx, dy) => _send('mouse_move', {'dx': dx, 'dy': dy}),
              onScroll: (dy) => _send('mouse_scroll', {'dy': dy}),
              onClick: (btn) => _send('mouse_click', {'button': btn}),
            ),
          ),
          SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: OutlinedButton(onPressed: () => _send('mouse_click', {'button': 'left'}), child: Text(_t('left_click')))),
              SizedBox(width: 8),
              Expanded(child: OutlinedButton(onPressed: () => _send('mouse_click', {'button': 'middle'}), child: Text(_t('middle_click')))),
              SizedBox(width: 8),
              Expanded(child: OutlinedButton(onPressed: () => _send('mouse_click', {'button': 'right'}), child: Text(_t('right_click')))),
            ],
          ),
        ],
      ),
    );
  }

  void _openFullScreenPcRemote() {
    unawaited(_send('pc_remote_start', {}));
    unawaited(_send('pc_monitors_req', {}));
    Navigator.of(context)
        .push(
          MaterialPageRoute<void>(
            builder: (_) => _FullScreenPcRemotePage(
              palette: _p,
              lang: widget.lang,
              hostName: _hostName,
              frameListenable: _pcRemoteFrame,
              monitorsListenable: _pcMonitors,
              activeMonitorListenable: _pcActiveMonitor,
              onSend: _send,
            ),
          ),
        )
        .then((_) => _send('pc_remote_stop', {}));
  }

  void _openFullScreenTrackpad() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => _FullScreenTrackpadPage(
          palette: _p,
          lang: widget.lang,
          initialSpeed: _touchpadSpeed,
          onSpeedChanged: (v) => setState(() => _touchpadSpeed = v),
          onSend: _send,
        ),
      ),
    );
  }

  Widget _buildRemoteTab() {
    final npTitle = (_nowPlaying['title'] as String?) ?? '';
    final npArtist = (_nowPlaying['artist'] as String?) ?? '';
    final npApp = (_nowPlaying['app'] as String?) ?? '';
    final npPlaying = _nowPlaying['playing'] == true;

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        // NOW PLAYING (SMTC)
        Row(
          children: [
            Expanded(child: Text(_t('now_playing'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            TextButton(onPressed: () => _send('media_info_req', {}), child: Text('Refresh')),
          ],
        ),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                npTitle.isNotEmpty ? npTitle : _t('nothing_playing'),
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: kText),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              if (npArtist.isNotEmpty || npApp.isNotEmpty) ...[
                SizedBox(height: 2),
                Text(
                  [if (npArtist.isNotEmpty) npArtist, if (npApp.isNotEmpty) npApp].join(' · '),
                  style: TextStyle(fontSize: 12, color: kSecondary),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
              SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: OutlinedButton(onPressed: () => _send('media_control', {'action': 'previous'}), child: Icon(Icons.skip_previous_rounded, size: 20))),
                  SizedBox(width: 8),
                  Expanded(
                    child: FilledButton(
                      onPressed: () {
                        _send('media_control', {'action': 'play_pause'});
                        Future<void>.delayed(const Duration(milliseconds: 400), () => _send('media_info_req', {}));
                      },
                      child: Icon(npPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded, size: 22),
                    ),
                  ),
                  SizedBox(width: 8),
                  Expanded(child: OutlinedButton(onPressed: () => _send('media_control', {'action': 'next'}), child: Icon(Icons.skip_next_rounded, size: 20))),
                ],
              ),
            ],
          ),
        ),
        SizedBox(height: 18),

        // MASTER VOLUME + QUICK PRESETS
        Row(
          children: [
            Expanded(child: Text(_t('master_vol'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            Text('${_masterVolume.round()}%', style: TextStyle(fontSize: 12.5, color: kSecondary)),
            IconButton(
              icon: Icon(_masterMuted ? Icons.volume_off_outlined : Icons.volume_up_outlined, size: 19, color: kAccent),
              onPressed: () {
                final next = !_masterMuted;
                setState(() => _masterMuted = next);
                _send('master_audio_set', {'muted': next});
              },
            ),
          ],
        ),
        Slider(
          value: _masterVolume.clamp(0, 100),
          min: 0,
          max: 100,
          activeColor: kAccent,
          onChanged: (v) => setState(() => _masterVolume = v),
          onChangeEnd: (v) => _send('master_audio_set', {'volume': v.round(), 'muted': false}),
        ),
        Row(
          children: [
            for (final preset in [20, 60, 100]) ...[
              Expanded(
                child: OutlinedButton(
                  onPressed: () {
                    setState(() {
                      _masterVolume = preset.toDouble();
                      _masterMuted = false;
                    });
                    _send('master_audio_set', {'volume': preset, 'muted': false});
                  },
                  child: Text('$preset%'),
                ),
              ),
              if (preset != 100) SizedBox(width: 8),
            ],
          ],
        ),
        SizedBox(height: 18),

        // WIRELESS KEYBOARD
        Text(_t('keyboard'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _kbdCtrl,
                onSubmitted: (v) {
                  if (v.isNotEmpty) {
                    _send('key_type', {'text': v});
                    _kbdCtrl.clear();
                  }
                },
                decoration: InputDecoration(
                  hintText: _t('keyboard_hint'),
                  isDense: true,
                  filled: true,
                  fillColor: kSurface,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: kLine)),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: kLine)),
                ),
              ),
            ),
            SizedBox(width: 8),
            FilledButton(
              onPressed: () {
                if (_kbdCtrl.text.isNotEmpty) {
                  _send('key_type', {'text': _kbdCtrl.text});
                  _kbdCtrl.clear();
                }
              },
              child: Text(_t('send')),
            ),
          ],
        ),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: () => _send('key_special', {'key': 'backspace'}), child: Text('Backspace'))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: () => _send('key_special', {'key': 'enter'}), child: Text('Enter'))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: () => _send('key_special', {'key': 'escape'}), child: Text('Esc'))),
          ],
        ),
        SizedBox(height: 18),

        // PRESENTER REMOTE
        Text(_t('presenter'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: () => _send('presenter', {'action': 'start'}), child: Text('F5'))),
            SizedBox(width: 6),
            Expanded(child: OutlinedButton(onPressed: () => _send('presenter', {'action': 'prev'}), child: Text('Prev'))),
            SizedBox(width: 6),
            Expanded(child: FilledButton(onPressed: () => _send('presenter', {'action': 'next'}), child: Text('Next'))),
            SizedBox(width: 6),
            Expanded(child: OutlinedButton(onPressed: () => _send('presenter', {'action': 'exit'}), child: Text('Exit'))),
          ],
        ),
        SizedBox(height: 18),

        // APP VOLUME MIXER
        Row(
          children: [
            Expanded(child: Text(_t('app_mixer'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            TextButton(onPressed: () => _send('audio_sessions_req', {}), child: Text('Refresh')),
          ],
        ),
        if (_audioSessions.isEmpty)
          Text('Tap Refresh to load active PC apps.', style: TextStyle(fontSize: 12.5, color: kSecondary))
        else
          for (final app in _audioSessions)
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${app['name'] ?? 'App'}',
                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: kText),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      Text('${app['volume'] ?? 100}%', style: TextStyle(fontSize: 12, color: kSecondary)),
                      IconButton(
                        icon: Icon(
                          app['muted'] == true ? Icons.volume_off_outlined : Icons.volume_up_outlined,
                          size: 18,
                          color: kSecondary,
                        ),
                        onPressed: () {
                          final nextMute = !(app['muted'] == true);
                          setState(() => app['muted'] = nextMute);
                          _send('set_app_volume', {'pid': app['pid'], 'muted': nextMute});
                        },
                      ),
                    ],
                  ),
                  Slider(
                    value: ((app['volume'] as num?)?.toDouble() ?? 100).clamp(0, 100),
                    min: 0,
                    max: 100,
                    activeColor: kAccent,
                    onChanged: (v) => setState(() => app['volume'] = v.round()),
                    onChangeEnd: (v) => _send('set_app_volume', {'pid': app['pid'], 'volume': v.round()}),
                  ),
                ],
              ),
            ),
      ],
    );
  }

  Widget _buildScreenAndToolsTab() {
    final bat = (_pcStats?['battery_percent'] as num?)?.toInt() ?? -1;
    final diskFree = _pcStats?['disk_free_gb'];
    final diskTot = _pcStats?['disk_total_gb'];
    final upMin = (_pcStats?['uptime_min'] as num?)?.toInt() ?? 0;

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        // LIVE PC HARDWARE MONITOR
        Row(
          children: [
            Expanded(child: Text(_t('pc_hardware'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            TextButton(onPressed: () => _send('pc_stats_req', {}), child: Text('Refresh')),
          ],
        ),
        if (_pcStats != null)
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(child: _hwStatTile('CPU', '${_pcStats!['cpu_percent'] ?? 0}%')),
                    Expanded(child: _hwStatTile('RAM', '${_pcStats!['ram_used_gb'] ?? 0}/${_pcStats!['ram_total_gb'] ?? 0} GB')),
                    Expanded(child: _hwStatTile('Disk C:', diskTot != null && diskTot != 0 ? '$diskFree/$diskTot GB' : '—')),
                  ],
                ),
                SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(child: _hwStatTile('Battery', bat >= 0 ? '$bat%' : 'AC')),
                    Expanded(child: _hwStatTile('Uptime', '${(upMin / 60).floor()}h ${upMin % 60}m')),
                    Expanded(child: _hwStatTile('Cores', '${_pcStats!['cpu_cores'] ?? 0}')),
                  ],
                ),
              ],
            ),
          ),
        SizedBox(height: 18),

        // CUSTOM PC MACROS + STREAM DECK MODE
        Row(
          children: [
            Expanded(child: Text(_t('pc_macros'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            TextButton.icon(
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => _StreamDeckPage(
                      palette: _p,
                      macros: _macros,
                      focusMode: _focusMode,
                      onRunMacro: (id) => _send('run_macro', {'id': id}),
                      onSend: _send,
                    ),
                  ),
                );
              },
              icon: Icon(Icons.grid_view_rounded, size: 16),
              label: Text(_t('stream_deck')),
            ),
          ],
        ),
        if (_macros.isNotEmpty) ...[
          SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _macros
                .map(
                  (m) => ActionChip(
                    avatar: Icon(Icons.bolt_rounded, size: 16, color: kAccent),
                    label: Text('${m['label'] ?? 'Macro'}', style: TextStyle(color: kText, fontSize: 12.5)),
                    backgroundColor: kSurface,
                    side: BorderSide(color: kLine),
                    onPressed: () => _send('run_macro', {'id': m['id']}),
                  ),
                )
                .toList(),
          ),
        ],
        SizedBox(height: 16),

        // FOCUS / DND SYNC
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.do_not_disturb_on_outlined, size: 19, color: _focusMode ? kAccent : kSecondary),
              SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_t('focus_mode'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: kText)),
                    Text('Silence phone toast alerts during games or slides', style: TextStyle(fontSize: 11.5, color: kSecondary)),
                  ],
                ),
              ),
              Switch(
                value: _focusMode,
                activeThumbColor: kAccent,
                onChanged: (v) {
                  setState(() => _focusMode = v);
                  _send('focus_mode_set', {'enabled': v});
                },
              ),
            ],
          ),
        ),
        SizedBox(height: 14),

        // LIVE PC WINDOW / APP SWITCHER
        Row(
          children: [
            Expanded(child: Text(_t('open_windows'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            TextButton(onPressed: () => _send('pc_windows_req', {}), child: Text('Refresh')),
          ],
        ),
        if (_pcWindows.isEmpty)
          Text('Tap Refresh to view and switch open windows on $_hostName.', style: TextStyle(fontSize: 12.5, color: kSecondary))
        else
          for (final w in _pcWindows.take(12))
            Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${w['title'] ?? ''}', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w500, color: kText), overflow: TextOverflow.ellipsis),
                        Text('${w['name'] ?? ''}', style: TextStyle(fontSize: 11, color: kSecondary)),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: () => _send('pc_window_action', {'pid': w['pid'], 'action': 'focus'}),
                    style: TextButton.styleFrom(minimumSize: Size(44, 32), padding: EdgeInsets.symmetric(horizontal: 6)),
                    child: Text('Focus', style: TextStyle(fontSize: 12)),
                  ),
                  IconButton(
                    icon: Icon(Icons.minimize_rounded, size: 17, color: kSecondary),
                    onPressed: () => _send('pc_window_action', {'pid': w['pid'], 'action': 'minimize'}),
                    constraints: BoxConstraints(minWidth: 32, minHeight: 32),
                    padding: EdgeInsets.zero,
                  ),
                  IconButton(
                    icon: Icon(Icons.close_rounded, size: 17, color: kDanger),
                    onPressed: () => _send('pc_window_action', {'pid': w['pid'], 'action': 'close'}),
                    constraints: BoxConstraints(minWidth: 32, minHeight: 32),
                    padding: EdgeInsets.zero,
                  ),
                ],
              ),
            ),
        SizedBox(height: 16),

        // ANYDESK-STYLE LIVE REMOTE DESKTOP (PHONE -> PC)
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.desktop_mac_outlined, size: 20, color: kAccent),
              SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_t('remote_desktop'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
                    Text('Multi-monitor, 20-30 FPS & live draw', style: TextStyle(fontSize: 11.5, color: kSecondary)),
                  ],
                ),
              ),
              FilledButton(
                onPressed: _openFullScreenPcRemote,
                child: Text('Control PC'),
              ),
            ],
          ),
        ),
        SizedBox(height: 12),

        // BIDIRECTIONAL AUDIO (LISTEN TO PC AUDIO + PHONE AS PC MIC)
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.headphones_outlined, size: 19, color: kAccent),
                  SizedBox(width: 8),
                  Text(_t('bi_audio'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
                ],
              ),
              SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        if (_pcAudioListening) {
                          setState(() => _pcAudioListening = false);
                          await _nativeChannel.invokeMethod('stopPcAudioPlayer');
                          await _send('pc_audio_stop', {});
                        } else {
                          final ok = await _nativeChannel.invokeMethod<bool>('startPcAudioPlayer') ?? false;
                          if (ok && mounted) {
                            setState(() => _pcAudioListening = true);
                            await _send('pc_audio_start', {});
                          }
                        }
                      },
                      icon: Icon(_pcAudioListening ? Icons.volume_off_outlined : Icons.volume_up_outlined, size: 16),
                      label: Text(_pcAudioListening ? 'Stop PC Audio' : 'Listen PC Audio', style: TextStyle(fontSize: 12)),
                    ),
                  ),
                  SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        if (_micActive) {
                          setState(() => _micActive = false);
                          await _nativeChannel.invokeMethod('stopPhoneMic');
                          await _send('mic_stopped', {});
                        } else {
                          final ok = await _nativeChannel.invokeMethod<bool>('startPhoneMic') ?? false;
                          if (mounted) setState(() => _micActive = ok);
                        }
                      },
                      icon: Icon(_micActive ? Icons.mic_off_outlined : Icons.mic_none_outlined, size: 16),
                      label: Text(_micActive ? 'Stop Mic' : 'Phone as Mic', style: TextStyle(fontSize: 12)),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        SizedBox(height: 12),

        // AUTO-SYNC FOLDER (DOWNLOADS/KAIRO/SYNC)
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.folder_copy_outlined, size: 20, color: kAccent),
              SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_t('sync_folder'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
                    Text('Downloads/Kairo/Sync', style: TextStyle(fontSize: 11.5, color: kSecondary)),
                  ],
                ),
              ),
              OutlinedButton(
                onPressed: () {
                  unawaited(_pushSyncManifest());
                  _addActivity('Auto-Sync', 'Syncing Downloads/Kairo/Sync...', snack: true);
                },
                child: Text('Sync Now'),
              ),
            ],
          ),
        ),
        SizedBox(height: 12),

        // PHONE SCREEN MIRROR TO PC
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.cast_connected_outlined, size: 20, color: kAccent),
              SizedBox(width: 10),
              Expanded(child: Text(_t('screen_mirror'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
              FilledButton(
                onPressed: () async {
                  if (_mirroringScreen) {
                    await _nativeChannel.invokeMethod('stopScreenMirror');
                    setState(() => _mirroringScreen = false);
                    await _send('screen_mirror_stopped', {});
                  } else {
                    final ok = await _nativeChannel.invokeMethod<bool>('startScreenMirror') ?? false;
                    if (ok && mounted) setState(() => _mirroringScreen = true);
                  }
                },
                child: Text(_mirroringScreen ? _t('stop_mirror') : _t('start_mirror')),
              ),
            ],
          ),
        ),
        SizedBox(height: 18),

        // PEEK PC SCREEN + SCREENSHOT TO PHONE
        Row(
          children: [
            Expanded(child: Text(_t('peek_screen'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            OutlinedButton(
              onPressed: () => _send('screenshot_to_phone', {}),
              child: Text(_t('pc_screenshot'), style: TextStyle(fontSize: 12)),
            ),
            SizedBox(width: 6),
            FilledButton(
              onPressed: _peekingScreen
                  ? null
                  : () {
                      setState(() => _peekingScreen = true);
                      _send('peek_screen_req', {});
                    },
              child: Text(_peekingScreen ? '...' : 'Peek'),
            ),
          ],
        ),
        SizedBox(height: 10),
        Container(
          height: 180,
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          clipBehavior: Clip.antiAlias,
          child: _pcScreenBytes != null
              ? Image.memory(_pcScreenBytes!, fit: BoxFit.contain)
              : Center(child: Text(_t('peek_screen'), style: TextStyle(fontSize: 13, color: kSecondary))),
        ),
        SizedBox(height: 20),

        // FIND & SECURITY CONTROLS
        Text(_t('find_security'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 10),
        Row(
          children: [
            Expanded(child: FilledButton.icon(onPressed: () => _send('ring_pc', {}), icon: Icon(Icons.notifications_active_outlined, size: 17), label: Text(_t('ring_pc')))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton.icon(onPressed: () => _send('stop_ring_pc', {}), icon: Icon(Icons.volume_off_outlined, size: 17), label: Text(_t('stop_alarm')))),
          ],
        ),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton.icon(onPressed: () => _send('lock_pc', {}), icon: Icon(Icons.lock_outline_rounded, size: 17), label: Text(_t('lock_pc')))),
            SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _confirmPowerAction(_t('sleep_pc'), 'Put $_hostName into sleep mode?', () => _send('sleep_pc', {})),
                icon: Icon(Icons.bedtime_outlined, size: 17),
                label: Text(_t('sleep_pc')),
              ),
            ),
          ],
        ),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton.icon(onPressed: () => _send('quick_action', {'action': 'screen_off'}), icon: Icon(Icons.monitor_outlined, size: 17), label: Text(_t('screen_off')))),
            SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _confirmPowerAction(_t('shutdown_60'), 'Cancelable within 60 seconds.', () => _send('quick_action', {'action': 'shutdown_60'})),
                icon: Icon(Icons.power_settings_new_rounded, size: 17),
                label: Text(_t('shutdown_60')),
              ),
            ),
          ],
        ),
        SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          child: OutlinedButton(
            onPressed: () => _send('quick_action', {'action': 'cancel_shutdown'}),
            child: Text('Cancel Scheduled Shutdown'),
          ),
        ),
        if (_savedMacAddress.isNotEmpty) ...[
          SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: _sendWakeOnLan,
              icon: Icon(Icons.power_outlined, size: 17),
              label: Text(_t('wake_pc')),
            ),
          ),
        ],
      ],
    );
  }

  Widget _hwStatTile(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: TextStyle(fontSize: 11, color: kSecondary)),
        SizedBox(height: 2),
        Text(value, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText), overflow: TextOverflow.ellipsis),
      ],
    );
  }

  Widget _buildSettingsTab() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(_t('appearance'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.dark_mode_outlined, size: 20, color: kSecondary),
              SizedBox(width: 12),
              Expanded(child: Text(_t('dark_mode'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: kText))),
              Switch(
                value: widget.darkMode,
                activeThumbColor: kAccent,
                onChanged: (v) {
                  widget.onDarkModeChanged(v);
                  _persistSavedPc(darkOverride: v);
                },
              ),
            ],
          ),
        ),
        SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.language_outlined, size: 20, color: kSecondary),
              SizedBox(width: 12),
              Expanded(child: Text(_t('language'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: kText))),
              DropdownButton<String>(
                value: widget.lang,
                underline: SizedBox.shrink(),
                dropdownColor: kSurface,
                style: TextStyle(fontSize: 13, color: kText),
                items: kMobileLanguages
                    .map((l) => DropdownMenuItem(value: l.code, child: Text(l.name)))
                    .toList(),
                onChanged: (v) {
                  if (v != null) {
                    widget.onLangChanged(v);
                    _persistSavedPc(langOverride: v);
                  }
                },
              ),
            ],
          ),
        ),
        SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.shield_outlined, size: 20, color: kSecondary),
              SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_t('bg_service'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: kText)),
                    Text(_t('bg_service_sub'), style: TextStyle(fontSize: 11.5, color: kSecondary)),
                  ],
                ),
              ),
              Switch(
                value: _bgServiceEnabled,
                activeThumbColor: kAccent,
                onChanged: (v) {
                  setState(() => _bgServiceEnabled = v);
                  if (_paired) {
                    _nativeChannel.invokeMethod('setForegroundService', {
                      'enabled': v,
                      'title': 'Kairo',
                      'text': 'Connected to $_hostName',
                    });
                  }
                },
              ),
            ],
          ),
        ),
        SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(Icons.autorenew_rounded, size: 20, color: _autoReconnectEnabled ? kAccent : kSecondary),
              SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_t('auto_reconnect'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: kText)),
                    Text(_t('auto_reconnect_sub'), style: TextStyle(fontSize: 11.5, color: kSecondary)),
                  ],
                ),
              ),
              Switch(
                value: _autoReconnectEnabled,
                activeThumbColor: kAccent,
                onChanged: (v) {
                  setState(() => _autoReconnectEnabled = v);
                  unawaited(_persistSavedPc());
                },
              ),
            ],
          ),
        ),
        SizedBox(height: 18),
        Text('Permissions & Sync', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 10),
        _settingsTile(
          icon: Icons.notifications_outlined,
          title: _t('notif_sync'),
          subtitle: 'Mirror phone alerts and reply from PC',
          active: _isNotifEnabled,
          onTap: () => _nativeChannel.invokeMethod('openNotificationSettings'),
        ),
        SizedBox(height: 8),
        _settingsTile(
          icon: Icons.lock_outline_rounded,
          title: _t('remote_lock'),
          subtitle: 'Allow Kairo PC to lock this screen',
          active: _isAdminActive,
          onTap: () => _nativeChannel.invokeMethod('requestDeviceAdmin'),
        ),
        SizedBox(height: 8),
        _settingsTile(
          icon: Icons.photo_library_outlined,
          title: _t('photos_access'),
          subtitle: 'Show recent camera photos in PC Photos tab',
          active: _hasPhotosPerm,
          onTap: () async {
            await _nativeChannel.invokeMethod('requestPhotosPermission');
            await Future<void>.delayed(const Duration(seconds: 1));
            await _refreshDeviceInfo();
            if (_hasPhotosPerm) unawaited(_pushPhotosList(18));
          },
        ),
        SizedBox(height: 8),
        _settingsTile(
          icon: Icons.touch_app_outlined,
          title: 'Remote Control (PC → Phone)',
          subtitle: 'Allow Kairo PC to tap & swipe your phone screen',
          active: _isRemoteControlActive,
          onTap: () => _nativeChannel.invokeMethod('openAccessibilitySettings'),
        ),
        SizedBox(height: 8),
        _settingsTile(
          icon: Icons.sms_outlined,
          title: '2-Way SMS & Contacts',
          subtitle: 'Read and send SMS messages from Kairo Desktop',
          active: _hasSmsPerm,
          onTap: () async {
            await _nativeChannel.invokeMethod('requestSmsPermission');
            await Future<void>.delayed(const Duration(seconds: 1));
            await _refreshDeviceInfo();
          },
        ),
        SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Cloud E2E Relay', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
              SizedBox(height: 4),
              Text(
                _hasCloudCreds ? 'Configured ($_cloudRelayUrl)' : 'Not configured. Set Relay URL in Kairo Desktop status bar.',
                style: TextStyle(fontSize: 12.5, color: kSecondary),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _stepRow(String num, String text) {
    return Row(
      children: [
        Text(num, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: kAccent)),
        SizedBox(width: 10),
        Expanded(child: Text(text, style: TextStyle(fontSize: 13, color: kSecondary))),
      ],
    );
  }

  Widget _iconCircleBtn(IconData icon, VoidCallback onTap) {
    return Material(
      color: Colors.white.withValues(alpha: 0.9),
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Padding(padding: const EdgeInsets.all(8), child: Icon(icon, size: 18, color: kText)),
      ),
    );
  }

  Widget _surfaceActionCard({required IconData icon, required String title, VoidCallback? onTap}) {
    return Material(
      color: kSurface,
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(icon, size: 20, color: kAccent),
                  const Spacer(),
                  Icon(Icons.north_east_rounded, size: 16, color: kSecondary),
                ],
              ),
              SizedBox(height: 14),
              Text(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: kText)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _settingsTile({
    required IconData icon,
    required String title,
    required String subtitle,
    required bool active,
    required VoidCallback onTap,
  }) {
    return Material(
      color: kSurface,
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
          child: Row(
            children: [
              Icon(icon, size: 20, color: kSecondary),
              SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: kText)),
                    Text(subtitle, style: TextStyle(fontSize: 12, color: kSecondary)),
                  ],
                ),
              ),
              Text(
                active ? 'Active' : 'Enable',
                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: active ? kConnected : kAccent),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _KairoTrackpadSurface extends StatefulWidget {
  final Color bgColor;
  final Color borderColor;
  final Color textColor;
  final String hint;
  final double sensitivity;
  final void Function(int dx, int dy) onMove;
  final void Function(int dy) onScroll;
  final void Function(String button) onClick;

  const _KairoTrackpadSurface({
    required this.bgColor,
    required this.borderColor,
    required this.textColor,
    required this.hint,
    required this.sensitivity,
    required this.onMove,
    required this.onScroll,
    required this.onClick,
  });

  @override
  State<_KairoTrackpadSurface> createState() => _KairoTrackpadSurfaceState();
}

class _KairoTrackpadSurfaceState extends State<_KairoTrackpadSurface> {
  final Set<int> _pointers = {};
  int _maxPointersInGesture = 0;
  DateTime? _downAt;
  double _totalMoved = 0;

  @override
  Widget build(BuildContext context) {
    return Listener(
      behavior: HitTestBehavior.opaque,
      onPointerDown: (ev) {
        if (_pointers.isEmpty) {
          _downAt = DateTime.now();
          _totalMoved = 0;
          _maxPointersInGesture = 1;
        }
        _pointers.add(ev.pointer);
        if (_pointers.length > _maxPointersInGesture) {
          _maxPointersInGesture = _pointers.length;
        }
      },
      onPointerMove: (ev) {
        _totalMoved += ev.delta.distance;
        if (_pointers.length == 1) {
          final dx = (ev.delta.dx * widget.sensitivity).round();
          final dy = (ev.delta.dy * widget.sensitivity).round();
          if (dx != 0 || dy != 0) widget.onMove(dx, dy);
        } else if (_pointers.length >= 2) {
          final sdy = (-ev.delta.dy * 6).round();
          if (sdy.abs() >= 6) widget.onScroll(sdy);
        }
      },
      onPointerUp: (ev) {
        _pointers.remove(ev.pointer);
        if (_pointers.isEmpty && _downAt != null) {
          final dur = DateTime.now().difference(_downAt!).inMilliseconds;
          if (dur < 220 && _totalMoved < 12) {
            widget.onClick(_maxPointersInGesture >= 2 ? 'right' : 'left');
          }
          _downAt = null;
        }
      },
      onPointerCancel: (ev) => _pointers.remove(ev.pointer),
      child: Container(
        width: double.infinity,
        height: double.infinity,
        decoration: BoxDecoration(
          color: widget.bgColor,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: widget.borderColor),
        ),
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.mouse_outlined, size: 32, color: widget.textColor),
              SizedBox(height: 8),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Text(
                  widget.hint,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12.5, color: widget.textColor),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FullScreenTrackpadPage extends StatefulWidget {
  final MintuPalette palette;
  final String lang;
  final double initialSpeed;
  final ValueChanged<double> onSpeedChanged;
  final Future<void> Function(String type, Map<String, dynamic> payload) onSend;

  const _FullScreenTrackpadPage({
    required this.palette,
    required this.lang,
    required this.initialSpeed,
    required this.onSpeedChanged,
    required this.onSend,
  });

  @override
  State<_FullScreenTrackpadPage> createState() => _FullScreenTrackpadPageState();
}

class _FullScreenTrackpadPageState extends State<_FullScreenTrackpadPage> {
  late double _speed;
  bool _showKbd = false;
  final _kbdCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _speed = widget.initialSpeed;
  }

  @override
  void dispose() {
    _kbdCtrl.dispose();
    super.dispose();
  }

  String _t(String k) => trMobile(widget.lang, k);

  @override
  Widget build(BuildContext context) {
    final p = widget.palette;
    return Scaffold(
      backgroundColor: p.bg,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 6, 12, 6),
              child: Row(
                children: [
                  IconButton(
                    icon: Icon(Icons.close_fullscreen_rounded, color: p.text),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                  Text(_t('touchpad'), style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.text)),
                  const Spacer(),
                  Text('${_speed.toStringAsFixed(1)}x', style: TextStyle(fontSize: 12, color: p.secondary)),
                  SizedBox(
                    width: 105,
                    child: Slider(
                      value: _speed,
                      min: 0.8,
                      max: 3.5,
                      activeColor: p.accent,
                      onChanged: (v) {
                        setState(() => _speed = v);
                        widget.onSpeedChanged(v);
                      },
                    ),
                  ),
                  IconButton(
                    icon: Icon(Icons.keyboard_outlined, color: _showKbd ? p.accent : p.text),
                    onPressed: () => setState(() => _showKbd = !_showKbd),
                  ),
                ],
              ),
            ),
            if (_showKbd)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _kbdCtrl,
                        autofocus: true,
                        onSubmitted: (v) {
                          if (v.isNotEmpty) {
                            widget.onSend('key_type', {'text': v});
                            _kbdCtrl.clear();
                          }
                        },
                        decoration: InputDecoration(
                          hintText: _t('keyboard_hint'),
                          isDense: true,
                          filled: true,
                          fillColor: p.surface,
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: p.line)),
                        ),
                      ),
                    ),
                    SizedBox(width: 6),
                    IconButton(
                      icon: Icon(Icons.backspace_outlined, color: p.text),
                      onPressed: () => widget.onSend('key_special', {'key': 'backspace'}),
                    ),
                    FilledButton(
                      onPressed: () {
                        if (_kbdCtrl.text.isNotEmpty) {
                          widget.onSend('key_type', {'text': _kbdCtrl.text});
                          _kbdCtrl.clear();
                        }
                      },
                      child: Text(_t('send')),
                    ),
                  ],
                ),
              ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: _KairoTrackpadSurface(
                  bgColor: p.surface,
                  borderColor: p.line,
                  textColor: p.secondary,
                  hint: _t('touchpad_hint'),
                  sensitivity: _speed,
                  onMove: (dx, dy) => widget.onSend('mouse_move', {'dx': dx, 'dy': dy}),
                  onScroll: (dy) => widget.onSend('mouse_scroll', {'dy': dy}),
                  onClick: (btn) => widget.onSend('mouse_click', {'button': btn}),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
              child: Row(
                children: [
                  Expanded(
                    flex: 3,
                    child: SizedBox(
                      height: 48,
                      child: OutlinedButton(
                        onPressed: () => widget.onSend('mouse_click', {'button': 'left'}),
                        child: Text(_t('left_click')),
                      ),
                    ),
                  ),
                  SizedBox(width: 8),
                  Expanded(
                    flex: 2,
                    child: SizedBox(
                      height: 48,
                      child: OutlinedButton(
                        onPressed: () => widget.onSend('mouse_click', {'button': 'middle'}),
                        child: Text(_t('middle_click')),
                      ),
                    ),
                  ),
                  SizedBox(width: 8),
                  Expanded(
                    flex: 3,
                    child: SizedBox(
                      height: 48,
                      child: OutlinedButton(
                        onPressed: () => widget.onSend('mouse_click', {'button': 'right'}),
                        child: Text(_t('right_click')),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AnnStroke {
  final Color color;
  final List<Offset> points;
  _AnnStroke(this.color, this.points);
}

class _AnnPainter extends CustomPainter {
  final List<_AnnStroke> strokes;
  _AnnPainter(this.strokes);

  @override
  void paint(Canvas canvas, Size size) {
    for (final s in strokes) {
      if (s.points.length < 2) continue;
      final paint = Paint()
        ..color = s.color
        ..strokeWidth = 3.5
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..style = PaintingStyle.stroke;
      final path = Path()
        ..moveTo(s.points[0].dx * size.width, s.points[0].dy * size.height);
      for (int i = 1; i < s.points.length; i++) {
        path.lineTo(s.points[i].dx * size.width, s.points[i].dy * size.height);
      }
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _AnnPainter oldDelegate) => true;
}

class _FullScreenPcRemotePage extends StatefulWidget {
  final MintuPalette palette;
  final String lang;
  final String hostName;
  final ValueNotifier<Uint8List?> frameListenable;
  final ValueNotifier<List<Map<String, dynamic>>> monitorsListenable;
  final ValueNotifier<int> activeMonitorListenable;
  final Future<void> Function(String type, Map<String, dynamic> payload) onSend;

  const _FullScreenPcRemotePage({
    required this.palette,
    required this.lang,
    required this.hostName,
    required this.frameListenable,
    required this.monitorsListenable,
    required this.activeMonitorListenable,
    required this.onSend,
  });

  @override
  State<_FullScreenPcRemotePage> createState() => _FullScreenPcRemotePageState();
}

class _FullScreenPcRemotePageState extends State<_FullScreenPcRemotePage> {
  bool _rightClickMode = false;
  bool _showKbd = false;
  bool _annotateMode = false;
  int _fps = 20;
  String _annHex = '#EF4444';
  final List<_AnnStroke> _strokes = [];
  List<Offset> _activePoints = [];
  int _lastMoveMs = 0;
  final _kbdCtrl = TextEditingController();
  final _imgKey = GlobalKey();

  @override
  void dispose() {
    _kbdCtrl.dispose();
    super.dispose();
  }

  Color _hexToColor(String h) {
    if (h == '#3B82F6') return const Color(0xFF3B82F6);
    if (h == '#F59E0B') return const Color(0xFFF59E0B);
    return const Color(0xFFEF4444);
  }

  String _t(String k) => trMobile(widget.lang, k);

  @override
  Widget build(BuildContext context) {
    final p = widget.palette;
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Column(
          children: [
            Container(
              color: p.surface,
              padding: const EdgeInsets.fromLTRB(4, 4, 8, 4),
              child: Row(
                children: [
                  IconButton(
                    icon: Icon(Icons.close_rounded, color: p.text),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                  Expanded(
                    child: Text(
                      '${widget.hostName} · $_fps FPS',
                      style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: p.text),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  TextButton(
                    onPressed: () {
                      final next = _fps == 20 ? 30 : _fps == 30 ? 10 : 20;
                      setState(() => _fps = next);
                      widget.onSend('pc_remote_config', {'fps': next});
                    },
                    child: Text('${_fps}fps', style: TextStyle(fontSize: 12, color: p.accent)),
                  ),
                  IconButton(
                    icon: Icon(Icons.draw_outlined, color: _annotateMode ? p.accent : p.text),
                    onPressed: () => setState(() => _annotateMode = !_annotateMode),
                  ),
                  IconButton(
                    icon: Icon(Icons.keyboard_outlined, color: _showKbd ? p.accent : p.text),
                    onPressed: () => setState(() => _showKbd = !_showKbd),
                  ),
                ],
              ),
            ),
            ValueListenableBuilder<List<Map<String, dynamic>>>(
              valueListenable: widget.monitorsListenable,
              builder: (_, mons, _) {
                if (mons.length <= 1 && !_annotateMode) return SizedBox.shrink();
                return Container(
                  color: p.surface,
                  padding: const EdgeInsets.fromLTRB(10, 0, 10, 6),
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        if (mons.length > 1)
                          ValueListenableBuilder<int>(
                            valueListenable: widget.activeMonitorListenable,
                            builder: (_, activeIdx, _) => Row(
                              children: mons
                                  .map((m) {
                                    final idx = (m['index'] as num?)?.toInt() ?? 0;
                                    final sel = idx == activeIdx;
                                    return Padding(
                                      padding: const EdgeInsets.only(right: 6),
                                      child: ChoiceChip(
                                        label: Text('Display ${idx + 1}', style: TextStyle(fontSize: 11.5)),
                                        selected: sel,
                                        onSelected: (_) {
                                          widget.activeMonitorListenable.value = idx;
                                          widget.onSend('pc_remote_config', {'monitor_index': idx});
                                        },
                                      ),
                                    );
                                  })
                                  .toList(),
                            ),
                          ),
                        if (_annotateMode) ...[
                          for (final c in ['#EF4444', '#3B82F6', '#F59E0B'])
                            Padding(
                              padding: const EdgeInsets.only(right: 6),
                              child: GestureDetector(
                                onTap: () => setState(() => _annHex = c),
                                child: Container(
                                  width: 24,
                                  height: 24,
                                  decoration: BoxDecoration(
                                    color: _hexToColor(c),
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: _annHex == c ? p.text : Colors.transparent,
                                      width: 2,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          TextButton(
                            onPressed: () {
                              setState(() => _strokes.clear());
                              widget.onSend('annotate_clear', {});
                            },
                            child: Text('Clear', style: TextStyle(fontSize: 12)),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              },
            ),
            if (_showKbd)
              Container(
                color: p.surface,
                padding: const EdgeInsets.fromLTRB(10, 0, 10, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _kbdCtrl,
                        autofocus: true,
                        onSubmitted: (v) {
                          if (v.isNotEmpty) {
                            widget.onSend('key_type', {'text': v});
                            _kbdCtrl.clear();
                          }
                        },
                        decoration: InputDecoration(
                          hintText: _t('keyboard_hint'),
                          isDense: true,
                          filled: true,
                          fillColor: p.bg,
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: p.line)),
                        ),
                      ),
                    ),
                    SizedBox(width: 6),
                    IconButton(
                      icon: Icon(Icons.backspace_outlined, color: p.text),
                      onPressed: () => widget.onSend('key_special', {'key': 'backspace'}),
                    ),
                    FilledButton(
                      onPressed: () {
                        if (_kbdCtrl.text.isNotEmpty) {
                          widget.onSend('key_type', {'text': _kbdCtrl.text});
                          _kbdCtrl.clear();
                        }
                      },
                      child: Text(_t('send')),
                    ),
                  ],
                ),
              ),
            Expanded(
              child: Center(
                child: ValueListenableBuilder<Uint8List?>(
                  valueListenable: widget.frameListenable,
                  builder: (ctx, bytes, _) {
                    if (bytes == null) {
                      return Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          CircularProgressIndicator(color: p.accent),
                          SizedBox(height: 12),
                          Text('Connecting live PC stream...', style: TextStyle(color: Colors.white70, fontSize: 13)),
                        ],
                      );
                    }
                    return Builder(
                      builder: (c) {
                        Offset normOf(Offset local) {
                          final rb = _imgKey.currentContext?.findRenderObject() as RenderBox?;
                          final sz = rb?.size ?? const Size(1, 1);
                          return Offset(
                            (local.dx / (sz.width <= 0 ? 1 : sz.width)).clamp(0.0, 1.0),
                            (local.dy / (sz.height <= 0 ? 1 : sz.height)).clamp(0.0, 1.0),
                          );
                        }
                        return GestureDetector(
                          onTapUp: _annotateMode
                              ? null
                              : (d) {
                                  final pt = normOf(d.localPosition);
                                  widget.onSend('pc_remote_click_norm', {
                                    'x': pt.dx,
                                    'y': pt.dy,
                                    'button': _rightClickMode ? 'right' : 'left',
                                  });
                                },
                          onDoubleTapDown: _annotateMode
                              ? null
                              : (d) {
                                  final pt = normOf(d.localPosition);
                                  widget.onSend('pc_remote_click_norm', {'x': pt.dx, 'y': pt.dy, 'button': 'double'});
                                },
                          onLongPressStart: _annotateMode
                              ? null
                              : (d) {
                                  final pt = normOf(d.localPosition);
                                  widget.onSend('pc_remote_click_norm', {'x': pt.dx, 'y': pt.dy, 'button': 'right'});
                                },
                          onPanStart: _annotateMode
                              ? (d) {
                                  final pt = normOf(d.localPosition);
                                  setState(() {
                                    _activePoints = [pt];
                                    _strokes.add(_AnnStroke(_hexToColor(_annHex), _activePoints));
                                  });
                                }
                              : null,
                          onPanUpdate: (d) {
                            final pt = normOf(d.localPosition);
                            if (_annotateMode) {
                              setState(() => _activePoints.add(pt));
                              return;
                            }
                            final now = DateTime.now().millisecondsSinceEpoch;
                            if (now - _lastMoveMs < 45) return;
                            _lastMoveMs = now;
                            widget.onSend('pc_remote_move_norm', {'x': pt.dx, 'y': pt.dy});
                          },
                          onPanEnd: _annotateMode
                              ? (_) {
                                  if (_activePoints.length >= 2) {
                                    widget.onSend('annotate_stroke', {
                                      'color': _annHex,
                                      'points': _activePoints.map((o) => {'x': o.dx, 'y': o.dy}).toList(),
                                    });
                                  }
                                  _activePoints = [];
                                }
                              : null,
                          child: Stack(
                            children: [
                              Image.memory(
                                bytes,
                                key: _imgKey,
                                gaplessPlayback: true,
                                fit: BoxFit.contain,
                              ),
                              if (_strokes.isNotEmpty)
                                Positioned.fill(
                                  child: IgnorePointer(
                                    child: CustomPaint(painter: _AnnPainter(_strokes)),
                                  ),
                                ),
                            ],
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
            ),
            Container(
              color: p.surface,
              padding: const EdgeInsets.fromLTRB(10, 4, 10, 4),
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (final item in const [
                      ('Alt+Tab', 'alt+tab'),
                      ('Win', 'win'),
                      ('Win+D', 'win+d'),
                      ('Ctrl+C', 'ctrl+c'),
                      ('Ctrl+V', 'ctrl+v'),
                      ('Ctrl+Z', 'ctrl+z'),
                      ('Esc', 'esc'),
                      ('F5', 'f5'),
                    ])
                      Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: OutlinedButton(
                          onPressed: () => widget.onSend('key_combo', {'combo': item.$2}),
                          style: OutlinedButton.styleFrom(
                            minimumSize: Size(44, 30),
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          ),
                          child: Text(item.$1, style: TextStyle(fontSize: 11.5)),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            Container(
              color: p.surface,
              padding: const EdgeInsets.fromLTRB(10, 4, 10, 8),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => setState(() => _rightClickMode = !_rightClickMode),
                      child: Text(_rightClickMode ? 'Mode: Right Click' : 'Mode: Left Click', style: TextStyle(fontSize: 12)),
                    ),
                  ),
                  SizedBox(width: 6),
                  OutlinedButton(
                    onPressed: () => widget.onSend('mouse_scroll', {'dy': 200}),
                    child: Icon(Icons.keyboard_arrow_up_rounded, size: 18),
                  ),
                  SizedBox(width: 6),
                  OutlinedButton(
                    onPressed: () => widget.onSend('mouse_scroll', {'dy': -200}),
                    child: Icon(Icons.keyboard_arrow_down_rounded, size: 18),
                  ),
                  SizedBox(width: 6),
                  OutlinedButton(
                    onPressed: () => widget.onSend('key_special', {'key': 'enter'}),
                    child: Text('Enter', style: TextStyle(fontSize: 12)),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StreamDeckPage extends StatelessWidget {
  final MintuPalette palette;
  final List<Map<String, dynamic>> macros;
  final bool focusMode;
  final void Function(String id) onRunMacro;
  final Future<void> Function(String type, Map<String, dynamic> payload) onSend;

  const _StreamDeckPage({
    required this.palette,
    required this.macros,
    required this.focusMode,
    required this.onRunMacro,
    required this.onSend,
  });

  @override
  Widget build(BuildContext context) {
    final p = palette;
    final builtIns = <(String, IconData, VoidCallback)>[
      ('Play / Pause', Icons.play_arrow_rounded, () => onSend('media_control', {'action': 'play_pause'})),
      ('Mute PC', Icons.volume_off_outlined, () => onSend('media_control', {'action': 'mute'})),
      ('Screenshot', Icons.screenshot_monitor_outlined, () => onSend('screenshot_to_phone', {})),
      ('Lock PC', Icons.lock_outline_rounded, () => onSend('lock_pc', {})),
      ('Screen Off', Icons.monitor_outlined, () => onSend('quick_action', {'action': 'screen_off'})),
      ('Find PC', Icons.notifications_active_outlined, () => onSend('ring_pc', {})),
      ('Alt+Tab', Icons.tab_rounded, () => onSend('key_combo', {'combo': 'alt+tab'})),
      ('Desktop', Icons.desktop_windows_outlined, () => onSend('key_combo', {'combo': 'win+d'})),
      ('Task Mgr', Icons.speed_rounded, () => onSend('key_combo', {'combo': 'ctrl+shift+esc'})),
    ];

    final tiles = <Widget>[
      for (final m in macros)
        _deckTile(p, '${m['label'] ?? 'Macro'}', Icons.bolt_rounded, true, () {
          HapticFeedback.lightImpact();
          onRunMacro('${m['id'] ?? ''}');
        }),
      for (final b in builtIns)
        _deckTile(p, b.$1, b.$2, false, () {
          HapticFeedback.lightImpact();
          b.$3();
        }),
    ];

    return Scaffold(
      backgroundColor: p.bg,
      appBar: AppBar(title: Text('Kairo Stream Deck', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
      body: GridView.count(
        crossAxisCount: 3,
        padding: const EdgeInsets.all(14),
        mainAxisSpacing: 10,
        crossAxisSpacing: 10,
        childAspectRatio: 1.0,
        children: tiles,
      ),
    );
  }

  Widget _deckTile(MintuPalette p, String label, IconData icon, bool accentTint, VoidCallback onTap) {
    return InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: accentTint ? p.accentSoft : p.surface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: accentTint ? p.accent.withValues(alpha: 0.4) : p.line),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 26, color: accentTint ? p.accent : p.text),
            SizedBox(height: 8),
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: p.text),
            ),
          ],
        ),
      ),
    );
  }
}
