export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun ... 6 = Sat

export type OperatingPolicy =
  | "EVERY_DAY"
  | "EXCEPT_PUBLIC_HOLIDAYS"
  | "EXCEPT_SUNDAYS_AND_HOLIDAYS"
  | "CUSTOM";

export type ShiftType = "MORNING" | "GENERAL" | "EVENING" | "NIGHT" | "FULL_DAY";

export type LeaveType = "PLANNED_LEAVE" | "COMP_OFF" | "EMERGENCY_LEAVE";
export type LeaveStatus = "APPROVED" | "PENDING" | "REJECTED";

export type RosterEntryStatus =
  | "WORKING"
  | "WEEKLY_OFF"
  | "LEAVE"
  | "COMP_OFF"
  | "HOLIDAY"
  | "NOT_ASSIGNED";

export type IssueSeverity = "critical" | "warning" | "info";

export type IssueCategory =
  | "MANDATORY_VIOLATION"
  | "UNMET_STAFFING"
  | "PREFERENCE_VIOLATION"
  | "INFO";

export type ConflictType =
  | "UNMET_COVERAGE"
  | "SINGLE_RESOURCE_GAP"
  | "LEAVE_CONFLICT"
  | "COMP_OFF_CONFLICT"
  | "INACTIVE_EMPLOYEE"
  | "UNQUALIFIED_EMPLOYEE"
  | "UNASSIGNED_PROCESS"
  | "SHIFT_OVERLAP"
  | "CAPACITY_EXCEEDED"
  | "DUPLICATE_ENTRY"
  | "UNAVAILABLE_DAY"
  | "PREFERENCE_WEEKLY_OFF"
  | "PENDING_LEAVE_RISK"
  | "NON_OPERATING_DAY";

export interface Pod {
  id: string;
  name: string;
  leadEmployeeId: string | null;
  active: boolean;
  description: string;
}

export interface EmployeeAvailability {
  availableDays: DayOfWeek[];
  blockedDates: string[]; // YYYY-MM-DD
}

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  active: boolean;
  podId: string;
  isPodLead: boolean;
  skills: string[];
  weeklyOffPreference: DayOfWeek | null;
  availability: EmployeeAvailability;
  maxWorkingDaysPerMonth: number | null;
  maxHoursPerWeek: number | null;
  schedulingNotes: string;
}

export interface Brand {
  id: string;
  code: string;
  name: string;
  active: boolean;
  notes: string;
}

export interface ProcessConfig {
  id: string;
  brandId: string;
  name: string;
  operatingPolicy: OperatingPolicy;
  customOperatingDays: DayOfWeek[];
  closedDates: string[];
  openOverrideDates: string[];
  minStaffing: number;
  dailyMinStaffing: Partial<Record<DayOfWeek, number>>;
  shift: ShiftType;
  shiftStart: string; // HH:mm
  shiftEnd: string;   // HH:mm
  requiredSkills: string[];
  active: boolean;
}

export interface Assignment {
  id: string;
  employeeId: string;
  brandId: string;
  processId: string;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null;
  active: boolean;
  allocationPercentage?: number;
  primaryAssignment?: boolean;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  leaveType: LeaveType;
  status: LeaveStatus;
  reason: string;
}

export interface PublicHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  recurring: boolean;
}

export interface RosterEntry {
  id: string;
  periodId: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  status: RosterEntryStatus;
  assignedProcessIds: string[];
  assignedBrandIds: string[];
  shift?: ShiftType | null;
  notes: string;
  manualOverride?: boolean;
}

export interface BackupCandidate {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  podId: string;
  alreadyAssignedToBrand: boolean;
  hasRequiredSkills: boolean;
  currentMonthWorkDays: number;
  maxWorkingDaysPerMonth: number | null;
  reason: string;
}

export interface ValidationIssue {
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  conflictType: ConflictType;
  date: string;
  brandId?: string;
  processId?: string;
  employeeId?: string;
  affectedAssignmentIds: string[];
  explanation: string;
  suggestedResolution: string;
  resolved: boolean;
  requiredStaffing?: number;
  actualStaffing?: number;
  deficit?: number;
  backupCandidates?: BackupCandidate[];
}

export interface RosterPeriod {
  id: string;
  month: string; // YYYY-MM
  status: "DRAFT" | "VALIDATED" | "FINALIZED";
  generatedAt: string;
  includePendingLeaves: boolean;
  entries: RosterEntry[];
  issues: ValidationIssue[];
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  summary: string;
  details: string;
}

export interface SchedulingDataset {
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: ProcessConfig[];
  assignments: Assignment[];
  leaves: LeaveRequest[];
  holidays: PublicHoliday[];
  rosters: Record<string, RosterPeriod>;
  auditLog: AuditRecord[];
}

export interface GenerationOptions {
  month: string; // YYYY-MM
  includePendingLeaves?: boolean;
  preserveManualEdits?: boolean;
  existingEntries?: RosterEntry[];
  targetWeeklyOffsPerMonth?: number;
  defaultMaxWorkingDays?: number;
}

export interface CoverageSlotStatus {
  date: string;
  brandId: string;
  processId: string;
  operating: boolean;
  requiredStaffing: number;
  actualStaffing: number;
  deficit: number;
  assignedEmployeeIds: string[];
}

export interface ImpactPreview {
  changeDescription: string;
  affectedDates: string[];
  affectedEmployeeIds: string[];
  affectedBrandIds: string[];
  affectedProcessIds: string[];
  before: {
    coveragePct: number;
    criticalIssues: number;
    warningIssues: number;
  };
  after: {
    coveragePct: number;
    criticalIssues: number;
    warningIssues: number;
  };
  entryChanges: Array<{
    employeeId: string;
    date: string;
    beforeStatus: RosterEntryStatus | "NONE";
    afterStatus: RosterEntryStatus;
    beforeProcesses: string[];
    afterProcesses: string[];
    preservedManualEdit: boolean;
  }>;
  newIssues: ValidationIssue[];
  resolvedIssues: ValidationIssue[];
  remainingIssues: ValidationIssue[];
  proposedEntries: RosterEntry[];
}
