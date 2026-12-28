import 'dart:async';

import 'package:flutter/material.dart';

import 'app_database.dart';
import 'billing_mode_service.dart';
import 'gmail_integration_service.dart';
import 'license_service.dart';
import 'low_stock_notification_service.dart';
import 'models.dart';
import 'online_billing_service.dart';
import 'push_notification_service.dart';
import 'security_service.dart';
import 'screens/activation_screen.dart';
import 'screens/app_lock_screen.dart';
import 'screens/home_shell.dart';

ThemeData buildAppTheme() => ThemeData(
  colorScheme: ColorScheme.fromSeed(
    seedColor: const Color(0xff057c73),
    brightness: Brightness.light,
  ),
  scaffoldBackgroundColor: const Color(0xfff7f8f7),
  appBarTheme: const AppBarTheme(
    backgroundColor: Colors.white,
    foregroundColor: Color(0xff202623),
    surfaceTintColor: Colors.transparent,
  ),
  cardTheme: const CardThemeData(
    color: Colors.white,
    elevation: 0,
    margin: EdgeInsets.zero,
  ),
  inputDecorationTheme: const InputDecorationTheme(
    border: OutlineInputBorder(),
    filled: true,
    fillColor: Colors.white,
  ),
  navigationBarTheme: const NavigationBarThemeData(
    backgroundColor: Colors.white,
    indicatorColor: Color(0xffd5eeeb),
    height: 68,
  ),
  useMaterial3: true,
);

class AppController extends ChangeNotifier {
  AppController._({
    required this.database,
    required this.licenses,
    required this.security,
    required this.lowStockNotifications,
    required this.pushNotifications,
    required this.billingModes,
    required this.onlineBilling,
    required this.gmailIntegration,
    required this.billingMode,
    required this.session,
    required this.locked,
  });

  @visibleForTesting
  AppController.forTesting({
    required this.database,
    required this.licenses,
    required this.security,
    required this.lowStockNotifications,
    PushNotificationService? pushNotifications,
    required this.billingModes,
    required this.onlineBilling,
    GmailIntegrationService? gmailIntegration,
    required this.billingMode,
    required this.session,
    this.locked = false,
  }) : pushNotifications =
           pushNotifications ??
           PushNotificationService(localNotifications: lowStockNotifications),
       gmailIntegration = gmailIntegration ?? GmailIntegrationService();

  final AppDatabase database;
  final LicenseService licenses;
  final SecurityService security;
  final LowStockNotificationService lowStockNotifications;
  final PushNotificationService pushNotifications;
  final BillingModeService billingModes;
  final OnlineBillingService onlineBilling;
  final GmailIntegrationService gmailIntegration;
  BillingMode billingMode;
  OnlineBillingStatus? onlineStatus;
  GmailConnectionStatus? gmailStatus;
  bool syncingGmail = false;
  DateTime? _lastGmailAutoSyncAttempt;
  LicenseSession? session;
  bool locked;
  int dataRevision = 0;
  Timer? _licenseExpiryTimer;
  final List<PushAlertPayload> pushAlerts = [];
  final Set<String> readAlertIds = <String>{};

  void addPushAlert(PushAlertPayload alert) {
    pushAlerts.removeWhere((item) => item.id == alert.id);
    pushAlerts.insert(0, alert);
    if (pushAlerts.length > 20) {
      pushAlerts.removeRange(20, pushAlerts.length);
    }
    if (alert.type == 'gmail-orders') {
      markDataChanged();
    } else {
      notifyListeners();
    }
  }

  void markAlertsRead(Iterable<String> ids) {
    readAlertIds.addAll(ids);
    notifyListeners();
  }

