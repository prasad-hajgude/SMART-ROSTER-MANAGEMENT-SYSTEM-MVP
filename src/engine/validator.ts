import {
  employeeHasSkills,
  expandMonthDates,
  getEmployeeLeaveOnDate,
  getIsoWeekday,
  getPendingLeaveOnDate,
  getRequiredStaffing,
  isAssignmentEffectiveOnDate,
  isEmployeeAvailableOnDate,
  isProcessOperatingDay,
  processShiftsIncompatible,
} from "./calendar";
import type {
  Assignment,
  BackupCandidate,
  Brand,
  CoverageSlotStatus,
  Employee,
  LeaveRequest,
  ProcessConfig,
  PublicHoliday,
  RosterEntry,
  ValidationIssue,
} from "../types/roster";

export interface ValidateRosterInput {
  month: string;
  entries: RosterEntry[];
  employees: Employee[];
  brands: Brand[];
  processes: ProcessConfig[];
  assignments: Assignment[];
  leaves: LeaveRequest[];
  holidays: PublicHoliday[];
  includePendingLeaves?: boolean;
}

export interface ValidationResult {
  issues: ValidationIssue[];
  coverageSlots: CoverageSlotStatus[];
  coveragePercentage: number;
}

function getWorkDaysMap(entries: RosterEntry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.status === "WORKING") {
      counts.set(entry.employeeId, (counts.get(entry.employeeId) ?? 0) + 1);
    }
  }
  return counts;
}

export function findBackupCandidates(params: {
  date: string;
  process: ProcessConfig;
  brand: Brand;
  entries: RosterEntry[];
  employees: Employee[];
  processes: ProcessConfig[];
  assignments: Assignment[];
  leaves: LeaveRequest[];
  includePendingLeaves?: boolean;
}): BackupCandidate[] {
  const {
    date,
    process,
    brand,
    entries,
    employees,
    processes,
    assignments,
    leaves,
    includePendingLeaves = false,
  } = params;

  const workDaysMap = getWorkDaysMap(entries);
  const processMap = new Map(processes.map((p) => [p.id, p]));
  const entryByEmpDate = new Map<string, RosterEntry>();
  for (const e of entries) {
    entryByEmpDate.set(`${e.employeeId}::${e.date}`, e);
  }

  const candidates: BackupCandidate[] = [];

  for (const emp of employees) {
    if (!emp.active) continue;
    if (!isEmployeeAvailableOnDate(emp, date)) continue;
    if (getEmployeeLeaveOnDate(emp.id, date, leaves, includePendingLeaves)) continue;
    if (!employeeHasSkills(emp, process)) continue;

    const currentWorkDays = workDaysMap.get(emp.id) ?? 0;
    const entry = entryByEmpDate.get(`${emp.id}::${date}`);

    // Never suggest someone already working on this exact process on this date
    if (entry?.status === "WORKING" && entry.assignedProcessIds.includes(process.id)) {
      continue;
    }

    // Check monthly capacity if adding a new working day
    const isAlreadyWorkingToday = entry?.status === "WORKING";
    if (
      !isAlreadyWorkingToday &&
      emp.maxWorkingDaysPerMonth !== null &&
      currentWorkDays >= emp.maxWorkingDaysPerMonth
    ) {
      continue;
    }

    // Check incompatible overlapping shifts with existing processes assigned today
    if (isAlreadyWorkingToday && entry) {
      const hasShiftConflict = entry.assignedProcessIds.some((pid) => {
        const otherProc = processMap.get(pid);
        return otherProc ? processShiftsIncompatible(otherProc, process) : false;
      });
      if (hasShiftConflict) continue;
    }

    const assignedToBrand = assignments.some(
      (a) =>
        a.employeeId === emp.id &&
        a.brandId === brand.id &&
        isAssignmentEffectiveOnDate(a, date)
    );
    const assignedToProcess = assignments.some(
      (a) =>
        a.employeeId === emp.id &&
        a.processId === process.id &&
        isAssignmentEffectiveOnDate(a, date)
    );

    let reason = "";
    if (assignedToProcess) {
      reason = `Assigned to ${brand.name} (${process.name}) and currently off/unassigned on ${date}.`;
    } else if (assignedToBrand) {
      reason = `Already assigned to ${brand.name} and qualified in ${process.requiredSkills.join(", ") || process.name}.`;
    } else if (!isAlreadyWorkingToday) {
      reason = `Available & qualified (${currentWorkDays}/${emp.maxWorkingDaysPerMonth ?? 26} workdays).`;
    } else {
      reason = `Compatible ${process.shift} shift and qualified (${process.requiredSkills.join(", ") || process.name}).`;
    }

    candidates.push({
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      podId: emp.podId,
      alreadyAssignedToBrand: assignedToBrand || assignedToProcess,
      hasRequiredSkills: true,
      currentMonthWorkDays: currentWorkDays,
      maxWorkingDaysPerMonth: emp.maxWorkingDaysPerMonth,
      reason,
    });
  }

  // Sort: already assigned to process/brand first, then not working today, then fewest workdays
  return candidates.sort((a, b) => {
    if (a.alreadyAssignedToBrand !== b.alreadyAssignedToBrand) {
      return a.alreadyAssignedToBrand ? -1 : 1;
    }
    const aWorking = entryByEmpDate.get(`${a.employeeId}::${date}`)?.status === "WORKING" ? 1 : 0;
    const bWorking = entryByEmpDate.get(`${b.employeeId}::${date}`)?.status === "WORKING" ? 1 : 0;
    if (aWorking !== bWorking) return aWorking - bWorking;
    if (a.currentMonthWorkDays !== b.currentMonthWorkDays) {
      return a.currentMonthWorkDays - b.currentMonthWorkDays;
    }
    return a.employeeCode.localeCompare(b.employeeCode);
  });
}

