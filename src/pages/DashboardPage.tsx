import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CalendarOff,
  CheckCircle2,
  ShieldCheck,
  Users,
  Workflow,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useRoster } from "../context/RosterContext";
import { expandMonthDates, isProcessOperatingDay } from "../engine/calendar";
import { validateRoster } from "../engine/validator";
import { SeverityBadge } from "../components/StatusBadge";

export function DashboardPage() {
  const { dataset, activeMonth, currentRoster, navigateTo, generateRosterForMonth } = useRoster();
  const [podFilter, setPodFilter] = useState<string>("ALL");
  const [brandFilter, setBrandFilter] = useState<string>("ALL");
  const [processFilter, setProcessFilter] = useState<string>("ALL");

  const analytics = useMemo(() => {
    if (!dataset) return null;

    const filteredEmployees = dataset.employees.filter((e) => {
      if (podFilter !== "ALL" && e.podId !== podFilter) return false;
      if (brandFilter !== "ALL") {
        const hasBrand = dataset.assignments.some(
          (a) => a.employeeId === e.id && a.brandId === brandFilter && a.active
        );
        if (!hasBrand) return false;
      }
      if (processFilter !== "ALL") {
        const hasProc = dataset.assignments.some(
          (a) => a.employeeId === e.id && a.processId === processFilter && a.active
        );
        if (!hasProc) return false;
      }
      return true;
    });

    const filteredBrands = dataset.brands.filter((b) => {
      if (!b.active) return false;
      if (brandFilter !== "ALL" && b.id !== brandFilter) return false;
      if (podFilter !== "ALL") {
        const brandEmpIds = dataset.assignments
          .filter((a) => a.brandId === b.id && a.active)
          .map((a) => a.employeeId);
        const inPod = brandEmpIds.some((eid) =>
          filteredEmployees.some((fe) => fe.id === eid)
        );
        if (!inPod) return false;
      }
      return true;
    });

    const filteredProcesses = dataset.processes.filter((p) => {
      if (!p.active) return false;
      if (processFilter !== "ALL" && p.id !== processFilter) return false;
      if (!filteredBrands.some((b) => b.id === p.brandId)) return false;
      return true;
    });

    const monthDates = expandMonthDates(activeMonth);
    const monthStart = monthDates[0];
    const monthEnd = monthDates[monthDates.length - 1];

    const leavesInPeriod = dataset.leaves.filter(
      (lv) =>
        lv.status === "APPROVED" &&
        lv.endDate >= monthStart &&
        lv.startDate <= monthEnd &&
        filteredEmployees.some((e) => e.id === lv.employeeId)
    );
    const employeesOnLeaveIds = new Set(leavesInPeriod.map((l) => l.employeeId));

    const validation = currentRoster
      ? validateRoster({
          month: activeMonth,
          entries: currentRoster.entries,
          employees: dataset.employees,
          brands: dataset.brands,
          processes: dataset.processes,
          assignments: dataset.assignments,
          leaves: dataset.leaves,
          holidays: dataset.holidays,
          includePendingLeaves: currentRoster.includePendingLeaves,
        })
      : null;

    const filteredProcessIds = new Set(filteredProcesses.map((p) => p.id));
    const filteredEmpIds = new Set(filteredEmployees.map((e) => e.id));

    const filteredSlots =
      validation?.coverageSlots.filter(
        (s) => s.operating && filteredProcessIds.has(s.processId) && s.requiredStaffing > 0
      ) ?? [];

    const totalReq = filteredSlots.reduce((sum, s) => sum + s.requiredStaffing, 0);
    const totalSat = filteredSlots.reduce(
      (sum, s) => sum + Math.min(s.requiredStaffing, s.actualStaffing),
      0
    );
    const coveragePct = totalReq === 0 ? 100 : Math.round((totalSat / totalReq) * 1000) / 10;

    const filteredIssues =
      validation?.issues.filter((iss) => {
        if (iss.processId && !filteredProcessIds.has(iss.processId)) return false;
        if (iss.employeeId && !filteredEmpIds.has(iss.employeeId)) return false;
        return true;
      }) ?? [];

    const criticalConflicts = filteredIssues.filter((i) => i.severity === "critical");
    const coverageGaps = filteredIssues.filter(
      (i) => i.conflictType === "UNMET_COVERAGE" || i.conflictType === "SINGLE_RESOURCE_GAP"
    );

    const upcomingOffsAndLeaves = (currentRoster?.entries ?? [])
      .filter(
        (e) =>
          filteredEmpIds.has(e.employeeId) &&
          (e.status === "LEAVE" || e.status === "COMP_OFF" || e.status === "WEEKLY_OFF")
      )
      .slice(0, 12);

    // Pod coverage breakdown for Recharts
    const podChartData = dataset.pods
      .filter((pod) => pod.active && (podFilter === "ALL" || pod.id === podFilter))
      .map((pod) => {
        const podEmpIds = new Set(
          dataset.employees.filter((e) => e.podId === pod.id && e.active).map((e) => e.id)
        );
        const podProcIds = new Set(
          dataset.assignments
            .filter((a) => a.active && podEmpIds.has(a.employeeId))
            .map((a) => a.processId)
        );
        const podSlots = (validation?.coverageSlots ?? []).filter(
          (s) => s.operating && podProcIds.has(s.processId) && s.requiredStaffing > 0
        );
        const req = podSlots.reduce((sum, s) => sum + s.requiredStaffing, 0);
        const sat = podSlots.reduce(
          (sum, s) => sum + Math.min(s.requiredStaffing, s.actualStaffing),
          0
        );
        return {
          name: pod.name.split(" — ")[0],
          coverage: req === 0 ? 100 : Math.round((sat / req) * 1000) / 10,
          gaps: podSlots.filter((s) => s.deficit > 0).length,
        };
      });

    // Operating day count summary across policies
    const operatingTodayCount = filteredProcesses.filter((p) =>
      isProcessOperatingDay(p, monthStart, dataset.holidays)
    ).length;

    return {
      totalEmployees: filteredEmployees.filter((e) => e.active).length,
      totalInactive: filteredEmployees.filter((e) => !e.active).length,
      activeBrands: filteredBrands.length,
      activePods: dataset.pods.filter((p) => p.active && (podFilter === "ALL" || p.id === podFilter)).length,
      activeProcesses: filteredProcesses.length,
      operatingTodayCount,
      coveragePct,
      criticalConflicts,
      coverageGaps,
      employeesOnLeaveCount: employeesOnLeaveIds.size,
      upcomingOffsAndLeaves,
      podChartData,
    };
  }, [activeMonth, brandFilter, currentRoster, dataset, podFilter, processFilter]);

  if (!dataset || !analytics) return null;

  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
  const brandMap = new Map(dataset.brands.map((b) => [b.id, b]));
  const procMap = new Map(dataset.processes.map((p) => [p.id, p]));

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={podFilter}
            onChange={(e) => setPodFilter(e.target.value)}
            className="ops-select"
            aria-label="Filter by pod"
          >
            <option value="ALL">All Operational Pods</option>
            {dataset.pods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={brandFilter}
            onChange={(e) => {
              setBrandFilter(e.target.value);
              setProcessFilter("ALL");
            }}
            className="ops-select"
            aria-label="Filter by brand"
          >
            <option value="ALL">All D2C Brands</option>
            {dataset.brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={processFilter}
            onChange={(e) => setProcessFilter(e.target.value)}
            className="ops-select"
            aria-label="Filter by process"
          >
            <option value="ALL">All Processes</option>
            {dataset.processes
              .filter((p) => brandFilter === "ALL" || p.brandId === brandFilter)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {brandMap.get(p.brandId)?.code} · {p.name}
                </option>
              ))}
          </select>
        </div>

        {(podFilter !== "ALL" || brandFilter !== "ALL" || processFilter !== "ALL") && (
          <button
            type="button"
            onClick={() => {
              setPodFilter("ALL");
              setBrandFilter("ALL");
              setProcessFilter("ALL");
            }}
            className="ops-btn-secondary text-xs"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => navigateTo("employees", { podId: podFilter !== "ALL" ? podFilter : undefined })}
          className="ops-card p-4 text-left transition-colors hover:border-blue-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Employees</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{analytics.totalEmployees}</div>
          <div className="mt-1 text-xs text-slate-500">
            {analytics.totalInactive} inactive · Click to manage
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigateTo("brands", { brandId: brandFilter !== "ALL" ? brandFilter : undefined })}
          className="ops-card p-4 text-left transition-colors hover:border-blue-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Brands & Processes</span>
            <Building2 className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {analytics.activeBrands} <span className="text-sm font-normal text-slate-500">brands</span> ·{" "}
            {analytics.activeProcesses}{" "}
            <span className="text-sm font-normal text-slate-500">processes</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {analytics.activePods} operational pods active
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            navigateTo("roster", {
              podId: podFilter !== "ALL" ? podFilter : undefined,
              brandId: brandFilter !== "ALL" ? brandFilter : undefined,
            })
          }
          className="ops-card p-4 text-left transition-colors hover:border-blue-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Monthly Coverage ({activeMonth})</span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {currentRoster ? `${analytics.coveragePct}%` : "—"}
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
              {currentRoster?.status ?? "NOT GENERATED"}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Click to inspect monthly schedule
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            navigateTo("conflicts", {
              podId: podFilter !== "ALL" ? podFilter : undefined,
              brandId: brandFilter !== "ALL" ? brandFilter : undefined,
              severity: "critical",
            })
          }
          className="ops-card p-4 text-left transition-colors hover:border-red-300"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Unresolved Critical Conflicts</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                analytics.criticalConflicts.length > 0 ? "text-red-600" : "text-emerald-600"
              }`}
            />
          </div>
          <div
            className={`mt-2 text-2xl font-bold ${
              analytics.criticalConflicts.length > 0 ? "text-red-600" : "text-emerald-600"
            }`}
          >
            {analytics.criticalConflicts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {analytics.employeesOnLeaveCount} employee(s) on approved leave this month
          </div>
        </button>
      </div>

      {!currentRoster && (
        <div className="ops-card flex flex-wrap items-center justify-between gap-4 border-blue-200 bg-blue-50/50 p-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              No roster generated yet for {activeMonth}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Run the constraint-based scheduler to allocate shifts, weekly offs, and validate brand coverage.
            </p>
          </div>
          <button
            type="button"
            onClick={() => generateRosterForMonth({ month: activeMonth })}
            className="ops-btn-primary"
          >
            Generate {activeMonth} Roster
          </button>
        </div>
      )}

      {/* Middle Section: Chart + Quick Operational Cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="ops-card p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Coverage % by Operational Pod</h2>
              <p className="text-xs text-slate-500">
                Required brand/process staffing satisfied in {activeMonth}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo("pods")}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Manage Pods →
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.podChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip />
                <Bar dataKey="coverage" name="Coverage %" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="ops-card flex flex-col p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <CalendarOff className="h-4 w-4 text-amber-600" />
              Upcoming Weekly Offs & Leaves
            </h2>
            <button
              type="button"
              onClick={() => navigateTo("leaves")}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Manage →
            </button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto text-xs">
            {analytics.upcomingOffsAndLeaves.length === 0 ? (
              <p className="text-slate-500">No offs or leaves recorded yet for {activeMonth}.</p>
            ) : (
              analytics.upcomingOffsAndLeaves.map((ent) => {
                const emp = empMap.get(ent.employeeId);
                return (
                  <button
                    key={ent.id}
                    type="button"
                    onClick={() =>
                      navigateTo("roster", {
                        employeeId: ent.employeeId,
                        rosterView: "employee",
                      })
                    }
                    className="flex w-full items-center justify-between rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-left hover:border-blue-200"
                  >
                    <div>
                      <div className="font-medium text-slate-800">{emp?.fullName}</div>
                      <div className="text-[11px] text-slate-500">{ent.date}</div>
                    </div>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        ent.status === "LEAVE"
                          ? "bg-amber-100 text-amber-800"
                          : ent.status === "COMP_OFF"
                          ? "bg-blue-100 text-blue-700"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {ent.status.replace("_", " ")}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Coverage Gaps Table */}
      <div className="ops-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Workflow className="h-4 w-4 text-blue-600" />
              Brand & Process Coverage Gaps ({analytics.coverageGaps.length})
            </h2>
            <p className="text-xs text-slate-500">
              Click any gap to inspect backup recommendations and resolve it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo("conflicts")}
            className="ops-btn-secondary text-xs"
          >
            Open Conflict Center
          </button>
        </div>

        {analytics.coverageGaps.length === 0 ? (
          <div className="flex items-center gap-2 p-5 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            All required brand/process shifts for the active filters are covered.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Severity</th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Brand & Process</th>
                  <th className="px-4 py-2.5 font-medium">Staffing</th>
                  <th className="px-4 py-2.5 font-medium">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {analytics.coverageGaps.map((gap) => (
                  <tr
                    key={gap.id}
                    onClick={() =>
                      navigateTo("conflicts", {
                        brandId: gap.brandId,
                        processId: gap.processId,
                      })
                    }
                    className="cursor-pointer hover:bg-blue-50/40"
                  >
                    <td className="px-4 py-2.5">
                      <SeverityBadge severity={gap.severity} />
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{gap.date}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {gap.brandId ? brandMap.get(gap.brandId)?.name : ""} ·{" "}
                      {gap.processId ? procMap.get(gap.processId)?.name : ""}
                    </td>
                    <td className="px-4 py-2.5 text-red-700">
                      {gap.actualStaffing}/{gap.requiredStaffing} (deficit {gap.deficit})
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{gap.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
