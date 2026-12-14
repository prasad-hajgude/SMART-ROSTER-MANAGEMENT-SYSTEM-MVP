import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_MONTH } from "../data/seedData";
import { analyzePostGenerationChange } from "../engine/impactAnalyzer";
import { generateMonthlyRoster } from "../engine/scheduler";
import { validateRoster } from "../engine/validator";
import {
  loadDataset,
  resetLocalDataset,
  saveLocalDataset,
  syncDatasetToSupabase,
  type PersistenceStatus,
} from "../services/storage";
import type {
  Assignment,
  Brand,
  Employee,
  ImpactPreview,
  LeaveRequest,
  Pod,
  ProcessConfig,
  PublicHoliday,
  RosterEntry,
  RosterPeriod,
  SchedulingDataset,
} from "../types/roster";

export type NavSection =
  | "dashboard"
  | "roster"
  | "employees"
  | "brands"
  | "pods"
  | "leaves"
  | "conflicts"
  | "settings";

export interface NavFilters {
  podId?: string;
  brandId?: string;
  processId?: string;
  employeeId?: string;
  severity?: string;
  rosterView?: "company" | "pod" | "brand" | "process" | "employee";
}

export interface PendingImpactWorkflow {
  preview: ImpactPreview;
  mode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL";
  pendingDataset: SchedulingDataset;
  auditSummary: string;
  buildPreview: (mode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL") => ImpactPreview;
}

interface ToastMessage {
  id: number;
  type: "success" | "warning" | "error";
  text: string;
}

interface RosterContextValue {
  dataset: SchedulingDataset | null;
  loading: boolean;
  persistenceStatus: PersistenceStatus;
  activeMonth: string;
  setActiveMonth: (month: string) => void;
  activeNav: NavSection;
  navFilters: NavFilters;
  navigateTo: (section: NavSection, filters?: NavFilters) => void;
  currentRoster: RosterPeriod | undefined;
  toast: ToastMessage | null;
  dismissToast: () => void;
  notify: (type: ToastMessage["type"], text: string) => void;
  pendingImpact: PendingImpactWorkflow | null;
  switchPendingImpactMode: (mode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL") => void;
  confirmPendingImpact: () => void;
  cancelPendingImpact: () => void;

  // Actions
  generateRosterForMonth: (options?: {
    month?: string;
    includePendingLeaves?: boolean;
    preserveManualEdits?: boolean;
  }) => void;
  updateRosterEntry: (month: string, entry: RosterEntry) => void;
  assignBackupEmployee: (
    month: string,
    date: string,
    brandId: string,
    processId: string,
    employeeId: string
  ) => void;
  upsertEmployee: (employee: Employee, triggerImpactCheck?: boolean) => void;
  toggleEmployeeActive: (employeeId: string) => void;
  upsertBrand: (brand: Brand) => void;
  upsertProcess: (process: ProcessConfig) => void;
  upsertPod: (pod: Pod) => void;
  upsertAssignment: (assignment: Assignment) => void;
  toggleAssignmentActive: (assignmentId: string) => void;
  upsertLeaveRequest: (leave: LeaveRequest) => void;
  updateLeaveStatus: (leaveId: string, status: LeaveRequest["status"]) => void;
  upsertHoliday: (holiday: PublicHoliday) => void;
  deleteHoliday: (holidayId: string) => void;
  simulatePostGenerationOutage: (
    employeeId: string,
    date: string,
    reason: string
  ) => void;
  resetDemo: () => void;
}

const RosterContext = createContext<RosterContextValue | null>(null);

export function RosterProvider({ children }: { children: React.ReactNode }) {
  const [dataset, setDataset] = useState<SchedulingDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>({
    mode: "local_demo",
    label: "Loading...",
  });
  const [activeMonth, setActiveMonth] = useState(DEFAULT_MONTH);
  const [activeNav, setActiveNav] = useState<NavSection>("dashboard");
  const [navFilters, setNavFilters] = useState<NavFilters>({});
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pendingImpact, setPendingImpact] = useState<PendingImpactWorkflow | null>(null);