export function validateRoster(input: ValidateRosterInput): ValidationResult {
  const {
    month,
    entries,
    employees,
    brands,
    processes,
    assignments,
    leaves,
    holidays,
    includePendingLeaves = false,
  } = input;

  const issues: ValidationIssue[] = [];
  const coverageSlots: CoverageSlotStatus[] = [];

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const procMap = new Map(processes.map((p) => [p.id, p]));
  const monthDates = expandMonthDates(month);
  const workDaysMap = getWorkDaysMap(entries);

  // 1. Duplicate entries & entry-level mandatory / soft constraint checks
  const seenEmpDate = new Map<string, RosterEntry[]>();
  for (const entry of entries) {
    const key = `${entry.employeeId}::${entry.date}`;
    const list = seenEmpDate.get(key) ?? [];
    list.push(entry);
    seenEmpDate.set(key, list);
  }

  for (const [key, list] of seenEmpDate.entries()) {
    if (list.length > 1) {
      const [empId, date] = key.split("::");
      const emp = empMap.get(empId);
      issues.push({
        id: `iss-dup-${empId}-${date}`,
        severity: "critical",
        category: "MANDATORY_VIOLATION",
        conflictType: "DUPLICATE_ENTRY",
        date,
        employeeId: empId,
        affectedAssignmentIds: [],
        explanation: `Duplicate roster entries (${list.length}) detected for ${emp?.fullName ?? empId} on ${date}.`,
        suggestedResolution: "Remove or merge duplicate entries for this employee and date.",
        resolved: false,
      });
    }
  }

  // Track eligible working employees per (date, processId)
  const eligibleWorkingByDateProcess = new Map<string, string[]>();

  for (const entry of entries) {
    const emp = empMap.get(entry.employeeId);
    if (!emp) continue;

    if (entry.status === "WORKING") {
      if (!emp.active) {
        issues.push({
          id: `iss-inactive-${emp.id}-${entry.date}`,
          severity: "critical",
          category: "MANDATORY_VIOLATION",
          conflictType: "INACTIVE_EMPLOYEE",
          date: entry.date,
          employeeId: emp.id,
          affectedAssignmentIds: [],
          explanation: `Inactive employee ${emp.fullName} (${emp.employeeCode}) is scheduled as WORKING on ${entry.date}.`,
          suggestedResolution: "Change status to NOT_ASSIGNED and assign an active qualified replacement.",
          resolved: false,
        });
      }

      const leave = getEmployeeLeaveOnDate(emp.id, entry.date, leaves, includePendingLeaves);
      if (leave) {
        const isCompOff = leave.leaveType === "COMP_OFF";
        issues.push({
          id: `iss-leave-${emp.id}-${entry.date}`,
          severity: "critical",
          category: "MANDATORY_VIOLATION",
          conflictType: isCompOff ? "COMP_OFF_CONFLICT" : "LEAVE_CONFLICT",
          date: entry.date,
          employeeId: emp.id,
          affectedAssignmentIds: [],
          explanation: `${emp.fullName} is scheduled WORKING on ${entry.date} despite approved ${isCompOff ? "comp-off" : "leave"} (${leave.reason || leave.leaveType}).`,
          suggestedResolution: "Mark employee on LEAVE/COMP_OFF and assign an available backup.",
          resolved: false,
        });
      } else {
        const pendingLeave = getPendingLeaveOnDate(emp.id, entry.date, leaves);
        if (pendingLeave && !includePendingLeaves) {
          issues.push({
            id: `iss-pending-${emp.id}-${entry.date}`,
            severity: "info",
            category: "INFO",
            conflictType: "PENDING_LEAVE_RISK",
            date: entry.date,
            employeeId: emp.id,
            affectedAssignmentIds: [],
            explanation: `${emp.fullName} has a PENDING leave request covering ${entry.date}. Confirm backup readiness in case it is approved.`,
            suggestedResolution: "Preview pending leave impact in Leave & Holidays before approving.",
            resolved: false,
          });
        }
      }

      if (!isEmployeeAvailableOnDate(emp, entry.date) && emp.active) {
        issues.push({
          id: `iss-unavail-${emp.id}-${entry.date}`,
          severity: "critical",
          category: "MANDATORY_VIOLATION",
          conflictType: "UNAVAILABLE_DAY",
          date: entry.date,
          employeeId: emp.id,
          affectedAssignmentIds: [],
          explanation: `${emp.fullName} is marked unavailable on ${entry.date} (weekday availability or blocked date).`,
          suggestedResolution: "Move employee to WEEKLY_OFF/NOT_ASSIGNED and assign an available teammate.",
          resolved: false,
        });
      }

      // Check shift overlap across assigned processes on the same date
      const dayProcs = entry.assignedProcessIds
        .map((pid) => procMap.get(pid))
        .filter((p): p is ProcessConfig => Boolean(p));

      for (let i = 0; i < dayProcs.length; i++) {
        for (let j = i + 1; j < dayProcs.length; j++) {
          if (processShiftsIncompatible(dayProcs[i], dayProcs[j])) {
            issues.push({
              id: `iss-shift-${emp.id}-${entry.date}-${dayProcs[i].id}-${dayProcs[j].id}`,
              severity: "critical",
              category: "MANDATORY_VIOLATION",
              conflictType: "SHIFT_OVERLAP",
              date: entry.date,
              brandId: dayProcs[i].brandId,
              processId: dayProcs[i].id,
              employeeId: emp.id,
              affectedAssignmentIds: [],
              explanation: `${emp.fullName} has incompatible overlapping shifts on ${entry.date}: ${dayProcs[i].name} (${dayProcs[i].shiftStart}-${dayProcs[i].shiftEnd}) and ${dayProcs[j].name} (${dayProcs[j].shiftStart}-${dayProcs[j].shiftEnd}).`,
              suggestedResolution: "Reassign one of the conflicting processes to another employee.",
              resolved: false,
            });
          }
        }
      }

      // Check assignment eligibility & skills for each assigned process
      for (const procId of entry.assignedProcessIds) {
        const proc = procMap.get(procId);
        if (!proc) continue;
        const brand = brandMap.get(proc.brandId);

        const matchingAsg = assignments.find(
          (a) =>
            a.employeeId === emp.id &&
            a.processId === proc.id &&
            isAssignmentEffectiveOnDate(a, entry.date)
        );

        const hasSkills = employeeHasSkills(emp, proc);
        if (!matchingAsg) {
          issues.push({
            id: `iss-unasg-${emp.id}-${proc.id}-${entry.date}`,
            severity: "critical",
            category: "MANDATORY_VIOLATION",
            conflictType: "UNASSIGNED_PROCESS",
            date: entry.date,
            brandId: proc.brandId,
            processId: proc.id,
            employeeId: emp.id,
            affectedAssignmentIds: [],
            explanation: `${emp.fullName} is scheduled for ${brand?.name ?? proc.brandId} (${proc.name}) on ${entry.date} without an active assignment.`,
            suggestedResolution: "Create an active assignment or switch to an assigned employee.",
            resolved: false,
          });
        }

        if (!hasSkills) {
          issues.push({
            id: `iss-skill-${emp.id}-${proc.id}-${entry.date}`,
            severity: "critical",
            category: "MANDATORY_VIOLATION",
            conflictType: "UNQUALIFIED_EMPLOYEE",
            date: entry.date,
            brandId: proc.brandId,
            processId: proc.id,
            employeeId: emp.id,
            affectedAssignmentIds: matchingAsg ? [matchingAsg.id] : [],
            explanation: `${emp.fullName} lacks required skill(s) [${proc.requiredSkills.join(", ")}] for ${brand?.name ?? proc.brandId} (${proc.name}) on ${entry.date}.`,
            suggestedResolution: "Assign an employee who holds all required skills.",
            resolved: false,
          });
        }

        if (!isProcessOperatingDay(proc, entry.date, holidays)) {
          issues.push({
            id: `iss-nonop-${emp.id}-${proc.id}-${entry.date}`,
            severity: "warning",
            category: "PREFERENCE_VIOLATION",
            conflictType: "NON_OPERATING_DAY",
            date: entry.date,
            brandId: proc.brandId,
            processId: proc.id,
            employeeId: emp.id,
            affectedAssignmentIds: matchingAsg ? [matchingAsg.id] : [],
            explanation: `${brand?.name ?? proc.brandId} (${proc.name}) does not operate on ${entry.date} under policy ${proc.operatingPolicy}.`,
            suggestedResolution: "Mark employee as HOLIDAY or WEEKLY_OFF unless special overtime is intended.",
            resolved: false,
          });
        }

        const isEligible =
          emp.active &&
          !leave &&
          isEmployeeAvailableOnDate(emp, entry.date) &&
          Boolean(matchingAsg) &&
          hasSkills;

        if (isEligible) {
          const slotKey = `${entry.date}::${proc.id}`;
          const list = eligibleWorkingByDateProcess.get(slotKey) ?? [];
          if (!list.includes(emp.id)) list.push(emp.id);
          eligibleWorkingByDateProcess.set(slotKey, list);
        }
      }

      // Soft constraint: preferred weekly off violated
      if (
        emp.weeklyOffPreference !== null &&
        getIsoWeekday(entry.date) === emp.weeklyOffPreference
      ) {
        issues.push({
          id: `iss-pref-${emp.id}-${entry.date}`,
          severity: "warning",
          category: "PREFERENCE_VIOLATION",
          conflictType: "PREFERENCE_WEEKLY_OFF",
          date: entry.date,
          employeeId: emp.id,
          affectedAssignmentIds: [],
          explanation: `${emp.fullName} is scheduled WORKING on their preferred weekly-off day (${entry.date}).`,
          suggestedResolution: "Optional soft preference: swap weekly off if backup coverage is available.",
          resolved: false,
        });
      }
    }
  }

  // 2. Employee monthly capacity & cross-brand over-allocation check
  for (const emp of employees) {
    if (!emp.active) continue;
    const workDays = workDaysMap.get(emp.id) ?? 0;
    if (emp.maxWorkingDaysPerMonth !== null && workDays > emp.maxWorkingDaysPerMonth) {
      issues.push({
        id: `iss-cap-${emp.id}-${month}`,
        severity: "critical",
        category: "MANDATORY_VIOLATION",
        conflictType: "CAPACITY_EXCEEDED",
        date: `${month}-01`,
        employeeId: emp.id,
        affectedAssignmentIds: assignments
          .filter((a) => a.employeeId === emp.id && a.active)
          .map((a) => a.id),
        explanation: `${emp.fullName} is scheduled for ${workDays} working days in ${month}, exceeding their maximum capacity of ${emp.maxWorkingDaysPerMonth} days.`,
        suggestedResolution: "Assign additional weekly offs or shift work to backup staff.",
        resolved: false,
      });
    }

    // Check active assignment total allocation across brands/processes
    const activeAsgs = assignments.filter((a) => a.employeeId === emp.id && a.active);
    const totalAllocation = activeAsgs.reduce(
      (sum, a) => sum + (a.allocationPercentage ?? 0),
      0
    );
    if (activeAsgs.length > 1 && totalAllocation > 100) {
      issues.push({
        id: `iss-alloc-${emp.id}-${month}`,
        severity: "warning",
        category: "PREFERENCE_VIOLATION",
        conflictType: "CAPACITY_EXCEEDED",
        date: `${month}-01`,
        employeeId: emp.id,
        affectedAssignmentIds: activeAsgs.map((a) => a.id),
        explanation: `${emp.fullName} has cross-brand/process allocations totaling ${totalAllocation}% across ${activeAsgs.length} active assignments.`,
        suggestedResolution: "Rebalance allocation percentages so combined load does not exceed 100%.",
        resolved: false,
      });
    }
  }

  // 3. Process-by-date coverage verification
  let totalRequiredSlots = 0;
  let totalSatisfiedSlots = 0;

  for (const date of monthDates) {
    for (const proc of processes) {
      const brand = brandMap.get(proc.brandId);
      if (!brand || !brand.active || !proc.active) continue;

      const operating = isProcessOperatingDay(proc, date, holidays);
      const requiredStaffing = getRequiredStaffing(proc, date, holidays);
      const assignedIds = eligibleWorkingByDateProcess.get(`${date}::${proc.id}`) ?? [];
      const actualStaffing = assignedIds.length;
      const deficit = Math.max(0, requiredStaffing - actualStaffing);

      coverageSlots.push({
        date,
        brandId: brand.id,
        processId: proc.id,
        operating,
        requiredStaffing,
        actualStaffing,
        deficit,
        assignedEmployeeIds: assignedIds,
      });

      if (operating && requiredStaffing > 0) {
        totalRequiredSlots += requiredStaffing;
        totalSatisfiedSlots += Math.min(requiredStaffing, actualStaffing);
      }

      if (operating && deficit > 0) {
        const brandAsgs = assignments.filter(
          (a) => a.brandId === brand.id && isAssignmentEffectiveOnDate(a, date)
        );
        const procAsgs = brandAsgs.filter((a) => a.processId === proc.id);
        const uniqueBrandEmps = new Set(brandAsgs.map((a) => a.employeeId));
        const isSingleResourceBrand = uniqueBrandEmps.size <= 1;

        const candidates = findBackupCandidates({
          date,
          process: proc,
          brand,
          entries,
          employees,
          processes,
          assignments,
          leaves,
          includePendingLeaves,
        });

        const assignedNames = procAsgs
          .map((a) => empMap.get(a.employeeId)?.fullName ?? a.employeeId)
          .join(", ");

        const topBackupText =
          candidates.length > 0
            ? `Suggested qualified backup(s): ${candidates
                .slice(0, 3)
                .map((c) => `${c.fullName} (${c.employeeCode})`)
                .join(", ")}.`
            : "No unassigned qualified backup is available under current constraints; add cross-trained coverage or adjust leave.";

        issues.push({
          id: `iss-cov-${proc.id}-${date}`,
          severity: "critical",
          category: "UNMET_STAFFING",
          conflictType: isSingleResourceBrand ? "SINGLE_RESOURCE_GAP" : "UNMET_COVERAGE",
          date,
          brandId: brand.id,
          processId: proc.id,
          affectedAssignmentIds: procAsgs.map((a) => a.id),
          explanation: isSingleResourceBrand
            ? `${brand.name} (${proc.name}) requires ${requiredStaffing} staff on ${date} but sole assigned specialist (${assignedNames || "none"}) is unavailable/off. Deficit: ${deficit}.`
            : `${brand.name} (${proc.name}) requires ${requiredStaffing} staff on ${date}, but only ${actualStaffing} eligible employee(s) are scheduled. Deficit: ${deficit}.`,
          suggestedResolution: topBackupText,
          resolved: false,
          requiredStaffing,
          actualStaffing,
          deficit,
          backupCandidates: candidates,
        });
      }
    }
  }

  const coveragePercentage =
    totalRequiredSlots === 0
      ? 100
      : Math.round((totalSatisfiedSlots / totalRequiredSlots) * 1000) / 10;

  // Sort issues deterministically: critical first, then warning, then info, then by date
  const severityRank = { critical: 0, warning: 1, info: 2 };
  issues.sort((a, b) => {
    if (severityRank[a.severity] !== severityRank[b.severity]) {
      return severityRank[a.severity] - severityRank[b.severity];
    }
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.id.localeCompare(b.id);
  });

  return {
    issues,
    coverageSlots,
    coveragePercentage,
  };
}
