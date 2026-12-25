import 'package:path/path.dart' as path;
import 'package:sqflite/sqflite.dart';
import 'package:uuid/uuid.dart';

import 'billing_math.dart';
import 'input_rules.dart';
import 'models.dart';

class AppDatabase {
  AppDatabase._(this.db);
  final Database db;

  static Future<AppDatabase> open({
    DatabaseFactory? factory,
    String? filePath,
  }) async {
    final selectedFactory = factory ?? databaseFactory;
    final root = await selectedFactory.getDatabasesPath();
    final database = await selectedFactory.openDatabase(
      filePath ?? path.join(root, 'av-smartbilling-mobile.sqlite'),
      options: OpenDatabaseOptions(
        version: 3,
        onCreate: (db, _) async {
          await db.execute(
            '''create table business(id text primary key, company_name text not null, phone text not null default '', address text not null default '', gstin text not null default '', state_code text not null default '', invoice_prefix text not null default 'INV', next_invoice_number integer not null default 1, invoice_footer text not null default '', payment_qr_path text not null default '', low_stock_threshold real not null default 5)''',
          );
          await db.execute(
            '''create table products(id text primary key, name text not null, sku text not null unique, barcode text unique, unit text not null default 'unit', price_in_paise integer not null check(price_in_paise >= 0), tax_rate_basis_points integer not null default 0, discount_percent real not null default 0 check(discount_percent between 0 and 100), stock_quantity real not null default 0 check(stock_quantity >= 0), active integer not null default 1, created_at text not null, updated_at text not null)''',
          );
          await db.execute(
            '''create table customers(id text primary key, name text not null, phone text not null default '', address text not null default '', gstin text, created_at text not null, updated_at text not null)''',
          );
          await db.execute(
            '''create table invoices(id text primary key, invoice_number text not null unique, customer_id text references customers(id), customer_name text not null, customer_phone text not null default '', customer_address text not null default '', customer_gstin text, issued_at text not null, status text not null, subtotal_in_paise integer not null, discount_in_paise integer not null, line_discount_in_paise integer not null default 0, overall_discount_percent real not null default 0, overall_discount_in_paise integer not null default 0, tax_in_paise integer not null, total_in_paise integer not null, payment_method text not null, external_source text not null default 'POS', external_message_id text, external_order_id text, created_at text not null)''',
          );
          await db.execute(
            '''create table invoice_items(id text primary key, invoice_id text not null references invoices(id) on delete cascade, product_id text references products(id), description text not null, sku text not null, unit text not null, quantity real not null, unit_price_in_paise integer not null, tax_rate_basis_points integer not null, discount_percent real not null default 0, discount_in_paise integer not null, taxable_in_paise integer not null, tax_in_paise integer not null)''',
          );
          await _createHeldBillTables(db);
          await db.execute(
            'create index invoices_issued_idx on invoices(issued_at desc)',
          );
          await db.execute(
            'create unique index invoices_external_message_idx on invoices(external_message_id) where external_message_id is not null',
          );
          await db.insert('business', {
            'id': 'local-business',
            'company_name': 'My Business',
          });
        },
        onUpgrade: (db, oldVersion, newVersion) async {
          if (oldVersion < 2) {
            await db.execute(
              "alter table business add column payment_qr_path text not null default ''",
            );
            await db.execute(
              'alter table business add column low_stock_threshold real not null default 5',
            );
            await db.execute(
              'alter table products add column discount_percent real not null default 0',
            );
            await db.execute(
              'alter table invoices add column line_discount_in_paise integer not null default 0',
            );
            await db.execute(
              'alter table invoices add column overall_discount_percent real not null default 0',
            );
            await db.execute(
              'alter table invoices add column overall_discount_in_paise integer not null default 0',
            );
            await db.execute(
              'update invoices set line_discount_in_paise=discount_in_paise',
            );
            await db.execute(
              'alter table invoice_items add column discount_percent real not null default 0',
            );
            await _createHeldBillTables(db);
          }
          if (oldVersion < 3) {
            await db.execute(
              "alter table invoices add column external_source text not null default 'POS'",
            );
            await db.execute(
              'alter table invoices add column external_message_id text',
            );
            await db.execute(
              'alter table invoices add column external_order_id text',
            );
            await db.execute(
              'create unique index if not exists invoices_external_message_idx on invoices(external_message_id) where external_message_id is not null',
            );
            await db.execute(
              '''create table invoice_items_v3(id text primary key, invoice_id text not null references invoices(id) on delete cascade, product_id text references products(id), description text not null, sku text not null, unit text not null, quantity real not null, unit_price_in_paise integer not null, tax_rate_basis_points integer not null, discount_percent real not null default 0, discount_in_paise integer not null, taxable_in_paise integer not null, tax_in_paise integer not null)''',
            );
            await db.execute(
              '''insert into invoice_items_v3(id, invoice_id, product_id, description, sku, unit, quantity, unit_price_in_paise, tax_rate_basis_points, discount_percent, discount_in_paise, taxable_in_paise, tax_in_paise) select id, invoice_id, product_id, description, sku, unit, quantity, unit_price_in_paise, tax_rate_basis_points, discount_percent, discount_in_paise, taxable_in_paise, tax_in_paise from invoice_items''',
            );
            await db.execute('drop table invoice_items');
            await db.execute(
              'alter table invoice_items_v3 rename to invoice_items',
            );
          }
        },
      ),
    );
    await database.execute('pragma foreign_keys = on');
    return AppDatabase._(database);
  }

