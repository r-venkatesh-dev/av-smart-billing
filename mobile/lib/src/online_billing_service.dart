import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import 'input_rules.dart';
import 'models.dart';

class OnlineConnectionException implements Exception {
  const OnlineConnectionException();

  @override
  String toString() =>
      'Online Billing requires internet. Please connect to the internet and try again, or switch to Offline Billing.';
}

class OnlineBillingStatus {
  const OnlineBillingStatus({
    required this.businessName,
    required this.lowStockThreshold,
  });

  final String businessName;
  final double lowStockThreshold;
}

class OnlineBillingService {
  OnlineBillingService({http.Client? client})
    : _client = client ?? http.Client();

  static const _apiUrl = String.fromEnvironment(
    'AVSB_API_URL',
    defaultValue: 'https://av-smart-billing.vercel.app',
  );
  final http.Client _client;

  Future<OnlineBillingStatus> status(String token) async {
    final payload = await _request('GET', token, resource: 'status');
    final business = payload['business'] as Map<String, dynamic>;
    return OnlineBillingStatus(
      businessName: business['companyName'] as String,
      lowStockThreshold: (business['lowStockThreshold'] as num).toDouble(),
    );
  }

  Future<List<Product>> products(String token, {String query = ''}) async {
    final payload = await _request(
      'GET',
      token,
      resource: 'products',
      query: query,
    );
    return (payload['products'] as List<dynamic>)
        .map((value) => value as Map<String, dynamic>)
        .map(
          (value) => Product.fromMap({
            'id': value['id'],
            'name': value['name'],
            'sku': value['sku'],
            'barcode': value['barcode'],
            'unit': value['unit'],
            'price_in_paise': value['priceInPaise'],
            'tax_rate_basis_points': value['taxRateBasisPoints'],
            'discount_percent': value['discountPercent'],
            'stock_quantity': value['stockQuantity'],
            'active': value['active'] == true ? 1 : 0,
          }),
        )
        .toList();
  }

  Future<void> saveProduct(
    String token, {
    String? id,
    required String name,
    required String sku,
    required String barcode,
    required String unit,
    required double price,
    required double taxRate,
    required double discountPercent,
    required double stock,
  }) async {
    final cleanUnit = unit.trim();
    if (name.trim().length < 2 ||
        sku.trim().isEmpty ||
        cleanUnit.isEmpty ||
        double.tryParse(cleanUnit) != null ||
        price < 0 ||
        stock < 0 ||
        taxRate < 0 ||
        taxRate > 100 ||
        discountPercent < 0 ||
        discountPercent > 100) {
      throw Exception('Enter valid product details.');
    }
    await _request(
      'PUT',
      token,
      body: {
        'resource': 'product',
        'data': {
          if (id != null) 'id': id,
          'name': name.trim(),
          'sku': sku.trim().toUpperCase(),
          'barcode': barcode.trim(),
          'unit': cleanUnit,
          'priceInPaise': (price * 100).round(),
          'taxRateBasisPoints': (taxRate * 100).round(),
          'discountPercent': discountPercent,
          'stockQuantity': stock,
        },
      },
    );
  }

  Future<void> setProductActive(String token, String id, bool active) =>
      _request(
        'PATCH',
        token,
        body: {'resource': 'product-status', 'id': id, 'active': active},
      );

  Future<void> deleteProduct(String token, String id) =>
      _request('DELETE', token, resource: 'product', id: id);

  Future<List<Customer>> customers(String token) async {
    final payload = await _request('GET', token, resource: 'customers');
    return (payload['customers'] as List<dynamic>)
        .map((value) => value as Map<String, dynamic>)
        .map(
          (value) => Customer.fromMap({
            'id': value['id'],
            'name': value['name'],
            'phone': value['phone'],
            'address': value['address'],
            'gstin': value['gstin'],
          }),
        )
        .toList();
  }

  Future<void> saveCustomer(
    String token, {
    String? id,
    required String name,
    required String phone,
    required String address,
    required String gstin,
  }) async {
    if (name.trim().length < 2) throw Exception('Customer name is required.');
    final phoneError = validateOptionalMobileNumber(phone);
    if (phoneError != null) throw Exception(phoneError);
    await _request(
      'PUT',
      token,
      body: {
        'resource': 'customer',
        'data': {
          if (id != null) 'id': id,
          'name': name.trim(),
          'phone': phone.trim(),
          'address': address.trim(),
          'gstin': gstin.trim().toUpperCase(),
        },
      },
    );
  }

