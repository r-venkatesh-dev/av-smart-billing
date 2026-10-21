import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

final currency = NumberFormat.currency(locale: 'en_IN', symbol: '₹');
String money(int paise) => currency.format(paise / 100);

String formatQuantity(num value) {
  final number = value.toDouble();
  if (number == number.roundToDouble()) return number.toInt().toString();
  final formatted = number.toStringAsFixed(3).replaceFirst(RegExp(r'0+$'), '');
  return formatted.endsWith('.')
      ? formatted.substring(0, formatted.length - 1)
      : formatted;
}

String readableUnit(String value, {num quantity = 2}) {
  var unit = value.trim();
  // Strip leading count/digits like "1pcs", "1 pcs", "1-pcs", "1 piece", "1 unit"
  final leadingCountMatch = RegExp(r'^\d+[\s\-_]*(.*)$').firstMatch(unit);
  final matchedGroup = leadingCountMatch?.group(1);
  if (matchedGroup != null && matchedGroup.trim().isNotEmpty) {
    unit = matchedGroup.trim();
  }

  final lower = unit.toLowerCase();
  if (lower == '1' ||
      lower == 'pc' ||
      lower == 'pcs' ||
      lower == 'piece' ||
      lower == 'pieces') {
    return quantity.toDouble() == 1 ? 'pc' : 'pcs';
  }

  if (unit.isEmpty || double.tryParse(unit) != null || unit.length > 16) {
    return quantity.toDouble() == 1 ? 'item' : 'items';
  }
  return unit;
}

String stockLabel(num quantity, String unit) =>
    'Stock: ${formatQuantity(quantity)} ${readableUnit(unit, quantity: quantity)}';

String formatPercent(num value) => '${formatQuantity(value)}%';

String errorMessage(Object error) {
  final message = error.toString();
  for (final prefix in const [
    'FormatException: ',
    'DatabaseException(',
    'Exception: ',
  ]) {
    if (message.startsWith(prefix)) {
      return message
          .substring(prefix.length)
          .replaceFirst(RegExp(r'\)\s*$'), '');
    }
  }
  return message;
}

void showMessengerMessage(
  ScaffoldMessengerState messenger,
  String message, {
  bool error = false,
}) {
  messenger.hideCurrentSnackBar();
  messenger.showSnackBar(
    SnackBar(
      content: Row(
        children: [
          Icon(
            error ? Icons.error_outline : Icons.check_circle_outline,
            color: Colors.white,
            size: 20,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 14,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
      backgroundColor: error ? const Color(0xffc53030) : const Color(0xff1f2423),
      behavior: SnackBarBehavior.floating,
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 88),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      duration: const Duration(seconds: 3),
    ),
  );
}

void showMessage(BuildContext context, String message, {bool error = false}) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (messenger == null) return;
  showMessengerMessage(messenger, message, error: error);
}

class AppDialog extends StatelessWidget {
  const AppDialog({
    super.key,
    required this.icon,
    required this.title,
    this.content,
    this.actions = const [],
    this.danger = false,
    this.showClose = false,
    this.contentPadding = const EdgeInsets.fromLTRB(22, 14, 22, 6),
  });

  final IconData icon;
  final Widget title;
  final Widget? content;
  final List<Widget> actions;
  final bool danger;
  final bool showClose;
  final EdgeInsetsGeometry contentPadding;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final accent = danger ? theme.colorScheme.error : const Color(0xff057c73);
    final iconBackground = danger
        ? theme.colorScheme.errorContainer
        : const Color(0xffe6f2f0);
    final dialogWidth = (MediaQuery.sizeOf(context).width - 40)
        .clamp(280.0, 520.0)
        .toDouble();

    return Dialog(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      clipBehavior: Clip.antiAlias,
      child: SizedBox(
        width: dialogWidth,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 18, 14, 0),
              child: SizedBox(
                height: 64,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(
                        color: iconBackground,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(icon, color: accent, size: 31),
                    ),
                    if (showClose)
                      Positioned(
                        right: 0,
                        top: 0,
                        child: IconButton(
                          onPressed: () => Navigator.maybePop(context),
                          tooltip: 'Close dialog',
                          icon: const Icon(Icons.close_rounded),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 14, 22, 0),
              child: DefaultTextStyle.merge(
                textAlign: TextAlign.center,
                style: theme.textTheme.titleLarge?.copyWith(
                  color: const Color(0xff202623),
                  fontWeight: FontWeight.w800,
                ),
                child: title,
              ),
            ),
            if (content != null)
              Flexible(
                fit: FlexFit.loose,
                child: Padding(padding: contentPadding, child: content),
              ),
            if (actions.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
                child: Row(
                  children: [
                    for (var index = 0; index < actions.length; index++) ...[
                      if (index > 0) const SizedBox(width: 10),
                      Expanded(
                        child: SizedBox(
                          height: 50,
                          child: FilledButtonTheme(
                            data: FilledButtonThemeData(
                              style: FilledButton.styleFrom(
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                textStyle: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            child: TextButtonTheme(
                              data: TextButtonThemeData(
                                style: TextButton.styleFrom(
                                  foregroundColor: accent,
                                  side: BorderSide(color: accent),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  textStyle: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                              child: actions[index],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
  });
  final IconData icon;
  final String title;
  final String message;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(32),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 48, color: Colors.grey.shade400),
          const SizedBox(height: 12),
          Text(title, style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.grey.shade600),
          ),
        ],
      ),
    ),
  );
}

class LoadingView extends StatelessWidget {
  const LoadingView({super.key});
  @override
  Widget build(BuildContext context) =>
      const Center(child: CircularProgressIndicator());
}

class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.message, required this.onRetry});
  final String message;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.error_outline,
            size: 44,
            color: Theme.of(context).colorScheme.error,
          ),
          const SizedBox(height: 12),
          const Text(
            'Something went wrong',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17),
          ),
          const SizedBox(height: 6),
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: onRetry,
            icon: const Icon(Icons.refresh),
            label: const Text('Try again'),
          ),
        ],
      ),
    ),
  );
}