  static Future<AppController> create() async {
    final database = await AppDatabase.open();
    final licenses = LicenseService();
    final security = SecurityService();
    final lowStockNotifications = LowStockNotificationService();
    final pushNotifications = PushNotificationService(
      localNotifications: lowStockNotifications,
    );
    const billingModes = BillingModeService();
    final onlineBilling = OnlineBillingService();
    final gmailIntegration = GmailIntegrationService();
    final session = await licenses.readStoredSession(allowExpiredPaid: true);
    final isPaidExpired =
        session != null && !session.isFreePlan && session.isExpired;
    final savedBillingMode = await billingModes.read();
    final billingMode =
        savedBillingMode == BillingMode.online &&
            (session?.allowOnlineBilling != true || isPaidExpired)
        ? BillingMode.offline
        : savedBillingMode;
    if (billingMode != savedBillingMode) {
      await billingModes.save(BillingMode.offline);
    }
    final controller = AppController._(
      database: database,
      licenses: licenses,
      security: security,
      lowStockNotifications: lowStockNotifications,
      pushNotifications: pushNotifications,
      billingModes: billingModes,
      onlineBilling: onlineBilling,
      gmailIntegration: gmailIntegration,
      billingMode: billingMode,
      session: session,
      locked:
          !isPaidExpired &&
          session?.isActive == true &&
          await security.enabled,
    );
    controller._paidPlanExpired = isPaidExpired;
    controller._scheduleLicenseExpiry();
    unawaited(controller.checkLowStock());
    unawaited(
      controller.pushNotifications.initializeAndSync(
        licenseGrantToken: session?.isActive == true ? session?.token : null,
        onForegroundAlert: controller.addPushAlert,
      ),
    );
    if (controller.isOnline &&
        session != null &&
        !session.isFreePlan &&
        session.allowOnlineBilling) {
      unawaited(controller.syncGmailInBackground());
    }
    return controller;
  }

  Future<void> checkLowStock() async {
    try {
      if (isOnline) {
        final threshold = onlineStatus?.lowStockThreshold ?? 5;
        final lowStock = (await products())
            .where(
              (product) => product.active && product.stockQuantity <= threshold,
            )
            .toList();
        await lowStockNotifications.update(lowStock);
      } else {
        await lowStockNotifications.update(await database.lowStockProducts());
      }
    } catch (_) {
      // A notification failure must never block billing.
    }
  }

  void markDataChanged() {
    dataRevision++;
    notifyListeners();
  }

  bool get isOnline => billingMode == BillingMode.online && session != null;

  bool _paidPlanExpired = false;
  bool get paidPlanExpired => _paidPlanExpired;

  void _scheduleLicenseExpiry() {
    _licenseExpiryTimer?.cancel();
    final current = session;
    if (current == null || current.isFreePlan) return;
    final now = DateTime.now();
    final effectiveExpiry = current.expiresAt.isBefore(current.validUntil)
        ? current.expiresAt
        : current.validUntil;
    final remaining = effectiveExpiry.difference(now);
    if (remaining <= Duration.zero) {
      _paidPlanExpired = true;
      notifyListeners();
      return;
    }
    _licenseExpiryTimer = Timer(remaining, () {
      _paidPlanExpired = true;
      notifyListeners();
    });
  }

  Future<void> _expireLicenseSession({bool force = false}) async {
    if (!force && session?.isActive == true) {
      _scheduleLicenseExpiry();
      return;
    }
    _licenseExpiryTimer?.cancel();
    await licenses.clearSession();
    await billingModes.save(BillingMode.offline);
    session = null;
    _paidPlanExpired = false;
    billingMode = BillingMode.offline;
    onlineStatus = null;
    locked = false;
    notifyListeners();
  }

  Future<void> checkLicenseExpiry() async {
    final current = session;
    if (current != null && !current.isFreePlan && current.isExpired) {
      _paidPlanExpired = true;
      notifyListeners();
    }
  }

  Future<void> ensureOnlineReady() async {
    final current = session;
    if (current == null) {
      throw Exception('Activate the app before going online.');
    }
    onlineStatus = await onlineBilling.status(current.token);
  }

  Future<void> switchBillingMode(BillingMode mode) async {
    if (mode == billingMode) {
      if (mode == BillingMode.online) await ensureOnlineReady();
      return;
    }
    if (mode == BillingMode.online) {
      if (session?.allowOnlineBilling != true) {
        throw Exception(
          'Online billing is not included in your current plan. Upgrade your plan and activate the new key to use Online Mode.',
        );
      }
      await validateLicense();
      await ensureOnlineReady();
    }
    await billingModes.save(mode);
    billingMode = mode;
    if (mode == BillingMode.offline) {
      gmailStatus = null;
    } else {
      unawaited(syncGmailInBackground(force: true));
    }
    dataRevision++;
    notifyListeners();
    unawaited(checkLowStock());
  }

