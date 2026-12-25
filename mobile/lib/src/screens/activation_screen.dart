import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../license_service.dart';
import '../ui_helpers.dart';

class ActivationScreen extends StatefulWidget {
  const ActivationScreen({super.key, required this.controller});
  final AppController controller;

  @override
  State<ActivationScreen> createState() => _ActivationScreenState();
}

class _ActivationScreenState extends State<ActivationScreen>
    with WidgetsBindingObserver {
  final keyController = TextEditingController();
  bool googleBusy = false;
  bool waitingForBrowser = false;
  bool showLicenseKeyForm = false;
  bool keyBusy = false;
  String? error;
  String? _pendingSessionId;
  Timer? _pollTimer;
  bool _checkingSession = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    keyController.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _pendingSessionId != null) {
      unawaited(_checkPendingGoogleSession());
    }
  }

  Future<void> _showNoInternetDialog() async {
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (context) => AppDialog(
        icon: Icons.wifi_off_rounded,
        title: const Text('Internet required for sign-in'),
        content: const Text(
          'Internet is required for sign-in. Please turn on Wi-Fi or mobile data and try again.',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  Future<void> _continueWithGoogle() async {
    if (googleBusy) return;
    setState(() {
      googleBusy = true;
      error = null;
    });
    _pollTimer?.cancel();

    try {
      final started = await widget.controller.licenses.startGoogleLoginSession();
      if (!mounted) return;
      _pendingSessionId = started.sessionId;
      setState(() => waitingForBrowser = true);

      final launched = await launchUrl(
        Uri.parse(started.connectUrl),
        mode: LaunchMode.externalApplication,
      );
      if (!launched) {
        _pendingSessionId = null;
        setState(() {
          waitingForBrowser = false;
          error = 'Could not open browser for Google sign-in.';
        });
        return;
      }

      _pollTimer = Timer.periodic(
        const Duration(seconds: 2),
        (_) => unawaited(_checkPendingGoogleSession()),
      );
    } on InternetRequiredException {
      await _showNoInternetDialog();
    } catch (e) {
      if (mounted) {
        setState(() => error = errorMessage(e));
      }
    } finally {
      if (mounted) setState(() => googleBusy = false);
    }
  }

  Future<void> _checkPendingGoogleSession() async {
    final sessionId = _pendingSessionId;
    if (sessionId == null || _checkingSession) return;
    _checkingSession = true;
    try {
      final result =
          await widget.controller.licenses.pollGoogleLoginSession(sessionId);
      if (!mounted) return;

      if (result.status == 'COMPLETED' && result.session != null) {
        _pollTimer?.cancel();
        _pendingSessionId = null;
        setState(() => waitingForBrowser = false);
        await widget.controller.completeGoogleSession(result.session!);
        return;
      }

      if (result.status == 'FAILED' ||
          result.status == 'EXPIRED' ||
          result.status == 'NOT_FOUND') {
        _pollTimer?.cancel();
        _pendingSessionId = null;
        setState(() {
          waitingForBrowser = false;
          error = result.errorMessage ?? 'Google sign-in was not completed.';
        });
      }
    } on InternetRequiredException {
      // Temporary background poll hiccup while switching apps; stay quiet unless tapped manually.
    } catch (_) {
      // Keep polling until session resolves or user cancels.
    } finally {
      _checkingSession = false;
    }
  }

  void _cancelBrowserWait() {
    _pollTimer?.cancel();
    setState(() {
      _pendingSessionId = null;
      waitingForBrowser = false;
    });
  }

  Future<void> _submitKey() async {
    final clean = keyController.text
        .replaceAll(RegExp(r'[^A-Za-z0-9]'), '')
        .toUpperCase();
    if (clean.length != 16) {
      setState(
        () => error =
            'Enter the complete 16-character license key (XXXX-XXXX-XXXX-XXXX).',
      );
      return;
    }
    setState(() {
      keyBusy = true;
      error = null;
    });
    try {
      await widget.controller.activate(keyController.text);
    } on InternetRequiredException {
      await _showNoInternetDialog();
    } catch (e) {
      if (mounted) setState(() => error = errorMessage(e));
    } finally {
      if (mounted) setState(() => keyBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xfff1f5f9),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Card(
                elevation: 2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(20),
                  side: const BorderSide(color: Color(0xffe2e8f0)),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Center(
                        child: Container(
                          width: 60,
                          height: 60,
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.06),
                                blurRadius: 10,
                              ),
                            ],
                          ),
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(14),
                            child: Image.asset(
                              'assets/branding/app-logo.png',
                              fit: BoxFit.cover,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      const Text(
                        'AV Smartbilling',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w800,
                          color: Color(0xff004d40),
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Sign in with Google to start on Free Starter or sync your active Paid Plan.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 13,
                          height: 1.4,
                          color: Color(0xff64748b),
                        ),
                      ),
                      const SizedBox(height: 16),
                      if (error != null) ...[
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xfffef2f2),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xfffecaca)),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.error_outline,
                                color: Color(0xffb91c1c),
                                size: 18,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  error!,
                                  style: const TextStyle(
                                    color: Color(0xffb91c1c),
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 14),
                      ],
                      if (waitingForBrowser) ...[
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: const Color(0xffe6f4f2),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: const Color(0xff99f6e4)),
                          ),
                          child: Column(
                            children: [
                              const SizedBox(
                                width: 22,
                                height: 22,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2.5,
                                  color: Color(0xff004d40),
                                ),
                              ),
                              const SizedBox(height: 10),
                              const Text(
                                'Waiting for Google sign-in in browser…',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: Color(0xff004d40),
                                  fontSize: 13.5,
                                ),
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                'Complete sign-in or one-time store setup in Chrome, then return to AV Smartbilling.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 12,
                                  color: Color(0xff475569),
                                ),
                              ),
                              const SizedBox(height: 10),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  TextButton(
                                    onPressed: _cancelBrowserWait,
                                    child: const Text('Cancel'),
                                  ),
                                  const SizedBox(width: 8),
                                  FilledButton(
                                    onPressed: () =>
                                        unawaited(_checkPendingGoogleSession()),
                                    style: FilledButton.styleFrom(
                                      backgroundColor: const Color(0xff004d40),
                                    ),
                                    child: const Text('Check Now'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ] else ...[
                        FilledButton.icon(
                          onPressed: googleBusy ? null : _continueWithGoogle,
                          icon: googleBusy
                              ? const SizedBox.square(
                                  dimension: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                )
                              : const Icon(Icons.login_rounded, size: 20),
                          label: Text(
                            googleBusy
                                ? 'Opening Google Sign-In…'
                                : 'Continue with Google',
                          ),
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xff004d40),
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                            textStyle: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xfff8fafc),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xffe2e8f0)),
                          ),
                          child: const Text(
                            'Free Starter includes Offline POS, Local Invoices, Reports & up to 50 products with unlimited validity.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 11.5,
                              color: Color(0xff475569),
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      TextButton.icon(
                        onPressed: () {
                          setState(() {
                            showLicenseKeyForm = !showLicenseKeyForm;
                            error = null;
                          });
                        },
                        icon: Icon(
                          showLicenseKeyForm
                              ? Icons.expand_less_rounded
                              : Icons.vpn_key_outlined,
                          size: 18,
                        ),
                        label: const Text('Sign in with license key instead'),
                      ),
                      if (showLicenseKeyForm) ...[
                        const SizedBox(height: 8),
                        TextField(
                          controller: keyController,
                          textCapitalization: TextCapitalization.characters,
                          autocorrect: false,
                          enableSuggestions: false,
                          inputFormatters: [_LicenseKeyFormatter()],
                          decoration: const InputDecoration(
                            labelText: '16-Character License Key',
                            hintText: 'XXXX-XXXX-XXXX-XXXX',
                          ),
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton(
                          onPressed: keyBusy ? null : _submitKey,
                          style: OutlinedButton.styleFrom(
                            foregroundColor: const Color(0xff004d40),
                            side: const BorderSide(color: Color(0xff004d40)),
                            padding: const EdgeInsets.symmetric(vertical: 13),
                          ),
                          child: Text(
                            keyBusy ? 'Activating…' : 'Activate License Key',
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _LicenseKeyFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final clean = newValue.text
        .replaceAll(RegExp(r'[^A-Za-z0-9]'), '')
        .toUpperCase();
    final clipped = clean.length > 16 ? clean.substring(0, 16) : clean;
    final buffer = StringBuffer();
    for (var i = 0; i < clipped.length; i++) {
      if (i > 0 && i % 4 == 0) buffer.write('-');
      buffer.write(clipped[i]);
    }
    final formatted = buffer.toString();
    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: formatted.length),
    );
  }
}
