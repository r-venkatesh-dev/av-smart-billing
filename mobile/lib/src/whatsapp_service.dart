import 'package:url_launcher/url_launcher.dart';

import 'models.dart';
import 'ui_helpers.dart';

class WhatsAppService {
  const WhatsAppService();

  Uri customerChatUrl(InvoiceDetail detail) {
    final invoice = detail.invoice;
    final phone = _internationalPhone(invoice['customer_phone'] as String?);
    final customerName = (invoice['customer_name'] as String?)?.trim();
    final businessName =
        (detail.business['company_name'] as String?)?.trim() ?? '';
    final invoiceNumber = (invoice['invoice_number'] as String?)?.trim() ?? '';
    final total = (invoice['total_in_paise'] as num?)?.toInt() ?? 0;
    final status = (invoice['status'] as String?)?.trim() ?? '';

    final message = <String>[
      'Hello ${customerName?.isNotEmpty == true ? customerName : 'Customer'},',
      '',
      'Your invoice $invoiceNumber from $businessName is ready.',
      'Total: ${money(total)}',
      if (status.isNotEmpty) 'Payment status: $status',
      '',
      'Thank you.',
    ].join('\n');

    if (phone != null) {
      return Uri.https('wa.me', '/$phone', {'text': message});
    }
    return Uri.https('api.whatsapp.com', '/send', {'text': message});
  }

  Future<void> openCustomerChat(InvoiceDetail detail) async {
    final url = customerChatUrl(detail);
    var opened = await launchUrl(
      url,
      mode: LaunchMode.externalApplication,
    );
    if (!opened) {
      // Fallback to whatsapp:// deep link scheme if web launcher didn't intercept
      final phone = _internationalPhone(detail.invoice['customer_phone'] as String?);
      final text = url.queryParameters['text'] ?? '';
      final deepLink = Uri.parse(
        phone != null
            ? 'whatsapp://send?phone=$phone&text=${Uri.encodeComponent(text)}'
            : 'whatsapp://send?text=${Uri.encodeComponent(text)}',
      );
      opened = await launchUrl(deepLink, mode: LaunchMode.externalApplication);
    }
    if (!opened) {
      throw Exception(
        'Could not open WhatsApp. Please check that WhatsApp is installed.',
      );
    }
  }

  String? _internationalPhone(String? rawPhone) {
    var digits = (rawPhone ?? '').replaceAll(RegExp(r'\D'), '');
    if (digits.length == 11 && digits.startsWith('0')) {
      digits = digits.substring(1);
    }
    if (digits.length == 10) return '91$digits';
    if (digits.length == 12 && digits.startsWith('91')) return digits;
    if (digits.length >= 10 && digits.length <= 15) return digits;
    return null;
  }
}
