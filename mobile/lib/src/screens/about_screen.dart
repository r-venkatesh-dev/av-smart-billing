import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_update_service.dart';
import '../ui_helpers.dart';

class AboutScreen extends StatefulWidget {
  const AboutScreen({super.key, this.drawer});

  final Widget? drawer;

  @override
  State<AboutScreen> createState() => _AboutScreenState();
}

class _AboutScreenState extends State<AboutScreen> {
  static const _brandPrimary = Color(0xff057c73);
  static const _brandDark = Color(0xff035f58);
  static const _brandSoft = Color(0xffe6f2f0);

  final _updateService = AppUpdateService();
  AppVersionInfo? _versionInfo;
  bool _checking = false;

  @override
  void initState() {
    super.initState();
    _loadVersion();
  }

  Future<void> _loadVersion() async {
    final info = await _updateService.getCurrentVersionInfo();
    if (mounted) {
      setState(() => _versionInfo = info);
    }
  }

  Future<void> _manualCheckForUpdate() async {
    if (_checking) return;
    setState(() => _checking = true);

    try {
      final result = await _updateService.checkForUpdate(manual: true);
      if (!mounted) return;

      if (result != null && result.hasUpdate) {
        await _updateService.showUpdateDialog(context, result);
      } else {
        final version =
            result?.currentVersion ?? _versionInfo?.versionName ?? '1.0.0';
        showMessage(
          context,
          "You're already using the latest version (v$version).",
        );
      }
    } catch (e) {
      if (mounted) {
        showMessage(context, errorMessage(e), error: true);
      }
    } finally {
      if (mounted) {
        setState(() => _checking = false);
      }
    }
  }

