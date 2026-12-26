import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../app_update_service.dart';
import '../billing_mode_service.dart';
import '../models.dart';
import '../online_billing_service.dart';
import '../ui_helpers.dart';
import 'about_screen.dart';
import 'cloud_backup_screen.dart';
import 'customers_screen.dart';
import 'dashboard_screen.dart';
import 'gst_calculator_screen.dart';
import 'invoices_screen.dart';
import 'pos_screen.dart';
import 'products_screen.dart';
import 'reports_screen.dart';
import 'security_screen.dart';
import 'settings_screen.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.controller});
  final AppController controller;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  final _sellKey = GlobalKey<PosScreenState>();
  final _scaffoldKey = GlobalKey<ScaffoldState>();
  int index = 0;
  bool switchingMode = false;
  bool _showingPaidExpiredDialog = false;
  AppVersionInfo? _versionInfo;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onControllerChanged);
    unawaited(_loadVersionInfo());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (widget.controller.paidPlanExpired) {
        unawaited(_showPaidPlanExpiredModal());
        return;
      }
      if (widget.controller.isOnline) {
        _checkOnlineMode();
      }
      _checkAutoUpdate();
    });
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onControllerChanged);
    super.dispose();
  }

  void _onControllerChanged() {
    if (widget.controller.paidPlanExpired && !_showingPaidExpiredDialog && mounted) {
      unawaited(_showPaidPlanExpiredModal());
    }
  }

  Future<void> _showPaidPlanExpiredModal() async {
    if (_showingPaidExpiredDialog || !mounted) return;
    final currentSession = widget.controller.session;
    if (currentSession == null || currentSession.isFreePlan) return;
    _showingPaidExpiredDialog = true;

    final expiryStr = currentSession.expiresAt.toLocal().toString().substring(0, 10);
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => PopScope(
        canPop: false,
        child: AppDialog(
          icon: Icons.warning_amber_rounded,
          title: const Text('Paid Plan Expired'),
          content: Text(
            'Your ${currentSession.planName} plan for ${currentSession.customerName} expired on $expiryStr.\n\n'
            'Subscribe to a new plan to keep Online Billing, Cloud Backup, and Swiggy/Zomato Gmail Sync, or sign in again with Google to continue on Free Starter (offline POS, local invoices, reports, up to 50 products).',
          ),
          actions: [
            TextButton(
              onPressed: () async {
                Navigator.of(dialogContext).pop();
                await widget.controller.changeActivationKey();
              },
              child: const Text('Sign Out & Sign In'),
            ),
            FilledButton(
              onPressed: () async {
                Navigator.of(dialogContext).pop();
                await launchUrl(
                  Uri.parse('https://avsmartbilling.in/subscribe'),
                  mode: LaunchMode.externalApplication,
                );
                await widget.controller.changeActivationKey();
              },
              child: const Text('Subscribe / Choose Plan'),
            ),
          ],
        ),
      ),
    );
    _showingPaidExpiredDialog = false;
  }

  Future<void> _loadVersionInfo() async {
    final info = await AppUpdateService().getCurrentVersionInfo();
    if (mounted) {
      setState(() => _versionInfo = info);
    }
  }

  Future<void> _checkAutoUpdate() async {
    try {
      final update = await AppUpdateService().checkForUpdate();
      if (!mounted || update == null || !update.hasUpdate) return;
      await AppUpdateService().showUpdateDialog(context, update);
    } catch (_) {
      // Background check must never disrupt app launch or offline billing
    }
  }

  String _onlineError(Object error) =>
      error is OnlineConnectionException ||
          error is SocketException ||
          error is TimeoutException ||
          error is http.ClientException
      ? 'Online Billing requires internet. Please connect to the internet and try again, or switch to Offline Billing.'
      : errorMessage(error);

  Future<void> _checkOnlineMode() async {
    try {
      await widget.controller.ensureOnlineReady();
    } catch (error) {
      if (!mounted) return;
      final switchOffline = await showDialog<bool>(
        context: context,
        builder: (context) => AppDialog(
          icon: Icons.cloud_off_outlined,
          title: const Text('Online Billing unavailable'),
          content: Text(_onlineError(error)),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Stay in Online Mode'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Switch to Offline Billing'),
            ),
          ],
        ),
      );
      if (switchOffline == true) {
        await widget.controller.switchBillingMode(BillingMode.offline);
      }
    }
  }

  Future<void> _changeMode(BillingMode mode) async {
    if (switchingMode || mode == widget.controller.billingMode) return;
    final goingOnline = mode == BillingMode.online;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AppDialog(
        icon: Icons.swap_horiz_rounded,
        title: Text(
          goingOnline
              ? 'Switch to Online Billing?'
              : 'Switch to Offline Billing?',
        ),
        content: Text(
          goingOnline
              ? 'Online Mode requires internet and uses the cloud Products and Customers. Your existing offline products, customers and invoices will remain safely on this phone.'
              : 'Offline Mode uses only the records stored on this phone. Your online records will remain safely in the cloud.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep current mode'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(goingOnline ? 'Switch Online' : 'Switch Offline'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    Navigator.of(context).pop();
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    setState(() => switchingMode = true);

    BuildContext? progressDialogContext;
    var progressOpen = true;
    unawaited(
      showDialog<void>(
        context: context,
        useRootNavigator: true,
        barrierDismissible: false,
        builder: (dialogContext) {
          progressDialogContext = dialogContext;
          return PopScope(
            canPop: false,
            child: AlertDialog(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(20),
              ),
              contentPadding: const EdgeInsets.fromLTRB(24, 26, 24, 22),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Stack(
                    alignment: Alignment.center,
                    children: [
                      const SizedBox(
                        width: 58,
                        height: 58,
                        child: CircularProgressIndicator(
                          strokeWidth: 3.5,
                          color: Color(0xff004d40),
                        ),
                      ),
                      Container(
                        width: 42,
                        height: 42,
                        decoration: const BoxDecoration(
                          color: Color(0xffe6f4f2),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          goingOnline
                              ? Icons.cloud_sync_rounded
                              : Icons.flash_on_rounded,
                          color: const Color(0xff004d40),
                          size: 22,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Text(
                    goingOnline
                        ? 'Switching to Online Mode…'
                        : 'Switching to Offline Mode…',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                      color: Color(0xff0f172a),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    goingOnline
                        ? 'Verifying license and connecting to your cloud workspace…'
                        : 'Switching to local records stored on this phone…',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 12.5,
                      height: 1.4,
                      color: Color(0xff64748b),
                    ),
                  ),
                  const SizedBox(height: 16),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(6),
                    child: const LinearProgressIndicator(
                      minHeight: 5,
                      color: Color(0xff004d40),
                      backgroundColor: Color(0xffe6f4f2),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ).whenComplete(() => progressOpen = false),
    );

    void closeProgressDialog() {
      if (!progressOpen) return;
      final dCtx = progressDialogContext;
      if (dCtx != null && dCtx.mounted) {
        Navigator.of(dCtx).pop();
      } else if (mounted) {
        Navigator.of(context, rootNavigator: true).maybePop();
      }
      progressOpen = false;
    }

    try {
      await widget.controller.switchBillingMode(mode);
      closeProgressDialog();
      if (mounted) {
        Navigator.of(context).popUntil((route) => route.isFirst);
        setState(() => index = 0);
        showMessage(
          context,
          goingOnline
              ? 'Online Mode enabled. Products and Customers now use cloud data.'
              : 'Offline Mode enabled. Using records stored on this phone.',
        );
      }
    } catch (error) {
      closeProgressDialog();
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (context) => AppDialog(
          icon: Icons.cloud_off_outlined,
          title: const Text('Could not enable Online Billing'),
          content: Text(_onlineError(error)),
          actions: [
            FilledButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('OK'),
            ),
          ],
        ),
      );
    } finally {
      closeProgressDialog();
      if (mounted) setState(() => switchingMode = false);
    }
  }

  void _selectPage(int value) => setState(() => index = value);

  Future<void> _openPage(Widget page) =>
      Navigator.push(context, MaterialPageRoute<void>(builder: (_) => page));

  void _scan() {
    setState(() => index = 1);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _sellKey.currentState?.startBarcodeScan();
    });
  }

  Widget _drawer(int selectedIndex) => _AppDrawer(
    controller: widget.controller,
    selectedIndex: selectedIndex,
    onSelect: (value) {
      Navigator.pop(context);
      if (selectedIndex != value) {
        Navigator.of(context).popUntil((route) => route.isFirst);
        _selectPage(value);
      }
    },
    onCustomers: () {
      Navigator.pop(context);
      if (selectedIndex == 4) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      _openPage(CustomersScreen(
        controller: widget.controller,
        drawer: _drawer(4),
      ));
    },
    onSettings: () {
      Navigator.pop(context);
      if (selectedIndex == 7) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      _openPage(
        SettingsScreen(
          controller: widget.controller,
          drawer: _drawer(7),
        ),
      );
    },
    onReports: () {
      Navigator.pop(context);
      if (selectedIndex == 5) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      if (widget.controller.session?.allowReportsExports != true) {
        showDialog<void>(
          context: context,
          builder: (context) => AppDialog(
            icon: Icons.lock_outline_rounded,
            title: const Text('Reports & Exports are not included'),
            content: const Text(
              'Your current plan does not include reports or CSV, Excel, and PDF exports. Upgrade your plan and activate the new key to use this feature.',
            ),
            actions: [
              FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('OK'),
              ),
            ],
          ),
        );
        return;
      }
      _openPage(
        ReportsScreen(
          controller: widget.controller,
          drawer: _drawer(5),
        ),
      );
    },
    onCloudBackup: () {
      Navigator.pop(context);
      if (selectedIndex == 6) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      if (widget.controller.session?.allowCloudBackup != true) {
        showDialog<void>(
          context: context,
          builder: (context) => AppDialog(
            icon: Icons.cloud_off_outlined,
            title: const Text('Cloud Backup is not included'),
            content: const Text(
              'Your current plan supports offline billing only. Upgrade your plan and activate the new key to use Cloud Backup.',
            ),
            actions: [
              FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('OK'),
              ),
            ],
          ),
        );
        return;
      }
      _openPage(CloudBackupScreen(
        controller: widget.controller,
        drawer: _drawer(6),
      ));
    },
    onSecurity: () {
      Navigator.pop(context);
      if (selectedIndex == 8) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      _openPage(SecurityScreen(
        controller: widget.controller,
        drawer: _drawer(8),
      ));
    },
    onCalculator: () {
      Navigator.pop(context);
      if (selectedIndex == 10) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      _openPage(GstCalculatorScreen(drawer: _drawer(10)));
    },
    onAbout: () {
      Navigator.pop(context);
      if (selectedIndex == 9) return;
      Navigator.of(context).popUntil((route) => route.isFirst);
      _openPage(AboutScreen(drawer: _drawer(9)));
    },
    onModeChanged: _changeMode,
    switchingMode: switchingMode,
    versionLabel: _versionInfo != null
        ? 'Version ${_versionInfo!.versionName} (${_versionInfo!.buildNumber})'
        : 'Version 1.0.0',
  );

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.controller,
      builder: (context, _) {
        final pages = [
          DashboardScreen(
            controller: widget.controller,
            revision: widget.controller.dataRevision,
            onSell: () => _selectPage(1),
            onInvoices: () => _selectPage(3),
          ),
          PosScreen(
            key: _sellKey,
            controller: widget.controller,
          ),
          ProductsScreen(controller: widget.controller),
          InvoicesScreen(
            controller: widget.controller,
            revision: widget.controller.dataRevision,
          ),
        ];
        return Scaffold(
          key: _scaffoldKey,
          drawer: _drawer(index),
          body: Column(
            children: [
              _buildExpiryNoticeBanner(widget.controller.session),
              Expanded(
                child: IndexedStack(index: index, children: pages),
              ),
            ],
          ),
          floatingActionButton: FloatingActionButton(
            heroTag: null,
            backgroundColor: const Color(0xff057c73),
            foregroundColor: Colors.white,
            elevation: 4,
            highlightElevation: 8,
            shape: const CircleBorder(),
            onPressed: _scan,
            tooltip: 'Scan product barcode',
            child: Container(
              width: 56,
              height: 56,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [Color(0xff069186), Color(0xff04625b)],
                ),
              ),
              child: const Icon(
                Icons.qr_code_scanner_rounded,
                size: 28,
                color: Colors.white,
              ),
            ),
          ),
          floatingActionButtonLocation:
              const FixedCenterDockedFloatingActionButtonLocation(),
          bottomNavigationBar: _BottomNavigation(
            selectedIndex: index,
            onSelect: _selectPage,
          ),
        );
      },
    );
  }

  Widget _buildExpiryNoticeBanner(LicenseSession? session) {
    if (session == null) return const SizedBox.shrink();
    final now = DateTime.now();
    final diff = session.expiresAt.difference(now);
    final daysRemaining = diff.inDays;

    final isExpired = diff.isNegative;
    final isExpiringSoon = !isExpired && daysRemaining <= 3;

    if (!isExpired && !isExpiringSoon) return const SizedBox.shrink();

    final Color bgColor = isExpired ? const Color(0xfffef2f2) : const Color(0xfffffbeb);
    final Color borderColor = isExpired ? const Color(0xfffecaca) : const Color(0xfffef3c7);
    final Color textColor = isExpired ? const Color(0xff991b1b) : const Color(0xff92400e);
    final Color btnBgColor = isExpired ? const Color(0xffdc2626) : const Color(0xffd97706);

    final String message = isExpired
        ? 'License expired. Renew your license to prevent billing interruption.'
        : daysRemaining == 0
            ? 'License expires today! Tap to renew now.'
            : 'License expires in $daysRemaining ${daysRemaining == 1 ? 'day' : 'days'}. Tap to renew.';

    return Material(
      color: bgColor,
      child: Container(
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: borderColor)),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
        child: Row(
          children: [
            Icon(
              isExpired ? Icons.warning_amber_rounded : Icons.access_time_filled_rounded,
              size: 17,
              color: textColor,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                message,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: textColor,
                ),
              ),
            ),
            const SizedBox(width: 8),
            ElevatedButton(
              onPressed: () => _openRenewalOptions(session),
              style: ElevatedButton.styleFrom(
                backgroundColor: btnBgColor,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
                minimumSize: const Size(0, 28),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(6),
                ),
              ),
              child: const Text('Renew', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _openRenewalOptions(LicenseSession session) async {
    await showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: const Color(0xfffef3c7),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(Icons.autorenew_rounded, color: Color(0xffb45309), size: 22),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Renew License Key',
                        style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold, color: Color(0xff004d40)),
                      ),
                      Text(
                        'Licensed to ${session.customerName} (${session.planName})',
                        style: const TextStyle(fontSize: 12, color: Color(0xff64748b)),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.pop(sheetContext),
                ),
              ],
            ),
            const SizedBox(height: 14),
            const Text(
              'Renewing your license extends your existing key without re-entering business details or losing data.',
              style: TextStyle(fontSize: 13, color: Color(0xff334155), height: 1.4),
            ),
            const SizedBox(height: 18),
            FilledButton.icon(
              icon: const Icon(Icons.open_in_browser_rounded, size: 18),
              label: const Text('Renew Online via Website'),
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xff004d40),
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onPressed: () async {
                Navigator.pop(sheetContext);
                try {
                  final url = await widget.controller.licenses.getRenewalUrl(session);
                  final uri = Uri.parse(url);
                  final launched = await launchUrl(
                    uri,
                    mode: LaunchMode.externalApplication,
                  );
                  if (!launched && mounted) {
                    showMessage(context, 'Could not open browser. Please visit: $url', error: true);
                  }
                } catch (e) {
                  if (mounted) {
                    showMessage(context, errorMessage(e), error: true);
                  }
                }
              },
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              icon: const Icon(Icons.sync_rounded, size: 18),
              label: const Text('Already Renewed? Refresh License'),
              style: OutlinedButton.styleFrom(
                foregroundColor: const Color(0xff004d40),
                side: const BorderSide(color: Color(0xff004d40)),
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onPressed: () async {
                final messenger = ScaffoldMessenger.maybeOf(context);
                Navigator.pop(sheetContext);
                try {
                  await widget.controller.validateLicense();
                  if (messenger != null) {
                    showMessengerMessage(
                      messenger,
                      'License synchronized successfully!',
                    );
                  }
                } catch (e) {
                  if (messenger != null) {
                    showMessengerMessage(messenger, errorMessage(e), error: true);
                  }
                }
              },
            ),
          ],
        ),
      ),
    );
  }
}

