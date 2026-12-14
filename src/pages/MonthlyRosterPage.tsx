import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Download, Edit3, ShieldAlert, X } from "lucide-react";
import { useRoster } from "../context/RosterContext";
import {
  expandMonthDates,
  getIsoWeekday,
  getRequiredStaffing,
  isProcessOperatingDay,
} from "../engine/calendar";
import { validateRoster } from "../engine/validator";
import { exportRosterCsv } from "../utils/csvExport";
import {
  PolicyLabel,
  RosterStatusBadge,
  SeverityBadge,
  WEEKDAY_NAMES,
} from "../components/StatusBadge";
import type { RosterEntry, RosterEntryStatus, ValidationIssue } from "../types/roster";

type RosterTab = "company" | "pod" | "brand" | "process" | "employee";

export function MonthlyRosterPage() {
  const {
    dataset,
    activeMonth,
    currentRoster,
    navFilters,
    generateRosterForMonth,
    updateRosterEntry,
  } = useRoster();

  const [tab, setTab] = useState<RosterTab>(navFilters.rosterView ?? "company");
  const [podFilter, setPodFilter] = useState(navFilters.podId ?? "ALL");
  const [brandFilter, setBrandFilter] = useState(navFilters.brandId ?? "ALL");
  const [processFilter, setProcessFilter] = useState(navFilters.processId ?? "ALL");
  const [employeeFilter, setEmployeeFilter] = useState(navFilters.employeeId ?? "ALL");
  const [statusFilter, setStatusFilter] = useState<RosterEntryStatus | "ALL">("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  // Edit modal state
  const [editingEntry, setEditingEntry] = useState<RosterEntry | null>(null);
  const [editStatus, setEditStatus] = useState<RosterEntryStatus>("WORKING");
  const [editProcessIds, setEditProcessIds] = useState<string[]>([]);
  const [editNotes, setEditNotes] = useState("");
  const [confirmMandatoryOverride, setConfirmMandatoryOverride] = useState(false);

  useEffect(() => {
    if (navFilters.rosterView) setTab(navFilters.rosterView);
    if (navFilters.podId) setPodFilter(navFilters.podId);
    if (navFilters.brandId) setBrandFilter(navFilters.brandId);
    if (navFilters.processId) setProcessFilter(navFilters.processId);
    if (navFilters.employeeId) setEmployeeFilter(navFilters.employeeId);
  }, [navFilters]);

  const monthDates = useMemo(() => expandMonthDates(activeMonth), [activeMonth]);

  const validation = useMemo(() => {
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

  // Live pre-save preview inside the Edit Modal
  const editPreviewIssues = useMemo<ValidationIssue[]>(() => {
    if (!dataset || !currentRoster || !editingEntry) return [];
    const candidateProcs = editStatus === "WORKING" ? editProcessIds : [];
    const procMap = new Map(dataset.processes.map((p) => [p.id, p]));
    const candidateBrands = Array.from(
      new Set(candidateProcs.map((pid) => procMap.get(pid)?.brandId).filter(Boolean) as string[])
    );

    const candidateEntry: RosterEntry = {
      ...editingEntry,
      status: editStatus,
      assignedProcessIds: candidateProcs,
      assignedBrandIds: candidateBrands,
      notes: editNotes,
      manualOverride: true,
    };

    const nextEntries = currentRoster.entries.map((e) =>
      e.employeeId === candidateEntry.employeeId && e.date === candidateEntry.date
        ? candidateEntry
        : e
    );

    const check = validateRoster({
      month: activeMonth,
      entries: nextEntries,
      employees: dataset.employees,
      brands: dataset.brands,
      processes: dataset.processes,
      assignments: dataset.assignments,
      leaves: dataset.leaves,
      holidays: dataset.holidays,
      includePendingLeaves: currentRoster.includePendingLeaves,
    });

    return check.issues.filter(
      (i) =>
        i.date === editingEntry.date &&
        (i.employeeId === editingEntry.employeeId ||
          candidateProcs.includes(i.processId ?? "") ||
          editingEntry.assignedProcessIds.includes(i.processId ?? ""))
    );
  }, [activeMonth, currentRoster, dataset, editNotes, editProcessIds, editStatus, editingEntry]);

  if (!dataset) return null;

  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
  const podMap = new Map(dataset.pods.map((p) => [p.id, p]));
  const brandMap = new Map(dataset.brands.map((b) => [b.id, b]));
  const procMap = new Map(dataset.processes.map((p) => [p.id, p]));

  const openEditor = (entry: RosterEntry) => {
    setEditingEntry(entry);
    setEditStatus(entry.status);
    setEditProcessIds([...entry.assignedProcessIds]);
    setEditNotes(entry.notes);
    setConfirmMandatoryOverride(false);
  };

  const handleSaveEdit = () => {
    if (!editingEntry) return;
    const hasCritical = editPreviewIssues.some((i) => i.severity === "critical");
    if (hasCritical && !confirmMandatoryOverride) {
      return;
    }
    const candidateProcs = editStatus === "WORKING" ? editProcessIds : [];
    const candidateBrands = Array.from(
      new Set(candidateProcs.map((pid) => procMap.get(pid)?.brandId).filter(Boolean) as string[])
    );
    updateRosterEntry(activeMonth, {
      ...editingEntry,
      status: editStatus,
      assignedProcessIds: candidateProcs,
      assignedBrandIds: candidateBrands,
      notes: editNotes,
      manualOverride: true,
    });
    setEditingEntry(null);
  };

  if (!currentRoster) {
    return (
      <div className="ops-card p-8 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          No roster generated for {activeMonth}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Generate a monthly roster to inspect company, pod, brand, process, and employee views.
        </p>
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

  const entryByEmpDate = new Map<string, RosterEntry>();
  for (const e of currentRoster.entries) {
    entryByEmpDate.set(`${e.employeeId}::${e.date}`, e);
  }

  const filteredEmployees = dataset.employees.filter((e) => {
    if (podFilter !== "ALL" && e.podId !== podFilter) return false;
    if (employeeFilter !== "ALL" && e.id !== employeeFilter) return false;
    if (brandFilter !== "ALL") {
      const assigned = dataset.assignments.some(
        (a) => a.employeeId === e.id && a.brandId === brandFilter && a.active
      );
      if (!assigned) return false;
    }
    if (processFilter !== "ALL") {
      const assigned = dataset.assignments.some(
        (a) => a.employeeId === e.id && a.processId === processFilter && a.active
      );
      if (!assigned) return false;
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      if (
        !e.fullName.toLowerCase().includes(q) &&
        !e.employeeCode.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const issuesByEmpDate = new Set(
    currentRoster.issues
      .filter((i) => i.severity === "critical" && i.employeeId)
      .map((i) => `${i.employeeId}::${i.date}`)
  );

  const selectedPod =
    podFilter !== "ALL" ? dataset.pods.find((p) => p.id === podFilter) : dataset.pods[0];

  const selectedBrand =
    brandFilter !== "ALL" ? dataset.brands.find((b) => b.id === brandFilter) : dataset.brands[0];

  const selectedProcess =
    processFilter !== "ALL"
      ? dataset.processes.find((p) => p.id === processFilter)
      : dataset.processes[0];

  const selectedEmployee =
    employeeFilter !== "ALL"
      ? dataset.employees.find((e) => e.id === employeeFilter)
      : dataset.employees[0];

  return (
    <div className="space-y-4">
      {/* Sub-navigation + Export */}
      <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["company", "Company-wide"],
              ["pod", "Pod-wise"],
              ["brand", "Brand-wise"],
              ["process", "Process-wise"],
              ["employee", "Employee-wise"],
            ] as Array<[RosterTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === id
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            exportRosterCsv({
              period: currentRoster,
              employees: dataset.employees,
              pods: dataset.pods,
              brands: dataset.brands,
              processes: dataset.processes,
            })
          }
          className="ops-btn-secondary text-xs"
        >
          <Download className="h-3.5 w-3.5" />
          Export Roster CSV
        </button>
      </div>

      {/* Filters */}
      <div className="ops-card flex flex-wrap items-center gap-2.5 p-3">
        <input
          type="search"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search employee name or code..."
          className="ops-input w-56"
        />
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
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as RosterEntryStatus | "ALL")}
          className="ops-select"
        >
          <option value="ALL">All Statuses</option>
          <option value="WORKING">Working</option>
          <option value="WEEKLY_OFF">Weekly Off</option>
          <option value="LEAVE">Leave</option>
          <option value="COMP_OFF">Comp-Off</option>
          <option value="HOLIDAY">Holiday</option>
          <option value="NOT_ASSIGNED">Not Assigned</option>
        </select>
      </div>

      {/* VIEW 1: COMPANY-WIDE */}
      {tab === "company" && (
        <div className="ops-card overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-2.5 text-xs text-slate-600">
            Click any cell to edit schedule, assign replacement, or override weekly off. Showing{" "}
            <strong>{filteredEmployees.length}</strong> employees across {monthDates.length} days.
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="sticky left-0 z-10 min-w-[200px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left font-semibold">
                    Employee (Grouped by Pod)
                  </th>
                  {monthDates.map((d) => {
                    const wd = getIsoWeekday(d);
                    return (
                      <th
                        key={d}
                        className={`min-w-[68px] border-b border-r border-slate-200 px-1.5 py-1.5 text-center font-medium ${
                          wd === 0 ? "bg-slate-100" : ""
                        }`}
                      >
                        <div>{d.slice(8)}</div>
                        <div className="text-[10px] text-slate-400">{WEEKDAY_NAMES[wd]}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {dataset.pods.map((pod) => {
                  const podEmps = filteredEmployees.filter((e) => e.podId === pod.id);
                  if (podEmps.length === 0) return null;
                  return (
                    <>
                      <tr key={`hdr-${pod.id}`} className="bg-slate-100/80">
                        <td
                          colSpan={monthDates.length + 1}
                          className="border-b border-slate-200 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700"
                        >
                          {pod.name} ({podEmps.length}) · Lead:{" "}
                          {pod.leadEmployeeId
                            ? empMap.get(pod.leadEmployeeId)?.fullName ?? "Unassigned"
                            : "Unassigned"}
                        </td>
                      </tr>
                      {podEmps.map((emp) => (
                        <tr key={emp.id} className="hover:bg-blue-50/20">
                          <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-3 py-2">
                            <div className="font-medium text-slate-900">{emp.fullName}</div>
                            <div className="text-[11px] text-slate-500">
                              {emp.employeeCode}
                              {emp.isPodLead ? " · Pod Lead" : ""}
                              {!emp.active ? " · Inactive" : ""}
                            </div>
                          </td>
                          {monthDates.map((d) => {
                            const ent = entryByEmpDate.get(`${emp.id}::${d}`);
                            if (!ent) {
                              return (
                                <td key={d} className="border-b border-r border-slate-100 p-1 text-center text-slate-300">
                                  —
                                </td>
                              );
                            }
                            const dimmed = statusFilter !== "ALL" && ent.status !== statusFilter;
                            const hasConflict = issuesByEmpDate.has(`${emp.id}::${d}`);
                            const brandTags = ent.assignedBrandIds
                              .map((bid) => brandMap.get(bid)?.code ?? bid)
                              .join(",");
                            return (
                              <td
                                key={d}
                                className={`border-b border-r border-slate-100 p-1 text-center align-top ${
                                  hasConflict ? "bg-red-50" : ""
                                } ${dimmed ? "opacity-25" : ""}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEditor(ent)}
                                  className="flex w-full flex-col items-center gap-0.5 rounded p-0.5 hover:bg-blue-50"
                                  title={`${emp.fullName} · ${d} · ${ent.status}`}
                                >
                                  <RosterStatusBadge status={ent.status} compact />
                                  {brandTags && (
                                    <span className="max-w-[60px] truncate text-[10px] font-medium text-slate-600">
                                      {brandTags}
                                    </span>
                                  )}
                                  {ent.manualOverride && (
                                    <span className="text-[9px] text-blue-600">edited</span>
                                  )}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: POD-WISE */}
      {tab === "pod" && selectedPod && (
        <div className="space-y-4">
          <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{selectedPod.name}</h2>
              <p className="text-xs text-slate-500">
                Pod Lead:{" "}
                <strong>
                  {selectedPod.leadEmployeeId
                    ? empMap.get(selectedPod.leadEmployeeId)?.fullName
                    : "None"}
                </strong>{" "}
                · {selectedPod.description}
              </p>
            </div>
            <select
              value={selectedPod.id}
              onChange={(e) => setPodFilter(e.target.value)}
              className="ops-select"
            >
              {dataset.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="ops-card overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Employee</th>
                  <th className="px-3 py-2 text-left font-semibold">Assigned Brands</th>
                  <th className="px-3 py-2 text-center font-semibold">Workdays</th>
                  <th className="px-3 py-2 text-center font-semibold">Weekly Offs</th>
                  <th className="px-3 py-2 text-center font-semibold">Leaves/Comp</th>
                  <th className="px-3 py-2 text-center font-semibold">Conflicts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {dataset.employees
                  .filter((e) => e.podId === selectedPod.id)
                  .map((emp) => {
                    const empEntries = currentRoster.entries.filter((x) => x.employeeId === emp.id);
                    const work = empEntries.filter((x) => x.status === "WORKING").length;
                    const off = empEntries.filter((x) => x.status === "WEEKLY_OFF").length;
                    const lve = empEntries.filter(
                      (x) => x.status === "LEAVE" || x.status === "COMP_OFF"
                    ).length;
                    const conflicts = currentRoster.issues.filter(
                      (i) => i.employeeId === emp.id && i.severity === "critical"
                    ).length;
                    const empBrands = Array.from(
                      new Set(
                        dataset.assignments
                          .filter((a) => a.employeeId === emp.id && a.active)
                          .map((a) => brandMap.get(a.brandId)?.name ?? a.brandId)
                      )
                    );
                    return (
                      <tr key={emp.id}>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">
                            {emp.fullName}{" "}
                            {emp.isPodLead && (
                              <span className="ml-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-700">
                                Lead
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">{emp.employeeCode}</div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {empBrands.length > 0 ? empBrands.join(", ") : "Reserve / Unassigned"}
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-emerald-700">
                          {work} / {emp.maxWorkingDaysPerMonth ?? 26}
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-700">{off}</td>
                        <td className="px-3 py-2.5 text-center text-amber-700">{lve}</td>
                        <td className="px-3 py-2.5 text-center">
                          {conflicts > 0 ? (
                            <span className="rounded bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                              {conflicts}
                            </span>
                          ) : (
                            <span className="text-emerald-600">0</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: BRAND-WISE */}
      {tab === "brand" && selectedBrand && (
        <div className="space-y-4">
          <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {selectedBrand.name} ({selectedBrand.code})
              </h2>
              <p className="text-xs text-slate-500">{selectedBrand.notes}</p>
            </div>
            <select
              value={selectedBrand.id}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="ops-select"
            >
              {dataset.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {dataset.processes
            .filter((p) => p.brandId === selectedBrand.id)
            .map((proc) => {
              const slots =
                validation?.coverageSlots.filter((s) => s.processId === proc.id) ?? [];
              const assignedEmps = dataset.assignments
                .filter((a) => a.processId === proc.id && a.active)
                .map((a) => empMap.get(a.employeeId)?.fullName ?? a.employeeId);

              return (
                <div key={proc.id} className="ops-card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                    <div>
                      <span className="text-sm font-semibold text-slate-900">{proc.name}</span>
                      <span className="ml-2 text-xs text-slate-500">
                        Assigned: {assignedEmps.join(", ") || "None"}
                      </span>
                    </div>
                    <PolicyLabel policy={proc.operatingPolicy} />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full border-collapse text-center text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="border-b border-r border-slate-200 px-2 py-1.5 text-left">
                            Metric
                          </th>
                          {monthDates.map((d) => (
                            <th
                              key={d}
                              className="min-w-[56px] border-b border-r border-slate-200 px-1 py-1.5"
                            >
                              {d.slice(8)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border-b border-r border-slate-200 px-2 py-2 text-left font-medium text-slate-700">
                            Req / Act
                          </td>
                          {slots.map((s) => (
                            <td
                              key={s.date}
                              className={`border-b border-r border-slate-100 px-1 py-2 font-medium ${
                                !s.operating
                                  ? "bg-slate-50 text-slate-400"
                                  : s.deficit > 0
                                  ? "bg-red-50 text-red-700"
                                  : "bg-emerald-50/60 text-emerald-700"
                              }`}
                            >
                              {!s.operating ? "Off" : `${s.actualStaffing}/${s.requiredStaffing}`}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* VIEW 4: PROCESS-WISE */}
      {tab === "process" && selectedProcess && (
        <div className="space-y-4">
          <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {brandMap.get(selectedProcess.brandId)?.name} — {selectedProcess.name}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <PolicyLabel policy={selectedProcess.operatingPolicy} />
                <span>
                  Shift: {selectedProcess.shift} ({selectedProcess.shiftStart}–{selectedProcess.shiftEnd})
                </span>
                <span>Default Min Staffing: {selectedProcess.minStaffing}</span>
              </div>
            </div>
            <select
              value={selectedProcess.id}
              onChange={(e) => setProcessFilter(e.target.value)}
              className="ops-select"
            >
              {dataset.processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {brandMap.get(p.brandId)?.code} · {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="ops-card overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Date</th>
                  <th className="px-3 py-2 text-left font-medium">Operating</th>
                  <th className="px-3 py-2 text-center font-medium">Required</th>
                  <th className="px-3 py-2 text-center font-medium">Actual</th>
                  <th className="px-3 py-2 text-left font-medium">Scheduled Employees</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {monthDates.map((d) => {
                  const operating = isProcessOperatingDay(selectedProcess, d, dataset.holidays);
                  const req = getRequiredStaffing(selectedProcess, d, dataset.holidays);
                  const slot = validation?.coverageSlots.find(
                    (s) => s.processId === selectedProcess.id && s.date === d
                  );
                  const act = slot?.actualStaffing ?? 0;
                  const empNames = (slot?.assignedEmployeeIds ?? [])
                    .map((id) => empMap.get(id)?.fullName ?? id)
                    .join(", ");
                  return (
                    <tr key={d}>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        {d} ({WEEKDAY_NAMES[getIsoWeekday(d)]})
                      </td>
                      <td className="px-3 py-2">{operating ? "Open" : "Closed"}</td>
                      <td className="px-3 py-2 text-center">{req}</td>
                      <td className="px-3 py-2 text-center font-medium">{act}</td>
                      <td className="px-3 py-2 text-slate-600">{empNames || "—"}</td>
                      <td className="px-3 py-2">
                        {!operating ? (
                          <span className="text-slate-400">Closed</span>
                        ) : act < req ? (
                          <span className="rounded bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                            Deficit ({req - act})
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">
                            Covered
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 5: EMPLOYEE-WISE */}
      {tab === "employee" && selectedEmployee && (
        <div className="space-y-4">
          <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {selectedEmployee.fullName} ({selectedEmployee.employeeCode})
              </h2>
              <p className="text-xs text-slate-500">
                Pod: {podMap.get(selectedEmployee.podId)?.name} · Skills:{" "}
                {selectedEmployee.skills.join(", ")} · Pref Off:{" "}
                {selectedEmployee.weeklyOffPreference !== null
                  ? WEEKDAY_NAMES[selectedEmployee.weeklyOffPreference]
                  : "None"}
              </p>
            </div>
            <select
              value={selectedEmployee.id}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="ops-select"
            >
              {dataset.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} · {e.fullName}
                </option>
              ))}
            </select>
          </div>

          <div className="ops-card overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Date</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">Brands / Processes</th>
                  <th className="px-3 py-2 text-left font-medium">Notes</th>
                  <th className="px-3 py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {currentRoster.entries
                  .filter((e) => e.employeeId === selectedEmployee.id)
                  .map((ent) => (
                    <tr key={ent.id}>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        {ent.date} ({WEEKDAY_NAMES[getIsoWeekday(ent.date)]})
                      </td>
                      <td className="px-3 py-2">
                        <RosterStatusBadge status={ent.status} />
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {ent.assignedProcessIds
                          .map((pid) => {
                            const p = procMap.get(pid);
                            return p ? `${brandMap.get(p.brandId)?.name} (${p.name})` : pid;
                          })
                          .join(", ") || "—"}
                      </td>
                      <td className="px-3 py-2 text-slate-500">
                        {ent.notes || (ent.manualOverride ? "Manual edit" : "—")}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => openEditor(ent)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3 w-3" /> Edit
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Roster Entry Editor Modal */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Edit Roster Entry — {empMap.get(editingEntry.employeeId)?.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  Date: {editingEntry.date} ({WEEKDAY_NAMES[getIsoWeekday(editingEntry.date)]})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => {
                    setEditStatus(e.target.value as RosterEntryStatus);
                    setConfirmMandatoryOverride(false);
                  }}
                  className="ops-select w-full"
                >
                  <option value="WORKING">WORKING</option>
                  <option value="WEEKLY_OFF">WEEKLY_OFF</option>
                  <option value="LEAVE">LEAVE</option>
                  <option value="COMP_OFF">COMP_OFF</option>
                  <option value="HOLIDAY">HOLIDAY</option>
                  <option value="NOT_ASSIGNED">NOT_ASSIGNED</option>
                </select>
              </div>

              {editStatus === "WORKING" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Assigned Brand / Processes
                  </label>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5 text-xs">
                    {dataset.processes.map((proc) => {
                      const brand = brandMap.get(proc.brandId);
                      const checked = editProcessIds.includes(proc.id);
                      const isAssignedToEmp = dataset.assignments.some(
                        (a) =>
                          a.employeeId === editingEntry.employeeId &&
                          a.processId === proc.id &&
                          a.active
                      );
                      return (
                        <label
                          key={proc.id}
                          className="flex cursor-pointer items-center justify-between rounded px-2 py-1 hover:bg-slate-50"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setConfirmMandatoryOverride(false);
                                if (e.target.checked) {
                                  setEditProcessIds([...editProcessIds, proc.id]);
                                } else {
                                  setEditProcessIds(editProcessIds.filter((id) => id !== proc.id));
                                }
                              }}
                            />
                            <span className="font-medium text-slate-800">
                              {brand?.name} · {proc.name}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] ${
                              isAssignedToEmp ? "text-emerald-600" : "text-slate-400"
                            }`}
                          >
                            {isAssignedToEmp ? "Assigned" : "Not assigned"}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="ops-input"
                  placeholder="Reason for manual edit..."
                />
              </div>

              {/* Live Pre-Save Validation Preview */}
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-semibold text-slate-800">
                  Live Validation Preview ({editPreviewIssues.length} issue(s))
                </div>
                {editPreviewIssues.length === 0 ? (
                  <p className="text-xs text-emerald-700">
                    No conflicts detected for this date/employee edit.
                  </p>
                ) : (
                  <div className="max-h-36 space-y-1.5 overflow-y-auto">
                    {editPreviewIssues.map((iss) => (
                      <div key={iss.id} className="rounded border border-slate-200 bg-white p-2 text-xs">
                        <div className="flex items-center gap-1.5">
                          <SeverityBadge severity={iss.severity} />
                          <span className="font-medium text-slate-800">{iss.conflictType}</span>
                        </div>
                        <p className="mt-1 text-slate-600">{iss.explanation}</p>
                      </div>
                    ))}
                  </div>
                )}

                {editPreviewIssues.some((i) => i.severity === "critical") && (
                  <label className="mt-2 flex items-start gap-2 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                    <input
                      type="checkbox"
                      checked={confirmMandatoryOverride}
                      onChange={(e) => setConfirmMandatoryOverride(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <ShieldAlert className="mr-1 inline h-3.5 w-3.5" />
                      I understand this edit creates a mandatory conflict / coverage gap and want to
                      apply it anyway.
                    </span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="ops-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  editPreviewIssues.some((i) => i.severity === "critical") &&
                  !confirmMandatoryOverride
                }
                onClick={handleSaveEdit}
                className={
                  editPreviewIssues.some((i) => i.severity === "critical")
                    ? "ops-btn-danger"
                    : "ops-btn-primary"
                }
              >
                {editPreviewIssues.some((i) => i.severity === "critical") ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" /> Confirm & Save with Conflict
                  </>
                ) : (
                  "Save & Revalidate"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
