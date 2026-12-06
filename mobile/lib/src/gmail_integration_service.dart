import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

class GmailConnectionStatus {
  const GmailConnectionStatus({
    required this.configured,
    required this.connected,
    required this.email,
    required this.status,
    required this.lastSyncedAt,
    required this.lastError,
    required this.connectedBySource,
  });

  final bool configured;
  final bool connected;
  final String? email;
  final String status;
  final DateTime? lastSyncedAt;
  final String lastError;
  final String? connectedBySource;

  bool get isLinked =>
      email != null && email!.isNotEmpty && status != 'DISCONNECTED';

  factory GmailConnectionStatus.fromJson(Map<String, dynamic> payload) {
    final connection =
        (payload['connection'] as Map<String, dynamic>?) ?? const {};
    final syncedRaw = connection['lastSyncedAt'] as String?;
    return GmailConnectionStatus(
      configured: payload['configured'] == true,
      connected: connection['connected'] == true,
      email: connection['email'] as String?,
      status: (connection['status'] as String?) ?? 'DISCONNECTED',
      lastSyncedAt: syncedRaw != null ? DateTime.tryParse(syncedRaw) : null,
      lastError: (connection['lastError'] as String?) ?? '',
      connectedBySource: connection['connectedBySource'] as String?,
    );
  }
}

class GmailDeliveryOrderPreview {
  const GmailDeliveryOrderPreview({
    required this.messageId,
    required this.platform,
    required this.orderId,
    required this.subject,
    required this.from,
    required this.receivedAt,
    required this.totalAmountInPaise,
    required this.totalFormatted,
    required this.snippet,
  });

  final String messageId;
  final String platform;
  final String? orderId;
  final String subject;
  final String from;
  final DateTime? receivedAt;
  final int? totalAmountInPaise;
  final String? totalFormatted;
  final String snippet;

  factory GmailDeliveryOrderPreview.fromJson(Map<String, dynamic> json) {
    final receivedRaw = json['receivedAt'] as String?;
    return GmailDeliveryOrderPreview(
      messageId: (json['messageId'] as String?) ?? '',
      platform: (json['platform'] as String?) ?? 'SWIGGY',
      orderId: json['orderId'] as String?,
      subject: (json['subject'] as String?) ?? '(No subject)',
      from: (json['from'] as String?) ?? '',
      receivedAt: receivedRaw != null ? DateTime.tryParse(receivedRaw) : null,
      totalAmountInPaise: (json['totalAmountInPaise'] as num?)?.toInt(),
      totalFormatted: json['totalFormatted'] as String?,
      snippet: (json['snippet'] as String?) ?? '',
    );
  }
}

class GmailOrdersSyncResult {
  const GmailOrdersSyncResult({
    required this.email,
    required this.syncedAt,
    required this.importedCount,
    required this.orders,
    this.syncedInvoices = const [],
  });

  final String email;
  final DateTime? syncedAt;
  final int importedCount;
  final List<GmailDeliveryOrderPreview> orders;
  final List<Map<String, dynamic>> syncedInvoices;
}

class GmailIntegrationService {
  GmailIntegrationService({http.Client? client})
    : _client = client ?? http.Client();

  static const _apiUrl = String.fromEnvironment(
    'AVSB_API_URL',
    defaultValue: 'https://av-smart-billing.vercel.app',
  );

  final http.Client _client;

  Future<GmailConnectionStatus> status(String token) async {
    final payload = await _request('GET', '/api/mobile/gmail/status', token);
    return GmailConnectionStatus.fromJson(payload);
  }

  Future<String> createConnectUrl(String token) async {
    final payload = await _request(
      'POST',
      '/api/mobile/gmail/connect-session',
      token,
      body: const {},
    );
    final url = payload['connectUrl'] as String?;
    if (url == null || url.isEmpty) {
      throw Exception('Gmail sign-in URL was not returned by the server.');
    }
    return url;
  }

  Future<void> disconnect(String token) async {
    await _request(
      'POST',
      '/api/mobile/gmail/disconnect',
      token,
      body: const {},
    );
  }

  Future<GmailOrdersSyncResult> fetchOrders(String token) async {
    final payload = await _request('GET', '/api/mobile/gmail/orders', token);
    final rawOrders = (payload['orders'] as List<dynamic>?) ?? const [];
    final rawInvoices =
        (payload['syncedInvoices'] as List<dynamic>?) ?? const [];
    final syncedRaw = payload['syncedAt'] as String?;
    return GmailOrdersSyncResult(
      email: (payload['email'] as String?) ?? '',
      syncedAt: syncedRaw != null ? DateTime.tryParse(syncedRaw) : null,
      importedCount: (payload['importedCount'] as num?)?.toInt() ?? 0,
      orders: rawOrders
          .map((item) => item as Map<String, dynamic>)
          .map(GmailDeliveryOrderPreview.fromJson)
          .toList(),
      syncedInvoices: rawInvoices
          .map((item) => Map<String, dynamic>.from(item as Map))
          .toList(),
    );
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path,
    String token, {
    Map<String, Object?>? body,
  }) async {
    final uri = Uri.parse('$_apiUrl$path');
    final headers = {
      'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
      'User-Agent': 'AV-Smartbilling-Mobile',
    };

    late http.Response response;
    try {
      response = await switch (method) {
        'POST' => _client.post(uri, headers: headers, body: jsonEncode(body)),
        _ => _client.get(uri, headers: headers),
      }.timeout(const Duration(seconds: 25));
    } on SocketException {
      throw Exception(
        'Internet connection is required to connect or sync Gmail.',
      );
    } on http.ClientException {
      throw Exception(
        'Internet connection is required to connect or sync Gmail.',
      );
    } on TimeoutException {
      throw Exception('Gmail service timed out. Please try again.');
    }

    Map<String, dynamic> payload;
    try {
      payload =
          jsonDecode(utf8.decode(response.bodyBytes)) as Map<String, dynamic>;
    } catch (_) {
      throw Exception('Gmail integration service returned an invalid response.');
    }

    if (response.statusCode < 200 ||
        response.statusCode >= 300 ||
        payload['ok'] != true) {
      throw Exception(
        payload['message'] ?? 'Gmail integration request failed.',
      );
    }
    return payload;
  }
}
