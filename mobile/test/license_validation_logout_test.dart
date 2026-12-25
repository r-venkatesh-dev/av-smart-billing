import 'package:av_smartbilling_mobile/src/app.dart';
import 'package:av_smartbilling_mobile/src/app_database.dart';
import 'package:av_smartbilling_mobile/src/billing_mode_service.dart';
import 'package:av_smartbilling_mobile/src/license_service.dart';
import 'package:av_smartbilling_mobile/src/low_stock_notification_service.dart';
import 'package:av_smartbilling_mobile/src/models.dart';
import 'package:av_smartbilling_mobile/src/online_billing_service.dart';
import 'package:av_smartbilling_mobile/src/security_service.dart';
import 'package:flutter_test/flutter_test.dart';

class MockLicenseService implements LicenseService {
  MockLicenseService({this.onValidate, this.onClearSession});

  Future<LicenseSession> Function(LicenseSession)? onValidate;
  Future<void> Function()? onClearSession;
  bool cleared = false;

  @override
  Future<void> clearSession() async {
    cleared = true;
    await onClearSession?.call();
  }

  @override
  Future<LicenseSession> validate(LicenseSession current) async {
    if (onValidate != null) {
      return onValidate!(current);
    }
    throw const LicenseRevokedException('Device validation failed', statusCode: 409);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeBillingModeService implements BillingModeService {
  BillingMode mode = BillingMode.offline;

  @override
  Future<BillingMode> read() async => mode;

  @override
  Future<void> save(BillingMode m) async => mode = m;
}

class FakeDatabase implements AppDatabase {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeSecurityService implements SecurityService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeLowStockService implements LowStockNotificationService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeOnlineBillingService implements OnlineBillingService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

LicenseSession createSession({required DateTime expiresAt, required DateTime validUntil}) {
  return LicenseSession(
    token: 'h.p.s',
    publicKey: 'key',
    issuer: 'issuer',
    deviceId: 'dev-1',
    customerName: 'Test Store',
    planName: 'Starter',
    expiresAt: expiresAt,
    validUntil: validUntil,
    allowOnlineBilling: true,
    allowCloudBackup: true,
    allowReportsExports: true,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('validateLicense auto-logs out when device validation fails', () async {
    final mockLicenses = MockLicenseService(
      onValidate: (_) => throw const LicenseRevokedException(
        'Device validation failed',
        statusCode: 409,
      ),
    );

    final controller = AppController.forTesting(
      database: FakeDatabase(),
      licenses: mockLicenses,
      security: FakeSecurityService(),
      lowStockNotifications: FakeLowStockService(),
      billingModes: FakeBillingModeService(),
      onlineBilling: FakeOnlineBillingService(),
      billingMode: BillingMode.offline,
      session: createSession(
        expiresAt: DateTime.now().add(const Duration(days: 1)),
        validUntil: DateTime.now().add(const Duration(days: 1)),
      ),
    );

    expect(controller.session, isNotNull);

    await expectLater(
      () => controller.validateLicense(),
      throwsA(isA<LicenseRevokedException>()),
    );

    expect(controller.session, isNull);
    expect(mockLicenses.cleared, isTrue);
  });

  test('validateLicense auto-logs out when validated session is expired', () async {
    final mockLicenses = MockLicenseService(
      onValidate: (_) async => createSession(
        expiresAt: DateTime.now().subtract(const Duration(days: 1)),
        validUntil: DateTime.now().subtract(const Duration(days: 1)),
      ),
    );

    final controller = AppController.forTesting(
      database: FakeDatabase(),
      licenses: mockLicenses,
      security: FakeSecurityService(),
      lowStockNotifications: FakeLowStockService(),
      billingModes: FakeBillingModeService(),
      onlineBilling: FakeOnlineBillingService(),
      billingMode: BillingMode.offline,
      session: createSession(
        expiresAt: DateTime.now().add(const Duration(days: 1)),
        validUntil: DateTime.now().add(const Duration(days: 1)),
      ),
    );

    await expectLater(
      () => controller.validateLicense(),
      throwsA(isA<LicenseRevokedException>()),
    );

    expect(controller.session, isNull);
    expect(mockLicenses.cleared, isTrue);
  });

  test('createInvoice refuses billing and auto-logs out when license is expired', () async {
    final mockLicenses = MockLicenseService();

    final controller = AppController.forTesting(
      database: FakeDatabase(),
      licenses: mockLicenses,
      security: FakeSecurityService(),
      lowStockNotifications: FakeLowStockService(),
      billingModes: FakeBillingModeService(),
      onlineBilling: FakeOnlineBillingService(),
      billingMode: BillingMode.offline,
      session: createSession(
        expiresAt: DateTime.now().subtract(const Duration(days: 2)),
        validUntil: DateTime.now().add(const Duration(days: 1)),
      ),
    );

    await expectLater(
      () => controller.createInvoice(
        walkInName: 'Walk In',
        walkInPhone: '9876543210',
        lines: [],
        paymentMethod: 'CASH',
      ),
      throwsA(predicate((e) => e.toString().contains('License has expired'))),
    );

    expect(controller.session, isNull);
    expect(mockLicenses.cleared, isTrue);
  });

  test('checkLicenseExpiry marks paidPlanExpired when paid license is expired and preserves session for modal', () async {
    final mockLicenses = MockLicenseService();

    final controller = AppController.forTesting(
      database: FakeDatabase(),
      licenses: mockLicenses,
      security: FakeSecurityService(),
      lowStockNotifications: FakeLowStockService(),
      billingModes: FakeBillingModeService(),
      onlineBilling: FakeOnlineBillingService(),
      billingMode: BillingMode.offline,
      session: createSession(
        expiresAt: DateTime.now().subtract(const Duration(hours: 1)),
        validUntil: DateTime.now().add(const Duration(days: 10)),
      ),
    );

    expect(controller.paidPlanExpired, isFalse);
    await controller.checkLicenseExpiry();
    expect(controller.paidPlanExpired, isTrue);
    await controller.changeActivationKey();
    expect(controller.session, isNull);
    expect(controller.paidPlanExpired, isFalse);
    expect(mockLicenses.cleared, isTrue);
  });

  test('free plan session never expires on checkLicenseExpiry', () async {
    final mockLicenses = MockLicenseService();
    final freeSession = LicenseSession(
      token: 'h.p.s',
      publicKey: 'key',
      issuer: 'issuer',
      deviceId: 'dev-1',
      customerName: 'Free Store',
      planName: 'Free Starter',
      expiresAt: DateTime.utc(2099, 12, 31),
      validUntil: DateTime.now().subtract(const Duration(days: 1)),
      allowOnlineBilling: false,
      allowCloudBackup: false,
      allowReportsExports: true,
      isFreePlan: true,
      maxProducts: 50,
    );

    final controller = AppController.forTesting(
      database: FakeDatabase(),
      licenses: mockLicenses,
      security: FakeSecurityService(),
      lowStockNotifications: FakeLowStockService(),
      billingModes: FakeBillingModeService(),
      onlineBilling: FakeOnlineBillingService(),
      billingMode: BillingMode.offline,
      session: freeSession,
    );

    await controller.checkLicenseExpiry();
    expect(controller.paidPlanExpired, isFalse);
    expect(controller.session?.isActive, isTrue);
  });
}