class FixedCenterDockedFloatingActionButtonLocation
    extends FloatingActionButtonLocation {
  const FixedCenterDockedFloatingActionButtonLocation();

  @override
  Offset getOffset(ScaffoldPrelayoutGeometry scaffoldGeometry) {
    final double fabX = (scaffoldGeometry.scaffoldSize.width -
            scaffoldGeometry.floatingActionButtonSize.width) /
        2.0;
    final double contentBottom = scaffoldGeometry.contentBottom;
    final double fabHeight = scaffoldGeometry.floatingActionButtonSize.height;
    return Offset(fabX, contentBottom - fabHeight / 2.0);
  }
}

class _BottomNavigation extends StatelessWidget {
  const _BottomNavigation({
    required this.selectedIndex,
    required this.onSelect,
  });

  final int selectedIndex;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) => BottomAppBar(
    color: Colors.white,
    elevation: 12,
    padding: EdgeInsets.zero,
    height: 76,
    notchMargin: 8,
    shape: const CircularNotchedRectangle(),
    child: Row(
      children: [
        Expanded(
          child: _NavItem(
            icon: Icons.home_outlined,
            selectedIcon: Icons.home,
            label: 'Home',
            selected: selectedIndex == 0,
            onTap: () => onSelect(0),
          ),
        ),
        Expanded(
          child: _NavItem(
            icon: Icons.point_of_sale_outlined,
            selectedIcon: Icons.point_of_sale,
            label: 'Sell',
            selected: selectedIndex == 1,
            onTap: () => onSelect(1),
          ),
        ),
        const SizedBox(width: 64),
        Expanded(
          child: _NavItem(
            icon: Icons.inventory_2_outlined,
            selectedIcon: Icons.inventory_2,
            label: 'Products',
            selected: selectedIndex == 2,
            onTap: () => onSelect(2),
          ),
        ),
        Expanded(
          child: _NavItem(
            icon: Icons.receipt_long_outlined,
            selectedIcon: Icons.receipt_long,
            label: 'Invoices',
            selected: selectedIndex == 3,
            onTap: () => onSelect(3),
          ),
        ),
      ],
    ),
  );
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.icon,
    required this.selectedIcon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final IconData selectedIcon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected
        ? Theme.of(context).colorScheme.primary
        : Colors.grey.shade600;
    return InkResponse(
      onTap: onTap,
      radius: 34,
      child: Semantics(
        selected: selected,
        button: true,
        label: label,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(selected ? selectedIcon : icon, color: color, size: 24),
            const SizedBox(height: 3),
            Text(
              label,
              maxLines: 1,
              style: TextStyle(
                color: color,
                fontSize: 11,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AppDrawer extends StatelessWidget {
  const _AppDrawer({
    required this.controller,
    required this.selectedIndex,
    required this.onSelect,
    required this.onCustomers,
    required this.onSettings,
    required this.onReports,
    required this.onCloudBackup,
    required this.onSecurity,
    required this.onCalculator,
    required this.onAbout,
    required this.onModeChanged,
    required this.switchingMode,
    required this.versionLabel,
  });

  final AppController controller;
  final int selectedIndex;
  final ValueChanged<int> onSelect;
  final VoidCallback onCustomers;
  final VoidCallback onSettings;
  final VoidCallback onReports;
  final VoidCallback onCloudBackup;
  final VoidCallback onSecurity;
  final VoidCallback onCalculator;
  final VoidCallback onAbout;
  final ValueChanged<BillingMode> onModeChanged;
  final bool switchingMode;
  final String versionLabel;

  @override
  Widget build(BuildContext context) {
    final drawerWidth = (MediaQuery.sizeOf(context).width * 0.86)
        .clamp(304.0, 380.0)
        .toDouble();
    final safePadding = MediaQuery.paddingOf(context);

    return Drawer(
      width: drawerWidth,
      backgroundColor: const Color(0xfffffdf9),
      shape: const RoundedRectangleBorder(),
      child: Column(
        children: [
          Container(
            height: 150 + safePadding.top,
            width: double.infinity,
            padding: EdgeInsets.fromLTRB(20, 16 + safePadding.top, 20, 12),
            decoration: const BoxDecoration(
              image: DecorationImage(
                image: AssetImage('assets/branding/drawer-header-pattern.png'),
                fit: BoxFit.cover,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 56,
                      height: 56,
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: Image.asset(
                          'assets/branding/app-logo.png',
                          fit: BoxFit.cover,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'AV Smartbilling',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 22,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -0.4,
                            ),
                          ),
                          const SizedBox(height: 5),
                          if (controller.session?.allowOnlineBilling == true)
                            Container(
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: 0.22),
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  width: 0.8,
                                ),
                              ),
                              padding: const EdgeInsets.all(2),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  _ModeSegment(
                                    label: 'Online',
                                    icon: Icons.cloud_outlined,
                                    activeIcon: Icons.cloud_rounded,
                                    isSelected: controller.isOnline,
                                    isLoading:
                                        switchingMode && !controller.isOnline,
                                    onTap:
                                        switchingMode || controller.isOnline
                                            ? null
                                            : () => onModeChanged(
                                                BillingMode.online,
                                              ),
                                  ),
                                  _ModeSegment(
                                    label: 'Offline',
                                    icon: Icons.flash_on_outlined,
                                    activeIcon: Icons.flash_on_rounded,
                                    isSelected: !controller.isOnline,
                                    isLoading:
                                        switchingMode && controller.isOnline,
                                    onTap:
                                        switchingMode || !controller.isOnline
                                            ? null
                                            : () => onModeChanged(
                                                BillingMode.offline,
                                              ),
                                  ),
                                ],
                              ),
                            )
                          else
                            Tooltip(
                              message:
                                  'Online billing is not included in current plan',
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.17),
                                  borderRadius: BorderRadius.circular(20),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Container(
                                      width: 7,
                                      height: 7,
                                      decoration: const BoxDecoration(
                                        color: Color(0xff20e369),
                                        shape: BoxShape.circle,
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    const Text(
                                      'Offline Mode',
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                const Spacer(),
                FutureBuilder<Map<String, Object?>>(
                  future: controller.database.getBusiness(),
                  builder: (context, snapshot) {
                    final business = snapshot.data;
                    final savedName =
                        (business?['company_name'] as String?)?.trim() ?? '';
                    final fallbackName =
                        controller.session?.customerName.trim() ?? '';
                    final name = savedName.isNotEmpty
                        ? savedName
                        : fallbackName.isNotEmpty
                        ? fallbackName
                        : 'My Business';
                    final gstin = (business?['gstin'] as String?)?.trim() ?? '';
                    return Material(
                      color: Colors.transparent,
                      child: InkWell(
                        onTap: onSettings,
                        borderRadius: BorderRadius.circular(14),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: Row(
                            children: [
                              Container(
                                width: 42,
                                height: 42,
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.storefront_outlined,
                                  color: Colors.white,
                                  size: 24,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      name,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 15,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    if (gstin.isNotEmpty)
                                      Text(
                                        'GSTIN: $gstin',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 11,
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              const Icon(
                                Icons.keyboard_arrow_down_rounded,
                                color: Colors.white,
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(0, 8, 0, 6),
              children: [
                // Padding(
                //   padding: const EdgeInsets.symmetric(horizontal: 16),
                //   child: FilledButton.icon(
                //     onPressed: () => onSelect(1),
                //     icon: const Icon(Icons.add_circle, size: 26),
                //     label: const Text('New Sale'),
                //     style: FilledButton.styleFrom(
                //       backgroundColor: const Color(0xff07877e),
                //       foregroundColor: Colors.white,
                //       minimumSize: const Size.fromHeight(54),
                //       textStyle: const TextStyle(
                //         fontSize: 18,
                //         fontWeight: FontWeight.w700,
                //       ),
                //       shape: RoundedRectangleBorder(
                //         borderRadius: BorderRadius.circular(7),
                //       ),
                //     ),
                //   ),
                // ),
                const _DrawerSectionLabel('OVERVIEW'),
                _DrawerItem(
                  icon: Icons.home_outlined,
                  label: 'Home',
                  selected: selectedIndex == 0,
                  onTap: () => onSelect(0),
                ),
                _DrawerItem(
                  icon: Icons.inventory_2_outlined,
                  label: 'Products',
                  selected: selectedIndex == 2,
                  onTap: () => onSelect(2),
                ),
                _DrawerItem(
                  icon: Icons.receipt_long_outlined,
                  label: 'Invoices',
                  selected: selectedIndex == 3,
                  onTap: () => onSelect(3),
                ),
                _DrawerItem(
                  icon: Icons.people_outline,
                  label: 'Customers',
                  selected: selectedIndex == 4,
                  onTap: onCustomers,
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 16),
                  child: Divider(color: Color(0xffd9dddb)),
                ),
                const _DrawerSectionLabel('TOOLS'),
                if (controller.session?.allowReportsExports == true)
                  _DrawerItem(
                    icon: Icons.analytics_outlined,
                    label: 'Reports & Exports',
                    selected: selectedIndex == 5,
                    onTap: onReports,
                  ),
                _DrawerItem(
                  icon: Icons.cloud_upload_outlined,
                  label: 'Cloud Backup',
                  selected: selectedIndex == 6,
                  onTap: onCloudBackup,
                ),
                _DrawerItem(
                  icon: Icons.calculate_outlined,
                  label: 'GST Calculator',
                  selected: selectedIndex == 10,
                  onTap: onCalculator,
                ),
                _DrawerItem(
                  icon: Icons.settings_outlined,
                  label: 'Business Settings',
                  selected: selectedIndex == 7,
                  onTap: onSettings,
                ),
                _DrawerItem(
                  icon: Icons.lock_outline,
                  label: 'App Lock & Security',
                  selected: selectedIndex == 8,
                  onTap: onSecurity,
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 16),
                  child: Divider(color: Color(0xffd9dddb)),
                ),
                _DrawerItem(
                  icon: Icons.info_outline,
                  label: 'About App',
                  selected: selectedIndex == 9,
                  onTap: onAbout,
                ),
              ],
            ),
          ),
          InkWell(
            onTap: onAbout,
            child: Container(
              padding: EdgeInsets.fromLTRB(20, 9, 20, 10 + safePadding.bottom),
              decoration: const BoxDecoration(
                color: Color(0xfff0faf7),
                border: Border(top: BorderSide(color: Color(0xffd8ebe7))),
              ),
              child: Row(
                children: [
                  const CircleAvatar(
                    radius: 18,
                    backgroundColor: Color(0xffdcefeb),
                    foregroundColor: Color(0xff057c73),
                    child: Icon(Icons.person_outline),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      versionLabel,
                      style: const TextStyle(
                        color: Color(0xff34413e),
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  const Icon(Icons.chevron_right_rounded),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _DrawerSectionLabel extends StatelessWidget {
  const _DrawerSectionLabel(this.label);

  final String label;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(24, 12, 24, 5),
    child: Text(
      label,
      style: const TextStyle(
        color: Color(0xff4b504f),
        fontSize: 11,
        fontWeight: FontWeight.w800,
        letterSpacing: 0.4,
      ),
    ),
  );
}

class _DrawerItem extends StatelessWidget {
  const _DrawerItem({
    required this.icon,
    required this.label,
    required this.onTap,
    this.selected = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool selected;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 10,vertical: 3),
    child: Stack(
      children: [
        ListTile(
          dense: true,
          visualDensity: const VisualDensity(vertical: -1),
          selected: selected,
          selectedTileColor: const Color(0xffe6f2f0),
          selectedColor: const Color(0xff057c73),
          contentPadding: const EdgeInsets.fromLTRB(20, 0, 14, 0),
          leading: CircleAvatar(
            radius: 17,
            backgroundColor: const Color(0xffdff1ee),
            foregroundColor: const Color(0xff057c73),
            child: Icon(icon, size: 20),
          ),
          title: Text(
            label,
            style: TextStyle(
              fontSize: 14,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            ),
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          onTap: onTap,
        ),
        if (selected)
          const Positioned(
            left: 0,
            top: 0,
            bottom: 0,
            child: SizedBox(
              width: 5,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: Color(0xff057c73),
                  borderRadius: BorderRadius.horizontal(
                    right: Radius.circular(5),
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}

class _ModeSegment extends StatelessWidget {
  const _ModeSegment({
    required this.label,
    required this.icon,
    required this.activeIcon,
    required this.isSelected,
    required this.isLoading,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final IconData activeIcon;
  final bool isSelected;
  final bool isLoading;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeInOut,
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3.5),
          decoration: BoxDecoration(
            color: isSelected
                ? Colors.white.withValues(alpha: 0.25)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (isLoading)
                const Padding(
                  padding: EdgeInsets.only(right: 5),
                  child: SizedBox.square(
                    dimension: 9,
                    child: CircularProgressIndicator(
                      color: Colors.white,
                      strokeWidth: 1.5,
                    ),
                  ),
                )
              else if (isSelected) ...[
                Container(
                  width: 6,
                  height: 6,
                  decoration: const BoxDecoration(
                    color: Color(0xff20e369),
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 5),
              ] else ...[
                Icon(
                  icon,
                  size: 11,
                  color: Colors.white.withValues(alpha: 0.65),
                ),
                const SizedBox(width: 4),
              ],
              Text(
                label,
                style: TextStyle(
                  color: isSelected
                      ? Colors.white
                      : Colors.white.withValues(alpha: 0.7),
                  fontSize: 11.5,
                  fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

