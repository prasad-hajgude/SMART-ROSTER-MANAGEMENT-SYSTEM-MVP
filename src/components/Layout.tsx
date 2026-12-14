import React, { useState } from "react";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Database,
  Layers,
  LayoutDashboard,
  Menu,
  Play,
  Settings,
  Users,
  X,
} from "lucide-react";
import { useRoster, type NavSection } from "../context/RosterContext";
import { ImpactPreviewModal } from "./ImpactPreviewModal";

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "roster", label: "Monthly Roster", icon: CalendarDays },
  { id: "employees", label: "Employees", icon: Users },
  { id: "brands", label: "Brands & Processes", icon: Building2 },
  { id: "pods", label: "Pods & Assignments", icon: Layers },
  { id: "leaves", label: "Leave & Holidays", icon: CalendarOff },
  { id: "conflicts", label: "Conflicts & Coverage", icon: AlertTriangle },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    dataset,
    activeNav,
    navigateTo,
    activeMonth,
    setActiveMonth,
    currentRoster,
    generateRosterForMonth,
    persistenceStatus,
    toast,
    dismissToast,
    pendingImpact,
    switchPendingImpactMode,
    confirmPendingImpact,
    cancelPendingImpact,
  } = useRoster();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const criticalCount =
    currentRoster?.issues.filter((i) => i.severity === "critical" && !i.resolved).length ?? 0;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-4 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
              SR
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">Smart Roster</div>
              <div className="text-[11px] text-slate-500">D2C Operations Control</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? "text-blue-600" : "text-slate-400"}`} />
                  {item.label}
                </span>
                {item.id === "conflicts" && criticalCount > 0 && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                    {criticalCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-slate-700">
            <Database className="h-3.5 w-3.5 text-blue-600" />
            <span>{persistenceStatus.mode === "supabase" ? "Supabase DB" : "Local Demo Mode"}</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            {persistenceStatus.mode === "supabase"
              ? "Persisting changes to PostgreSQL."
              : "Browser localStorage persistence (no external DB configured)."}
          </p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-sm font-bold text-slate-900">Smart Roster</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigateTo(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium ${
                      active ? "bg-blue-50 text-blue-700" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {item.id === "conflicts" && criticalCount > 0 && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                        {criticalCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-900 sm:text-lg">
                {NAV_ITEMS.find((n) => n.id === activeNav)?.label}
              </h1>
              <div className="text-xs text-slate-500">
                {currentRoster
                  ? `Roster ${activeMonth}: ${currentRoster.status} · ${currentRoster.entries.length} entries`
                  : `No roster generated yet for ${activeMonth}`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <span>Month:</span>
              <input
                type="month"
                value={activeMonth}
                onChange={(e) => e.target.value && setActiveMonth(e.target.value)}
                className="ops-select py-1 text-xs"
              />
            </label>
            <button
              type="button"
              onClick={() => generateRosterForMonth({ month: activeMonth, preserveManualEdits: true })}
              className="ops-btn-primary text-xs sm:text-sm"
            >
              <Play className="h-3.5 w-3.5" />
              {currentRoster ? "Regenerate Roster" : "Generate Roster"}
            </button>
          </div>
        </header>

        {toast && (
          <div className="mx-4 mt-3 sm:mx-6">
            <div
              className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
                toast.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : toast.type === "warning"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-red-200 bg-red-50 text-red-800"
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                {toast.text}
              </span>
              <button
                type="button"
                onClick={dismissToast}
                className="ml-4 rounded p-0.5 hover:bg-black/5"
                aria-label="Dismiss message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>

      {pendingImpact && dataset && (
        <ImpactPreviewModal
          preview={pendingImpact.preview}
          employees={dataset.employees}
          brands={dataset.brands}
          processes={dataset.processes}
          currentMode={pendingImpact.mode}
          onSwitchMode={switchPendingImpactMode}
          onConfirm={confirmPendingImpact}
          onCancel={cancelPendingImpact}
        />
      )}
    </div>
  );
}
