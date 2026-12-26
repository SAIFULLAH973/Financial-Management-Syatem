import React from 'react';
import { Bell, AlertTriangle, Clock, PackageX, Check, ArrowRight, CheckCircle2 } from 'lucide-react';
import { NavModuleId, SmartNotificationItem } from '../../types/finance';

interface NotificationsViewProps {
  notifications: SmartNotificationItem[];
  onAcknowledge: (notifKey: string) => Promise<void>;
  onNavigate: (mod: NavModuleId) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onAcknowledge,
  onNavigate,
}) => {
  const activeCount = notifications.filter((n) => !n.seen).length;
  const criticalCount = notifications.filter((n) => !n.seen && n.severity === 'critical').length;
  const warningCount = notifications.filter((n) => !n.seen && n.severity === 'warning').length;

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[19px] font-bold text-[#0F172A] tracking-tight">
            Smart Notifications Center
          </h2>
          <p className="text-[13px] text-[#64748B] mt-0.5">
            Automatic daily reminders for unpaid bills, approaching or crossed deadlines, late fines, low stock, and vendor dues.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {criticalCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 border border-red-100 px-3 py-1.5 text-[12px] font-semibold text-[#DC2626] tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#DC2626]" />
              {criticalCount} Critical
            </span>
          )}
          {warningCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-100 px-3 py-1.5 text-[12px] font-semibold text-[#D97706] tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
              {warningCount} Warning
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-100 px-3 py-1.5 text-[12px] font-semibold text-[#0F766E] tabular-nums">
            <Bell className="w-3.5 h-3.5" />
            {activeCount} Unread Alerts
          </span>
        </div>
      </div>

      {/* Notifications List */}
      <section className="bk-card overflow-hidden">
        {notifications.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto mb-3.5">
              <CheckCircle2 className="w-7 h-7 text-[#16A34A]" />
            </div>
            <div className="font-display font-bold text-[#0F172A] text-[16px]">
              All caught up
            </div>
            <p className="text-[13px] text-[#64748B] mt-1 max-w-sm mx-auto">
              No unpaid bills, low stock items, or overdue vendor balances require your attention right now.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {notifications.map((item) => {
              const Icon =
                item.kind === 'low-stock'
                  ? PackageX
                  : item.severity === 'critical'
                  ? AlertTriangle
                  : Clock;

              const iconStyle =
                item.severity === 'critical'
                  ? 'text-[#DC2626] bg-red-50 border border-red-100'
                  : item.severity === 'warning'
                  ? 'text-[#D97706] bg-amber-50 border border-amber-100'
                  : 'text-[#0F766E] bg-teal-50 border border-teal-100';

              const badgeStyle =
                item.severity === 'critical'
                  ? 'bg-red-50 text-[#DC2626]'
                  : item.severity === 'warning'
                  ? 'bg-amber-50 text-[#D97706]'
                  : 'bg-teal-50 text-[#0F766E]';

              const badgeLabel =
                item.kind === 'deadline-crossed'
                  ? 'Overdue'
                  : item.kind === 'deadline-near'
                  ? 'Due Soon'
                  : item.kind === 'late-fine'
                  ? 'Late Fine'
                  : item.kind === 'low-stock'
                  ? 'Inventory'
                  : item.kind === 'vendor-due'
                  ? 'Vendor Due'
                  : 'Reminder';

              return (
                <div
                  key={item.key}
                  className={`p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-colors ${
                    item.seen ? 'opacity-60 bg-slate-50/60' : 'bg-white hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconStyle}`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-[14px] font-semibold text-[#0F172A] break-words">
                          {item.title}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${badgeStyle}`}
                        >
                          {badgeLabel}
                        </span>
                      </div>
                      <p className="text-[12.5px] text-[#64748B] mt-0.5 leading-relaxed break-words">
                        {item.message}
                      </p>
                      {item.date && (
                        <div className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#64748B] mt-1.5 tabular-nums">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>Date / Deadline: {item.date}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pl-0 pl-[54px]">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.targetModule)}
                      className="bk-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    {!item.seen && item.kind === 'late-fine' && (
                      <button
                        type="button"
                        onClick={() => onAcknowledge(item.key)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-medium text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A] transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Dismiss</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
