import 'package:flutter_test/flutter_test.dart';
import 'package:mintu_connect/l10n.dart';
import 'package:mintu_connect/main.dart';

void main() {
  test('parsePairingUri, Wake-on-LAN Magic Packet, and 25 languages work cleanly', () {
    final parsed = parsePairingUri(
      'kairo://pair?id=pc-1&host=192.168.1.42&port=48101&http=48102&pin=654321',
    );
    expect(parsed, isNotNull);
    expect(parsed!.host, '192.168.1.42');
    expect(parsed.wsPort, 48101);
    expect(parsed.httpPort, 48102);
    expect(parsed.pin, '654321');
    expect(
      parsePairingUri('mintu-connect://pair?id=pc-1&host=10.0.0.5&port=48101&http=48102&pin=111222'),
      isNotNull,
    );
    expect(parsePairingUri('https://example.com'), isNull);

    final wol = buildWolMagicPacket('AA:BB:CC:DD:EE:FF');
    expect(wol, isNotNull);
    expect(wol!.length, 102);
    expect(wol[0], 0xFF);
    expect(wol[5], 0xFF);
    expect(wol[6], 0xAA);
    expect(wol[11], 0xFF);
    expect(buildWolMagicPacket('invalid'), isNull);

    expect(kMobileLanguages.length, 25);
    expect(trMobile('az', 'connect'), 'Qoşul');
    expect(trMobile('az', 'tab_touchpad'), 'Mouse');
    expect(trMobile('tr', 'fullscreen_pad'), 'Tam Ekran');
    expect(isMobileRtl('ar'), isTrue);
    // Verify every single one of the 25 languages has complete key coverage
    final enKeys = kMobileTranslations['en']!.keys;
    for (final lang in kMobileLanguages) {
      final map = kMobileTranslations[lang.code];
      expect(map, isNotNull, reason: 'Missing language ${lang.code}');
      for (final k in enKeys) {
        expect(map![k], isNotNull, reason: 'Missing key $k in ${lang.code}');
      }
    }
  });

  testWidgets('Kairo renders QR pairing screen and transitions cleanly to PIN entry keypad',
      (WidgetTester tester) async {
    await tester.pumpWidget(const MintuConnectApp(enableLiveCamera: false));

    expect(find.text('Pair with your PC'), findsOneWidget);
    expect(find.text('Enter PIN instead'), findsOneWidget);

    await tester.tap(find.text('Enter PIN instead'));
    await tester.pumpAndSettle();

    expect(find.text('Enter PIN'), findsOneWidget);
    expect(find.text('0 of 6 digits'), findsOneWidget);

    await tester.tap(find.text('4'));
    await tester.tap(find.text('8'));
    await tester.tap(find.text('2'));
    await tester.pump();
    expect(find.text('3 of 6 digits'), findsOneWidget);
  });
}
