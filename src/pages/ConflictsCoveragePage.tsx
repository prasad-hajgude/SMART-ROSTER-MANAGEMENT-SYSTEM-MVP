import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, UserPlus, Zap } from "lucide-react";
import { useRoster } from "../context/RosterContext";
import { findBackupCandidates, validateRoster } from "../engine/validator";
import { exportIssuesCsv } from "../utils/csvExport";
import { SeverityBadge } from "../components/StatusBadge";
import type { ConflictType, IssueSeverity } from "../types/roster";

export function ConflictsCoveragePage() {
  const {
    dataset,
    activeMonth,
    currentRoster,
    navFilters,
    assignBackupEmployee,
    simulatePostGenerationOutage,
    generateRosterForMonth,
  } = useRoster();

  const [severityFilter, setSeverityFilter] = useState<IssueSeverity | "ALL">(
    (navFilters.severity as IssueSeverity) ?? "ALL"
  );
  const [brandFilter, setBrandFilter] = useState(navFilters.brandId ?? "ALL");
  const [processFilter, setProcessFilter] = useState(navFilters.processId ?? "ALL");
  const [podFilter, setPodFilter] = useState(navFilters.podId ?? "ALL");
  const [typeFilter, setTypeFilter] = useState<ConflictType | "ALL">("ALL");
  const [dateFilter, setDateFilter] = useState("");

  // Post-generation simulator state
  const [simEmpId, setSimEmpId] = useState("emp-03");
  const [simDate, setSimDate] = useState(`${activeMonth}-17`);
  const [simReason, setSimReason] = useState("Sudden sick leave / post-generation outage");

  useEffect(() => {
    if (navFilters.severity) setSeverityFilter(navFilters.severity as IssueSeverity);
    if (navFilters.brandId) setBrandFilter(navFilters.brandId);
    if (navFilters.processId) setProcessFilter(navFilters.processId);
    if (navFilters.podId) setPodFilter(navFilters.podId);
  }, [navFilters]);

  const liveValidation = useMemo(() => {
    if (!dataset || !currentRoster) return null;
    return validateRoster({
      month: activeMonth,
      entries: currentRoster.entries,
      employees: dataset.employees,
      brands: dataset.brands,
      processes: dataset.processes,
      assignments: dataset.assignments,
      leaves: dataset.leaves,
      holidays: dataset.holidays,
      includePendingLeaves: currentRoster.includePendingLeaves,
    });
  }, [activeMonth, currentRoster, dataset]);

  if (!dataset) return null;

  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
  const brandMap = new Map(dataset.brands.map((b) => [b.id, b]));
  const procMap = new Map(dataset.processes.map((p) => [p.id, p]));

  if (!currentRoster || !liveValidation) {
    return (
      <div className="ops-card p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          No roster generated for {activeMonth}
        </h2>
        <button
          type="button"
          onClick={() => generateRosterForMonth({ month: activeMonth })}
          className="ops-btn-primary mt-4"
        >
          Generate {activeMonth} Roster
        </button>
      </div>
    );
  }

  const filteredIssues = liveValidation.issues.filter((iss) => {
    if (severityFilter !== "ALL" && iss.severity !== severityFilter) return false;
    if (brandFilter !== "ALL" && iss.brandId !== brandFilter) return false;
    if (processFilter !== "ALL" && iss.processId !== processFilter) return false;
    if (typeFilter !== "ALL" && iss.conflictType !== typeFilter) return false;
    if (dateFilter && iss.date !== dateFilter) return false;
    if (podFilter !== "ALL") {
      if (iss.employeeId && empMap.get(iss.employeeId)?.podId !== podFilter) return false;
      if (iss.processId) {
        const procEmpIds = dataset.assignments
          .filter((a) => a.processId === iss.processId && a.active)
          .map((a) => a.employeeId);
        const matchesPod = procEmpIds.some((eid) => empMap.get(eid)?.podId === podFilter);
        if (!matchesPod) return false;
      }
    }
    return true;
  });

  const criticalCount = liveValidation.issues.filter((i) => i.severity === "critical").length;
  const warningCount = liveValidation.issues.filter((i) => i.severity === "warning").length;

  return (
    <div className="space-y-6">
      {/* Post-Generation Change Simulator */}
      <div className="ops-card border-blue-200 bg-blue-50/40 p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Zap className="h-4 w-4 text-blue-600" />
              Post-Generation Change & Impact Simulator
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Simulate an employee becoming unavailable after roster generation, inspect before/after
              coverage across all brands, and preview repairs while preserving unrelated manual edits.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                simulatePostGenerationOutage(
                  "emp-03",
                  `${activeMonth}-17`,
                  "Demo: Single-resource brand specialist (VitaDrop) unavailable"
                )
              }
              className="ops-btn-secondary text-xs"
            >
              Demo 1: Single-Resource Brand Outage (VitaDrop)
            </button>
            <button
              type="button"
              onClick={() =>
                simulatePostGenerationOutage(
                  "emp-16",
                  `${activeMonth}-22`,
                  "Demo: Multi-employee brand specialist (PulseGear Pro CS) unavailable"
                )
              }
              className="ops-btn-secondary text-xs"
            >
              Demo 2: Multi-Employee Brand Outage (PulseGear Pro)
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          <select
            value={simEmpId}
            onChange={(e) => setSimEmpId(e.target.value)}
            className="ops-select text-xs"
          >
            {dataset.employees
              .filter((e) => e.active)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} · {e.fullName}
                </option>
              ))}
          </select>
          <input
            type="date"
            value={simDate}
            onChange={(e) => setSimDate(e.target.value)}
            className="ops-input text-xs"
          />
          <input
            type="text"
            value={simReason}
            onChange={(e) => setSimReason(e.target.value)}
            className="ops-input text-xs"
            placeholder="Reason for outage..."
          />
          <button
            type="button"
            onClick={() => simulatePostGenerationOutage(simEmpId, simDate, simReason)}
            className="ops-btn-primary text-xs"
          >
            Preview Availability Impact
          </button>
        </div>
      </div>

      {/* Filters + Export */}
      <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as IssueSeverity | "ALL")}
            className="ops-select"
          >
            <option value="ALL">All Severities ({liveValidation.issues.length})</option>
            <option value="critical">Critical ({criticalCount})</option>
            <option value="warning">Warning ({warningCount})</option>
            <option value="info">Info</option>
          </select>
          <select
            value={podFilter}
            onChange={(e) => setPodFilter(e.target.value)}
            className="ops-select"
          >
            <option value="ALL">All Pods</option>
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
          >
            <option value="ALL">All Brands</option>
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
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as ConflictType | "ALL")}
            className="ops-select"
          >
            <option value="ALL">All Conflict Types</option>
            <option value="SINGLE_RESOURCE_GAP">Single Resource Gap</option>
            <option value="UNMET_COVERAGE">Unmet Coverage</option>
            <option value="LEAVE_CONFLICT">Leave Conflict</option>
            <option value="COMP_OFF_CONFLICT">Comp-Off Conflict</option>
            <option value="SHIFT_OVERLAP">Shift Overlap</option>
            <option value="CAPACITY_EXCEEDED">Capacity Exceeded</option>
            <option value="PREFERENCE_WEEKLY_OFF">Weekly-Off Preference</option>
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="ops-input w-40"
          />
        </div>

        <button
          type="button"
          onClick={() =>
            exportIssuesCsv({
              month: activeMonth,
              generatedAt: currentRoster.generatedAt,
              rosterStatus: currentRoster.status,
              issues: filteredIssues,
              employees: dataset.employees,
              brands: dataset.brands,
              processes: dataset.processes,
            })
          }
          className="ops-btn-secondary text-xs"
        >
          <Download className="h-3.5 w-3.5" /> Export Issues CSV
        </button>
      </div>

      {/* Issues List with Actionable Backup Resolution */}
      {filteredIssues.length === 0 ? (
        <div className="ops-card flex items-center gap-2 p-6 text-sm text-emerald-700">
          <CheckCircle2 className="h-5 w-5" />
          No validation issues match the selected filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredIssues.map((iss) => {
            const brand = iss.brandId ? brandMap.get(iss.brandId) : undefined;
            const proc = iss.processId ? procMap.get(iss.processId) : undefined;
            const emp = iss.employeeId ? empMap.get(iss.employeeId) : undefined;

            const backups =
              brand && proc && iss.category === "UNMET_STAFFING"
                ? findBackupCandidates({
                    date: iss.date,
                    process: proc,
                    brand,
                    entries: currentRoster.entries,
                    employees: dataset.employees,
                    processes: dataset.processes,
                    assignments: dataset.assignments,
                    leaves: dataset.leaves,
                    includePendingLeaves: currentRoster.includePendingLeaves,
                  })
                : [];

            return (
              <div key={iss.id} className="ops-card p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={iss.severity} />
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {iss.conflictType}
                    </span>
                    <span className="font-semibold text-slate-900">{iss.date}</span>
                    {brand && (
                      <span className="font-medium text-blue-700">
                        {brand.name}
                        {proc ? ` · ${proc.name}` : ""}
                      </span>
                    )}
                    {emp && (
                      <span className="text-slate-600">
                        Employee: {emp.fullName} ({emp.employeeCode})
                      </span>
                    )}
                  </div>
                  {typeof iss.requiredStaffing === "number" && (
                    <div className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-700">
                      Req: {iss.requiredStaffing} · Actual: {iss.actualStaffing} · Deficit:{" "}
                      {iss.deficit}
                    </div>
                  )}
                </div>

                <p className="mt-2 text-sm text-slate-800">{iss.explanation}</p>
                <p className="mt-1 text-slate-600">{iss.suggestedResolution}</p>

                {backups.length > 0 && brand && proc && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-800">
                      <AlertTriangle className="h-3.5 w-3.5 text-blue-600" />
                      Qualified Available Backup Replacements (Top {Math.min(4, backups.length)})
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {backups.slice(0, 4).map((b) => (
                        <div
                          key={b.employeeId}
                          className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">
                              {b.fullName} ({b.employeeCode})
                            </div>
                            <div className="text-[11px] text-slate-500">{b.reason}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              assignBackupEmployee(
                                activeMonth,
                                iss.date,
                                brand.id,
                                proc.id,
                                b.employeeId
                              )
                            }
                            className="ops-btn-primary shrink-0 px-2.5 py-1 text-[11px]"
                          >
                            <UserPlus className="h-3 w-3" /> Assign & Revalidate
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
