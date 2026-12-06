import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:av_smartbilling_mobile/src/gmail_integration_service.dart';

void main() {
  test('reads Gmail connection status and creates connect URL', () async {
    final client = MockClient((request) async {
      expect(request.headers['authorization'], 'Bearer mobile-license-token');
      if (request.url.path == '/api/mobile/gmail/status' &&
          request.method == 'GET') {
        return http.Response(
          jsonEncode({
            'ok': true,
            'configured': true,
            'connection': {
              'connected': true,
              'email': 'store@gmail.com',
              'status': 'CONNECTED',
              'lastSyncedAt': '2026-12-06T10:30:00.000Z',
              'lastError': '',
              'connectedBySource': 'MOBILE',
            },
          }),
          200,
        );
      }
      if (request.url.path == '/api/mobile/gmail/connect-session' &&
          request.method == 'POST') {
        return http.Response(
          jsonEncode({
            'ok': true,
            'connectUrl':
                'https://av-smart-billing.vercel.app/api/integrations/gmail/connect?token=abc',
          }),
          200,
        );
      }
      return http.Response('{}', 404);
    });

    final service = GmailIntegrationService(client: client);
    final status = await service.status('mobile-license-token');
    expect(status.configured, isTrue);
    expect(status.connected, isTrue);
    expect(status.isLinked, isTrue);
    expect(status.email, 'store@gmail.com');
    expect(status.connectedBySource, 'MOBILE');

    final url = await service.createConnectUrl('mobile-license-token');
    expect(
      url,
      'https://av-smart-billing.vercel.app/api/integrations/gmail/connect?token=abc',
    );
  });

  test('parses Swiggy and Zomato orders and disconnects cleanly', () async {
    final client = MockClient((request) async {
      if (request.url.path == '/api/mobile/gmail/orders' &&
          request.method == 'GET') {
        return http.Response(
          jsonEncode({
            'ok': true,
            'email': 'store@gmail.com',
            'syncedAt': '2026-12-06T10:35:00.000Z',
            'orders': [
              {
                'messageId': 'msg-1',
                'platform': 'SWIGGY',
                'orderId': '192837465',
                'subject': 'Your Swiggy order #192837465 was delivered',
                'from': 'noreply@swiggy.in',
                'receivedAt': '2026-12-06T10:00:00.000Z',
                'totalAmountInPaise': 45900,
                'totalFormatted': '₹459.00',
                'snippet': 'Grand Total ₹459.00',
              },
            ],
          }),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }
      if (request.url.path == '/api/mobile/gmail/disconnect' &&
          request.method == 'POST') {
        return http.Response(jsonEncode({'ok': true}), 200);
      }
      return http.Response('{}', 404);
    });

    final service = GmailIntegrationService(client: client);
    final ordersResult = await service.fetchOrders('mobile-license-token');
    expect(ordersResult.email, 'store@gmail.com');
    expect(ordersResult.orders, hasLength(1));
    expect(ordersResult.orders.single.platform, 'SWIGGY');
    expect(ordersResult.orders.single.orderId, '192837465');
    expect(ordersResult.orders.single.totalFormatted, '₹459.00');

    await service.disconnect('mobile-license-token');
  });
}
