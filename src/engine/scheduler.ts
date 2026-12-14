import {
  employeeHasSkills,
  expandMonthDates,
  getEmployeeLeaveOnDate,
  getIsoWeekday,
  getRequiredStaffing,
  isAssignmentEffectiveOnDate,
  isEmployeeAvailableOnDate,
  isProcessOperatingDay,
  isPublicHoliday,
  processShiftsIncompatible,
} from "./calendar";
import { validateRoster, type ValidationResult } from "./validator";
import type {
  Assignment,
  Brand,
  Employee,
  GenerationOptions,
  LeaveRequest,
  ProcessConfig,
  PublicHoliday,
  RosterEntry,
  RosterPeriod,
} from "../types/roster";

export interface GenerateRosterInput {
  employees: Employee[];
  brands: Brand[];
  processes: ProcessConfig[];
  assignments: Assignment[];
  leaves: LeaveRequest[];
  holidays: PublicHoliday[];
  options: GenerationOptions;
}

export interface GenerateRosterOutput {
  period: RosterPeriod;
  validation: ValidationResult;
}

export function generateMonthlyRoster(input: GenerateRosterInput): GenerateRosterOutput {
  const { employees, brands, processes, assignments, leaves, holidays, options } = input;
  const {
    month,
    includePendingLeaves = false,
    preserveManualEdits = true,
    existingEntries = [],
    targetWeeklyOffsPerMonth = 4,
    defaultMaxWorkingDays = 26,
  } = options;

  const periodId = `period-${month}`;
  const monthDates = expandMonthDates(month);
  const activeBrandIds = new Set(brands.filter((b) => b.active).map((b) => b.id));
  const procMap = new Map(processes.map((p) => [p.id, p]));
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const existingManualMap = new Map<string, RosterEntry>();
  if (preserveManualEdits) {
    for (const entry of existingEntries) {
      if (entry.manualOverride && entry.date.startsWith(month)) {
        existingManualMap.set(`${entry.employeeId}::${entry.date}`, { ...entry });
      }
    }
  }

  // Entry map keyed by `${employeeId}::${date}`
  const entryMap = new Map<string, RosterEntry>();
  const workDaysCount = new Map<string, number>();
  const weeklyOffCount = new Map<string, number>();

  const incrementWork = (empId: string) => {
    workDaysCount.set(empId, (workDaysCount.get(empId) ?? 0) + 1);
  };
  const incrementOff = (empId: string) => {
    weeklyOffCount.set(empId, (weeklyOffCount.get(empId) ?? 0) + 1);
  };

  // Pre-seed manual overrides and mandatory absences
  for (const date of monthDates) {
    for (const emp of employees) {
      const key = `${emp.id}::${date}`;
      const manual = existingManualMap.get(key);
      if (manual) {
        entryMap.set(key, {
          ...manual,
          id: `ent-${periodId}-${emp.id}-${date}`,
          periodId,
        });
        if (manual.status === "WORKING") incrementWork(emp.id);
        if (manual.status === "WEEKLY_OFF") incrementOff(emp.id);
        continue;
      }

      if (!emp.active) {
        entryMap.set(key, {
          id: `ent-${periodId}-${emp.id}-${date}`,
          periodId,
          employeeId: emp.id,
          date,
          status: "NOT_ASSIGNED",
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: "Employee inactive",
          manualOverride: false,
        });
        continue;
      }

      const leave = getEmployeeLeaveOnDate(emp.id, date, leaves, includePendingLeaves);
      if (leave) {
        const isCompOff = leave.leaveType === "COMP_OFF";
        entryMap.set(key, {
          id: `ent-${periodId}-${emp.id}-${date}`,
          periodId,
          employeeId: emp.id,
          date,
          status: isCompOff ? "COMP_OFF" : "LEAVE",
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: leave.reason || (isCompOff ? "Approved comp-off" : "Approved leave"),
          manualOverride: false,
        });
        continue;
      }

      if (!isEmployeeAvailableOnDate(emp, date)) {
        const isBlocked = emp.availability.blockedDates.includes(date);
        entryMap.set(key, {
          id: `ent-${periodId}-${emp.id}-${date}`,
          periodId,
          employeeId: emp.id,
          date,
          status: isBlocked ? "NOT_ASSIGNED" : "WEEKLY_OFF",
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: isBlocked ? "Blocked unavailable date" : "Weekday unavailable",
          manualOverride: false,
        });
        if (!isBlocked) incrementOff(emp.id);
      }
    }
  }

  // Helper: check if employee can take a specific process on a date
  const canTakeProcess = (emp: Employee, proc: ProcessConfig, date: string): boolean => {
    if (!emp.active) return false;
    if (!isEmployeeAvailableOnDate(emp, date)) return false;
    if (getEmployeeLeaveOnDate(emp.id, date, leaves, includePendingLeaves)) return false;
    if (!employeeHasSkills(emp, proc)) return false;

    const hasAsg = assignments.some(
      (a) =>
        a.employeeId === emp.id &&
        a.processId === proc.id &&
        isAssignmentEffectiveOnDate(a, date)
    );
    if (!hasAsg) return false;

    const entry = entryMap.get(`${emp.id}::${date}`);
    if (entry?.manualOverride && entry.status !== "WORKING") return false;
    if (entry && entry.status !== "WORKING" && entry.manualOverride) return false;

    const alreadyWorking = entry?.status === "WORKING";
    if (alreadyWorking && entry.assignedProcessIds.includes(proc.id)) return false;

    const maxDays = emp.maxWorkingDaysPerMonth ?? defaultMaxWorkingDays;
    if (!alreadyWorking && (workDaysCount.get(emp.id) ?? 0) >= maxDays) {
      return false;
    }

    if (alreadyWorking && entry) {
      const shiftConflict = entry.assignedProcessIds.some((pid) => {
        const other = procMap.get(pid);
        return other ? processShiftsIncompatible(other, proc) : false;
      });
      if (shiftConflict) return false;
    }

    return true;
  };

  // Helper: score employee for fairness + preference preservation (lower score = better candidate)
  const scoreCandidate = (emp: Employee, proc: ProcessConfig, date: string): number => {
    let score = 0;
    const weekday = getIsoWeekday(date);
    const currentWork = workDaysCount.get(emp.id) ?? 0;
    const maxDays = emp.maxWorkingDaysPerMonth ?? defaultMaxWorkingDays;
    const fairnessCap = Math.min(maxDays, Math.max(1, monthDates.length - targetWeeklyOffsPerMonth));

    // Soft constraint: avoid scheduling on preferred weekly off if alternatives exist
    if (emp.weeklyOffPreference !== null && emp.weeklyOffPreference === weekday) {
      score += 1000;
    }

    // Soft constraint: fairness threshold so weekly offs can be preserved
    if (currentWork >= fairnessCap) {
      score += 250;
    }

    // Prefer already-working employee on the same shift/brand (consolidated multi-process single resource)
    const existing = entryMap.get(`${emp.id}::${date}`);
    if (existing?.status === "WORKING") {
      score -= 10;
    }

    const asg = assignments.find(
      (a) =>
        a.employeeId === emp.id &&
        a.processId === proc.id &&
        isAssignmentEffectiveOnDate(a, date)
    );
    if (asg?.primaryAssignment) {
      score -= 40;
    }

    // Balance workload across employees
    score += currentWork * 4;
    return score;
  };

  // Date-by-date allocation (MRV scarcity order: processes with fewest eligible candidates go first)
  for (const date of monthDates) {
    const dayRequirements = processes
      .filter(
        (p) =>
          p.active &&
          activeBrandIds.has(p.brandId) &&
          isProcessOperatingDay(p, date, holidays)
      )
      .map((proc) => {
        const required = getRequiredStaffing(proc, date, holidays);
        // Count already allocated via manualOverride
        let alreadyAllocated = 0;
        for (const emp of employees) {
          const ent = entryMap.get(`${emp.id}::${date}`);
          if (ent?.status === "WORKING" && ent.assignedProcessIds.includes(proc.id)) {
            alreadyAllocated++;
          }
        }
        const eligibleCount = employees.filter((e) => canTakeProcess(e, proc, date)).length;
        return {
          proc,
          required,
          alreadyAllocated,
          remainingNeeded: Math.max(0, required - alreadyAllocated),
          eligibleCount,
        };
      })
      .filter((r) => r.remainingNeeded > 0);

    // Deterministic MRV sort: tightest candidate pool first, then process id
    dayRequirements.sort((a, b) => {
      if (a.eligibleCount !== b.eligibleCount) return a.eligibleCount - b.eligibleCount;
      return a.proc.id.localeCompare(b.proc.id);
    });

    for (const req of dayRequirements) {
      let needed = req.remainingNeeded;
      while (needed > 0) {
        const candidates = employees
          .filter((e) => canTakeProcess(e, req.proc, date))
          .sort((a, b) => {
            const diff = scoreCandidate(a, req.proc, date) - scoreCandidate(b, req.proc, date);
            if (diff !== 0) return diff;
            return a.employeeCode.localeCompare(b.employeeCode);
          });

        const chosen = candidates[0];
        if (!chosen) break; // Unmet staffing will be explicitly flagged by validator

        const key = `${chosen.id}::${date}`;
        const existing = entryMap.get(key);
        if (existing && existing.status === "WORKING") {
          if (!existing.assignedProcessIds.includes(req.proc.id)) {
            existing.assignedProcessIds.push(req.proc.id);
          }
          if (!existing.assignedBrandIds.includes(req.proc.brandId)) {
            existing.assignedBrandIds.push(req.proc.brandId);
          }
        } else {
          entryMap.set(key, {
            id: `ent-${periodId}-${chosen.id}-${date}`,
            periodId,
            employeeId: chosen.id,
            date,
            status: "WORKING",
            assignedProcessIds: [req.proc.id],
            assignedBrandIds: [req.proc.brandId],
            shift: req.proc.shift,
            notes: "",
            manualOverride: false,
          });
          incrementWork(chosen.id);
        }
        needed--;
      }
    }
  }

  // Fill remaining non-working active days with HOLIDAY, WEEKLY_OFF, or NOT_ASSIGNED
  for (const date of monthDates) {
    const holiday = isPublicHoliday(date, holidays);
    const weekday = getIsoWeekday(date);

    for (const emp of employees) {
      const key = `${emp.id}::${date}`;
      if (entryMap.has(key)) continue;

      const empAsgs = assignments.filter((a) => isAssignmentEffectiveOnDate(a, date) && a.employeeId === emp.id);
      const anyOperating = empAsgs.some((a) => {
        const p = procMap.get(a.processId);
        return p ? isProcessOperatingDay(p, date, holidays) && activeBrandIds.has(p.brandId) : false;
      });

      if (holiday && !anyOperating) {
        entryMap.set(key, {
          id: `ent-${periodId}-${emp.id}-${date}`,
          periodId,
          employeeId: emp.id,
          date,
          status: "HOLIDAY",
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: holiday.name,
          manualOverride: false,
        });
        continue;
      }

      const offsSoFar = weeklyOffCount.get(emp.id) ?? 0;
      const shouldMarkOff =
        !anyOperating ||
        emp.weeklyOffPreference === weekday ||
        offsSoFar < targetWeeklyOffsPerMonth;

      if (shouldMarkOff) {
        entryMap.set(key, {
          id: `ent-${periodId}-${emp.id}-${date}`,
          periodId,
          employeeId: emp.id,
          date,
          status: "WEEKLY_OFF",
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: !anyOperating ? "Process closed" : "Scheduled weekly off",
          manualOverride: false,
        });
        incrementOff(emp.id);
      } else {
        entryMap.set(key, {
          id: `ent-${periodId}-${emp.id}-${date}`,
          periodId,
          employeeId: emp.id,
          date,
          status: "NOT_ASSIGNED",
          assignedProcessIds: [],
          assignedBrandIds: [],
          shift: null,
          notes: "Standby / unallocated",
          manualOverride: false,
        });
      }
    }
  }

  // Deterministic ordering by employeeCode then date
  const entries = Array.from(entryMap.values()).sort((a, b) => {
    const codeA = empMap.get(a.employeeId)?.employeeCode ?? a.employeeId;
    const codeB = empMap.get(b.employeeId)?.employeeCode ?? b.employeeId;
    if (codeA !== codeB) return codeA.localeCompare(codeB);
    return a.date.localeCompare(b.date);
  });

  const validation = validateRoster({
    month,
    entries,
    employees,
    brands,
    processes,
    assignments,
    leaves,
    holidays,
    includePendingLeaves,
  });

  const hasCritical = validation.issues.some((i) => i.severity === "critical");
  const period: RosterPeriod = {
    id: periodId,
    month,
    status: hasCritical ? "DRAFT" : "VALIDATED",
    generatedAt: new Date().toISOString(),
    includePendingLeaves,
    entries,
    issues: validation.issues,
  };

  return { period, validation };
}