  useEffect(() => {
    let mounted = true;
    loadDataset().then(({ dataset: loaded, status }) => {
      if (!mounted) return;
      setDataset(loaded);
      setPersistenceStatus(status);
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const notify = useCallback((type: ToastMessage["type"], text: string) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const persist = useCallback((next: SchedulingDataset) => {
    setDataset(next);
    saveLocalDataset(next);
    void syncDatasetToSupabase(next);
  }, []);

  const addAudit = (
    ds: SchedulingDataset,
    action: string,
    summary: string,
    details = ""
  ): SchedulingDataset["auditLog"] => [
    {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      action,
      actor: "Operations Manager",
      summary,
      details,
    },
    ...ds.auditLog.slice(0, 99),
  ];

  const navigateTo = useCallback((section: NavSection, filters: NavFilters = {}) => {
    setActiveNav(section);
    setNavFilters(filters);
  }, []);

  const currentRoster = dataset?.rosters[activeMonth];

  const generateRosterForMonth = useCallback(
    (opts?: {
      month?: string;
      includePendingLeaves?: boolean;
      preserveManualEdits?: boolean;
    }) => {
      if (!dataset) return;
      const month = opts?.month ?? activeMonth;
      const includePending = opts?.includePendingLeaves ?? false;
      const preserveManual = opts?.preserveManualEdits ?? true;
      const existing = dataset.rosters[month]?.entries ?? [];

      const { period, validation } = generateMonthlyRoster({
        employees: dataset.employees,
        brands: dataset.brands,
        processes: dataset.processes,
        assignments: dataset.assignments,
        leaves: dataset.leaves,
        holidays: dataset.holidays,
        options: {
          month,
          includePendingLeaves: includePending,
          preserveManualEdits: preserveManual,
          existingEntries: existing,
        },
      });

      const criticalCount = validation.issues.filter((i) => i.severity === "critical").length;
      const next: SchedulingDataset = {
        ...dataset,
        rosters: { ...dataset.rosters, [month]: period },
        auditLog: addAudit(
          dataset,
          "ROSTER_GENERATED",
          `Generated ${month} roster (${validation.coveragePercentage}% coverage, ${criticalCount} critical conflict(s)).`,
          includePending ? "Included pending leave requests as scenario preview." : ""
        ),
      };

      persist(next);
      if (criticalCount > 0) {
        notify(
          "warning",
          `Generated ${month} roster with ${criticalCount} critical conflict(s) requiring review.`
        );
      } else {
        notify("success", `Generated ${month} roster with 100% coverage and zero critical conflicts.`);
      }
    },
    [activeMonth, dataset, notify, persist]
  );

  const updateRosterEntry = useCallback(
    (month: string, updatedEntry: RosterEntry) => {
      if (!dataset) return;
      const period = dataset.rosters[month];
      if (!period) return;

      const updatedEntries = period.entries.map((e) =>
        e.employeeId === updatedEntry.employeeId && e.date === updatedEntry.date
          ? { ...updatedEntry, manualOverride: true }
          : e
      );

      const validation = validateRoster({
        month,
        entries: updatedEntries,
        employees: dataset.employees,
        brands: dataset.brands,
        processes: dataset.processes,
        assignments: dataset.assignments,
        leaves: dataset.leaves,
        holidays: dataset.holidays,
        includePendingLeaves: period.includePendingLeaves,
      });

      const criticalCount = validation.issues.filter((i) => i.severity === "critical").length;
      const updatedPeriod: RosterPeriod = {
        ...period,
        status: criticalCount > 0 ? "DRAFT" : "VALIDATED",
        entries: updatedEntries,
        issues: validation.issues,
      };

      const empName =
        dataset.employees.find((e) => e.id === updatedEntry.employeeId)?.fullName ??
        updatedEntry.employeeId;

      const next: SchedulingDataset = {
        ...dataset,
        rosters: { ...dataset.rosters, [month]: updatedPeriod },
        auditLog: addAudit(
          dataset,
          "MANUAL_ROSTER_EDIT",
          `Updated ${empName} on ${updatedEntry.date} to ${updatedEntry.status}.`,
          `Post-edit critical issues: ${criticalCount}`
        ),
      };
      persist(next);
      notify(
        criticalCount > 0 ? "warning" : "success",
        `Saved edit for ${empName} (${updatedEntry.date}). ${
          criticalCount > 0 ? `${criticalCount} critical issue(s) active.` : "All critical checks pass."
        }`
      );
    },
    [dataset, notify, persist]
  );

  const assignBackupEmployee = useCallback(
    (
      month: string,
      date: string,
      brandId: string,
      processId: string,
      employeeId: string
    ) => {
      if (!dataset) return;
      const period = dataset.rosters[month];
      if (!period) return;

      const proc = dataset.processes.find((p) => p.id === processId);
      const emp = dataset.employees.find((e) => e.id === employeeId);
      if (!proc || !emp) return;

      // Ensure an active assignment exists for validation eligibility
      let nextAssignments = dataset.assignments;
      const hasActiveAsg = dataset.assignments.some(
        (a) => a.employeeId === employeeId && a.processId === processId && a.active
      );
      if (!hasActiveAsg) {
        nextAssignments = [
          ...dataset.assignments,
          {
            id: `asg-bkp-${Date.now()}`,
            employeeId,
            brandId,
            processId,
            effectiveFrom: `${month}-01`,
            effectiveTo: null,
            active: true,
            allocationPercentage: 25,
            primaryAssignment: false,
          },
        ];
      }

      const updatedEntries = period.entries.map((ent) => {
        if (ent.employeeId !== employeeId || ent.date !== date) return ent;
        const procs = ent.status === "WORKING" ? [...ent.assignedProcessIds] : [];
        const brands = ent.status === "WORKING" ? [...ent.assignedBrandIds] : [];
        if (!procs.includes(processId)) procs.push(processId);
        if (!brands.includes(brandId)) brands.push(brandId);
        return {
          ...ent,
          status: "WORKING" as const,
          assignedProcessIds: procs,
          assignedBrandIds: brands,
          shift: ent.shift ?? proc.shift,
          notes: `Backup assigned for ${proc.name}`,
          manualOverride: true,
        };
      });

      const validation = validateRoster({
        month,
        entries: updatedEntries,
        employees: dataset.employees,
        brands: dataset.brands,
        processes: dataset.processes,
        assignments: nextAssignments,
        leaves: dataset.leaves,
        holidays: dataset.holidays,
        includePendingLeaves: period.includePendingLeaves,
      });

      const criticalCount = validation.issues.filter((i) => i.severity === "critical").length;
      const updatedPeriod: RosterPeriod = {
        ...period,
        status: criticalCount > 0 ? "DRAFT" : "VALIDATED",
        entries: updatedEntries,
        issues: validation.issues,
      };

      const next: SchedulingDataset = {
        ...dataset,
        assignments: nextAssignments,
        rosters: { ...dataset.rosters, [month]: updatedPeriod },
        auditLog: addAudit(
          dataset,
          "BACKUP_ASSIGNED",
          `Assigned backup ${emp.fullName} to ${proc.name} on ${date}.`,
          `Remaining critical issues: ${criticalCount}`
        ),
      };

      persist(next);
      notify("success", `Assigned ${emp.fullName} as backup on ${date} and revalidated roster.`);
    },
    [dataset, notify, persist]
  );

  const launchImpactWorkflow = useCallback(
    (
      nextDatasetWithoutRoster: SchedulingDataset,
      changeDescription: string,
      updatedEmployees?: Employee[],
      updatedLeaves?: LeaveRequest[]
    ) => {
      if (!dataset) return;
      const period = dataset.rosters[activeMonth];
      if (!period) {
        persist(nextDatasetWithoutRoster);
        notify("success", changeDescription);
        return;
      }

      const buildPreview = (mode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL") =>
        analyzePostGenerationChange({
          period,
          employees: dataset.employees,
          brands: dataset.brands,
          processes: dataset.processes,
          assignments: dataset.assignments,
          leaves: dataset.leaves,
          holidays: dataset.holidays,
          updatedEmployees: updatedEmployees ?? nextDatasetWithoutRoster.employees,
          updatedLeaves: updatedLeaves ?? nextDatasetWithoutRoster.leaves,
          repairMode: mode,
          changeDescription,
        });

      const defaultMode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL" = "VALIDATE_ONLY";
      const preview = buildPreview(defaultMode);
      setPendingImpact({
        preview,
        mode: defaultMode,
        pendingDataset: nextDatasetWithoutRoster,
        auditSummary: changeDescription,
        buildPreview,
      });
    },
    [activeMonth, dataset, notify, persist]
  );

  const switchPendingImpactMode = useCallback(
    (mode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL") => {
      if (!pendingImpact) return;
      const preview = pendingImpact.buildPreview(mode);
      setPendingImpact({ ...pendingImpact, mode, preview });
    },
    [pendingImpact]
  );

  const confirmPendingImpact = useCallback(() => {
    if (!pendingImpact || !dataset) return;
    const period = dataset.rosters[activeMonth];
    const { preview, pendingDataset, auditSummary } = pendingImpact;
    const criticalCount = preview.after.criticalIssues;

    const updatedRoster: RosterPeriod | undefined = period
      ? {
          ...period,
          status: criticalCount > 0 ? "DRAFT" : "VALIDATED",
          entries: preview.proposedEntries,
          issues: preview.remainingIssues,
        }
      : undefined;

    const next: SchedulingDataset = {
      ...pendingDataset,
      rosters: updatedRoster
        ? { ...pendingDataset.rosters, [activeMonth]: updatedRoster }
        : pendingDataset.rosters,
      auditLog: addAudit(
        pendingDataset,
        "POST_GEN_CHANGE_APPLIED",
        auditSummary,
        `Coverage: ${preview.before.coveragePct}% -> ${preview.after.coveragePct}%, critical issues: ${criticalCount}`
      ),
    };

    persist(next);
    setPendingImpact(null);
    notify(
      criticalCount > 0 ? "warning" : "success",
      criticalCount > 0
        ? `Change applied. ${criticalCount} unresolved critical conflict(s) flagged.`
        : "Change applied with zero critical conflicts."
    );
  }, [activeMonth, dataset, notify, pendingImpact, persist]);

  const cancelPendingImpact = useCallback(() => {
    setPendingImpact(null);
  }, []);

  const upsertEmployee = useCallback(
    (employee: Employee, triggerImpactCheck = false) => {
      if (!dataset) return;
      const exists = dataset.employees.some((e) => e.id === employee.id);
      const nextEmployees = exists
        ? dataset.employees.map((e) => (e.id === employee.id ? employee : e))
        : [...dataset.employees, employee];

      const next: SchedulingDataset = {
        ...dataset,
        employees: nextEmployees,
        auditLog: addAudit(
          dataset,
          exists ? "EMPLOYEE_UPDATED" : "EMPLOYEE_CREATED",
          `${exists ? "Updated" : "Added"} employee ${employee.fullName} (${employee.employeeCode}).`
        ),
      };

      if (triggerImpactCheck && dataset.rosters[activeMonth]) {
        launchImpactWorkflow(
          next,
          `Updated availability/status for ${employee.fullName} (${employee.employeeCode})`,
          nextEmployees,
          dataset.leaves
        );
      } else {
        persist(next);
        notify("success", `${exists ? "Updated" : "Created"} employee ${employee.fullName}.`);
      }
    },
    [activeMonth, dataset, launchImpactWorkflow, notify, persist]
  );

  const toggleEmployeeActive = useCallback(
    (employeeId: string) => {
      if (!dataset) return;
      const emp = dataset.employees.find((e) => e.id === employeeId);
      if (!emp) return;
      upsertEmployee({ ...emp, active: !emp.active }, true);
    },
    [dataset, upsertEmployee]
  );

  const upsertBrand = useCallback(
    (brand: Brand) => {
      if (!dataset) return;
      const exists = dataset.brands.some((b) => b.id === brand.id);
      const nextBrands = exists
        ? dataset.brands.map((b) => (b.id === brand.id ? brand : b))
        : [...dataset.brands, brand];
      persist({
        ...dataset,
        brands: nextBrands,
        auditLog: addAudit(dataset, exists ? "BRAND_UPDATED" : "BRAND_CREATED", `${exists ? "Updated" : "Created"} brand ${brand.name}.`),
      });
      notify("success", `${exists ? "Updated" : "Created"} brand ${brand.name}.`);
    },
    [dataset, notify, persist]
  );

  const upsertProcess = useCallback(
    (process: ProcessConfig) => {
      if (!dataset) return;
      const exists = dataset.processes.some((p) => p.id === process.id);
      const nextProcesses = exists
        ? dataset.processes.map((p) => (p.id === process.id ? process : p))
        : [...dataset.processes, process];
      persist({
        ...dataset,
        processes: nextProcesses,
        auditLog: addAudit(dataset, exists ? "PROCESS_UPDATED" : "PROCESS_CREATED", `${exists ? "Updated" : "Created"} process ${process.name}.`),
      });
      notify("success", `${exists ? "Updated" : "Created"} process ${process.name}.`);
    },
    [dataset, notify, persist]
  );

  const upsertPod = useCallback(
    (pod: Pod) => {
      if (!dataset) return;
      const exists = dataset.pods.some((p) => p.id === pod.id);
      const nextPods = exists
        ? dataset.pods.map((p) => (p.id === pod.id ? pod : p))
        : [...dataset.pods, pod];
      const nextEmployees = dataset.employees.map((e) =>
        e.podId === pod.id ? { ...e, isPodLead: e.id === pod.leadEmployeeId } : e
      );
      persist({
        ...dataset,
        pods: nextPods,
        employees: nextEmployees,
        auditLog: addAudit(dataset, exists ? "POD_UPDATED" : "POD_CREATED", `${exists ? "Updated" : "Created"} pod ${pod.name}.`),
      });
      notify("success", `${exists ? "Updated" : "Created"} pod ${pod.name}.`);
    },
    [dataset, notify, persist]
  );

  const upsertAssignment = useCallback(
    (assignment: Assignment) => {
      if (!dataset) return;
      const exists = dataset.assignments.some((a) => a.id === assignment.id);
      const nextAsgs = exists
        ? dataset.assignments.map((a) => (a.id === assignment.id ? assignment : a))
        : [...dataset.assignments, assignment];
      persist({
        ...dataset,
        assignments: nextAsgs,
        auditLog: addAudit(dataset, exists ? "ASSIGNMENT_UPDATED" : "ASSIGNMENT_CREATED", `Saved assignment ${assignment.id}.`),
      });
      notify("success", "Saved resource assignment.");
    },
    [dataset, notify, persist]
  );

  const toggleAssignmentActive = useCallback(
    (assignmentId: string) => {
      if (!dataset) return;
      const nextAsgs = dataset.assignments.map((a) =>
        a.id === assignmentId ? { ...a, active: !a.active } : a
      );
      persist({
        ...dataset,
        assignments: nextAsgs,
        auditLog: addAudit(dataset, "ASSIGNMENT_TOGGLED", `Toggled assignment ${assignmentId}.`),
      });
      notify("success", "Updated assignment status.");
    },
    [dataset, notify, persist]
  );

  const upsertLeaveRequest = useCallback(
    (leave: LeaveRequest) => {
      if (!dataset) return;
      const exists = dataset.leaves.some((l) => l.id === leave.id);
      const nextLeaves = exists
        ? dataset.leaves.map((l) => (l.id === leave.id ? leave : l))
        : [...dataset.leaves, leave];

      const next: SchedulingDataset = {
        ...dataset,
        leaves: nextLeaves,
        auditLog: addAudit(
          dataset,
          exists ? "LEAVE_UPDATED" : "LEAVE_CREATED",
          `${leave.leaveType} (${leave.status}) for ${leave.employeeId} (${leave.startDate}..${leave.endDate}).`
        ),
      };

      const empName =
        dataset.employees.find((e) => e.id === leave.employeeId)?.fullName ?? leave.employeeId;

      if (leave.status === "APPROVED" && dataset.rosters[activeMonth]) {
        launchImpactWorkflow(
          next,
          `Approved ${leave.leaveType} for ${empName} (${leave.startDate} to ${leave.endDate})`,
          dataset.employees,
          nextLeaves
        );
      } else {
        persist(next);
        notify("success", `Saved leave request for ${empName}.`);
      }
    },
    [activeMonth, dataset, launchImpactWorkflow, notify, persist]
  );

  const updateLeaveStatus = useCallback(
    (leaveId: string, status: LeaveRequest["status"]) => {
      if (!dataset) return;
      const target = dataset.leaves.find((l) => l.id === leaveId);
      if (!target) return;
      upsertLeaveRequest({ ...target, status });
    },
    [dataset, upsertLeaveRequest]
  );

  const upsertHoliday = useCallback(
    (holiday: PublicHoliday) => {
      if (!dataset) return;
      const exists = dataset.holidays.some((h) => h.id === holiday.id);
      const nextHols = exists
        ? dataset.holidays.map((h) => (h.id === holiday.id ? holiday : h))
        : [...dataset.holidays, holiday];
      persist({
        ...dataset,
        holidays: nextHols,
        auditLog: addAudit(dataset, "HOLIDAY_SAVED", `Saved holiday ${holiday.name} (${holiday.date}).`),
      });
      notify("success", `Saved public holiday ${holiday.name}.`);
    },
    [dataset, notify, persist]
  );

  const deleteHoliday = useCallback(
    (holidayId: string) => {
      if (!dataset) return;
      persist({
        ...dataset,
        holidays: dataset.holidays.filter((h) => h.id !== holidayId),
        auditLog: addAudit(dataset, "HOLIDAY_REMOVED", `Removed holiday ${holidayId}.`),
      });
      notify("success", "Removed public holiday.");
    },
    [dataset, notify, persist]
  );

  const simulatePostGenerationOutage = useCallback(
    (employeeId: string, date: string, reason: string) => {
      if (!dataset) return;
      const emp = dataset.employees.find((e) => e.id === employeeId);
      if (!emp) return;
      const newLeave: LeaveRequest = {
        id: `lv-sim-${Date.now()}`,
        employeeId,
        startDate: date,
        endDate: date,
        leaveType: "EMERGENCY_LEAVE",
        status: "APPROVED",
        reason,
      };
      const nextLeaves = [...dataset.leaves, newLeave];
      const next: SchedulingDataset = {
        ...dataset,
        leaves: nextLeaves,
      };
      launchImpactWorkflow(
        next,
        `Post-generation unavailability: ${emp.fullName} (${emp.employeeCode}) on ${date} — ${reason}`,
        dataset.employees,
        nextLeaves
      );
    },
    [dataset, launchImpactWorkflow]
  );

  const resetDemo = useCallback(() => {
    const fresh = resetLocalDataset();
    setDataset(fresh);
    setActiveMonth(DEFAULT_MONTH);
    notify("success", "Reset dataset to deterministic seed baseline.");
  }, [notify]);

  return (
    <RosterContext.Provider
      value={{
        dataset,
        loading,
        persistenceStatus,
        activeMonth,
        setActiveMonth,
        activeNav,
        navFilters,
        navigateTo,
        currentRoster,
        toast,
        dismissToast,
        notify,
        pendingImpact,
        switchPendingImpactMode,
        confirmPendingImpact,
        cancelPendingImpact,
        generateRosterForMonth,
        updateRosterEntry,
        assignBackupEmployee,
        upsertEmployee,
        toggleEmployeeActive,
        upsertBrand,
        upsertProcess,
        upsertPod,
        upsertAssignment,
        toggleAssignmentActive,
        upsertLeaveRequest,
        updateLeaveStatus,
        upsertHoliday,
        deleteHoliday,
        simulatePostGenerationOutage,
        resetDemo,
      }}
    >
      {children}
    </RosterContext.Provider>
  );
}

export function useRoster() {
  const ctx = useContext(RosterContext);
  if (!ctx) throw new Error("useRoster must be used inside RosterProvider");
  return ctx;
}