  Future<List<Product>> products({String query = ''}) => isOnline
      ? onlineBilling.products(session!.token, query: query)
      : database.products(query: query);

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
    if (id == null && session?.maxProducts != null) {
      final limit = session!.maxProducts!;
      final count = isOnline
          ? (await onlineBilling.products(session!.token)).length
          : await database.activeProductCount();
      if (count >= limit) {
        throw Exception(
          'Free Starter plan allows up to $limit products. Upgrade to a paid plan to add more products.',
        );
      }
    }
    if (isOnline) {
      await onlineBilling.saveProduct(
        session!.token,
        id: id,
        name: name,
        sku: sku,
        barcode: barcode,
        unit: unit,
        price: price,
        taxRate: taxRate,
        discountPercent: discountPercent,
        stock: stock,
      );
    } else {
      await database.saveProduct(
        id: id,
        name: name,
        sku: sku,
        barcode: barcode,
        unit: unit,
        price: price,
        taxRate: taxRate,
        discountPercent: discountPercent,
        stock: stock,
      );
    }
  }

  Future<void> setProductActive(String id, bool active) => isOnline
      ? onlineBilling.setProductActive(session!.token, id, active)
      : database.setProductActive(id, active);

  Future<void> deleteProduct(String id) => isOnline
      ? onlineBilling.deleteProduct(session!.token, id)
      : database.deleteProduct(id);

  Future<List<Customer>> customers() =>
      isOnline ? onlineBilling.customers(session!.token) : database.customers();

  Future<void> saveCustomer({
    String? id,
    required String name,
    required String phone,
    required String address,
    required String gstin,
  }) => isOnline
      ? onlineBilling.saveCustomer(
          session!.token,
          id: id,
          name: name,
          phone: phone,
          address: address,
          gstin: gstin,
        )
      : database.saveCustomer(
          id: id,
          name: name,
          phone: phone,
          address: address,
          gstin: gstin,
        );

  Future<void> deleteCustomer(String id) => isOnline
      ? onlineBilling.deleteCustomer(session!.token, id)
      : database.deleteCustomer(id);

  Future<Product?> productByBarcode(String barcode) async {
    final clean = barcode.trim();
    if (isOnline) {
      final list = await products();
      return list
          .where(
            (p) =>
                p.barcode == clean ||
                p.sku.toUpperCase() == clean.toUpperCase(),
          )
          .firstOrNull;
    }
    return database.productByBarcode(clean);
  }

  Future<GmailConnectionStatus?> refreshGmailStatus() async {
    if (!isOnline) return null;
    final current = session;
    if (current == null || !current.isActive) return null;
    final status = await gmailIntegration.status(current.token);
    gmailStatus = status;
    notifyListeners();
    return status;
  }

  Future<GmailOrdersSyncResult> syncGmailOrders() async {
    if (!isOnline) {
      throw Exception(
        'Gmail & Swiggy/Zomato order sync is available only in Online Mode.',
      );
    }
    final current = session;
    if (current == null || !current.isActive) {
      throw Exception('Activate your license before syncing Gmail orders.');
    }
    syncingGmail = true;
    notifyListeners();
    try {
      final result = await gmailIntegration.fetchOrders(current.token);
      if (result.syncedInvoices.isNotEmpty) {
        await database.upsertSyncedDeliveryInvoices(result.syncedInvoices);
      }
      gmailStatus = GmailConnectionStatus(
        configured: true,
        connected: true,
        email: result.email,
        status: 'CONNECTED',
        lastSyncedAt: result.syncedAt ?? DateTime.now(),
        lastError: '',
        connectedBySource: gmailStatus?.connectedBySource ?? 'MOBILE',
      );
      markDataChanged();
      return result;
    } finally {
      syncingGmail = false;
      notifyListeners();
    }
  }

  Future<void> syncGmailInBackground({bool force = false}) async {
    final current = session;
    if (!isOnline || current == null || !current.isActive || syncingGmail) {
      return;
    }
    final now = DateTime.now();
    if (!force &&
        _lastGmailAutoSyncAttempt != null &&
        now.difference(_lastGmailAutoSyncAttempt!) <
            const Duration(minutes: 2)) {
      return;
    }
    _lastGmailAutoSyncAttempt = now;
    try {
      final status = gmailStatus ?? await gmailIntegration.status(current.token);
      gmailStatus = status;
      if (!status.connected) {
        notifyListeners();
        return;
      }
      if (!force &&
          status.lastSyncedAt != null &&
          now.difference(status.lastSyncedAt!) < const Duration(minutes: 2)) {
        notifyListeners();
        return;
      }
      final result = await gmailIntegration.fetchOrders(current.token);
      if (result.syncedInvoices.isNotEmpty) {
        final added = await database.upsertSyncedDeliveryInvoices(
          result.syncedInvoices,
        );
        if (added > 0) {
          markDataChanged();
        }
      }
      gmailStatus = GmailConnectionStatus(
        configured: true,
        connected: true,
        email: result.email,
        status: 'CONNECTED',
        lastSyncedAt: result.syncedAt ?? DateTime.now(),
        lastError: '',
        connectedBySource: status.connectedBySource,
      );
      notifyListeners();
    } catch (_) {
      // Background Gmail sync must never disrupt offline billing or startup.
    }
  }

  Future<DashboardStats> dashboardStats() async {
    if (!isOnline) {
      return database.dashboard();
    }
    try {
      final list = await onlineBilling.invoices(session!.token);
      final prods = await onlineBilling.products(session!.token);
      final threshold = onlineStatus?.lowStockThreshold ?? 5;
      final today = DateTime.now();
      final start = DateTime(today.year, today.month, today.day);
      var todaySales = 0;
      var totalSales = 0;
      var directSales = 0;
      var swiggySales = 0;
      var zomatoSales = 0;
      var directCount = 0;
      var swiggyCount = 0;
      var zomatoCount = 0;
      for (final inv in list) {
        if (inv.status == 'CANCELLED') continue;
        totalSales += inv.totalInPaise;
        if (!inv.issuedAt.toLocal().isBefore(start)) {
          todaySales += inv.totalInPaise;
        }
        if (inv.externalSource == 'SWIGGY') {
          swiggySales += inv.totalInPaise;
          swiggyCount++;
        } else if (inv.externalSource == 'ZOMATO') {
          zomatoSales += inv.totalInPaise;
          zomatoCount++;
        } else {
          directSales += inv.totalInPaise;
          directCount++;
        }
      }
      return DashboardStats(
        todaySales: todaySales,
        totalSales: totalSales,
        invoiceCount: list.length,
        productCount: prods.where((p) => p.active).length,
        lowStockCount:
            prods.where((p) => p.active && p.stockQuantity <= threshold).length,
        directSales: directSales,
        swiggySales: swiggySales,
        zomatoSales: zomatoSales,
        directCount: directCount,
        swiggyCount: swiggyCount,
        zomatoCount: zomatoCount,
      );
    } catch (_) {
      return database.dashboard();
    }
  }

  Future<SalesReport> salesReport(DateTime from, DateTime to) async {
    if (isOnline) {
      try {
        return await onlineBilling.salesReport(session!.token, from, to);
      } catch (_) {
        return database.salesReport(from, to);
      }
    }
    return database.salesReport(from, to);
  }

  Future<List<InvoiceSummary>> invoices() async {
    if (isOnline) {
      try {
        return await onlineBilling.invoices(session!.token);
      } catch (_) {
        return database.invoices();
      }
    }
    return database.invoices();
  }

  Future<InvoiceDetail> invoice(String id) async {
    if (isOnline) {
      try {
        return await onlineBilling.invoice(session!.token, id);
      } catch (_) {
        return database.invoice(id);
      }
    }
    return database.invoice(id);
  }

  Future<String> createInvoice({
    Customer? customer,
    required String walkInName,
    required String walkInPhone,
    bool saveWalkInCustomer = false,
    required List<CartLine> lines,
    required String paymentMethod,
    double overallDiscountPercent = 0,
  }) async {
    if (session == null || !session!.isActive) {
      await _expireLicenseSession(force: true);
      throw Exception(
        'License has expired. Please activate a valid license to continue billing.',
      );
    }
    if (!isOnline) {
      return database.createInvoice(
        customer: customer,
        walkInName: walkInName,
        walkInPhone: walkInPhone,
        saveWalkInCustomer: saveWalkInCustomer,
        lines: lines,
        paymentMethod: paymentMethod,
        overallDiscountPercent: overallDiscountPercent,
      );
    }

    Customer? effectiveCustomer = customer;
    if (effectiveCustomer == null && saveWalkInCustomer) {
      try {
        await saveCustomer(
          name: walkInName.trim(),
          phone: walkInPhone.trim(),
          address: '',
          gstin: '',
        );
        final list = await customers();
        effectiveCustomer = list
            .where(
              (c) => c.name.toLowerCase() == walkInName.trim().toLowerCase(),
            )
            .firstOrNull;
      } catch (_) {
        // Saving optional walk-in customer must not abort checkout
      }
    }

    final sale = await onlineBilling.createPosSale(
      session!.token,
      customerId: effectiveCustomer?.id,
      walkInName: effectiveCustomer?.name ?? walkInName,
      walkInPhone: effectiveCustomer?.phone ?? walkInPhone,
      lines: lines,
      paymentMethod: paymentMethod,
      overallDiscountPercent: overallDiscountPercent,
    );

    try {
      await database.createInvoice(
        customer: effectiveCustomer,
        walkInName: walkInName,
        walkInPhone: walkInPhone,
        saveWalkInCustomer: false,
        lines: lines,
        paymentMethod: paymentMethod,
        overallDiscountPercent: overallDiscountPercent,
        id: sale.invoiceId,
        invoiceNumber: sale.invoiceNumber,
      );
    } catch (_) {
      // Local caching failure should not disrupt online sale
    }

    markDataChanged();
    return sale.invoiceId;
  }

  Future<void> completeGoogleSession(LicenseSession nextSession) async {
    session = nextSession;
    _paidPlanExpired = false;
    billingMode = BillingMode.offline;
    await billingModes.save(billingMode);
    await database.initializeBusinessName(nextSession.customerName);
    _scheduleLicenseExpiry();
    unawaited(
      pushNotifications.initializeAndSync(
        licenseGrantToken: nextSession.token,
        onForegroundAlert: addPushAlert,
      ),
    );
    markDataChanged();
    notifyListeners();
  }

  Future<void> activate(String key) async {
    final nextSession = await licenses.activate(key);
    await completeGoogleSession(nextSession);
  }

  Future<void> validateLicense() async {
    final current = session;
    if (current == null) throw Exception('No activation is stored.');
    try {
      final updated = await licenses.validate(current);
      if (!updated.isActive) {
        await _expireLicenseSession(force: true);
        throw const LicenseRevokedException(
          'License has expired. Please renew or activate a new license key.',
        );
      }
      session = updated;
      _scheduleLicenseExpiry();
      unawaited(
        pushNotifications.initializeAndSync(
          licenseGrantToken: updated.token,
          onForegroundAlert: addPushAlert,
        ),
      );
      if (billingMode == BillingMode.online &&
          session?.allowOnlineBilling != true) {
        billingMode = BillingMode.offline;
        onlineStatus = null;
        await billingModes.save(BillingMode.offline);
      }
      notifyListeners();
    } catch (error) {
      if (_isLicenseInvalidationError(error)) {
        await _expireLicenseSession(force: true);
      }
      rethrow;
    }
  }

  bool _isLicenseInvalidationError(Object error) {
    if (error is LicenseRevokedException) return true;
    final message = error.toString().toLowerCase();
    return message.contains('device validation failed') ||
        message.contains('no longer active') ||
        message.contains('activation details are invalid') ||
        message.contains('license validation failed') ||
        message.contains('license grant has expired') ||
        message.contains('expired');
  }

  Future<void> changeActivationKey() async {
    final previousToken = session?.token;
    _licenseExpiryTimer?.cancel();
    unawaited(pushNotifications.clearDeviceToken(previousToken));
    await licenses.clearSession();
    await billingModes.save(BillingMode.offline);
    session = null;
    _paidPlanExpired = false;
    billingMode = BillingMode.offline;
    onlineStatus = null;
    locked = false;
    notifyListeners();
  }

  Future<bool> unlockWithPin(String pin) async {
    if (!await security.verifyPin(pin)) return false;
    locked = false;
    notifyListeners();
    return true;
  }

  Future<bool> unlockWithBiometric() async {
    if (!await security.authenticateBiometric()) return false;
    locked = false;
    notifyListeners();
    return true;
  }

  Future<void> lockIfEnabled() async {
    if (session?.isActive == true && await security.enabled && !locked) {
      locked = true;
      notifyListeners();
    }
  }

  void lockNow() {
    locked = true;
    notifyListeners();
  }

  @override
  void dispose() {
    _licenseExpiryTimer?.cancel();
    pushNotifications.dispose();
    super.dispose();
  }
}

class AvSmartbillingApp extends StatefulWidget {
  const AvSmartbillingApp({super.key, required this.controller});
  final AppController controller;

  @override
  State<AvSmartbillingApp> createState() => _AvSmartbillingAppState();
}

class _AvSmartbillingAppState extends State<AvSmartbillingApp>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      widget.controller.lockIfEnabled();
    } else if (state == AppLifecycleState.resumed) {
      widget.controller.checkLicenseExpiry();
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.controller,
      builder: (context, _) => MaterialApp(
        title: 'AV Smartbilling',
        debugShowCheckedModeBanner: false,
        theme: buildAppTheme(),
        home: (widget.controller.session?.isActive == true ||
                widget.controller.paidPlanExpired)
            ? (widget.controller.locked && !widget.controller.paidPlanExpired)
                  ? AppLockScreen(controller: widget.controller)
                  : HomeShell(controller: widget.controller)
            : ActivationScreen(controller: widget.controller),
      ),
    );
  }
}
