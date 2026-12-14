import type { IssueSeverity, OperatingPolicy, RosterEntryStatus } from "../types/roster";

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const ENTRY_STATUS_STYLES: Record<RosterEntryStatus, { label: string; short: string; cls: string }> = {
  WORKING: {
    label: "Working",
    short: "WRK",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  WEEKLY_OFF: {
    label: "Weekly Off",
    short: "OFF",
    cls: "bg-slate-100 text-slate-700 border-slate-300",
  },
  LEAVE: {
    label: "Leave",
    short: "LVE",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  COMP_OFF: {
    label: "Comp-Off",
    short: "CMP",
    cls: "bg-blue-50 text-blue-700 border-blue-200",
  },
  HOLIDAY: {
    label: "Holiday",
    short: "HOL",
    cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  NOT_ASSIGNED: {
    label: "Not Assigned",
    short: "N/A",
    cls: "bg-zinc-100 text-zinc-500 border-zinc-200",
  },
};

export function RosterStatusBadge({
  status,
  compact = false,
}: {
  status: RosterEntryStatus;
  compact?: boolean;
}) {
  const cfg = ENTRY_STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${cfg.cls}`}
    >
      {compact ? cfg.short : cfg.label}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: IssueSeverity }) {
  const styles: Record<IssueSeverity, string> = {
    critical: "bg-red-50 text-red-700 border-red-200",
    warning: "bg-amber-50 text-amber-800 border-amber-200",
    info: "bg-sky-50 text-sky-700 border-sky-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${styles[severity]}`}
    >
      {severity}
    </span>
  );
}

export function PolicyLabel({ policy }: { policy: OperatingPolicy }) {
  const labels: Record<OperatingPolicy, string> = {
    EVERY_DAY: "365 Days (All Days)",
    EXCEPT_PUBLIC_HOLIDAYS: "All Days Except Holidays",
    EXCEPT_SUNDAYS_AND_HOLIDAYS: "Mon–Sat (No Sun/Holidays)",
    CUSTOM: "Custom Operating Days",
  };
  return (
    <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
      {labels[policy]}
    </span>
  );
}
