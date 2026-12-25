import 'package:av_smartbilling_mobile/src/app.dart';
import 'package:av_smartbilling_mobile/src/screens/activation_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('renders ActivationScreen with Google sign-in and license fallback', (tester) async {
    final widget = MaterialApp(
      home: ActivationScreen(controller: FakeAppController()),
    );

    await tester.pumpWidget(widget);

    expect(find.text('AV Smartbilling'), findsOneWidget);
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.text('Sign in with license key instead'), findsOneWidget);
    expect(find.text('Activate License Key'), findsNothing);

    await tester.tap(find.text('Sign in with license key instead'));
    await tester.pump();

    expect(find.text('Activate License Key'), findsOneWidget);
  });
}

class FakeAppController extends ChangeNotifier implements AppController {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