  Future<void> _openUrl(String url) async {
    try {
      final launched = await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      );
      if (!launched && mounted) {
        showMessage(context, 'Could not open $url', error: true);
      }
    } catch (e) {
      if (mounted) {
        showMessage(context, errorMessage(e), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final versionLabel = _versionInfo != null
        ? 'Version ${_versionInfo!.versionName} (Build ${_versionInfo!.buildNumber})'
        : 'Version 1.0.2';

    return Scaffold(
      backgroundColor: const Color(0xfff6f7f6),
      drawer: widget.drawer,
      appBar: AppBar(
        leading: widget.drawer != null
            ? Builder(
                builder: (ctx) => IconButton(
                  icon: const Icon(Icons.menu),
                  tooltip: 'Open menu',
                  onPressed: () => Scaffold.of(ctx).openDrawer(),
                ),
              )
            : null,
        title: const Text('About App'),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(20),
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [_brandDark, _brandPrimary],
              ),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x22035f58),
                  blurRadius: 16,
                  offset: Offset(0, 8),
                ),
              ],
            ),
            child: Column(
              children: [
                Row(
                  children: [
                    Container(
                      width: 68,
                      height: 68,
                      padding: const EdgeInsets.all(5),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: Image.asset(
                          'assets/branding/app-logo.png',
                          fit: BoxFit.cover,
                        ),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'AV Smartbilling',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 21,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -0.3,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            'POS · Invoices · Delivery Sync',
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.85),
                              fontSize: 12.5,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              versionLabel,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: _checking ? null : _manualCheckForUpdate,
                    icon: _checking
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: _brandDark,
                            ),
                          )
                        : const Icon(Icons.system_update_rounded, size: 18),
                    label: Text(
                      _checking ? 'Checking for updates…' : 'Check for Updates',
                    ),
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: _brandDark,
                      disabledBackgroundColor: Colors.white70,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xffe2e8e6)),
            ),
            child: const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Complete billing for modern shops & food outlets',
                  style: TextStyle(
                    fontSize: 15.5,
                    fontWeight: FontWeight.w700,
                    color: Color(0xff1e293b),
                  ),
                ),
                SizedBox(height: 6),
                Text(
                  'Bill walk-in customers offline anytime with Free Starter, or switch to Online Mode on paid plans to unlock live cloud sync, encrypted backups, and automatic Swiggy & Zomato order sync from Gmail.',
                  style: TextStyle(
                    fontSize: 13,
                    height: 1.45,
                    color: Color(0xff475569),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          const Padding(
            padding: EdgeInsets.only(left: 4, bottom: 8),
            child: Text(
              'KEY CAPABILITIES',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.8,
                color: Color(0xff64748b),
              ),
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xffe2e8e6)),
            ),
            child: const Column(
              children: [
                _FeatureTile(
                  icon: Icons.mark_email_read_outlined,
                  title: 'Swiggy & Zomato Gmail Sync',
                  subtitle:
                      'Connect store Gmail once to auto-create delivery invoices and channel reports in Online Mode.',
                ),
                Divider(height: 1, indent: 68),
                _FeatureTile(
                  icon: Icons.qr_code_scanner_rounded,
                  title: 'Fast POS & Barcode Scanning',
                  subtitle:
                      'Continuous or single scan checkout, held bills, custom discounts, and automatic GST calculation.',
                ),
                Divider(height: 1, indent: 68),
                _FeatureTile(
                  icon: Icons.print_outlined,
                  title: 'Thermal, PDF & WhatsApp Bills',
                  subtitle:
                      'Print 58mm & 80mm Bluetooth thermal receipts, export A4 PDFs, or share invoices over WhatsApp.',
                ),
                Divider(height: 1, indent: 68),
                _FeatureTile(
                  icon: Icons.cloud_done_outlined,
                  title: 'Offline-First + Encrypted Cloud Backup',
                  subtitle:
                      'Start free offline forever (up to 50 products), or sync across devices with encrypted R2 backups.',
                ),
                Divider(height: 1, indent: 68),
                _FeatureTile(
                  icon: Icons.verified_user_outlined,
                  title: 'Google Sign-In & App Lock',
                  subtitle:
                      'Automatic plan activation via Google Sign-In, protected by optional 6-digit PIN and biometrics.',
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          const Padding(
            padding: EdgeInsets.only(left: 4, bottom: 8),
            child: Text(
              'WEBSITE, PLANS & LEGAL',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.8,
                color: Color(0xff64748b),
              ),
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xffe2e8e6)),
            ),
            child: Column(
              children: [
                _LinkTile(
                  icon: Icons.language_rounded,
                  title: 'Official Website',
                  subtitle: 'avsmartbilling.in',
                  onTap: () => _openUrl('https://avsmartbilling.in'),
                ),
                const Divider(height: 1, indent: 68),
                _LinkTile(
                  icon: Icons.workspace_premium_outlined,
                  title: 'Plans & Upgrades',
                  subtitle: 'Compare Free Starter and Paid Online plans',
                  onTap: () => _openUrl('https://avsmartbilling.in/plans'),
                ),
                const Divider(height: 1, indent: 68),
                _LinkTile(
                  icon: Icons.privacy_tip_outlined,
                  title: 'Privacy Policy',
                  subtitle: 'avsmartbilling.in/privacy',
                  onTap: () => _openUrl('https://avsmartbilling.in/privacy'),
                ),
                const Divider(height: 1, indent: 68),
                _LinkTile(
                  icon: Icons.support_agent_outlined,
                  title: 'Contact & Support',
                  subtitle: 'avsmartbilling.in/contact',
                  onTap: () => _openUrl('https://avsmartbilling.in/contact'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          const Text(
            '© 2026 AV Smartbilling · Reliable retail & restaurant billing',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 11.5,
              color: Color(0xff64748b),
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }
}

class _FeatureTile extends StatelessWidget {
  const _FeatureTile({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
    leading: Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        color: _AboutScreenState._brandSoft,
        borderRadius: BorderRadius.circular(11),
      ),
      child: Icon(icon, color: _AboutScreenState._brandPrimary, size: 21),
    ),
    title: Text(
      title,
      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
    ),
    subtitle: Padding(
      padding: const EdgeInsets.only(top: 2),
      child: Text(
        subtitle,
        style: const TextStyle(
          fontSize: 12.5,
          height: 1.35,
          color: Color(0xff64748b),
        ),
      ),
    ),
  );
}

class _LinkTile extends StatelessWidget {
  const _LinkTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => ListTile(
    onTap: onTap,
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
    leading: Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        color: _AboutScreenState._brandSoft,
        borderRadius: BorderRadius.circular(11),
      ),
      child: Icon(icon, color: _AboutScreenState._brandPrimary, size: 20),
    ),
    title: Text(
      title,
      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
    ),
    subtitle: Text(
      subtitle,
      style: const TextStyle(fontSize: 12, color: Color(0xff64748b)),
    ),
    trailing: const Icon(
      Icons.open_in_new_rounded,
      size: 17,
      color: Color(0xff94a3b8),
    ),
  );
}
