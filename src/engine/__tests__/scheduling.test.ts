import { describe, expect, it } from "vitest";
import { createSeedDataset, DEFAULT_MONTH } from "../../data/seedData";
import {
  expandMonthDates,
  isProcessOperatingDay,
  processShiftsIncompatible,
} from "../calendar";
import { analyzePostGenerationChange } from "../impactAnalyzer";
import { generateMonthlyRoster } from "../scheduler";
import { findBackupCandidates, validateRoster } from "../validator";
import type {
  Assignment,
  Brand,
  Employee,
  LeaveRequest,
  ProcessConfig,
  PublicHoliday,
  RosterEntry,
} from "../../types/roster";

function makeEmp(overrides: Partial<Employee> & { id: string }): Employee {
  return {
    employeeCode: overrides.id.toUpperCase(),
    fullName: `Employee ${overrides.id}`,
    email: `${overrides.id}@ops.test`,
    active: true,
    podId: "pod-1",
    isPodLead: false,
    skills: ["CS", "ACC", "NDR", "Retention"],
    weeklyOffPreference: null,
    availability: { availableDays: [0, 1, 2, 3, 4, 5, 6], blockedDates: [] },
    maxWorkingDaysPerMonth: 28,
    maxHoursPerWeek: 48,
    schedulingNotes: "",
    ...overrides,
  };
}

function makeBrand(id = "brd-1", name = "TestBrand"): Brand {
  return { id, code: id.toUpperCase(), name, active: true, notes: "" };
}

function makeProcess(overrides: Partial<ProcessConfig> & { id: string }): ProcessConfig {
  return {
    brandId: "brd-1",
    name: "CS",
    operatingPolicy: "EVERY_DAY",
    customOperatingDays: [0, 1, 2, 3, 4, 5, 6],
    closedDates: [],
    openOverrideDates: [],
    minStaffing: 1,
    dailyMinStaffing: {},
    shift: "GENERAL",
    shiftStart: "09:00",
    shiftEnd: "18:00",
    requiredSkills: ["CS"],
    active: true,
    ...overrides,
  };
}

function makeAsg(
  id: string,
  employeeId: string,
  processId: string,
  brandId = "brd-1",
  primaryAssignment = true
): Assignment {
  return {
    id,
    employeeId,
    brandId,
    processId,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    active: true,
    allocationPercentage: 100,
    primaryAssignment,
  };
}