  Future<void> deleteCustomer(String token, String id) =>
      _request('DELETE', token, resource: 'customer', id: id);

  Future<List<InvoiceSummary>> invoices(String token) async {
    final payload = await _request('GET', token, resource: 'invoices');
    return (payload['invoices'] as List<dynamic>)
        .map((value) => value as Map<String, dynamic>)
        .map(
          (value) {
            final rawSource = (value['externalSource'] as String?) ?? 'DIRECT';
            return InvoiceSummary(
              id: value['id'] as String,
              invoiceNumber: value['invoiceNumber'] as String,
              customerName: value['customerName'] as String,
              issuedAt: DateTime.parse(value['issuedAt'] as String),
              totalInPaise: (value['totalInPaise'] as num).toInt(),
              status: value['status'] as String,
              externalSource: rawSource == 'DIRECT' ? 'POS' : rawSource,
              externalOrderId: value['externalOrderId'] as String?,
            );
          },
        )
        .toList();
  }

  Future<InvoiceDetail> invoice(String token, String id) async {
    final payload = await _request('GET', token, resource: 'invoice', id: id);
    final rawInv = payload['invoice'] as Map<String, dynamic>;
    final inv = <String, Object?>{
      ...rawInv,
      'invoice_number': (rawInv['invoice_number'] as String?) ?? '',
      'status': (rawInv['status'] as String?) ?? 'DUE',
      'customer_name': (rawInv['customer_name'] as String?) ?? 'Walk-in Customer',
      'customer_phone': (rawInv['customer_phone'] as String?) ?? '',
      'customer_address': (rawInv['customer_address'] as String?) ?? '',
      'customer_gstin': (rawInv['customer_gstin'] as String?) ?? '',
      'payment_method': (rawInv['payment_method'] as String?) ?? 'ONLINE',
      'subtotal_in_paise': (rawInv['subtotal_in_paise'] as num?)?.toInt() ?? 0,
      'tax_in_paise': (rawInv['tax_in_paise'] as num?)?.toInt() ?? 0,
      'total_in_paise': (rawInv['total_in_paise'] as num?)?.toInt() ?? 0,
    };
    final items = (payload['items'] as List<dynamic>? ?? const [])
        .map((raw) {
          final i = raw as Map<String, dynamic>;
          final desc = (i['description'] as String?) ??
              (i['product_name'] as String?) ??
              'Order Item';
          final taxable = (i['taxable_in_paise'] as num?)?.toInt() ??
              (i['subtotal_in_paise'] as num?)?.toInt() ??
              0;
          final tax = (i['tax_in_paise'] as num?)?.toInt() ??
              (i['line_tax_in_paise'] as num?)?.toInt() ??
              0;
          return <String, Object?>{
            ...i,
            'description': desc,
            'sku': (i['sku'] as String?) ?? '',
            'unit': (i['unit'] as String?) ?? 'item',
            'quantity': (i['quantity'] as num?)?.toDouble() ?? 1.0,
            'unit_price_in_paise':
                (i['unit_price_in_paise'] as num?)?.toInt() ?? 0,
            'tax_rate_basis_points':
                (i['tax_rate_basis_points'] as num?)?.toInt() ?? 0,
            'discount_percent':
                (i['discount_percent'] as num?)?.toDouble() ?? 0.0,
            'discount_in_paise': (i['discount_in_paise'] as num?)?.toInt() ?? 0,
            'taxable_in_paise': taxable,
            'tax_in_paise': tax,
          };
        })
        .toList();
    final rawBiz = payload['business'] as Map<String, dynamic>? ?? const {};
    final biz = <String, Object?>{
      ...rawBiz,
      'company_name': (rawBiz['company_name'] as String?) ?? '',
      'phone': (rawBiz['phone'] as String?) ?? '',
      'email': (rawBiz['email'] as String?) ?? '',
      'address': (rawBiz['address'] as String?) ?? '',
      'gstin': (rawBiz['gstin'] as String?) ?? '',
      'invoice_prefix': (rawBiz['invoice_prefix'] as String?) ?? 'INV',
      'invoice_terms': (rawBiz['invoice_terms'] as String?) ?? '',
    };

    return InvoiceDetail(
      invoice: inv,
      items: items,
      business: biz,
    );
  }