  static Future<void> _createHeldBillTables(Database db) async {
    await db.execute(
      '''create table if not exists held_bills(id text primary key, label text not null, created_at text not null)''',
    );
    await db.execute(
      '''create table if not exists held_bill_items(id text primary key, held_bill_id text not null references held_bills(id) on delete cascade, product_id text not null references products(id) on delete cascade, quantity real not null check(quantity > 0), discount_percent real not null default 0)''',
    );
    await db.execute(
      'create index if not exists held_bill_items_bill_idx on held_bill_items(held_bill_id)',
    );
  }

  Future<void> initializeBusinessName(String customerName) async {
    final business = await getBusiness();
    if (business['company_name'] == 'My Business') {
      await db.update(
        'business',
        {'company_name': customerName},
        where: 'id=?',
        whereArgs: ['local-business'],
      );
    }
  }

  Future<Map<String, Object?>> getBusiness() async => (await db.query(
    'business',
    where: 'id=?',
    whereArgs: ['local-business'],
    limit: 1,
  )).single;

  Future<void> saveBusiness(Map<String, Object?> values) async {
    final phoneError = validateOptionalMobileNumber(values['phone'] as String?);
    if (phoneError != null) throw Exception(phoneError);
    await db.update(
      'business',
      values,
      where: 'id=?',
      whereArgs: ['local-business'],
    );
  }

  Future<List<Product>> products({String query = ''}) async {
    final q = query.trim();
    final rows = await db.query(
      'products',
      where: q.isEmpty ? null : '(name like ? or sku like ? or barcode like ?)',
      whereArgs: q.isEmpty ? null : ['%$q%', '%$q%', '%$q%'],
      orderBy: 'active desc, name collate nocase',
    );
    return rows.map(Product.fromMap).toList();
  }

  Future<Product?> productByBarcode(String value) async {
    final rows = await db.query(
      'products',
      where: 'active=1 and (barcode=? or sku=?)',
      whereArgs: [value, value],
      limit: 1,
    );
    return rows.isEmpty ? null : Product.fromMap(rows.single);
  }

  Future<int> activeProductCount() async {
    final rows = await db.rawQuery(
      'SELECT COUNT(*) AS count FROM products WHERE active=1',
    );
    return (rows.first['count'] as num?)?.toInt() ?? 0;
  }

