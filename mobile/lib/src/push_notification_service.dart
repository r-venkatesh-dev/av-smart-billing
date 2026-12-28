import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'low_stock_notification_service.dart';

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Background Firebase initialization failure must not crash background isolate.
  }
}

class PushAlertPayload {
  const PushAlertPayload({
    required this.id,
    required this.title,
    required this.body,
    required this.receivedAt,
    this.type,
  });

  final String id;
  final String title;
  final String body;
  final DateTime receivedAt;
  final String? type;
}

class PushNotificationService {
  PushNotificationService({
    http.Client? client,
    LowStockNotificationService? localNotifications,
  }) : _client = client ?? http.Client(),
       _localNotifications = localNotifications ?? LowStockNotificationService();

  static const _apiUrl = String.fromEnvironment(
    'AVSB_API_URL',
    defaultValue: 'https://avsmartbilling.in',
  );

  final http.Client _client;
  final LowStockNotificationService _localNotifications;

  bool _initialized = false;
  String? _activeGrantToken;
  String? _lastPushToken;
  StreamSubscription<String>? _tokenRefreshSub;
  StreamSubscription<RemoteMessage>? _foregroundMessageSub;

  Future<void> initializeAndSync({
    String? licenseGrantToken,
    void Function(PushAlertPayload alert)? onForegroundAlert,
  }) async {
    _activeGrantToken = licenseGrantToken;
    if (!Platform.isAndroid) return;

    try {
      if (!_initialized) {
        if (Firebase.apps.isEmpty) {
          await Firebase.initializeApp();
        }
        FirebaseMessaging.onBackgroundMessage(
          firebaseMessagingBackgroundHandler,
        );
        final messaging = FirebaseMessaging.instance;
        await messaging.requestPermission(
          alert: true,
          badge: true,
          sound: true,
        );

        // Standard FCM HTTP v1 `message.token` uses the FCM registration token.
        // ignore: deprecated_member_use
        _tokenRefreshSub ??= messaging.onTokenRefresh.listen((newToken) {
          final trimmed = newToken.trim();
          if (trimmed.isEmpty) return;
          _lastPushToken = trimmed;
          final currentGrant = _activeGrantToken;
          if (currentGrant != null && currentGrant.isNotEmpty) {
            unawaited(_uploadToken(currentGrant, trimmed));
          }
        });

        _foregroundMessageSub ??= FirebaseMessaging.onMessage.listen((message) {
          final title =
              message.notification?.title ??
              (message.data['title'] as String?) ??
              'AV Smartbilling';
          final body =
              message.notification?.body ??
              (message.data['body'] as String?) ??
              'You have a new update.';
          final type = message.data['type'] as String?;

          unawaited(
            _localNotifications.showGeneralNotification(
              title: title,
              body: body,
              payload: type,
            ),
          );

          onForegroundAlert?.call(
            PushAlertPayload(
              id:
                  message.messageId ??
                  'fcm-${DateTime.now().millisecondsSinceEpoch}',
              title: title,
              body: body,
              receivedAt: message.sentTime ?? DateTime.now(),
              type: type,
            ),
          );
        });

        _initialized = true;
      }

      if (licenseGrantToken != null && licenseGrantToken.isNotEmpty) {
        if (_lastPushToken != null) {
          await _uploadToken(licenseGrantToken, _lastPushToken!);
        }
        // ignore: deprecated_member_use
        final fcmToken = await FirebaseMessaging.instance.getToken();
        if (fcmToken != null && fcmToken.trim().isNotEmpty) {
          _lastPushToken = fcmToken.trim();
          debugPrint('[AVSB-FCM] Obtained FCM token (len=${_lastPushToken!.length})');
          await _uploadToken(licenseGrantToken, _lastPushToken!);
        } else {
          debugPrint('[AVSB-FCM] getToken() returned null/empty.');
        }
      }
    } catch (error) {
      debugPrint('[AVSB-FCM] initializeAndSync failed: $error');
    }
  }

  Future<void> clearDeviceToken(String? licenseGrantToken) async {
    _activeGrantToken = null;
    if (!Platform.isAndroid ||
        licenseGrantToken == null ||
        licenseGrantToken.isEmpty) {
      return;
    }
    try {
      await _client
          .delete(
            Uri.parse('$_apiUrl/api/mobile/notifications/token'),
            headers: {
              'Authorization': 'Bearer $licenseGrantToken',
              'User-Agent': 'AV-Smartbilling-Mobile',
            },
          )
          .timeout(const Duration(seconds: 6));
    } catch (_) {
      // Ignore offline/signout network cleanup errors.
    }
  }

  Future<void> _uploadToken(String grantToken, String fcmToken) async {
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        final response = await _client
            .post(
              Uri.parse('$_apiUrl/api/mobile/notifications/token'),
              headers: {
                'Authorization': 'Bearer $grantToken',
                'Content-Type': 'application/json',
                'User-Agent': 'AV-Smartbilling-Mobile',
              },
              body: jsonEncode({
                'fcmToken': fcmToken,
                'platform': 'ANDROID',
              }),
            )
            .timeout(const Duration(seconds: 8));
        debugPrint('[AVSB-FCM] Token sync response: ${response.statusCode}');
        if (response.statusCode >= 200 && response.statusCode < 300) {
          return;
        }
      } catch (error) {
        debugPrint('[AVSB-FCM] Token sync attempt ${attempt + 1} failed: $error');
      }
      if (attempt == 0) {
        await Future<void>.delayed(const Duration(seconds: 2));
      }
    }
  }

  void dispose() {
    unawaited(_tokenRefreshSub?.cancel());
    unawaited(_foregroundMessageSub?.cancel());
    _tokenRefreshSub = null;
    _foregroundMessageSub = null;
  }
}
