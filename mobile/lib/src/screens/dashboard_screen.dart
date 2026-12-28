import 'dart:async';

import 'package:flutter/material.dart';

import '../app.dart';
import '../models.dart';
import '../ui_helpers.dart';
import 'invoices_screen.dart';
import 'settings_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({
    super.key,
    required this.controller,
    required this.revision,
    required this.onSell,
    required this.onInvoices,
    this.drawer,
  });
  final AppController controller;
  final int revision;
  final VoidCallback onSell;
  final VoidCallback onInvoices;
  final Widget? drawer;

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  late Future<_DashboardData> data;

  @override
  void initState() {
    super.initState();
    data = _load();
    final session = widget.controller.session;
    final canSyncGmail =
        widget.controller.isOnline &&
        session != null &&
        !session.isFreePlan &&
        session.allowOnlineBilling;
    if (canSyncGmail) {
      unawaited(widget.controller.syncGmailInBackground());
    }
  }

  @override
  void didUpdateWidget(covariant DashboardScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.revision != widget.revision) data = _load();
  }

  Future<_DashboardData> _load() async => _DashboardData(
    stats: await widget.controller.dashboardStats(),
    invoices: await widget.controller.invoices(),
  );

  Future<void> _refresh() async {
    await widget.controller.syncGmailInBackground(force: true);
    final next = _load();
    if (mounted) {
      setState(() {
        data = next;
      });
    }
    await next;
  }

  Future<void> _syncGmailNow() async {
    try {
      final result = await widget.controller.syncGmailOrders();
      await _refresh();
      if (!mounted) return;
      final msg = result.importedCount > 0
          ? 'Imported ${result.importedCount} new order${result.importedCount == 1 ? '' : 's'} into Invoices & Reports.'
          : 'Synced ${result.orders.length} Gmail order${result.orders.length == 1 ? '' : 's'} (up to date).';
      showMessage(context, msg);
    } catch (error) {
      if (mounted) showMessage(context, errorMessage(error), error: true);
    }
  }

  List<_DashboardAlert> _collectAlerts(_DashboardData? dash) {
    final alerts = <_DashboardAlert>[];
    for (final push in widget.controller.pushAlerts) {
      alerts.add(
        _DashboardAlert(
          id: push.id,
          icon: push.type == 'gmail-orders'
              ? Icons.delivery_dining_rounded
              : Icons.notifications_active_outlined,
          accent: const Color(0xff057c73),
          title: push.title,
          subtitle: push.body,
          onTap: push.type == 'gmail-orders' ? widget.onInvoices : null,
        ),
      );
    }

    final currentSession = widget.controller.session;
    if (currentSession != null && !currentSession.isFreePlan) {
      final diff = currentSession.expiresAt.difference(DateTime.now());
      if (diff.isNegative) {
        alerts.add(
          _DashboardAlert(
            id: 'plan-expired-${currentSession.expiresAt.toIso8601String()}',
            icon: Icons.error_outline_rounded,
            accent: const Color(0xffdc2626),
            title: '${currentSession.planName} plan expired',
            subtitle:
                'Sign in again or renew to restore Cloud Backup & Gmail Sync.',
          ),
        );
      } else if (diff.inDays <= 3) {
        alerts.add(
          _DashboardAlert(
            id: 'plan-expiring-${diff.inDays}',
            icon: Icons.schedule_rounded,
            accent: const Color(0xffd97706),
            title: '${currentSession.planName} expires soon',
            subtitle: diff.inDays == 0
                ? 'Expires today. Renew your plan to avoid interruption.'
                : 'Expires in ${diff.inDays} day${diff.inDays == 1 ? '' : 's'}.',
          ),
        );
      }
    }

    final lowStockCount = dash?.stats.lowStockCount ?? 0;
    if (lowStockCount > 0) {
      alerts.add(
        _DashboardAlert(
          id: 'low-stock-$lowStockCount',
          icon: Icons.warning_amber_rounded,
          accent: const Color(0xffd97706),
          title:
              '$lowStockCount low-stock product${lowStockCount == 1 ? '' : 's'}',
          subtitle:
              'Check Products & restock items running below your stock alert level.',
        ),
      );
    }

    final deliveryOrders = (dash?.invoices ?? const <InvoiceSummary>[])
        .where(
          (inv) =>
              inv.externalSource == 'SWIGGY' || inv.externalSource == 'ZOMATO',
        )
        .take(3);
    for (final order in deliveryOrders) {
      final platform = order.externalSource == 'SWIGGY' ? 'Swiggy' : 'Zomato';
      alerts.add(
        _DashboardAlert(
          id: 'delivery-${order.id}',
          icon: Icons.receipt_long_outlined,
          accent: order.externalSource == 'SWIGGY'
              ? const Color(0xffb45309)
              : const Color(0xffbe123c),
          title: '$platform order ${order.invoiceNumber}',
          subtitle:
              '${money(order.totalInPaise)} · Auto-synced into Invoices & Reports',
          onTap: widget.onInvoices,
        ),
      );
    }

    return alerts;
  }

  Future<void> _openNotificationsSheet(_DashboardData? dash) async {
    final alerts = _collectAlerts(dash);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) {
        final maxH = MediaQuery.sizeOf(sheetContext).height * 0.65;
        return SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: maxH),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 4, 12, 10),
                  child: Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'Notifications',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      if (alerts.isNotEmpty)
                        TextButton(
                          onPressed: () {
                            widget.controller.markAlertsRead(
                              alerts.map((a) => a.id),
                            );
                            Navigator.pop(sheetContext);
                          },
                          child: const Text('Mark all read'),
                        ),
                    ],
                  ),
                ),
                const Divider(height: 1),
                if (alerts.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(28),
                    child: Column(
                      children: [
                        Icon(
                          Icons.notifications_none_rounded,
                          size: 40,
                          color: Color(0xff94a3b8),
                        ),
                        SizedBox(height: 10),
                        Text(
                          'No new notifications',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 15,
                          ),
                        ),
                        SizedBox(height: 4),
                        Text(
                          'Low-stock alerts, plan reminders, and Swiggy/Zomato order alerts appear here.',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12.5,
                            color: Color(0xff64748b),
                          ),
                        ),
                      ],
                    ),
                  )
                else
                  Flexible(
                    child: ListView.separated(
                      shrinkWrap: true,
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      itemCount: alerts.length,
                      separatorBuilder: (_, __) =>
                          const Divider(height: 1, indent: 68),
                      itemBuilder: (_, index) {
                        final item = alerts[index];
                        final unread =
                            !widget.controller.readAlertIds.contains(item.id);
                        return ListTile(
                          leading: CircleAvatar(
                            backgroundColor: item.accent.withValues(alpha: 0.12),
                            foregroundColor: item.accent,
                            child: Icon(item.icon, size: 20),
                          ),
                          title: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  item.title,
                                  style: TextStyle(
                                    fontWeight: unread
                                        ? FontWeight.w700
                                        : FontWeight.w600,
                                    fontSize: 13.5,
                                  ),
                                ),
                              ),
                              if (unread)
                                Container(
                                  width: 8,
                                  height: 8,
                                  decoration: const BoxDecoration(
                                    color: Color(0xff057c73),
                                    shape: BoxShape.circle,
                                  ),
                                ),
                            ],
                          ),
                          subtitle: Text(
                            item.subtitle,
                            style: const TextStyle(fontSize: 12),
                          ),
                          trailing: item.onTap != null
                              ? const Icon(Icons.chevron_right_rounded)
                              : null,
                          onTap: () {
                            widget.controller.markAlertsRead([item.id]);
                            Navigator.pop(sheetContext);
                            item.onTap?.call();
                          },
                        );
                      },
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
    if (alerts.isNotEmpty) {
      widget.controller.markAlertsRead(alerts.map((a) => a.id));
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<_DashboardData>(
    future: data,
    builder: (context, snapshot) {
      final alerts = _collectAlerts(snapshot.data);
      final unreadCount = alerts
          .where((a) => !widget.controller.readAlertIds.contains(a.id))
          .length;
      return Scaffold(
    drawer: widget.drawer,
    appBar: AppBar(
      leading: IconButton(
        icon: const Icon(Icons.menu),
        tooltip: 'Open menu',
        onPressed: () {
          final root = context.findRootAncestorStateOfType<ScaffoldState>();
          if (root != null && root.hasDrawer) {
            root.openDrawer();
          } else if (widget.drawer != null) {
            Scaffold.maybeOf(context)?.openDrawer();
          }
        },
      ),
      toolbarHeight: 72,
      titleSpacing: 4,
      title: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.asset(
              'assets/branding/app-logo.png',
              width: 38,
              height: 38,
            ),
          ),
          const SizedBox(width: 10),
          const Expanded(
            child: Text(
              'AV Smartbilling',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
            ),
          ),
        ],
      ),
      actions: [
        IconButton(
          onPressed: () => _openNotificationsSheet(snapshot.data),
          tooltip: 'Notifications',
          icon: Badge(
            isLabelVisible: unreadCount > 0,
            label: Text(unreadCount > 9 ? '9+' : '$unreadCount'),
            child: const Icon(Icons.notifications_none_rounded, size: 28),
          ),
        ),
        const SizedBox(width: 6),
      ],
    ),
    body: Builder(
      builder: (context) {
        if (snapshot.hasError) {
          return ErrorState(
            message: errorMessage(snapshot.error!),
            onRetry: _refresh,
          );
        }
        if (!snapshot.hasData) return const LoadingView();
        final value = snapshot.data!.stats;
        final recentInvoices = snapshot.data!.invoices.take(3).toList();
        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
            children: [
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  image: const DecorationImage(
                    image: AssetImage(
                      'assets/branding/drawer-header-pattern.png',
                    ),
                    fit: BoxFit.cover,
                    alignment: Alignment.centerRight,
                  ),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'TODAY\'S SALES',
                      style: TextStyle(
                        color: Color(0xffd5eeeb),
                        letterSpacing: 0.8,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text(
                              money(value.todaySales),
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 34,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        FilledButton.icon(
                          onPressed: widget.onSell,
                          icon: const Icon(Icons.add_circle, size: 21),
                          label: const Text('Create new bill'),
                          style: FilledButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: const Color(0xff057c73),
                            minimumSize: const Size(0, 48),
                            padding: const EdgeInsets.symmetric(horizontal: 13),
                            textStyle: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(10),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: 1.48,
                children: [
                  _StatCard(
                    label: 'Total sales',
                    value: money(value.totalSales),
                    icon: Icons.currency_rupee_rounded,
                  ),
                  _StatCard(
                    label: 'Invoices',
                    value: '${value.invoiceCount}',
                    icon: Icons.receipt_long_outlined,
                  ),
                  _StatCard(
                    label: 'Products',
                    value: '${value.productCount}',
                    icon: Icons.inventory_2_outlined,
                  ),
                  _StatCard(
                    label: 'Low stock',
                    value: '${value.lowStockCount}',
                    icon: Icons.warning_amber_rounded,
                    warning: value.lowStockCount > 0,
                  ),
                ],
              ),
              if (widget.controller.isOnline) ...[
                const SizedBox(height: 16),
                _buildDeliveryChannelsCard(value),
              ],
              const SizedBox(height: 16),
              Card(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: const BorderSide(color: Color(0xffe0e5e3)),
                ),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 6, 12, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Expanded(
                            child: Padding(
                              padding: EdgeInsets.only(left: 4),
                              child: Text(
                                'RECENT BILLS',
                                style: TextStyle(
                                  fontSize: 12,
                                  letterSpacing: 0.5,
                                  color: Color(0xff343c39),
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ),
                          TextButton(
                            onPressed: widget.onInvoices,
                            child: const Text('View all'),
                          ),
                        ],
                      ),
                      if (recentInvoices.isEmpty)
                        const Padding(
                          padding: EdgeInsets.fromLTRB(16, 8, 16, 18),
                          child: Text(
                            'Your latest completed bills will appear here.',
                          ),
                        )
                      else
                        for (
                          var index = 0;
                          index < recentInvoices.length;
                          index++
                        ) ...[
                          if (index > 0) const Divider(height: 1, indent: 58),
                          ListTile(
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 4,
                            ),
                            leading: const CircleAvatar(
                              radius: 21,
                              backgroundColor: Color(0xffe4f3f0),
                              child: Icon(
                                Icons.receipt_long_outlined,
                                color: Color(0xff057c73),
                                size: 22,
                              ),
                            ),
                            title: Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    recentInvoices[index].invoiceNumber,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                                if (widget.controller.isOnline &&
                                    (recentInvoices[index].externalSource ==
                                            'SWIGGY' ||
                                        recentInvoices[index].externalSource ==
                                            'ZOMATO')) ...[
                                  const SizedBox(width: 6),
                                  _ChannelBadge(
                                    source:
                                        recentInvoices[index].externalSource,
                                  ),
                                ],
                              ],
                            ),
                            subtitle: Text(recentInvoices[index].customerName),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  money(recentInvoices[index].totalInPaise),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                const SizedBox(width: 4),
                                const Icon(Icons.chevron_right_rounded),
                              ],
                            ),
                            onTap: () => Navigator.push(
                              context,
                              MaterialPageRoute<void>(
                                builder: (_) => InvoiceDetailScreen(
                                  controller: widget.controller,
                                  invoiceId: recentInvoices[index].id,
                                ),
                              ),
                            ),
                          ),
                        ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    ),
  );
    },
  );

  Widget _buildDeliveryChannelsCard(DashboardStats value) {
    return ListenableBuilder(
      listenable: widget.controller,
      builder: (context, _) {
        final session = widget.controller.session;
        final canUseGmail =
            session != null && !session.isFreePlan && session.allowOnlineBilling;
        final gmail = widget.controller.gmailStatus;
        final isConnected = gmail?.connected == true;
        final isSyncing = widget.controller.syncingGmail;
        final totalRevenue =
            value.directSales + value.swiggySales + value.zomatoSales;

        return Card(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: Color(0xffe0e5e3)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(7),
                      decoration: BoxDecoration(
                        color: const Color(0xffe6f4f2),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(
                        Icons.delivery_dining_rounded,
                        color: Color(0xff004d40),
                        size: 18,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'CHANNELS & GMAIL SYNC',
                            style: TextStyle(
                              fontSize: 11.5,
                              letterSpacing: 0.6,
                              fontWeight: FontWeight.w800,
                              color: Color(0xff004d40),
                            ),
                          ),
                          Text(
                            !canUseGmail
                                ? 'Paid plan required for Swiggy & Zomato sync'
                                : isConnected
                                ? gmail!.email ?? 'Gmail linked'
                                : 'Connect Gmail for Swiggy & Zomato',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: Color(0xff64748b),
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (!canUseGmail)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xfffef3c7),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Text(
                          'Paid Only',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: Color(0xff92400e),
                          ),
                        ),
                      )
                    else if (isConnected)
                      FilledButton.icon(
                        onPressed: isSyncing ? null : _syncGmailNow,
                        icon: isSyncing
                            ? const SizedBox.square(
                                dimension: 13,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.sync_rounded, size: 15),
                        label: Text(isSyncing ? 'Syncing' : 'Sync'),
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xff004d40),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          minimumSize: Size.zero,
                          textStyle: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10),
                          ),
                        ),
                      )
                    else
                      OutlinedButton(
                        onPressed: () => Navigator.push(
                          context,
                          MaterialPageRoute<void>(
                            builder: (_) =>
                                SettingsScreen(controller: widget.controller),
                          ),
                        ).then((_) => _refresh()),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xff004d40),
                          side: const BorderSide(color: Color(0xff004d40)),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 6,
                          ),
                          minimumSize: Size.zero,
                          textStyle: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10),
                          ),
                        ),
                        child: const Text('Connect'),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: _ChannelTile(
                        label: 'Direct / POS',
                        count: value.directCount,
                        amount: value.directSales,
                        totalRevenue: totalRevenue,
                        accent: const Color(0xff057c73),
                        bg: const Color(0xffe6f4f2),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _ChannelTile(
                        label: 'Swiggy',
                        count: value.swiggyCount,
                        amount: value.swiggySales,
                        totalRevenue: totalRevenue,
                        accent: const Color(0xffc2410c),
                        bg: const Color(0xffffedd5),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _ChannelTile(
                        label: 'Zomato',
                        count: value.zomatoCount,
                        amount: value.zomatoSales,
                        totalRevenue: totalRevenue,
                        accent: const Color(0xffbe123c),
                        bg: const Color(0xffffe4e6),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _DashboardData {
  const _DashboardData({required this.stats, required this.invoices});

  final DashboardStats stats;
  final List<InvoiceSummary> invoices;
}

class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.label,
    required this.value,
    required this.icon,
    this.warning = false,
  });
  final String label;
  final String value;
  final IconData icon;
  final bool warning;

  @override
  Widget build(BuildContext context) => Card(
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(14),
      side: const BorderSide(color: Color(0xffe0e5e3)),
    ),
    child: Padding(
      padding: const EdgeInsets.all(11),
      child: Row(
        children: [
          CircleAvatar(
            radius: 22,
            backgroundColor: warning
                ? const Color(0xffffedd7)
                : const Color(0xffe4f3f0),
            foregroundColor: warning
                ? const Color(0xffd58100)
                : const Color(0xff057c73),
            child: Icon(icon, size: 23),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Color(0xff646c69),
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 5),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    value,
                    style: TextStyle(
                      color: warning
                          ? const Color(0xffd58100)
                          : const Color(0xff202623),
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _ChannelBadge extends StatelessWidget {
  const _ChannelBadge({required this.source});
  final String source;

  @override
  Widget build(BuildContext context) {
    final isSwiggy = source == 'SWIGGY';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: isSwiggy ? const Color(0xffffedd5) : const Color(0xffffe4e6),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        source,
        style: TextStyle(
          fontSize: 9.5,
          fontWeight: FontWeight.w800,
          color: isSwiggy ? const Color(0xffc2410c) : const Color(0xffbe123c),
        ),
      ),
    );
  }
}

class _ChannelTile extends StatelessWidget {
  const _ChannelTile({
    required this.label,
    required this.count,
    required this.amount,
    required this.totalRevenue,
    required this.accent,
    required this.bg,
  });
  final String label;
  final int count;
  final int amount;
  final int totalRevenue;
  final Color accent;
  final Color bg;

  @override
  Widget build(BuildContext context) {
    final pct = totalRevenue > 0 ? (amount / totalRevenue).clamp(0.0, 1.0) : 0.0;
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: const Color(0xfff8fafc),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xffe2e8f0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                color: accent,
              ),
            ),
          ),
          const SizedBox(height: 6),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              money(amount),
              style: const TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w800,
                color: Color(0xff0f172a),
              ),
            ),
          ),
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: pct,
              minHeight: 4,
              backgroundColor: const Color(0xffe2e8f0),
              valueColor: AlwaysStoppedAnimation<Color>(accent),
            ),
          ),
          const SizedBox(height: 3),
          Text(
            '$count ${count == 1 ? 'bill' : 'bills'}',
            style: const TextStyle(fontSize: 10, color: Color(0xff64748b)),
          ),
        ],
      ),
    );
  }
}

class _DashboardAlert {
  const _DashboardAlert({
    required this.id,
    required this.icon,
    required this.accent,
    required this.title,
    required this.subtitle,
    this.onTap,
  });

  final String id;
  final IconData icon;
  final Color accent;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;
}