  Future<void> saveProduct({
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
    final timestamp = DateTime.now().toUtc().toIso8601String();
    final row = {
      'id': id ?? const Uuid().v4(),
      'name': name.trim(),
      'sku': sku.trim().toUpperCase(),
      'barcode': barcode.trim().isEmpty ? null : barcode.trim(),
      'unit': cleanUnit,
      'price_in_paise': (price * 100).round(),
      'tax_rate_basis_points': (taxRate * 100).round(),
      'discount_percent': discountPercent,
      'stock_quantity': stock,
      'active': 1,
      'created_at': timestamp,
      'updated_at': timestamp,
    };
    try {
      if (id == null) {
        await db.insert('products', row);
      } else {
        row.remove('created_at');
        row.remove('active');
        await db.update('products', row, where: 'id=?', whereArgs: [id]);
      }
    } on DatabaseException catch (error) {
      final message = error.toString();
      if (message.contains('products.sku')) {
        throw Exception('This SKU is already used by another product.');
      }
      if (message.contains('products.barcode')) {
        throw Exception('This barcode is already used by another product.');
      }
      throw Exception('The product could not be saved. Please try again.');
    }
  }

  Future<void> setProductActive(String id, bool active) async {
    await db.update(
      'products',
      {
        'active': active ? 1 : 0,
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      },
      where: 'id=?',
      whereArgs: [id],
    );
  }

  Future<void> deleteProduct(String id) async {
    final used =
        Sqflite.firstIntValue(
          await db.rawQuery(
            'select count(*) from invoice_items where product_id=?',
            [id],
          ),
        ) ??
        0;
    if (used > 0) {
      throw Exception(
        'This product is part of an invoice and cannot be deleted. Mark it inactive instead.',
      );
    }
    await db.delete('products', where: 'id=?', whereArgs: [id]);
  }

  Future<List<Customer>> customers() async => (await db.query(
    'customers',
    orderBy: 'name collate nocase',
  )).map(Customer.fromMap).toList();

  Future<void> saveCustomer({
    String? id,
    required String name,
    required String phone,
    required String address,
    required String gstin,
  }) async {
    if (name.trim().length < 2) throw Exception('Customer name is required.');
    final phoneError = validateOptionalMobileNumber(phone);
    if (phoneError != null) throw Exception(phoneError);
    final timestamp = DateTime.now().toUtc().toIso8601String();
    final row = {
      'id': id ?? const Uuid().v4(),
      'name': name.trim(),
      'phone': phone.trim(),
      'address': address.trim(),
      'gstin': gstin.trim().isEmpty ? null : gstin.trim().toUpperCase(),
      'created_at': timestamp,
      'updated_at': timestamp,
    };
    if (id == null) {
      await db.insert('customers', row);
    } else {
      row.remove('created_at');
      await db.update('customers', row, where: 'id=?', whereArgs: [id]);
    }
  }

  Future<void> deleteCustomer(String id) => db.transaction((txn) async {
    await txn.update(
      'invoices',
      {'customer_id': null},
      where: 'customer_id=?',
      whereArgs: [id],
    );
    await txn.delete('customers', where: 'id=?', whereArgs: [id]);
  });

  Future<void> deleteInvoice(String id) => db.transaction((txn) async {
    final items = await txn.query(
      'invoice_items',
      columns: ['product_id', 'quantity'],
      where: 'invoice_id=?',
      whereArgs: [id],
    );
    final timestamp = DateTime.now().toUtc().toIso8601String();
    for (final item in items) {
      if (item['product_id'] != null) {
        await txn.rawUpdate(
          'update products set stock_quantity=stock_quantity+?, updated_at=? where id=?',
          [item['quantity'], timestamp, item['product_id']],
        );
      }
    }
    await txn.delete('invoices', where: 'id=?', whereArgs: [id]);
  });

  Future<void> markInvoicePaid(String id, String paymentMethod) async {
    const supportedPaymentMethods = {'CASH', 'UPI_QR', 'CARD'};
    if (!supportedPaymentMethods.contains(paymentMethod)) {
      throw Exception('Select a valid payment method.');
    }

    final updated = await db.update(
      'invoices',
      {'status': 'PAID', 'payment_method': paymentMethod},
      where: "id=? and status='DUE'",
      whereArgs: [id],
    );
    if (updated == 0) {
      throw Exception('This invoice is no longer due.');
    }
  }

  Future<List<Product>> lowStockProducts() async {
    final business = await getBusiness();
    final threshold = (business['low_stock_threshold'] as num).toDouble();
    final rows = await db.query(
      'products',
      where: 'active=1 and stock_quantity<=?',
      whereArgs: [threshold],
      orderBy: 'stock_quantity, name collate nocase',
    );
    return rows.map(Product.fromMap).toList();
  }

  Future<String> holdBill(List<CartLine> lines) async {
    if (lines.isEmpty) {
      throw Exception('Add products before holding this bill.');
    }
    return db.transaction((txn) async {
      final id = const Uuid().v4();
      final createdAt = DateTime.now().toUtc();
      await txn.insert('held_bills', {
        'id': id,
        'label':
            'Held bill ${createdAt.toLocal().hour.toString().padLeft(2, '0')}:${createdAt.toLocal().minute.toString().padLeft(2, '0')}',
        'created_at': createdAt.toIso8601String(),
      });
      for (final line in lines) {
        await txn.insert('held_bill_items', {
          'id': const Uuid().v4(),
          'held_bill_id': id,
          'product_id': line.product.id,
          'quantity': line.quantity,
          'discount_percent': line.discountPercent,
        });
      }
      return id;
    });
  }

  Future<List<HeldBillSummary>> heldBills() async {
    final rows = await db.rawQuery(
      '''select h.id, h.label, h.created_at, count(i.id) item_count
         from held_bills h left join held_bill_items i on i.held_bill_id=h.id
         group by h.id order by h.created_at desc''',
    );
    return rows
        .map(
          (row) => HeldBillSummary(
            id: row['id'] as String,
            label: row['label'] as String,
            createdAt: DateTime.parse(row['created_at'] as String),
            itemCount: (row['item_count'] as num).toInt(),
          ),
        )
        .toList();
  }

  Future<List<CartLine>> takeHeldBill(String id) => db.transaction((txn) async {
    final rows = await txn.rawQuery(
      '''select p.*, i.quantity held_quantity, i.discount_percent held_discount
         from held_bill_items i join products p on p.id=i.product_id
         where i.held_bill_id=? and p.active=1 and p.stock_quantity>0''',
      [id],
    );
    final lines = rows
        .map((row) {
          final product = Product.fromMap(row);
          return CartLine(
            product: product,
            quantity: ((row['held_quantity'] as num).toDouble()).clamp(
              0,
              product.stockQuantity,
            ),
            discountPercent: (row['held_discount'] as num).toDouble(),
          );
        })
        .where((line) => line.quantity > 0)
        .toList();
    await txn.delete('held_bills', where: 'id=?', whereArgs: [id]);
    return lines;
  });

  Future<void> deleteHeldBill(String id) async {
    await db.delete('held_bills', where: 'id=?', whereArgs: [id]);
  }

  Future<DashboardStats> dashboard() async {
    final today = DateTime.now();
    final start = DateTime(
      today.year,
      today.month,
      today.day,
    ).toUtc().toIso8601String();
    final todayRow = await db.rawQuery(
      "select coalesce(sum(total_in_paise),0) value from invoices where issued_at>=? and external_source not in ('SWIGGY', 'ZOMATO')",
      [start],
    );
    final totalRow = await db.rawQuery(
      "select coalesce(sum(total_in_paise),0) value from invoices where external_source not in ('SWIGGY', 'ZOMATO')",
    );
    final invoiceRow = await db.rawQuery(
      "select count(*) value from invoices where external_source not in ('SWIGGY', 'ZOMATO')",
    );
    final productRow = await db.rawQuery(
      'select count(*) value from products where active=1',
    );
    final business = await getBusiness();
    final lowStockThreshold = (business['low_stock_threshold'] as num)
        .toDouble();
    final lowRow = await db.rawQuery(
      'select count(*) value from products where active=1 and stock_quantity<=?',
      [lowStockThreshold],
    );
    final channelRows = await db.rawQuery(
      "select external_source, count(*) cnt, coalesce(sum(total_in_paise),0) total from invoices group by external_source",
    );
    var directSales = 0;
    var directCount = 0;
    var swiggySales = 0;
    var swiggyCount = 0;
    var zomatoSales = 0;
    var zomatoCount = 0;
    for (final row in channelRows) {
      final src = ((row['external_source'] as String?) ?? 'POS').toUpperCase();
      final cnt = (row['cnt'] as num).toInt();
      final tot = (row['total'] as num).toInt();
      if (src == 'SWIGGY') {
        swiggySales += tot;
        swiggyCount += cnt;
      } else if (src == 'ZOMATO') {
        zomatoSales += tot;
        zomatoCount += cnt;
      } else {
        directSales += tot;
        directCount += cnt;
      }
    }
    return DashboardStats(
      todaySales: (todayRow.single['value'] as num).toInt(),
      totalSales: (totalRow.single['value'] as num).toInt(),
      invoiceCount: (invoiceRow.single['value'] as num).toInt(),
      productCount: (productRow.single['value'] as num).toInt(),
      lowStockCount: (lowRow.single['value'] as num).toInt(),
      directSales: directSales,
      swiggySales: swiggySales,
      zomatoSales: zomatoSales,
      directCount: directCount,
      swiggyCount: swiggyCount,
      zomatoCount: zomatoCount,
    );
  }

  Future<int> upsertSyncedDeliveryInvoices(
    List<Map<String, dynamic>> syncedInvoices,
  ) => db.transaction((txn) async {
    var inserted = 0;
    for (final inv in syncedInvoices) {
      final messageId = inv['externalMessageId'] as String?;
      final invoiceId = inv['id'] as String?;
      if (messageId == null || invoiceId == null) continue;

      final existing = await txn.query(
        'invoices',
        columns: ['id'],
        where: 'external_message_id=? or id=?',
        whereArgs: [messageId, invoiceId],
        limit: 1,
      );
      if (existing.isNotEmpty) continue;

      final source = (inv['externalSource'] as String?) ?? 'SWIGGY';
      final rawNumber = (inv['invoiceNumber'] as String?) ?? invoiceId;
      var invoiceNumber = rawNumber;
      final numberConflict = await txn.query(
        'invoices',
        columns: ['id'],
        where: 'invoice_number=?',
        whereArgs: [invoiceNumber],
        limit: 1,
      );
      if (numberConflict.isNotEmpty) {
        invoiceNumber = '$rawNumber-${invoiceId.substring(0, 4).toUpperCase()}';
      }

      await txn.insert('invoices', {
        'id': invoiceId,
        'invoice_number': invoiceNumber,
        'customer_id': null,
        'customer_name': (inv['customerName'] as String?) ?? '$source Order',
        'customer_phone': '',
        'customer_address': '',
        'customer_gstin': null,
        'issued_at':
            (inv['issuedAt'] as String?) ?? DateTime.now().toUtc().toIso8601String(),
        'status': (inv['status'] as String?) ?? 'PAID',
        'subtotal_in_paise': (inv['subtotalInPaise'] as num?)?.toInt() ?? 0,
        'discount_in_paise': (inv['discountInPaise'] as num?)?.toInt() ?? 0,
        'line_discount_in_paise': (inv['discountInPaise'] as num?)?.toInt() ?? 0,
        'overall_discount_percent': 0,
        'overall_discount_in_paise': 0,
        'tax_in_paise': (inv['taxInPaise'] as num?)?.toInt() ?? 0,
        'total_in_paise': (inv['totalInPaise'] as num?)?.toInt() ?? 0,
        'payment_method': (inv['paymentMethod'] as String?) ?? 'OTHER',
        'external_source': source,
        'external_message_id': messageId,
        'external_order_id': inv['externalOrderId'] as String?,
        'created_at': DateTime.now().toUtc().toIso8601String(),
      });

      final items = (inv['items'] as List<dynamic>?) ?? const [];
      for (final rawItem in items) {
        final item = rawItem as Map<String, dynamic>;
        await txn.insert('invoice_items', {
          'id': const Uuid().v4(),
          'invoice_id': invoiceId,
          'product_id': null,
          'description': (item['description'] as String?) ?? '$source Order',
          'sku': (item['sku'] as String?) ?? source,
          'unit': (item['unit'] as String?) ?? 'item',
          'quantity': (item['quantity'] as num?)?.toDouble() ?? 1,
          'unit_price_in_paise':
              (item['unitPriceInPaise'] as num?)?.toInt() ?? 0,
          'tax_rate_basis_points': 0,
          'discount_percent': 0,
          'discount_in_paise': 0,
          'taxable_in_paise': (item['taxableInPaise'] as num?)?.toInt() ?? 0,
          'tax_in_paise': (item['taxInPaise'] as num?)?.toInt() ?? 0,
        });
      }
      inserted++;
    }
    return inserted;
  });

  Future<List<InvoiceSummary>> invoices() async => (await db.query(
    'invoices',
    where: "external_source not in ('SWIGGY', 'ZOMATO')",
    orderBy: 'issued_at desc',
  )).map(InvoiceSummary.fromMap).toList();

  Future<SalesReport> salesReport(DateTime from, DateTime to) async {
    final start = DateTime(from.year, from.month, from.day);
    final end = DateTime(
      to.year,
      to.month,
      to.day,
    ).add(const Duration(days: 1));
    final rows = await db.query(
      'invoices',
      where:
          "issued_at>=? and issued_at<? and external_source not in ('SWIGGY', 'ZOMATO')",
      whereArgs: [
        start.toUtc().toIso8601String(),
        end.toUtc().toIso8601String(),
      ],
      orderBy: 'issued_at desc',
    );
    return SalesReport(
      from: start,
      to: DateTime(to.year, to.month, to.day),
      invoices: rows
          .map(
            (row) => ReportInvoice(
              invoiceNumber: row['invoice_number'] as String,
              customerName: row['customer_name'] as String,
              issuedAt: DateTime.parse(row['issued_at'] as String),
              status: row['status'] as String,
              paymentMethod: row['payment_method'] as String,
              subtotalInPaise: row['subtotal_in_paise'] as int,
              discountInPaise: row['discount_in_paise'] as int,
              taxInPaise: row['tax_in_paise'] as int,
              totalInPaise: row['total_in_paise'] as int,
              externalSource: (row['external_source'] as String?) ?? 'POS',
              externalOrderId: row['external_order_id'] as String?,
            ),
          )
          .toList(),
    );
  }

  Future<InvoiceDetail> invoice(String id) async {
    final invoice = (await db.query(
      'invoices',
      where: 'id=?',
      whereArgs: [id],
      limit: 1,
    )).single;
    final items = await db.query(
      'invoice_items',
      where: 'invoice_id=?',
      whereArgs: [id],
    );
    return InvoiceDetail(
      invoice: invoice,
      items: items,
      business: await getBusiness(),
    );
  }

  Future<List<CloudBackupRecord>> cloudBackupRecords(String entity) async {
    switch (entity) {
      case 'products':
        final rows = await db.query('products', orderBy: 'created_at');
        return rows
            .map(
              (row) => CloudBackupRecord(
                localId: row['id'] as String,
                updatedAt: DateTime.parse(row['updated_at'] as String),
                payload: Map<String, Object?>.from(row),
              ),
            )
            .toList();
      case 'customers':
        final rows = await db.query('customers', orderBy: 'created_at');
        return rows
            .map(
              (row) => CloudBackupRecord(
                localId: row['id'] as String,
                updatedAt: DateTime.parse(row['updated_at'] as String),
                payload: Map<String, Object?>.from(row),
              ),
            )
            .toList();
      case 'invoices':
        final rows = await db.query('invoices', orderBy: 'created_at');
        final records = <CloudBackupRecord>[];
        for (final row in rows) {
          final id = row['id'] as String;
          final items = await db.query(
            'invoice_items',
            where: 'invoice_id=?',
            whereArgs: [id],
          );
          records.add(
            CloudBackupRecord(
              localId: id,
              updatedAt: DateTime.parse(row['created_at'] as String),
              payload: {
                ...Map<String, Object?>.from(row),
                'items': items.map(Map<String, Object?>.from).toList(),
              },
            ),
          );
        }
        return records;
      default:
        throw ArgumentError.value(entity, 'entity', 'Unsupported backup type');
    }
  }

  Future<RestoreReport> restoreCloudRecords(
    String entity,
    List<Map<String, dynamic>> records,
  ) async {
    return db.transaction((txn) async {
      switch (entity) {
        case 'products':
          var inserted = 0;
          var updated = 0;
          for (final raw in records) {
            final id = raw['id'] as String;
            final name = raw['name'] as String;
            final sku = (raw['sku'] as String).trim();
            final barcode = (raw['barcode'] as String?)?.trim();
            final unit = (raw['unit'] as String?)?.trim() ?? 'unit';
            final priceInPaise = (raw['price_in_paise'] as num).toInt();
            final taxRateBasisPoints =
                (raw['tax_rate_basis_points'] as num? ?? 0).toInt();
            final discountPercent =
                (raw['discount_percent'] as num? ?? 0).toDouble();
            final stockQuantity =
                (raw['stock_quantity'] as num? ?? 0).toDouble();
            final active = (raw['active'] as num? ?? 1).toInt();
            final createdAt =
                raw['created_at'] as String? ?? DateTime.now().toIso8601String();
            final updatedAt =
                raw['updated_at'] as String? ?? DateTime.now().toIso8601String();

            final existing = await txn.query(
              'products',
              where: 'id=?',
              whereArgs: [id],
              limit: 1,
            );

            if (existing.isNotEmpty) {
              await txn.update(
                'products',
                {
                  'name': name,
                  'sku': sku,
                  'barcode': barcode?.isNotEmpty == true ? barcode : null,
                  'unit': unit,
                  'price_in_paise': priceInPaise,
                  'tax_rate_basis_points': taxRateBasisPoints,
                  'discount_percent': discountPercent,
                  'stock_quantity': stockQuantity,
                  'active': active,
                  'updated_at': updatedAt,
                },
                where: 'id=?',
                whereArgs: [id],
              );
              updated++;
            } else {
              final conflict = await txn.query(
                'products',
                where:
                    'sku=? or (barcode is not null and barcode != "" and barcode=?)',
                whereArgs: [sku, barcode ?? ''],
                limit: 1,
              );
              if (conflict.isNotEmpty) {
                final conflictId = conflict.first['id'] as String;
                await txn.update(
                  'products',
                  {
                    'name': name,
                    'sku': sku,
                    'barcode': barcode?.isNotEmpty == true ? barcode : null,
                    'unit': unit,
                    'price_in_paise': priceInPaise,
                    'tax_rate_basis_points': taxRateBasisPoints,
                    'discount_percent': discountPercent,
                    'stock_quantity': stockQuantity,
                    'active': active,
                    'updated_at': updatedAt,
                  },
                  where: 'id=?',
                  whereArgs: [conflictId],
                );
                updated++;
              } else {
                await txn.insert('products', {
                  'id': id,
                  'name': name,
                  'sku': sku,
                  'barcode': barcode?.isNotEmpty == true ? barcode : null,
                  'unit': unit,
                  'price_in_paise': priceInPaise,
                  'tax_rate_basis_points': taxRateBasisPoints,
                  'discount_percent': discountPercent,
                  'stock_quantity': stockQuantity,
                  'active': active,
                  'created_at': createdAt,
                  'updated_at': updatedAt,
                });
                inserted++;
              }
            }
          }
          return RestoreReport(
            entity: entity,
            inserted: inserted,
            updated: updated,
            total: records.length,
          );

        case 'customers':
          var inserted = 0;
          var updated = 0;
          for (final raw in records) {
            final id = raw['id'] as String;
            final name = raw['name'] as String;
            final phone = (raw['phone'] as String?)?.trim() ?? '';
            final address = (raw['address'] as String?)?.trim() ?? '';
            final gstin = (raw['gstin'] as String?)?.trim();
            final createdAt =
                raw['created_at'] as String? ?? DateTime.now().toIso8601String();
            final updatedAt =
                raw['updated_at'] as String? ?? DateTime.now().toIso8601String();

            final existing = await txn.query(
              'customers',
              where: 'id=?',
              whereArgs: [id],
              limit: 1,
            );

            if (existing.isNotEmpty) {
              await txn.update(
                'customers',
                {
                  'name': name,
                  'phone': phone,
                  'address': address,
                  'gstin': gstin?.isNotEmpty == true ? gstin : null,
                  'updated_at': updatedAt,
                },
                where: 'id=?',
                whereArgs: [id],
              );
              updated++;
            } else {
              await txn.insert('customers', {
                'id': id,
                'name': name,
                'phone': phone,
                'address': address,
                'gstin': gstin?.isNotEmpty == true ? gstin : null,
                'created_at': createdAt,
                'updated_at': updatedAt,
              });
              inserted++;
            }
          }
          return RestoreReport(
            entity: entity,
            inserted: inserted,
            updated: updated,
            total: records.length,
          );

        case 'invoices':
          var inserted = 0;
          var updated = 0;
          var maxInvoiceNum = 0;

          for (final raw in records) {
            final id = raw['id'] as String;
            final invoiceNumber = raw['invoice_number'] as String;
            final customerId = raw['customer_id'] as String?;
            final customerName =
                raw['customer_name'] as String? ?? 'Walk-in Customer';
            final customerPhone = (raw['customer_phone'] as String?) ?? '';
            final customerAddress = (raw['customer_address'] as String?) ?? '';
            final customerGstin = raw['customer_gstin'] as String?;
            final issuedAt = raw['issued_at'] as String;
            final status = raw['status'] as String? ?? 'PAID';
            final subtotalInPaise = (raw['subtotal_in_paise'] as num).toInt();
            final discountInPaise =
                (raw['discount_in_paise'] as num? ?? 0).toInt();
            final lineDiscountInPaise =
                (raw['line_discount_in_paise'] as num? ?? discountInPaise).toInt();
            final overallDiscountPercent =
                (raw['overall_discount_percent'] as num? ?? 0).toDouble();
            final overallDiscountInPaise =
                (raw['overall_discount_in_paise'] as num? ?? 0).toInt();
            final taxInPaise = (raw['tax_in_paise'] as num).toInt();
            final totalInPaise = (raw['total_in_paise'] as num).toInt();
            final paymentMethod = raw['payment_method'] as String? ?? 'CASH';
            final createdAt = raw['created_at'] as String? ?? issuedAt;

            final match = RegExp(r'(\d+)$').firstMatch(invoiceNumber);
            if (match != null) {
              final groupVal = match.group(1);
              if (groupVal != null) {
                final parsedNum = int.tryParse(groupVal) ?? 0;
                if (parsedNum > maxInvoiceNum) maxInvoiceNum = parsedNum;
              }
            }

            if (customerId != null && customerId.isNotEmpty) {
              final custExists = await txn.query(
                'customers',
                where: 'id=?',
                whereArgs: [customerId],
                limit: 1,
              );
              if (custExists.isEmpty) {
                await txn.insert('customers', {
                  'id': customerId,
                  'name': customerName,
                  'phone': customerPhone,
                  'address': customerAddress,
                  'gstin': customerGstin,
                  'created_at': createdAt,
                  'updated_at': createdAt,
                });
              }
            }

            final rawItems = raw['items'] as List<dynamic>? ?? [];

            for (final itemRaw in rawItems) {
              final item = itemRaw as Map<String, dynamic>;
              final productId = item['product_id'] as String;
              final prodExists = await txn.query(
                'products',
                where: 'id=?',
                whereArgs: [productId],
                limit: 1,
              );
              if (prodExists.isEmpty) {
                await txn.insert('products', {
                  'id': productId,
                  'name': item['description'] as String? ?? 'Item',
                  'sku': item['sku'] as String? ?? productId.substring(0, 8),
                  'barcode': null,
                  'unit': item['unit'] as String? ?? 'unit',
                  'price_in_paise':
                      (item['unit_price_in_paise'] as num? ?? 0).toInt(),
                  'tax_rate_basis_points':
                      (item['tax_rate_basis_points'] as num? ?? 0).toInt(),
                  'discount_percent':
                      (item['discount_percent'] as num? ?? 0).toDouble(),
                  'stock_quantity': 0,
                  'active': 0,
                  'created_at': createdAt,
                  'updated_at': createdAt,
                });
              }
            }

            String targetInvoiceId;
            final existing = await txn.query(
              'invoices',
              where: 'id=?',
              whereArgs: [id],
              limit: 1,
            );

            if (existing.isNotEmpty) {
              targetInvoiceId = id;
              await txn.delete(
                'invoice_items',
                where: 'invoice_id=?',
                whereArgs: [id],
              );
              await txn.update(
                'invoices',
                {
                  'invoice_number': invoiceNumber,
                  'customer_id': customerId,
                  'customer_name': customerName,
                  'customer_phone': customerPhone,
                  'customer_address': customerAddress,
                  'customer_gstin': customerGstin,
                  'issued_at': issuedAt,
                  'status': status,
                  'subtotal_in_paise': subtotalInPaise,
                  'discount_in_paise': discountInPaise,
                  'line_discount_in_paise': lineDiscountInPaise,
                  'overall_discount_percent': overallDiscountPercent,
                  'overall_discount_in_paise': overallDiscountInPaise,
                  'tax_in_paise': taxInPaise,
                  'total_in_paise': totalInPaise,
                  'payment_method': paymentMethod,
                },
                where: 'id=?',
                whereArgs: [id],
              );
              updated++;
            } else {
              final conflict = await txn.query(
                'invoices',
                where: 'invoice_number=?',
                whereArgs: [invoiceNumber],
                limit: 1,
              );
              if (conflict.isNotEmpty) {
                targetInvoiceId = conflict.first['id'] as String;
                await txn.delete(
                  'invoice_items',
                  where: 'invoice_id=?',
                  whereArgs: [targetInvoiceId],
                );
                await txn.update(
                  'invoices',
                  {
                    'customer_id': customerId,
                    'customer_name': customerName,
                    'customer_phone': customerPhone,
                    'customer_address': customerAddress,
                    'customer_gstin': customerGstin,
                    'issued_at': issuedAt,
                    'status': status,
                    'subtotal_in_paise': subtotalInPaise,
                    'discount_in_paise': discountInPaise,
                    'line_discount_in_paise': lineDiscountInPaise,
                    'overall_discount_percent': overallDiscountPercent,
                    'overall_discount_in_paise': overallDiscountInPaise,
                    'tax_in_paise': taxInPaise,
                    'total_in_paise': totalInPaise,
                    'payment_method': paymentMethod,
                  },
                  where: 'id=?',
                  whereArgs: [targetInvoiceId],
                );
                updated++;
              } else {
                targetInvoiceId = id;
                await txn.insert('invoices', {
                  'id': id,
                  'invoice_number': invoiceNumber,
                  'customer_id': customerId,
                  'customer_name': customerName,
                  'customer_phone': customerPhone,
                  'customer_address': customerAddress,
                  'customer_gstin': customerGstin,
                  'issued_at': issuedAt,
                  'status': status,
                  'subtotal_in_paise': subtotalInPaise,
                  'discount_in_paise': discountInPaise,
                  'line_discount_in_paise': lineDiscountInPaise,
                  'overall_discount_percent': overallDiscountPercent,
                  'overall_discount_in_paise': overallDiscountInPaise,
                  'tax_in_paise': taxInPaise,
                  'total_in_paise': totalInPaise,
                  'payment_method': paymentMethod,
                  'created_at': createdAt,
                });
                inserted++;
              }
            }

            for (final itemRaw in rawItems) {
              final item = itemRaw as Map<String, dynamic>;
              await txn.insert('invoice_items', {
                'id': item['id'] as String? ?? const Uuid().v4(),
                'invoice_id': targetInvoiceId,
                'product_id': item['product_id'] as String,
                'description': item['description'] as String,
                'sku': item['sku'] as String,
                'unit': item['unit'] as String? ?? 'unit',
                'quantity': (item['quantity'] as num).toDouble(),
                'unit_price_in_paise':
                    (item['unit_price_in_paise'] as num).toInt(),
                'tax_rate_basis_points':
                    (item['tax_rate_basis_points'] as num? ?? 0).toInt(),
                'discount_percent':
                    (item['discount_percent'] as num? ?? 0).toDouble(),
                'discount_in_paise':
                    (item['discount_in_paise'] as num? ?? 0).toInt(),
                'taxable_in_paise': (item['taxable_in_paise'] as num).toInt(),
                'tax_in_paise': (item['tax_in_paise'] as num).toInt(),
              });
            }
          }

          if (maxInvoiceNum > 0) {
            final biz = await txn.query(
              'business',
              where: 'id=?',
              whereArgs: ['local-business'],
              limit: 1,
            );
            if (biz.isNotEmpty) {
              final currentNext =
                  (biz.first['next_invoice_number'] as num? ?? 1).toInt();
              if (maxInvoiceNum >= currentNext) {
                await txn.update(
                  'business',
                  {'next_invoice_number': maxInvoiceNum + 1},
                  where: 'id=?',
                  whereArgs: ['local-business'],
                );
              }
            }
          }

          return RestoreReport(
            entity: entity,
            inserted: inserted,
            updated: updated,
            total: records.length,
          );

        default:
          throw ArgumentError.value(entity, 'entity', 'Unsupported restore type');
      }
    });
  }

  Future<String> createInvoice({
    Customer? customer,
    required String walkInName,
    required String walkInPhone,
    bool saveWalkInCustomer = false,
    required List<CartLine> lines,
    required String paymentMethod,
    double overallDiscountPercent = 0,
    String? id,
    String? invoiceNumber,
  }) async {
    if (lines.isEmpty) throw Exception('Add at least one product.');
    if (customer == null && walkInName.trim().length < 2) {
      throw Exception('Enter the walk-in customer name.');
    }
    if (customer == null) {
      final phoneError = validateOptionalMobileNumber(walkInPhone);
      if (phoneError != null) throw Exception(phoneError);
      if (saveWalkInCustomer &&
          walkInName.trim().toLowerCase() == 'walk-in customer') {
        throw Exception('Enter the actual customer name.');
      }
    }
    return db.transaction((txn) async {
      final business = (await txn.query(
        'business',
        where: 'id=?',
        whereArgs: ['local-business'],
      )).single;
      final prepared =
          <({Product product, double quantity, LineAmounts amounts})>[];
      for (final line in lines) {
        final row = (await txn.query(
          'products',
          where: 'id=? and active=1',
          whereArgs: [line.product.id],
          limit: 1,
        ));
        Product product;
        if (row.isEmpty) {
          if (id != null) {
            product = line.product;
            await txn.insert('products', {
              'id': product.id,
              'name': product.name,
              'sku': product.sku,
              'barcode': product.barcode,
              'unit': product.unit,
              'price_in_paise': product.priceInPaise,
              'tax_rate_basis_points': product.taxRateBasisPoints,
              'discount_percent': product.discountPercent,
              'stock_quantity': product.stockQuantity,
              'active': 1,
              'created_at': DateTime.now().toUtc().toIso8601String(),
              'updated_at': DateTime.now().toUtc().toIso8601String(),
            });
          } else {
            throw Exception('${line.product.name} is no longer available.');
          }
        } else {
          product = Product.fromMap(row.single);
          if (id == null &&
              (line.quantity <= 0 || product.stockQuantity < line.quantity)) {
            throw Exception('Not enough stock for ${product.name}.');
          }
        }
        prepared.add((
          product: product,
          quantity: line.quantity,
          amounts: calculateLine(
            priceInPaise: product.priceInPaise,
            quantity: line.quantity,
            discountPercent: line.discountPercent,
            taxRateBasisPoints: product.taxRateBasisPoints,
          ),
        ));
      }
      final subtotal = prepared.fold<int>(
        0,
        (sum, item) => sum + item.amounts.subtotal,
      );
      final bill = calculateBill(
        lines: prepared.map(
          (item) => (
            amounts: item.amounts,
            taxRateBasisPoints: item.product.taxRateBasisPoints,
          ),
        ),
        overallDiscountPercent: overallDiscountPercent,
      );
      final discount = bill.discount;
      final tax = bill.tax;
      final total = bill.total;
      final finalInvoiceId = id ?? const Uuid().v4();
      final issuedAt = DateTime.now().toUtc().toIso8601String();
      final number = business['next_invoice_number'] as int;
      final finalInvoiceNumber = invoiceNumber ??
          '${business['invoice_prefix']}-${number.toString().padLeft(6, '0')}';
      final paid = paymentMethod != 'CREDIT';
      var invoiceCustomer = customer;
      if (invoiceCustomer == null && saveWalkInCustomer) {
        final cleanPhone = walkInPhone.trim();
        final existing = cleanPhone.isNotEmpty
            ? await txn.query(
                'customers',
                where: 'phone=?',
                whereArgs: [cleanPhone],
                limit: 1,
              )
            : await txn.query(
                'customers',
                where: 'name=?',
                whereArgs: [walkInName.trim()],
                limit: 1,
              );
        if (existing.isNotEmpty) {
          invoiceCustomer = Customer.fromMap(existing.single);
        } else {
          final customerId = const Uuid().v4();
          await txn.insert('customers', {
            'id': customerId,
            'name': walkInName.trim(),
            'phone': cleanPhone,
            'address': '',
            'gstin': null,
            'created_at': issuedAt,
            'updated_at': issuedAt,
          });
          invoiceCustomer = Customer(
            id: customerId,
            name: walkInName.trim(),
            phone: cleanPhone,
            address: '',
            gstin: '',
          );
        }
      }
      await txn.insert('invoices', {
        'id': finalInvoiceId,
        'invoice_number': finalInvoiceNumber,
        'customer_id': invoiceCustomer?.id,
        'customer_name': invoiceCustomer?.name ?? walkInName.trim(),
        'customer_phone': invoiceCustomer?.phone ?? walkInPhone.trim(),
        'customer_address': invoiceCustomer?.address ?? '',
        'customer_gstin': invoiceCustomer?.gstin.isEmpty == true
            ? null
            : invoiceCustomer?.gstin,
        'issued_at': issuedAt,
        'status': paid ? 'PAID' : 'DUE',
        'subtotal_in_paise': subtotal,
        'discount_in_paise': discount,
        'line_discount_in_paise': bill.lineDiscount,
        'overall_discount_percent': overallDiscountPercent.clamp(0, 100),
        'overall_discount_in_paise': bill.overallDiscount,
        'tax_in_paise': tax,
        'total_in_paise': total,
        'payment_method': paymentMethod,
        'created_at': issuedAt,
      });
      for (final item in prepared) {
        final allocatedOverallDiscount =
            (item.amounts.taxable * overallDiscountPercent.clamp(0, 100) / 100)
                .round();
        final taxable = item.amounts.taxable - allocatedOverallDiscount;
        final itemTax = (taxable * item.product.taxRateBasisPoints / 10000)
            .round();
        await txn.insert('invoice_items', {
          'id': const Uuid().v4(),
          'invoice_id': finalInvoiceId,
          'product_id': item.product.id,
          'description': item.product.name,
          'sku': item.product.sku,
          'unit': item.product.unit,
          'quantity': item.quantity,
          'unit_price_in_paise': item.product.priceInPaise,
          'tax_rate_basis_points': item.product.taxRateBasisPoints,
          'discount_percent': item.amounts.subtotal == 0
              ? 0
              : item.amounts.discount * 100 / item.amounts.subtotal,
          'discount_in_paise': item.amounts.discount,
          'taxable_in_paise': taxable,
          'tax_in_paise': itemTax,
        });
        await txn.rawUpdate(
          'update products set stock_quantity=stock_quantity-?, updated_at=? where id=?',
          [item.quantity, issuedAt, item.product.id],
        );
      }
      if (invoiceNumber == null) {
        await txn.rawUpdate(
          "update business set next_invoice_number=next_invoice_number+1 where id='local-business'",
        );
      }
      return finalInvoiceId;
    });
  }

  Future<void> close() => db.close();
}
