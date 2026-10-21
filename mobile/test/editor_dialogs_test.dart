import 'package:av_smartbilling_mobile/src/models.dart';
import 'package:av_smartbilling_mobile/src/screens/editor_dialogs.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('product editor closes without lifecycle assertions', (
    tester,
  ) async {
    var saved = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: FilledButton(
              onPressed: () => showDialog<bool>(
                context: context,
                builder: (_) => ProductEditorDialog(
                  onSave:
                      ({
                        id,
                        required name,
                        required sku,
                        required barcode,
                        required unit,
                        required price,
                        required taxRate,
                        required discountPercent,
                        required stock,
                      }) async {
                        saved = true;
                      },
                ),
              ),
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Product name'),
      'Tea',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Selling price ₹'),
      '20',
    );
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(saved, isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets('customer editor closes without lifecycle assertions', (
    tester,
  ) async {
    var saved = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: FilledButton(
              onPressed: () => showDialog<bool>(
                context: context,
                builder: (_) => CustomerEditorDialog(
                  onSave:
                      ({
                        id,
                        required name,
                        required phone,
                        required address,
                        required gstin,
                      }) async {
                        saved = true;
                      },
                ),
              ),
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Customer name'),
      'Anand',
    );
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(saved, isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets('checkout sheet owns and disposes its form state safely', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(800, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final product = Product(
      id: 'p1',
      name: 'Tea',
      sku: 'TEA-1',
      barcode: '',
      unit: 'pcs',
      priceInPaise: 2000,
      taxRateBasisPoints: 500,
      discountPercent: 0,
      stockQuantity: 10,
      active: true,
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: FilledButton(
              onPressed: () => showModalBottomSheet<String>(
                context: context,
                builder: (_) => CheckoutSheet(
                  cart: [CartLine(product: product)],
                  customers: const [],
                  onSave: (_, _, _, _, _, _) async => 'invoice-1',
                  onCancel: () {},
                ),
              ),
              child: const Text('Checkout'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Checkout'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Complete sale'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Complete sale'));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
  });

  testWidgets('checkout cancellation clears the draft without saving', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(800, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final product = Product(
      id: 'p1',
      name: 'Tea',
      sku: 'TEA-1',
      barcode: '',
      unit: 'pcs',
      priceInPaise: 2000,
      taxRateBasisPoints: 500,
      discountPercent: 0,
      stockQuantity: 10,
      active: true,
    );
    var cancelled = false;
    var saved = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: FilledButton(
              onPressed: () => showModalBottomSheet<String>(
                context: context,
                builder: (_) => CheckoutSheet(
                  cart: [CartLine(product: product)],
                  customers: const [],
                  onSave: (_, _, _, _, _, _) async {
                    saved = true;
                    return 'invoice-1';
                  },
                  onCancel: () => cancelled = true,
                ),
              ),
              child: const Text('Checkout'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Checkout'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Cancel bill'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel bill'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel bill').last);
    await tester.pumpAndSettle();

    expect(cancelled, isTrue);
    expect(saved, isFalse);
    expect(find.text('Complete bill'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('checkout can request saving a new walk-in customer', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(800, 1200));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final product = Product(
      id: 'p1',
      name: 'Tea',
      sku: 'TEA-1',
      barcode: '',
      unit: 'pcs',
      priceInPaise: 2000,
      taxRateBasisPoints: 500,
      discountPercent: 0,
      stockQuantity: 10,
      active: true,
    );
    var requestedSave = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: FilledButton(
              onPressed: () => showModalBottomSheet<String>(
                context: context,
                isScrollControlled: true,
                builder: (_) => CheckoutSheet(
                  cart: [CartLine(product: product)],
                  customers: const [],
                  onSave: (_, name, phone, _, _, saveCustomer) async {
                    expect(name, 'New Customer');
                    expect(phone, '9876543210');
                    requestedSave = saveCustomer;
                    return 'invoice-1';
                  },
                  onCancel: () {},
                ),
              ),
              child: const Text('Checkout'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Checkout'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Customer name'),
      'New Customer',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Mobile number'),
      '9876543210',
    );
    await tester.ensureVisible(find.text('Save this customer for future bills'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save this customer for future bills'));
    await tester.ensureVisible(find.text('Complete sale'));
    await tester.tap(find.text('Complete sale'));
    await tester.pumpAndSettle();

    expect(requestedSave, isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'checkout line discount dialog applies discount without controller lifecycle errors',
    (tester) async {
      final product = Product(
        id: 'p1',
        name: 'Tea',
        sku: 'TEA-1',
        barcode: '',
        unit: 'pcs',
        priceInPaise: 2000,
        taxRateBasisPoints: 500,
        discountPercent: 0,
        stockQuantity: 10,
        active: true,
      );
      final line = CartLine(product: product);
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: FilledButton(
                onPressed: () => showModalBottomSheet<String>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => CheckoutSheet(
                    cart: [line],
                    customers: const [],
                    onSave: (_, _, _, _, _, _) async => 'inv-1',
                    onCancel: () {},
                  ),
                ),
                child: const Text('Checkout'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Checkout'));
      await tester.pumpAndSettle();

      await tester.tap(find.byTooltip('Line discount'));
      await tester.pumpAndSettle();

      expect(find.text('Tea discount'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'Discount %'),
        '10',
      );
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      expect(line.discountPercent, 10);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'loose item quantity dialog allows entering decimal weight and presets',
    (tester) async {
      final product = Product(
        id: 'p-maida',
        name: 'Maida (Loose)',
        sku: 'MAIDA-L',
        barcode: '',
        unit: 'kg',
        priceInPaise: 4000,
        taxRateBasisPoints: 0,
        discountPercent: 0,
        stockQuantity: 10,
        active: true,
      );
      final line = CartLine(product: product, quantity: 1);

      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: FilledButton(
                onPressed: () => showModalBottomSheet<String>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => CheckoutSheet(
                    cart: [line],
                    customers: const [],
                    onSave: (_, _, _, _, _, _) async => 'inv-loose-1',
                    onCancel: () {},
                  ),
                ),
                child: const Text('Checkout'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Checkout'));
      await tester.pumpAndSettle();

      // Tap on the quantity badge to open LineQuantityDialog
      await tester.tap(find.text('1'));
      await tester.pumpAndSettle();

      expect(find.text('Maida (Loose) quantity'), findsOneWidget);
      expect(find.text('Available: 10 kg'), findsOneWidget);
      expect(find.text('250g'), findsOneWidget);
      expect(find.text('500g'), findsOneWidget);
      expect(find.text('1 kg'), findsOneWidget);
      expect(find.text('3 kg'), findsOneWidget);
      expect(find.text('5 kg'), findsOneWidget);

      // Tap 3 kg preset
      await tester.tap(find.text('3 kg'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      expect(line.quantity, 3.0);

      // Now tap the quantity badge again and enter a decimal loose quantity (e.g. 0.5 kg)
      await tester.tap(find.text('3'));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.widgetWithText(TextField, 'Quantity / Weight'),
        '0.5',
      );
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      expect(line.quantity, 0.5);
      expect(tester.takeException(), isNull);
    },
  );
}