  Future<SalesReport> salesReport(
    String token,
    DateTime from,
    DateTime to,
  ) async {
    final start = DateTime(from.year, from.month, from.day);
    final end = DateTime(to.year, to.month, to.day, 23, 59, 59, 999);
    final payload = await _request(
      'GET',
      token,
      resource: 'report',
      extraParams: {
        'from': start.toUtc().toIso8601String(),
        'to': end.toUtc().toIso8601String(),
      },
    );
    final rows = (payload['invoices'] as List<dynamic>? ?? const [])
        .map((value) => value as Map<String, dynamic>)
        .map((value) {
          final rawSource = (value['externalSource'] as String?) ?? 'DIRECT';
          return ReportInvoice(
            invoiceNumber: value['invoiceNumber'] as String,
            customerName: (value['customerName'] as String?) ?? 'Walk-in Customer',
            issuedAt: DateTime.parse(value['issuedAt'] as String),
            status: value['status'] as String,
            paymentMethod: (value['paymentMethod'] as String?) ?? 'OTHER',
            subtotalInPaise: (value['subtotalInPaise'] as num).toInt(),
            discountInPaise: (value['discountInPaise'] as num?)?.toInt() ?? 0,
            taxInPaise: (value['taxInPaise'] as num?)?.toInt() ?? 0,
            totalInPaise: (value['totalInPaise'] as num).toInt(),
            externalSource: rawSource == 'DIRECT' ? 'POS' : rawSource,
            externalOrderId: value['externalOrderId'] as String?,
          );
        })
        .toList();
    return SalesReport(
      from: start,
      to: DateTime(to.year, to.month, to.day),
      invoices: rows,
    );
  }

  Future<({String invoiceId, String invoiceNumber, int totalInPaise})>
  createPosSale(
    String token, {
    String? customerId,
    required String walkInName,
    required String walkInPhone,
    required List<CartLine> lines,
    required String paymentMethod,
    double overallDiscountPercent = 0,
    double? amountReceivedInRupees,
    String? reference,
  }) async {
    final payload = await _request(
      'POST',
      token,
      body: {
        'resource': 'pos-sale',
        'data': {
          if (customerId != null) 'customerId': customerId,
          'walkInName': walkInName.trim(),
          'walkInPhone': walkInPhone.trim(),
          'paymentMethod': paymentMethod,
          'overallDiscountPercent': overallDiscountPercent,
          if (amountReceivedInRupees != null)
            'amountReceivedInRupees': amountReceivedInRupees,
          if (reference != null && reference.trim().isNotEmpty)
            'reference': reference.trim(),
          'taxType': 'INTRA_STATE',
          'items': lines
              .map(
                (l) => {
                  'productId': l.product.id,
                  'quantity': l.quantity,
                  'discountPercent': l.discountPercent,
                },
              )
              .toList(),
        },
      },
    );

    return (
      invoiceId: payload['invoiceId'] as String,
      invoiceNumber: payload['invoiceNumber'] as String,
      totalInPaise: (payload['totalInPaise'] as num).toInt(),
    );
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String token, {
    String? resource,
    String? query,
    String? id,
    Map<String, String>? extraParams,
    Map<String, Object?>? body,
  }) async {
    final parameters = <String, String>{
      if (resource != null) 'resource': resource,
      if (query != null && query.trim().isNotEmpty) 'query': query.trim(),
      if (id != null) 'id': id,
      if (extraParams != null) ...extraParams,
    };
    final uri = Uri.parse(
      '$_apiUrl/api/mobile/online',
    ).replace(queryParameters: parameters.isEmpty ? null : parameters);
    final headers = {
      'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
      'User-Agent': 'AV-Smartbilling-Mobile',
    };
    late http.Response response;
    try {
      response = await switch (method) {
        'POST' => _client.post(uri, headers: headers, body: jsonEncode(body)),
        'PUT' => _client.put(uri, headers: headers, body: jsonEncode(body)),
        'PATCH' => _client.patch(uri, headers: headers, body: jsonEncode(body)),
        'DELETE' => _client.delete(uri, headers: headers),
        _ => _client.get(uri, headers: headers),
      }.timeout(const Duration(seconds: 20));
    } on SocketException {
      throw const OnlineConnectionException();
    } on http.ClientException {
      throw const OnlineConnectionException();
    } on TimeoutException {
      throw const OnlineConnectionException();
    }

    Map<String, dynamic> payload;
    try {
      payload = jsonDecode(response.body) as Map<String, dynamic>;
    } catch (_) {
      throw Exception('Online billing service returned an invalid response.');
    }
    if (response.statusCode < 200 ||
        response.statusCode >= 300 ||
        payload['ok'] != true) {
      throw Exception(payload['message'] ?? 'Online billing request failed.');
    }
    return payload;
  }
}