describe("Scheduling Engine & Validation Service", () => {
  it("1. Single-employee brand with full coverage (6-day ops, 27 workdays <= 28 cap)", () => {
    const emp = makeEmp({ id: "e1", maxWorkingDaysPerMonth: 28, weeklyOffPreference: 0 });
    const brand = makeBrand();
    const proc = makeProcess({ id: "p1", operatingPolicy: "EXCEPT_SUNDAYS_AND_HOLIDAYS" });
    const { period, validation } = generateMonthlyRoster({
      employees: [emp],
      brands: [brand],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [],
      holidays: [],
      options: { month: "2026-12" },
    });

    expect(validation.coveragePercentage).toBe(100);
    expect(validation.issues.filter((i) => i.severity === "critical")).toHaveLength(0);
    const sundays = period.entries.filter((e) => e.date === "2026-12-06" || e.date === "2026-12-13");
    expect(sundays.every((s) => s.status === "WEEKLY_OFF")).toBe(true);
  });

  it("2. Single-employee brand with unavoidable absence produces explicit SINGLE_RESOURCE_GAP", () => {
    const emp = makeEmp({ id: "e1", maxWorkingDaysPerMonth: 31 });
    const brand = makeBrand("brd-1", "SoloBrand");
    const proc = makeProcess({ id: "p1", operatingPolicy: "EVERY_DAY" });
    const leave: LeaveRequest = {
      id: "l1",
      employeeId: "e1",
      startDate: "2026-12-10",
      endDate: "2026-12-10",
      leaveType: "PLANNED_LEAVE",
      status: "APPROVED",
      reason: "Medical",
    };

    const { period, validation } = generateMonthlyRoster({
      employees: [emp],
      brands: [brand],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [leave],
      holidays: [],
      options: { month: "2026-12" },
    });

    expect(period.status).toBe("DRAFT");
    const gap = validation.issues.find(
      (i) => i.date === "2026-12-10" && i.conflictType === "SINGLE_RESOURCE_GAP"
    );
    expect(gap).toBeDefined();
    expect(gap?.severity).toBe("critical");
    expect(gap?.deficit).toBe(1);
    expect(period.entries.find((e) => e.date === "2026-12-10")?.status).toBe("LEAVE");
  });

  it("3. Multi-employee brand with sufficient backup maintains 100% coverage during leave", () => {
    const e1 = makeEmp({ id: "e1" });
    const e2 = makeEmp({ id: "e2" });
    const brand = makeBrand();
    const proc = makeProcess({ id: "p1", minStaffing: 1, operatingPolicy: "EVERY_DAY" });
    const leave: LeaveRequest = {
      id: "l1",
      employeeId: "e1",
      startDate: "2026-12-14",
      endDate: "2026-12-15",
      leaveType: "PLANNED_LEAVE",
      status: "APPROVED",
      reason: "Vacation",
    };

    const { period, validation } = generateMonthlyRoster({
      employees: [e1, e2],
      brands: [brand],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1"), makeAsg("a2", "e2", "p1")],
      leaves: [leave],
      holidays: [],
      options: { month: "2026-12" },
    });

    expect(validation.coveragePercentage).toBe(100);
    expect(validation.issues.filter((i) => i.severity === "critical")).toHaveLength(0);
    expect(period.entries.find((e) => e.employeeId === "e2" && e.date === "2026-12-14")?.status).toBe("WORKING");
  });

  it("4. Multi-employee brand with insufficient coverage reports exact staffing deficit", () => {
    const e1 = makeEmp({ id: "e1" });
    const e2 = makeEmp({ id: "e2" });
    const brand = makeBrand();
    const proc = makeProcess({ id: "p1", minStaffing: 2, operatingPolicy: "EVERY_DAY" });
    const leave: LeaveRequest = {
      id: "l1",
      employeeId: "e1",
      startDate: "2026-12-20",
      endDate: "2026-12-20",
      leaveType: "PLANNED_LEAVE",
      status: "APPROVED",
      reason: "Leave",
    };

    const { validation } = generateMonthlyRoster({
      employees: [e1, e2],
      brands: [brand],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1"), makeAsg("a2", "e2", "p1")],
      leaves: [leave],
      holidays: [],
      options: { month: "2026-12" },
    });

    const issue = validation.issues.find(
      (i) => i.date === "2026-12-20" && i.conflictType === "UNMET_COVERAGE"
    );
    expect(issue).toBeDefined();
    expect(issue?.requiredStaffing).toBe(2);
    expect(issue?.actualStaffing).toBe(1);
    expect(issue?.deficit).toBe(1);
  });

  it("5. Sunday closure rules close only EXCEPT_SUNDAYS_AND_HOLIDAYS processes on Sunday", () => {
    const proc7Day = makeProcess({ id: "p1", operatingPolicy: "EVERY_DAY" });
    const procNoSun = makeProcess({ id: "p2", operatingPolicy: "EXCEPT_SUNDAYS_AND_HOLIDAYS" });
    expect(isProcessOperatingDay(proc7Day, "2026-12-06", [])).toBe(true); // Sunday
    expect(isProcessOperatingDay(procNoSun, "2026-12-06", [])).toBe(false);
    expect(isProcessOperatingDay(procNoSun, "2026-12-07", [])).toBe(true); // Monday
  });

  it("6. Public holiday closure rules honor holiday dates and keep EVERY_DAY open", () => {
    const holidays: PublicHoliday[] = [
      { id: "h1", date: "2026-12-25", name: "Christmas", recurring: true },
    ];
    const proc365 = makeProcess({ id: "p1", operatingPolicy: "EVERY_DAY" });
    const procHolOff = makeProcess({ id: "p2", operatingPolicy: "EXCEPT_PUBLIC_HOLIDAYS" });

    expect(isProcessOperatingDay(proc365, "2026-12-25", holidays)).toBe(true);
    expect(isProcessOperatingDay(procHolOff, "2026-12-25", holidays)).toBe(false);
  });

  it("7. Seven-day operational coverage schedules working staff across all 31 days when staffed", () => {
    const e1 = makeEmp({ id: "e1", maxWorkingDaysPerMonth: 26 });
    const e2 = makeEmp({ id: "e2", maxWorkingDaysPerMonth: 26 });
    const proc = makeProcess({ id: "p1", operatingPolicy: "EVERY_DAY", minStaffing: 1 });
    const { validation } = generateMonthlyRoster({
      employees: [e1, e2],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1"), makeAsg("a2", "e2", "p1")],
      leaves: [],
      holidays: [{ id: "h1", date: "2026-12-25", name: "Christmas", recurring: true }],
      options: { month: "2026-12" },
    });

    expect(validation.coveragePercentage).toBe(100);
    expect(validation.coverageSlots.filter((s) => s.operating)).toHaveLength(31);
  });

  it("8. Approved leave blocks scheduling; pending leave does not block unless previewed", () => {
    const e1 = makeEmp({ id: "e1" });
    const e2 = makeEmp({ id: "e2" });
    const proc = makeProcess({ id: "p1", operatingPolicy: "EVERY_DAY" });
    const pendingLeave: LeaveRequest = {
      id: "l1",
      employeeId: "e1",
      startDate: "2026-12-11",
      endDate: "2026-12-11",
      leaveType: "PLANNED_LEAVE",
      status: "PENDING",
      reason: "Pending",
    };

    const confirmed = generateMonthlyRoster({
      employees: [e1, e2],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1"), makeAsg("a2", "e2", "p1")],
      leaves: [pendingLeave],
      holidays: [],
      options: { month: "2026-12", includePendingLeaves: false },
    });
    expect(confirmed.period.entries.find((e) => e.employeeId === "e1" && e.date === "2026-12-11")?.status).not.toBe("LEAVE");

    const preview = generateMonthlyRoster({
      employees: [e1, e2],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1"), makeAsg("a2", "e2", "p1")],
      leaves: [pendingLeave],
      holidays: [],
      options: { month: "2026-12", includePendingLeaves: true },
    });
    expect(preview.period.entries.find((e) => e.employeeId === "e1" && e.date === "2026-12-11")?.status).toBe("LEAVE");
  });

  it("9. Approved comp-off marks COMP_OFF and triggers COMP_OFF_CONFLICT if manually forced WORKING", () => {
    const e1 = makeEmp({ id: "e1" });
    const proc = makeProcess({ id: "p1" });
    const compOff: LeaveRequest = {
      id: "l1",
      employeeId: "e1",
      startDate: "2026-12-09",
      endDate: "2026-12-09",
      leaveType: "COMP_OFF",
      status: "APPROVED",
      reason: "Weekend work comp-off",
    };

    const { period } = generateMonthlyRoster({
      employees: [e1],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [compOff],
      holidays: [],
      options: { month: "2026-12" },
    });

    expect(period.entries.find((e) => e.date === "2026-12-09")?.status).toBe("COMP_OFF");

    const forcedEntries: RosterEntry[] = period.entries.map((ent) =>
      ent.date === "2026-12-09"
        ? { ...ent, status: "WORKING", assignedProcessIds: ["p1"], assignedBrandIds: ["brd-1"] }
        : ent
    );

    const check = validateRoster({
      month: "2026-12",
      entries: forcedEntries,
      employees: [e1],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [compOff],
      holidays: [],
    });

    expect(check.issues.some((i) => i.conflictType === "COMP_OFF_CONFLICT")).toBe(true);
  });

  it("10. Employee shared across brands counts as one person capacity and covers compatible processes", () => {
    const e1 = makeEmp({ id: "e1", maxWorkingDaysPerMonth: 26 });
    const b1 = makeBrand("b1", "BrandOne");
    const b2 = makeBrand("b2", "BrandTwo");
    const p1 = makeProcess({ id: "p1", brandId: "b1", operatingPolicy: "EXCEPT_SUNDAYS_AND_HOLIDAYS", shift: "GENERAL" });
    const p2 = makeProcess({ id: "p2", brandId: "b2", operatingPolicy: "EXCEPT_SUNDAYS_AND_HOLIDAYS", shift: "GENERAL" });

    const { period, validation } = generateMonthlyRoster({
      employees: [e1],
      brands: [b1, b2],
      processes: [p1, p2],
      assignments: [
        { ...makeAsg("a1", "e1", "p1", "b1", true), allocationPercentage: 60 },
        { ...makeAsg("a2", "e1", "p2", "b2", false), allocationPercentage: 40 },
      ],
      leaves: [],
      holidays: [],
      options: { month: "2026-12" },
    });

    const workingDays = period.entries.filter((e) => e.status === "WORKING");
    expect(workingDays.length).toBeLessThanOrEqual(26);
    expect(workingDays.some((e) => e.assignedBrandIds.includes("b1") && e.assignedBrandIds.includes("b2"))).toBe(true);
    expect(validation.issues.filter((i) => i.conflictType === "CAPACITY_EXCEEDED")).toHaveLength(0);
  });

  it("11. Incompatible overlapping shifts are prevented during scheduling and flagged by validator", () => {
    const pMorning = makeProcess({ id: "p1", shift: "MORNING", shiftStart: "08:00", shiftEnd: "17:00" });
    const pEvening = makeProcess({ id: "p2", shift: "EVENING", shiftStart: "13:00", shiftEnd: "22:00" });
    expect(processShiftsIncompatible(pMorning, pEvening)).toBe(true);

    const e1 = makeEmp({ id: "e1" });
    const { period } = generateMonthlyRoster({
      employees: [e1],
      brands: [makeBrand()],
      processes: [pMorning, pEvening],
      assignments: [makeAsg("a1", "e1", "p1"), makeAsg("a2", "e1", "p2")],
      leaves: [],
      holidays: [],
      options: { month: "2026-12" },
    });

    // Scheduler must not put both incompatible shifts on the same employee on the same day
    expect(period.entries.every((ent) => ent.assignedProcessIds.length <= 1)).toBe(true);

    const forcedConflict = validateRoster({
      month: "2026-12",
      entries: [
        {
          id: "bad-1",
          periodId: "period-2026-12",
          employeeId: "e1",
          date: "2026-12-03",
          status: "WORKING",
          assignedProcessIds: ["p1", "p2"],
          assignedBrandIds: ["brd-1"],
          notes: "",
        },
      ],
      employees: [e1],
      brands: [makeBrand()],
      processes: [pMorning, pEvening],
      assignments: [makeAsg("a1", "e1", "p1"), makeAsg("a2", "e1", "p2")],
      leaves: [],
      holidays: [],
    });

    expect(forcedConflict.issues.some((i) => i.conflictType === "SHIFT_OVERLAP")).toBe(true);
  });

  it("12. Minimum staffing greater than 1 allocates multiple qualified employees per day", () => {
    const e1 = makeEmp({ id: "e1" });
    const e2 = makeEmp({ id: "e2" });
    const e3 = makeEmp({ id: "e3" });
    const proc = makeProcess({ id: "p1", minStaffing: 2, operatingPolicy: "EVERY_DAY" });

    const { validation } = generateMonthlyRoster({
      employees: [e1, e2, e3],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [
        makeAsg("a1", "e1", "p1"),
        makeAsg("a2", "e2", "p1"),
        makeAsg("a3", "e3", "p1"),
      ],
      leaves: [],
      holidays: [],
      options: { month: "2026-12" },
    });

    expect(validation.coveragePercentage).toBe(100);
    expect(validation.coverageSlots.every((s) => s.actualStaffing >= 2)).toBe(true);
  });

  it("13. Employee monthly capacity limits are enforced", () => {
    const e1 = makeEmp({ id: "e1", maxWorkingDaysPerMonth: 20 });
    const proc = makeProcess({ id: "p1", operatingPolicy: "EVERY_DAY" });

    const { period, validation } = generateMonthlyRoster({
      employees: [e1],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [],
      holidays: [],
      options: { month: "2026-12" },
    });

    const workDays = period.entries.filter((e) => e.status === "WORKING").length;
    expect(workDays).toBe(20);
    expect(validation.issues.some((i) => i.conflictType === "SINGLE_RESOURCE_GAP")).toBe(true);
  });

  it("14. Manual edit that creates a coverage gap immediately triggers validation deficit", () => {
    const e1 = makeEmp({ id: "e1" });
    const proc = makeProcess({ id: "p1", operatingPolicy: "EXCEPT_SUNDAYS_AND_HOLIDAYS" });
    const { period } = generateMonthlyRoster({
      employees: [e1],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [],
      holidays: [],
      options: { month: "2026-12" },
    });

    const edited = period.entries.map((ent) =>
      ent.date === "2026-12-08"
        ? {
            ...ent,
            status: "WEEKLY_OFF" as const,
            assignedProcessIds: [],
            assignedBrandIds: [],
            manualOverride: true,
          }
        : ent
    );

    const reval = validateRoster({
      month: "2026-12",
      entries: edited,
      employees: [e1],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [],
      holidays: [],
    });

    expect(
      reval.issues.some((i) => i.date === "2026-12-08" && i.severity === "critical")
    ).toBe(true);
  });

  it("15. Post-generation availability change preserves unrelated manual edits and computes before/after impact", () => {
    const seed = createSeedDataset();
    const { period } = generateMonthlyRoster({
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      assignments: seed.assignments,
      leaves: seed.leaves,
      holidays: seed.holidays,
      options: { month: DEFAULT_MONTH },
    });

    // Simulate a manager manual override on an unrelated employee
    const manualDate = "2026-12-10";
    const entriesWithManual = period.entries.map((ent) =>
      ent.employeeId === "emp-05" && ent.date === manualDate
        ? { ...ent, notes: "Manager pinned shift", manualOverride: true }
        : ent
    );
    const periodWithManual = { ...period, entries: entriesWithManual };

    // Now sole specialist emp-02 gets approved emergency leave on 2026-12-17
    const newLeave: LeaveRequest = {
      id: "lv-new",
      employeeId: "emp-03",
      startDate: "2026-12-17",
      endDate: "2026-12-17",
      leaveType: "EMERGENCY_LEAVE",
      status: "APPROVED",
      reason: "Post-generation emergency leave",
    };

    const preview = analyzePostGenerationChange({
      period: periodWithManual,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      assignments: seed.assignments,
      leaves: seed.leaves,
      holidays: seed.holidays,
      updatedLeaves: [...seed.leaves, newLeave],
      repairMode: "AUTO_REPAIR_PRESERVING_MANUAL",
      changeDescription: "Approved leave for EMP-003 on 2026-12-17",
    });

    expect(preview.affectedDates).toContain("2026-12-17");
    expect(preview.newIssues.some((i) => i.date === "2026-12-17" && i.severity === "critical")).toBe(true);
    const preserved = preview.proposedEntries.find(
      (e) => e.employeeId === "emp-05" && e.date === manualDate
    );
    expect(preserved?.manualOverride).toBe(true);
    expect(preserved?.notes).toBe("Manager pinned shift");
  });

  it("16. Repeated generation produces exact expected entry count with zero duplicate entries", () => {
    const seed = createSeedDataset();
    const dates = expandMonthDates(DEFAULT_MONTH);

    const run1 = generateMonthlyRoster({
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      assignments: seed.assignments,
      leaves: seed.leaves,
      holidays: seed.holidays,
      options: { month: DEFAULT_MONTH },
    });

    const run2 = generateMonthlyRoster({
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      assignments: seed.assignments,
      leaves: seed.leaves,
      holidays: seed.holidays,
      options: { month: DEFAULT_MONTH, existingEntries: run1.period.entries },
    });

    expect(run1.period.entries).toHaveLength(seed.employees.length * dates.length);
    expect(run2.period.entries).toHaveLength(seed.employees.length * dates.length);
    expect(run2.validation.issues.filter((i) => i.conflictType === "DUPLICATE_ENTRY")).toHaveLength(0);
  });

  it("17. Mandatory coverage overrides preferred weekly-off day and logs warning instead of failing coverage", () => {
    const e1 = makeEmp({ id: "e1", weeklyOffPreference: 0, maxWorkingDaysPerMonth: 31 });
    const proc = makeProcess({ id: "p1", operatingPolicy: "EVERY_DAY" });

    const { validation } = generateMonthlyRoster({
      employees: [e1],
      brands: [makeBrand()],
      processes: [proc],
      assignments: [makeAsg("a1", "e1", "p1")],
      leaves: [],
      holidays: [],
      options: { month: "2026-12" },
    });

    expect(validation.coveragePercentage).toBe(100);
    const prefWarnings = validation.issues.filter(
      (i) => i.severity === "warning" && i.conflictType === "PREFERENCE_WEEKLY_OFF"
    );
    expect(prefWarnings.length).toBeGreaterThan(0);
  });

  it("18. Backup candidate recommender excludes inactive, unavailable, and unqualified employees", () => {
    const seed = createSeedDataset();
    const { period } = generateMonthlyRoster({
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      assignments: seed.assignments,
      leaves: seed.leaves,
      holidays: seed.holidays,
      options: { month: DEFAULT_MONTH },
    });

    const auraBrand = seed.brands.find((b) => b.id === "brd-01")!;
    const auraCs = seed.processes.find((p) => p.id === "prc-01")!;

    const candidates = findBackupCandidates({
      date: "2026-12-18",
      process: auraCs,
      brand: auraBrand,
      entries: period.entries,
      employees: seed.employees,
      processes: seed.processes,
      assignments: seed.assignments,
      leaves: seed.leaves,
    });

    // Inactive emp-32 and on-leave emp-01 must never appear
    expect(candidates.some((c) => c.employeeId === "emp-32")).toBe(false);
    expect(candidates.some((c) => c.employeeId === "emp-01")).toBe(false);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((c) => c.hasRequiredSkills)).toBe(true);
  });
});
