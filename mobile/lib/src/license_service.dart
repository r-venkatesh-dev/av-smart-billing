import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cryptography/cryptography.dart';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

import 'models.dart';

class LicenseRevokedException implements Exception {
  const LicenseRevokedException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class InternetRequiredException implements Exception {
  const InternetRequiredException([
    this.message = 'Internet is required for sign-in.',
  ]);
  final String message;

  @override
  String toString() => message;
}

class GoogleLoginSessionStart {
  const GoogleLoginSessionStart({
    required this.sessionId,
    required this.connectUrl,
  });
  final String sessionId;
  final String connectUrl;
}

class GoogleLoginPollResult {
  const GoogleLoginPollResult({
    required this.status,
    this.session,
    this.errorMessage,
  });
  final String status;
  final LicenseSession? session;
  final String? errorMessage;
}

class LicenseService {
  LicenseService({http.Client? client, FlutterSecureStorage? storage})
    : _client = client ?? http.Client(),
      _storage = storage ?? const FlutterSecureStorage();

  static const _apiUrl = String.fromEnvironment(
    'AVSB_API_URL',
    defaultValue: 'https://avsmartbilling.in',
  );
  static const _sessionKey = 'avsb_license_session_v1';
  static const _backupKeyStorageKey = 'avsb_backup_key_seed_v1';
  final http.Client _client;
  final FlutterSecureStorage _storage;
  String? _cachedFingerprint;

  Future<String?> _safeRead(String key) async {
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        return await _storage.read(key: key);
      } on PlatformException {
        if (attempt == 0) {
          await Future<void>.delayed(const Duration(milliseconds: 60));
          continue;
        }
        try {
          await _storage.delete(key: key);
        } catch (_) {}
        return null;
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  Future<void> _safeWrite(String key, String value) async {
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        await _storage.write(key: key, value: value);
        return;
      } on PlatformException {
        if (attempt == 0) {
          await Future<void>.delayed(const Duration(milliseconds: 60));
          try {
            await _storage.delete(key: key);
          } catch (_) {}
          continue;
        }
      } catch (_) {
        return;
      }
    }
  }

  Future<void> _safeDelete(String key) async {
    try {
      await _storage.delete(key: key);
    } catch (_) {}
  }

