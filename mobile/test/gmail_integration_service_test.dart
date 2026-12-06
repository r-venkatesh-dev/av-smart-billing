import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import 'package:av_smartbilling_mobile/src/app_database.dart';
import 'package:av_smartbilling_mobile/src/gmail_integration_service.dart';
import 'package:av_smartbilling_mobile/src/online_billing_service.dart';

void main() {
  sqfliteFfiInit();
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

  test(
    'online report includes Swiggy & Zomato orders while offline database stays isolated to local POS bills',
    () async {
      final db = await AppDatabase.open(
        factory: databaseFactoryFfi,
        filePath: inMemoryDatabasePath,
      );
      addTearDown(db.close);

      final nowIso = DateTime.now().toUtc().toIso8601String();
      final payload = [
        {
          'id': 'inv-swiggy-1',
          'invoiceNumber': 'SWG-192837465',
          'externalSource': 'SWIGGY',
          'externalMessageId': 'msg-swiggy-1',
          'externalOrderId': '192837465',
          'customerName': 'Karthik R (Swiggy)',
          'issuedAt': nowIso,
          'status': 'PAID',
          'paymentMethod': 'OTHER',
          'subtotalInPaise': 56500,
          'discountInPaise': 5000,
          'taxInPaise': 2950,
          'totalInPaise': 59450,
          'items': [
            {
              'description': 'Chicken Biryani',
              'sku': 'SWIGGY',
              'unit': 'item',
              'quantity': 1,
              'unitPriceInPaise': 56500,
              'taxableInPaise': 56500,
              'taxInPaise': 0,
            },
          ],
        },
        {
          'id': 'inv-zomato-1',
          'invoiceNumber': 'ZMT-6451298734',
          'externalSource': 'ZOMATO',
          'externalMessageId': 'msg-zomato-1',
          'externalOrderId': '6451298734',
          'customerName': 'Priya S (Zomato)',
          'issuedAt': nowIso,
          'status': 'PAID',
          'paymentMethod': 'OTHER',
          'subtotalInPaise': 38500,
          'discountInPaise': 0,
          'taxInPaise': 2450,
          'totalInPaise': 40950,
          'items': [
            {
              'description': 'Mutton Biryani',
              'sku': 'ZOMATO',
              'unit': 'item',
              'quantity': 1,
              'unitPriceInPaise': 38500,
              'taxableInPaise': 38500,
              'taxInPaise': 0,
            },
          ],
        },
      ];

      final firstInsert = await db.upsertSyncedDeliveryInvoices(payload);
      final secondInsert = await db.upsertSyncedDeliveryInvoices(payload);
      expect(firstInsert, 2);
      expect(secondInsert, 0);

      // Offline queries must exclude Swiggy/Zomato orders.
      expect(await db.invoices(), isEmpty);
      final offlineStats = await db.dashboard();
      expect(offlineStats.invoiceCount, 0);
      expect(offlineStats.totalSales, 0);
      final offlineReport = await db.salesReport(DateTime.now(), DateTime.now());
      expect(offlineReport.invoiceCount, 0);

      // Online billing report & invoices include Swiggy/Zomato breakdown.
      final onlineClient = MockClient((request) async {
        expect(request.url.queryParameters['resource'], 'report');
        return http.Response(
          jsonEncode({'ok': true, 'invoices': payload}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });
      final onlineService = OnlineBillingService(client: onlineClient);
      final onlineReport = await onlineService.salesReport(
        'mobile-license-token',
        DateTime.now(),
        DateTime.now(),
      );
      expect(onlineReport.invoiceCount, 2);
      expect(onlineReport.swiggyCount, 1);
      expect(onlineReport.swiggySales, 59450);
      expect(onlineReport.zomatoCount, 1);
      expect(onlineReport.zomatoSales, 40950);
      expect(onlineReport.totalSales, 100400);
    },
  );
}
