import { expandMonthDates, getEmployeeLeaveOnDate, isEmployeeAvailableOnDate } from "./calendar";
import { generateMonthlyRoster } from "./scheduler";
import { validateRoster } from "./validator";
import type {
  Assignment,
  Brand,
  Employee,
  ImpactPreview,
  LeaveRequest,
  ProcessConfig,
  PublicHoliday,
  RosterEntry,
  RosterPeriod,
} from "../types/roster";

export interface PostGenerationChangeInput {
  period: RosterPeriod;
  employees: Employee[];
  brands: Brand[];
  processes: ProcessConfig[];
  assignments: Assignment[];
  leaves: LeaveRequest[];
  holidays: PublicHoliday[];
  updatedEmployees?: Employee[];
  updatedLeaves?: LeaveRequest[];
  repairMode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL";
  changeDescription: string;
}

export function analyzePostGenerationChange(
  input: PostGenerationChangeInput
): ImpactPreview {
  const {
    period,
    employees,
    brands,
    processes,
    assignments,
    leaves,
    holidays,
    updatedEmployees = employees,
    updatedLeaves = leaves,
    repairMode,
    changeDescription,
  } = input;

  const month = period.month;
  const includePending = period.includePendingLeaves;

  const beforeValidation = validateRoster({
    month,
    entries: period.entries,
    employees,
    brands,
    processes,
    assignments,
    leaves,
    holidays,
    includePendingLeaves: includePending,
  });

  let candidateEntries: RosterEntry[];

  if (repairMode === "AUTO_REPAIR_PRESERVING_MANUAL") {
    // Preserve manual edits, but unlock entries directly invalidated by the new leave/unavailability
    const adjustedExisting = period.entries.map((ent) => {
      const emp = updatedEmployees.find((e) => e.id === ent.employeeId);
      const leave = getEmployeeLeaveOnDate(ent.employeeId, ent.date, updatedLeaves, includePending);
      const unavailable = !emp || !isEmployeeAvailableOnDate(emp, ent.date);
      if (ent.manualOverride && (leave || unavailable) && ent.status === "WORKING") {
        return { ...ent, manualOverride: false };
      }
      return { ...ent };
    });

    const regen = generateMonthlyRoster({
      employees: updatedEmployees,
      brands,
      processes,
      assignments,
      leaves: updatedLeaves,
      holidays,
      options: {
        month,
        includePendingLeaves: includePending,
        preserveManualEdits: true,
        existingEntries: adjustedExisting,
      },
    });
    candidateEntries = regen.period.entries;
  } else {
    // Only update directly affected employee/date entries to LEAVE / COMP_OFF / NOT_ASSIGNED
    // while keeping every unrelated manual edit and schedule untouched
    candidateEntries = period.entries.map((ent) => {
      const emp = updatedEmployees.find((e) => e.id === ent.employeeId);
      const newLeave = getEmployeeLeaveOnDate(ent.employeeId, ent.date, updatedLeaves, includePending);

      if (newLeave && ent.status === "WORKING") {
        const isComp = newLeave.leaveType === "COMP_OFF";
        return {
          ...ent,
          status: isComp ? ("COMP_OFF" as const) : ("LEAVE" as const),
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: newLeave.reason || (isComp ? "Approved comp-off" : "Approved leave"),
        };
      }

      if (emp && !isEmployeeAvailableOnDate(emp, ent.date) && ent.status === "WORKING") {
        return {
          ...ent,
          status: emp.active ? ("NOT_ASSIGNED" as const) : ("NOT_ASSIGNED" as const),
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: emp.active ? "Employee unavailable after update" : "Employee deactivated",
        };
      }

      return { ...ent };
    });
  }

  const afterValidation = validateRoster({
    month,
    entries: candidateEntries,
    employees: updatedEmployees,
    brands,
    processes,
    assignments,
    leaves: updatedLeaves,
    holidays,
    includePendingLeaves: includePending,
  });

  const beforeEntryMap = new Map(period.entries.map((e) => [`${e.employeeId}::${e.date}`, e]));
  const entryChanges: ImpactPreview["entryChanges"] = [];
  const affectedDateSet = new Set<string>();
  const affectedEmpSet = new Set<string>();
  const affectedBrandSet = new Set<string>();
  const affectedProcSet = new Set<string>();

  for (const afterEnt of candidateEntries) {
    const beforeEnt = beforeEntryMap.get(`${afterEnt.employeeId}::${afterEnt.date}`);
    const statusChanged = !beforeEnt || beforeEnt.status !== afterEnt.status;
    const procsChanged =
      !beforeEnt ||
      beforeEnt.assignedProcessIds.join(",") !== afterEnt.assignedProcessIds.join(",");

    if (statusChanged || procsChanged) {
      affectedDateSet.add(afterEnt.date);
      affectedEmpSet.add(afterEnt.employeeId);
      for (const b of [...(beforeEnt?.assignedBrandIds ?? []), ...afterEnt.assignedBrandIds]) {
        affectedBrandSet.add(b);
      }
      for (const p of [...(beforeEnt?.assignedProcessIds ?? []), ...afterEnt.assignedProcessIds]) {
        affectedProcSet.add(p);
      }

      entryChanges.push({
        employeeId: afterEnt.employeeId,
        date: afterEnt.date,
        beforeStatus: beforeEnt?.status ?? "NONE",
        afterStatus: afterEnt.status,
        beforeProcesses: beforeEnt?.assignedProcessIds ?? [],
        afterProcesses: afterEnt.assignedProcessIds,
        preservedManualEdit: Boolean(beforeEnt?.manualOverride && afterEnt.manualOverride),
      });
    }
  }

  const beforeIssueIds = new Set(beforeValidation.issues.map((i) => i.id));
  const afterIssueIds = new Set(afterValidation.issues.map((i) => i.id));

  const newIssues = afterValidation.issues.filter((i) => !beforeIssueIds.has(i.id));
  const resolvedIssues = beforeValidation.issues.filter((i) => !afterIssueIds.has(i.id));

  for (const iss of newIssues) {
    affectedDateSet.add(iss.date);
    if (iss.employeeId) affectedEmpSet.add(iss.employeeId);
    if (iss.brandId) affectedBrandSet.add(iss.brandId);
    if (iss.processId) affectedProcSet.add(iss.processId);
  }

  // Keep dates ordered
  const monthDateSet = new Set(expandMonthDates(month));
  const affectedDates = Array.from(affectedDateSet)
    .filter((d) => monthDateSet.has(d))
    .sort();

  return {
    changeDescription,
    affectedDates,
    affectedEmployeeIds: Array.from(affectedEmpSet),
    affectedBrandIds: Array.from(affectedBrandSet),
    affectedProcessIds: Array.from(affectedProcSet),
    before: {
      coveragePct: beforeValidation.coveragePercentage,
      criticalIssues: beforeValidation.issues.filter((i) => i.severity === "critical").length,
      warningIssues: beforeValidation.issues.filter((i) => i.severity === "warning").length,
    },
    after: {
      coveragePct: afterValidation.coveragePercentage,
      criticalIssues: afterValidation.issues.filter((i) => i.severity === "critical").length,
      warningIssues: afterValidation.issues.filter((i) => i.severity === "warning").length,
    },
    entryChanges,
    newIssues,
    resolvedIssues,
    remainingIssues: afterValidation.issues,
    proposedEntries: candidateEntries,
  };
}
