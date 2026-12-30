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

  void _setDarkMode(bool v) => setState(() => _darkMode = v);
  void _setLang(String code) => setState(() => _lang = code);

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

  MobileScannerController? _qrCtrl;
  bool _qrHandled = false;
  bool _torchOn = false;

  _PairView _pairView = _PairView.qr;
  int _connectedTab = 0; // 0 Home, 1 Remote, 2 Screen & Tools, 3 Settings
  String _pinDigits = '';

  WebSocket? _ws;
  Timer? _heartbeatTimer;
  String? _sessionToken;
  String _transportMode = ''; // 'LAN' | 'CLOUD'

  String _cloudRelayUrl = '';
  String _cloudRoomId = '';
  String _cloudRoomSecret = '';
  String _savedHostName = '';
  String _savedMacAddress = '';
  List<Map<String, dynamic>> _audioSessions = [];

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
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _refreshDeviceInfo();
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
      }
    });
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
          _savedHostName = (map['hostName'] as String?) ?? '';
          _savedMacAddress = (map['macAddress'] as String?) ?? '';
          _cloudRelayUrl = (map['relayUrl'] as String?) ?? '';
          _cloudRoomId = (map['roomId'] as String?) ?? '';
          _cloudRoomSecret = (map['roomSecret'] as String?) ?? '';
        });
        if (map['darkMode'] is bool) widget.onDarkModeChanged(map['darkMode'] as bool);
        if (map['lang'] is String && (map['lang'] as String).isNotEmpty) widget.onLangChanged(map['lang'] as String);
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
      if (res != null && mounted) {
        setState(() {
          _deviceModel = (res['model'] as String?) ?? _deviceModel;
          _batteryPercent = (res['battery'] as int?) ?? _batteryPercent;
          _isCharging = (res['isCharging'] as bool?) ?? _isCharging;
          _isAdminActive = (res['isAdminActive'] as bool?) ?? false;
          _isNotifEnabled = (res['isNotifListenerEnabled'] as bool?) ?? false;
          _hasPhotosPerm = (res['hasPhotosPermission'] as bool?) ?? false;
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

  Future<void> _downloadPcFile(String id, String name) async {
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
      await _saveBytesLocally(name, builder.takeBytes());
    } catch (e) {
      _addActivity('Download failed', '$e', snack: true, isError: true);
    } finally {
      client.close();
    }
  }

  Future<void> _uploadBytes(String fileName, Uint8List bytes) async {
    if (_uploading) return;
    setState(() => _uploading = true);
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
      try {
        final req = await client.postUrl(Uri.parse('http://$host:$httpPort/upload'));
        req.headers.set('x-file-name', fileName);
        req.headers.set('x-mintu-token', token);
        req.headers.contentLength = bytes.length;
        req.add(bytes);
        final resp = await req.close().timeout(const Duration(seconds: 30));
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
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _pickAndSend({required bool photosOnly}) async {
    if (_uploading) return;
    final picked = await FilePicker.platform.pickFiles(
      type: photosOnly ? FileType.image : FileType.any,
      withData: false,
    );
    final filePath = picked?.files.single.path;
    final fileName = picked?.files.single.name;
    if (filePath == null || fileName == null) return;
    final bytes = await File(filePath).readAsBytes();
    await _uploadBytes(fileName, bytes);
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
          _hostName = (payload['host_name'] as String?) ?? _hostCtrl.text.trim();
          if ((payload['mac_address'] as String?)?.isNotEmpty == true) {
            _savedMacAddress = payload['mac_address'] as String;
          }
          _pcStats = (payload['pc_stats'] as Map?)?.cast<String, dynamic>();
          if (ok && cloud != null) {
            _cloudRelayUrl = (cloud['relay_url'] as String?) ?? _cloudRelayUrl;
            _cloudRoomId = (cloud['room_id'] as String?) ?? _cloudRoomId;
            _cloudRoomSecret = (cloud['room_secret'] as String?) ?? _cloudRoomSecret;
            _savedHostName = _hostName;
          }
        });
      }
      if (ok) {
        unawaited(_persistSavedPc());
        _addActivity('Connected to $_hostName', 'Wi-Fi Direct session started');
        await _sendHeartbeat();
        _heartbeatTimer?.cancel();
        _heartbeatTimer = Timer.periodic(const Duration(seconds: 20), (_) => _sendHeartbeat());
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
      if (txt.isNotEmpty) {
        await Clipboard.setData(ClipboardData(text: txt));
        _addActivity('Copied from PC', txt, snack: true);
      }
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
      final bytes = await _nativeChannel.invokeMethod<Uint8List>('readPhotoBytes', {'id': id});
      if (bytes != null) unawaited(_uploadBytes(name, bytes));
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
      if (id.isNotEmpty) unawaited(_downloadPcFile(id, name));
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
    if (!mounted) return;
    setState(() {
      _connecting = false;
      _paired = false;
      _transportMode = '';
      _sessionToken = null;
      _qrHandled = false;
    });
  }

  Future<void> _disconnect() async {
    _heartbeatTimer?.cancel();
    await _ws?.close();
    _ws = null;
    _handleSocketClosed();
  }

  Future<void> _connectWithHostAndPin(String host, int port, String pin) async {
    if (_connecting) return;
    if (host.isEmpty || pin.length < 6) {
      _addActivity('Enter PC IP and 6-digit PIN', 'Tap Find PC to fill IP', snack: true, isError: true);
      return;
    }

    setState(() => _connecting = true);
    await _refreshDeviceInfo();

    try {
      _heartbeatTimer?.cancel();
      await _ws?.close();
      final socket = await WebSocket.connect('ws://$host:$port').timeout(const Duration(seconds: 4));
      _ws = socket;
      _transportMode = 'LAN';

      socket.listen(
        (raw) async {
          try {
            await _handleProtocolMessage(jsonDecode(raw as String) as Map<String, dynamic>);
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
      _addActivity('Cannot reach $host:$port', 'Check Wi-Fi & Firewall', snack: true, isError: true);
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
              _stepRow('01', 'Open Kairo on your PC'),
              SizedBox(height: 6),
              _stepRow('02', 'Connect both devices to the same Wi-Fi'),
              SizedBox(height: 6),
              _stepRow('03', 'Point the camera at the QR code'),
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
                        label: Text(_scanningLan ? 'Scanning...' : 'Find PC'),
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
                              'Connected · $modeText',
                              style: TextStyle(fontSize: 12.5, color: kSecondary),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: _disconnect,
                    child: Text('Disconnect', style: TextStyle(color: kAccent, fontWeight: FontWeight.w500)),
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
          onDestinationSelected: (i) => setState(() => _connectedTab = i),
          destinations: [
            NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded, color: kAccent), label: 'Home'),
            NavigationDestination(icon: Icon(Icons.touch_app_outlined), selectedIcon: Icon(Icons.touch_app_rounded, color: kAccent), label: 'Remote'),
            NavigationDestination(icon: Icon(Icons.desktop_windows_outlined), selectedIcon: Icon(Icons.desktop_windows_rounded, color: kAccent), label: 'PC Tools'),
            NavigationDestination(icon: Icon(Icons.tune_outlined), selectedIcon: Icon(Icons.tune_rounded, color: kAccent), label: 'Settings'),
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
        Text('Send to PC', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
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
                    hintText: 'Type a message or paste a link...',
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
                child: Text('Send'),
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
        SizedBox(height: 10),
        _surfaceActionCard(
          icon: Icons.document_scanner_outlined,
          title: _t('scan_ocr'),
          onTap: () => _nativeChannel.invokeMethod('scanTextOcrForPc'),
        ),
        SizedBox(height: 22),
        Text('Recent activity', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 8),
        if (_activities.isEmpty)
          Text('No recent activity yet.', style: TextStyle(fontSize: 13, color: kSecondary))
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

  Widget _buildRemoteTab() {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text('Virtual Touchpad', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 8),
        GestureDetector(
          onPanUpdate: (d) => _send('mouse_move', {'dx': (d.delta.dx * 1.9).round(), 'dy': (d.delta.dy * 1.9).round()}),
          onTap: () => _send('mouse_click', {'button': 'left'}),
          onDoubleTap: () => _send('mouse_click', {'button': 'double'}),
          child: Container(
            height: 170,
            decoration: BoxDecoration(
              color: kSurface,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: kLine),
            ),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.touch_app_outlined, color: kSecondary, size: 28),
                  SizedBox(height: 6),
                  Text('Drag to move cursor · Tap to click', style: TextStyle(fontSize: 12.5, color: kSecondary)),
                ],
              ),
            ),
          ),
        ),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: () => _send('mouse_click', {'button': 'left'}), child: Text('Left'))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: () => _send('mouse_click', {'button': 'right'}), child: Text('Right'))),
            SizedBox(width: 8),
            OutlinedButton(onPressed: () => _send('mouse_scroll', {'dy': 180}), child: Icon(Icons.keyboard_arrow_up_rounded, size: 18)),
            SizedBox(width: 6),
            OutlinedButton(onPressed: () => _send('mouse_scroll', {'dy': -180}), child: Icon(Icons.keyboard_arrow_down_rounded, size: 18)),
          ],
        ),
        SizedBox(height: 18),
        Text('Wireless Keyboard', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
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
                  hintText: 'Type directly onto PC...',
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
              child: Text('Type'),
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
        Text('Presenter Remote', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: () => _send('presenter', {'action': 'start'}), child: Text('Start F5'))),
            SizedBox(width: 6),
            Expanded(child: OutlinedButton(onPressed: () => _send('presenter', {'action': 'prev'}), child: Text('Prev'))),
            SizedBox(width: 6),
            Expanded(child: FilledButton(onPressed: () => _send('presenter', {'action': 'next'}), child: Text('Next'))),
            SizedBox(width: 6),
            Expanded(child: OutlinedButton(onPressed: () => _send('presenter', {'action': 'exit'}), child: Text('Exit'))),
          ],
        ),
        SizedBox(height: 18),
        Text('Media & Volume', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: () => _send('media_control', {'action': 'previous'}), child: Icon(Icons.skip_previous_rounded, size: 20))),
            SizedBox(width: 8),
            Expanded(child: FilledButton(onPressed: () => _send('media_control', {'action': 'play_pause'}), child: Icon(Icons.play_arrow_rounded, size: 20))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: () => _send('media_control', {'action': 'next'}), child: Icon(Icons.skip_next_rounded, size: 20))),
          ],
        ),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: () => _send('media_control', {'action': 'vol_down'}), child: Text('Vol -'))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: () => _send('media_control', {'action': 'vol_up'}), child: Text('Vol +'))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: () => _send('media_control', {'action': 'mute'}), child: Text('Mute'))),
          ],
        ),
        SizedBox(height: 18),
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
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        if (_pcStats != null) ...[
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(color: kSurface, borderRadius: BorderRadius.circular(8), border: Border.all(color: kLine)),
            child: Row(
              children: [
                Icon(Icons.memory_outlined, size: 18, color: kSecondary),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'CPU ${_pcStats!['cpu_percent'] ?? 0}% · RAM ${_pcStats!['ram_used_gb'] ?? 0}/${_pcStats!['ram_total_gb'] ?? 0} GB',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: kText),
                  ),
                ),
                TextButton(onPressed: () => _send('pc_stats_req', {}), child: Text('Refresh')),
              ],
            ),
          ),
          SizedBox(height: 16),
        ],
        Row(
          children: [
            Expanded(child: Text(_t('peek_screen'), style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText))),
            FilledButton(
              onPressed: _peekingScreen
                  ? null
                  : () {
                      setState(() => _peekingScreen = true);
                      _send('peek_screen_req', {});
                    },
              child: Text(_peekingScreen ? 'Capturing...' : 'Capture Screen'),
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
              : Center(child: Text('Tap Capture Screen to preview your PC.', style: TextStyle(fontSize: 13, color: kSecondary))),
        ),
        SizedBox(height: 20),
        Text('Find & Security Controls', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 10),
        Row(
          children: [
            Expanded(child: FilledButton.icon(onPressed: () => _send('ring_pc', {}), icon: Icon(Icons.notifications_active_outlined, size: 17), label: Text('Ring PC'))),
            SizedBox(width: 8),
            Expanded(child: OutlinedButton.icon(onPressed: () => _send('stop_ring_pc', {}), icon: Icon(Icons.volume_off_outlined, size: 17), label: Text('Stop Alarm'))),
          ],
        ),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton.icon(onPressed: () => _send('lock_pc', {}), icon: Icon(Icons.lock_outline_rounded, size: 17), label: Text('Lock PC'))),
            SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _confirmPowerAction('Sleep PC?', 'Put $_hostName into sleep mode?', () => _send('sleep_pc', {})),
                icon: Icon(Icons.bedtime_outlined, size: 17),
                label: Text('Sleep PC'),
              ),
            ),
          ],
        ),
        SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: OutlinedButton.icon(onPressed: () => _send('quick_action', {'action': 'screen_off'}), icon: Icon(Icons.monitor_outlined, size: 17), label: Text('Screen Off'))),
            SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _confirmPowerAction('Shutdown PC in 60s?', 'You can cancel within 60 seconds.', () => _send('quick_action', {'action': 'shutdown_60'})),
                icon: Icon(Icons.power_settings_new_rounded, size: 17),
                label: Text('Shutdown'),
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
        SizedBox(height: 18),
        Text('Permissions & Sync', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: kText)),
        SizedBox(height: 10),
        _settingsTile(
          icon: Icons.notifications_outlined,
          title: 'Notification Sync & Quick Reply',
          subtitle: 'Mirror phone alerts and reply from PC',
          active: _isNotifEnabled,
          onTap: () => _nativeChannel.invokeMethod('openNotificationSettings'),
        ),
        SizedBox(height: 8),
        _settingsTile(
          icon: Icons.lock_outline_rounded,
          title: 'Remote Lock Phone',
          subtitle: 'Allow Kairo PC to lock this screen',
          active: _isAdminActive,
          onTap: () => _nativeChannel.invokeMethod('requestDeviceAdmin'),
        ),
        SizedBox(height: 8),
        _settingsTile(
          icon: Icons.photo_library_outlined,
          title: 'Recent Photos Access',
          subtitle: 'Show recent camera photos in PC Photos tab',
          active: _hasPhotosPerm,
          onTap: () async {
            await _nativeChannel.invokeMethod('requestPhotosPermission');
            await Future<void>.delayed(const Duration(seconds: 1));
            await _refreshDeviceInfo();
            if (_hasPhotosPerm) unawaited(_pushPhotosList(18));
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