  Map<String, dynamic> _decodeJsonObject(String raw, String fallbackError) {
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        return decoded;
      }
    } catch (_) {}
    throw Exception(fallbackError);
  }

  Future<LicenseSession?> readSession() =>
      readStoredSession(allowExpiredPaid: false);

  Future<LicenseSession?> readActiveSession() => readSession();

  Future<LicenseSession?> readStoredSession({
    bool allowExpiredPaid = false,
  }) async {
    final raw = await _safeRead(_sessionKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      final session = LicenseSession.fromJson(
        jsonDecode(raw) as Map<String, dynamic>,
      );
      await _verify(
        session,
        ignoreExpiry: allowExpiredPaid || session.isFreePlan,
      );
      if (!allowExpiredPaid && !session.isFreePlan && session.isExpired) {
        await clearSession();
        return null;
      }
      return session;
    } catch (_) {
      await clearSession();
      return null;
    }
  }

  Future<void> clearSession() async {
    await _safeDelete(_sessionKey);
  }

  Future<String?> readBackupKeySeed() => _safeRead(_backupKeyStorageKey);

  Future<LicenseSession> activate(String licenseKey) async {
    final clean = licenseKey.trim().toUpperCase();
    final fingerprint = await _fingerprint();
    final deviceName = await _deviceName();
    await _safeWrite(
      _backupKeyStorageKey,
      clean.replaceAll('-', ''),
    );
    final payload = await _post('/api/license/activate', {
      'licenseKey': clean,
      'deviceFingerprint': fingerprint,
      'deviceName': deviceName,
      'client': 'MOBILE',
    });
    return _saveResponse(payload);
  }

  Future<GoogleLoginSessionStart> startGoogleLoginSession() async {
    final fingerprint = await _fingerprint();
    final deviceName = await _deviceName();
    final response = await _sendWithRetry(
      () => _client
          .post(
            Uri.parse('$_apiUrl/api/auth/google/session'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'client': 'MOBILE',
              'deviceFingerprint': fingerprint,
              'deviceName': deviceName,
            }),
          )
          .timeout(const Duration(seconds: 20)),
    );

    final payload = _decodeJsonObject(
      response.body,
      'Could not reach sign-in server. Please try again.',
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
        (payload['error'] as String?) ?? 'Could not start Google sign-in.',
      );
    }
    final sessionId = payload['sessionId'] as String?;
    final connectUrl = payload['connectUrl'] as String?;
    if (sessionId == null ||
        sessionId.isEmpty ||
        connectUrl == null ||
        connectUrl.isEmpty) {
      throw Exception('Sign-in server returned an incomplete response.');
    }
    return GoogleLoginSessionStart(
      sessionId: sessionId,
      connectUrl: connectUrl,
    );
  }

  Future<GoogleLoginPollResult> pollGoogleLoginSession(String sessionId) async {
    final response = await _sendWithRetry(
      () => _client
          .get(
            Uri.parse(
              '$_apiUrl/api/auth/google/session?sessionId=${Uri.encodeQueryComponent(sessionId)}',
            ),
          )
          .timeout(const Duration(seconds: 15)),
      retryOnce: false,
    );

    final payload = _decodeJsonObject(
      response.body,
      'Invalid response while checking sign-in status.',
    );
    final status = (payload['status'] as String?) ?? 'PENDING';
    if (status == 'COMPLETED') {
      final session = await _saveResponse(payload);
      return GoogleLoginPollResult(status: status, session: session);
    }
    return GoogleLoginPollResult(
      status: status,
      errorMessage:
          (payload['errorMessage'] as String?) ?? (payload['error'] as String?),
    );
  }

  Future<LicenseSession> validate(LicenseSession current) async {
    final payload = await _post('/api/license/validate', {
      'deviceId': current.deviceId,
      'deviceFingerprint': await _fingerprint(),
      'client': 'MOBILE',
    });
    return _saveResponse(payload);
  }

  Future<String> getRenewalUrl(LicenseSession current) async {
    try {
      final response = await _post('/api/license/renewal-session', {
        'deviceId': current.deviceId,
        'deviceFingerprint': await _fingerprint(),
      });
      final renewalUrl = response['renewalUrl'] as String?;
      if (renewalUrl != null && renewalUrl.isNotEmpty) {
        return renewalUrl;
      }
    } catch (_) {}
    return '$_apiUrl/renew';
  }

  Future<String> _fingerprint() async {
    if (_cachedFingerprint != null && _cachedFingerprint!.length >= 32) {
      return _cachedFingerprint!;
    }
    const key = 'avsb_device_fingerprint_v1';
    final existing = await _safeRead(key);
    if (existing != null && existing.length >= 32) {
      _cachedFingerprint = existing;
      return existing;
    }
    String seed;
    try {
      if (Platform.isAndroid) {
        final info = await DeviceInfoPlugin().androidInfo;
        seed =
            '${info.manufacturer}|${info.model}|${info.device}|${info.id}|${DateTime.now().microsecondsSinceEpoch}';
      } else {
        seed = 'mobile|${DateTime.now().microsecondsSinceEpoch}';
      }
    } catch (_) {
      seed = 'mobile|${DateTime.now().microsecondsSinceEpoch}';
    }
    final hash = await Sha256().hash(utf8.encode(seed));
    final created = base64UrlEncode(hash.bytes);
    _cachedFingerprint = created;
    await _safeWrite(key, created);
    return created;
  }

  Future<String> _deviceName() async {
    if (!Platform.isAndroid) return 'Mobile Device';
    try {
      final info = await DeviceInfoPlugin().androidInfo;
      final name = '${info.manufacturer} ${info.model}'.trim();
      return name.isEmpty ? 'Android Device' : name;
    } catch (_) {
      return 'Android Device';
    }
  }

  Future<http.Response> _sendWithRetry(
    Future<http.Response> Function() request, {
    bool retryOnce = true,
  }) async {
    final maxAttempts = retryOnce ? 2 : 1;
    for (var attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await request();
      } on SocketException {
        if (attempt == maxAttempts - 1) throw const InternetRequiredException();
      } on TimeoutException {
        if (attempt == maxAttempts - 1) throw const InternetRequiredException();
      } on HandshakeException {
        if (attempt == maxAttempts - 1) throw const InternetRequiredException();
      } on TlsException {
        if (attempt == maxAttempts - 1) throw const InternetRequiredException();
      } on http.ClientException {
        if (attempt == maxAttempts - 1) throw const InternetRequiredException();
      }
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    throw const InternetRequiredException();
  }

  Future<Map<String, dynamic>> _post(
    String path,
    Map<String, dynamic> body,
  ) async {
    final response = await _sendWithRetry(
      () => _client
          .post(
            Uri.parse('$_apiUrl$path'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(body),
          )
          .timeout(const Duration(seconds: 25)),
    );

    final payload = _decodeJsonObject(
      response.body,
      'The activation server returned an invalid response. Please try again.',
    );
    if (response.statusCode < 200 ||
        response.statusCode >= 300 ||
        (payload.containsKey('ok') && payload['ok'] != true)) {
      final message =
          (payload['message'] as String?) ??
          (payload['error'] as String?) ??
          'The activation server could not complete this request.';
      if (response.statusCode >= 400 && response.statusCode < 500) {
        throw LicenseRevokedException(message, statusCode: response.statusCode);
      }
      throw Exception(message);
    }
    return payload;
  }

  Future<LicenseSession> _saveResponse(Map<String, dynamic> response) async {
    final grant = response['grant'] as Map<String, dynamic>;
    final signed = response['signed'] as Map<String, dynamic>;
    final seed = response['backupKeySeed'] as String?;
    if (seed != null && seed.isNotEmpty) {
      await _safeWrite(_backupKeyStorageKey, seed);
    }
    final session = LicenseSession(
      token: signed['token'] as String,
      publicKey: signed['publicKey'] as String,
      issuer: signed['issuer'] as String,
      deviceId: grant['deviceId'] as String,
      customerName: grant['customerName'] as String,
      planName: grant['planName'] as String,
      expiresAt: DateTime.parse(grant['expiresAt'] as String),
      validUntil: DateTime.parse(signed['validUntil'] as String),
      allowOnlineBilling: grant['allowOnlineBilling'] as bool? ?? true,
      allowCloudBackup: grant['allowCloudBackup'] as bool? ?? true,
      allowReportsExports: grant['allowReportsExports'] as bool? ?? true,
      isFreePlan: grant['isFreePlan'] as bool? ?? false,
      maxProducts: (grant['maxProducts'] as num?)?.toInt(),
    );
    await _verify(session, ignoreExpiry: session.isFreePlan);
    await _safeWrite(_sessionKey, jsonEncode(session.toJson()));
    return session;
  }

  Future<void> _verify(
    LicenseSession session, {
    bool ignoreExpiry = false,
  }) async {
    final parts = session.token.split('.');
    if (parts.length != 3) {
      throw const FormatException('Invalid signed license grant.');
    }
    final header =
        jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(parts[0]))))
            as Map<String, dynamic>;
    final payload =
        jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))))
            as Map<String, dynamic>;
    if (header['alg'] != 'EdDSA' ||
        payload['type'] != 'av-smartbilling-license' ||
        payload['iss'] != session.issuer ||
        payload['aud'] != 'av-smartbilling-mobile' ||
        payload['deviceId'] != session.deviceId ||
        (payload['allowOnlineBilling'] is bool &&
            payload['allowOnlineBilling'] != session.allowOnlineBilling) ||
        (payload['allowCloudBackup'] is bool &&
            payload['allowCloudBackup'] != session.allowCloudBackup) ||
        (payload['allowReportsExports'] is bool &&
            payload['allowReportsExports'] != session.allowReportsExports)) {
      throw const FormatException(
        'License grant does not belong to this mobile application.',
      );
    }
    final spki = base64Url.decode(base64Url.normalize(session.publicKey));
    if (spki.length < 32) {
      throw const FormatException('Invalid license public key.');
    }
    final publicKey = SimplePublicKey(
      spki.sublist(spki.length - 32),
      type: KeyPairType.ed25519,
    );
    final signature = Signature(
      base64Url.decode(base64Url.normalize(parts[2])),
      publicKey: publicKey,
    );
    final valid = await Ed25519().verify(
      utf8.encode('${parts[0]}.${parts[1]}'),
      signature: signature,
    );
    final expiration = DateTime.fromMillisecondsSinceEpoch(
      (payload['exp'] as num).toInt() * 1000,
    );
    if (!valid || (!ignoreExpiry && DateTime.now().isAfter(expiration))) {
      throw const FormatException('License grant has expired or is invalid.');
    }
  }
}
