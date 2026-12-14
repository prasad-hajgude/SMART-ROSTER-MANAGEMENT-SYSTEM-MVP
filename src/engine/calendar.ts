import {
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  parseISO,
  startOfMonth,
} from "date-fns";
import type {
  Assignment,
  DayOfWeek,
  Employee,
  LeaveRequest,
  ProcessConfig,
  PublicHoliday,
  ShiftType,
} from "../types/roster";

export const SHIFT_WINDOWS: Record<ShiftType, { startMin: number; endMin: number; label: string }> = {
  MORNING: { startMin: 8 * 60, endMin: 17 * 60, label: "08:00–17:00" },
  GENERAL: { startMin: 9 * 60, endMin: 18 * 60, label: "09:00–18:00" },
  EVENING: { startMin: 13 * 60, endMin: 22 * 60, label: "13:00–22:00" },
  NIGHT: { startMin: 21 * 60, endMin: 30 * 60, label: "21:00–06:00" },
  FULL_DAY: { startMin: 0, endMin: 24 * 60, label: "00:00–24:00" },
};

export function expandMonthDates(month: string): string[] {
  const start = startOfMonth(parseISO(`${month}-01`));
  const end = endOfMonth(start);
  return eachDayOfInterval({ start, end }).map((d) => format(d, "yyyy-MM-dd"));
}

export function getIsoWeekday(dateIso: string): DayOfWeek {
  return getDay(parseISO(dateIso)) as DayOfWeek;
}

export function isPublicHoliday(dateIso: string, holidays: PublicHoliday[]): PublicHoliday | undefined {
  const targetMonthDay = dateIso.slice(5); // MM-DD
  return holidays.find(
    (h) => h.date === dateIso || (h.recurring && h.date.slice(5) === targetMonthDay)
  );
}

export function isProcessOperatingDay(
  process: ProcessConfig,
  dateIso: string,
  holidays: PublicHoliday[]
): boolean {
  if (!process.active) return false;
  if (process.openOverrideDates.includes(dateIso)) return true;
  if (process.closedDates.includes(dateIso)) return false;

  const weekday = getIsoWeekday(dateIso);
  const holiday = isPublicHoliday(dateIso, holidays);

  switch (process.operatingPolicy) {
    case "EVERY_DAY":
      return true;
    case "EXCEPT_PUBLIC_HOLIDAYS":
      return !holiday;
    case "EXCEPT_SUNDAYS_AND_HOLIDAYS":
      return weekday !== 0 && !holiday;
    case "CUSTOM":
      return process.customOperatingDays.includes(weekday);
    default:
      return true;
  }
}

export function getRequiredStaffing(
  process: ProcessConfig,
  dateIso: string,
  holidays: PublicHoliday[]
): number {
  if (!isProcessOperatingDay(process, dateIso, holidays)) return 0;
  const weekday = getIsoWeekday(dateIso);
  const override = process.dailyMinStaffing[weekday];
  return typeof override === "number" ? override : process.minStaffing;
}

export function isEmployeeAvailableOnDate(employee: Employee, dateIso: string): boolean {
  if (!employee.active) return false;
  if (employee.availability.blockedDates.includes(dateIso)) return false;
  const weekday = getIsoWeekday(dateIso);
  return employee.availability.availableDays.includes(weekday);
}

export function isAssignmentEffectiveOnDate(assignment: Assignment, dateIso: string): boolean {
  if (!assignment.active) return false;
  if (dateIso < assignment.effectiveFrom) return false;
  if (assignment.effectiveTo && dateIso > assignment.effectiveTo) return false;
  return true;
}

export function getEmployeeLeaveOnDate(
  employeeId: string,
  dateIso: string,
  leaves: LeaveRequest[],
  includePending: boolean
): LeaveRequest | undefined {
  return leaves.find((lv) => {
    if (lv.employeeId !== employeeId) return false;
    if (lv.status === "REJECTED") return false;
    if (lv.status === "PENDING" && !includePending) return false;
    return dateIso >= lv.startDate && dateIso <= lv.endDate;
  });
}

export function getPendingLeaveOnDate(
  employeeId: string,
  dateIso: string,
  leaves: LeaveRequest[]
): LeaveRequest | undefined {
  return leaves.find(
    (lv) =>
      lv.employeeId === employeeId &&
      lv.status === "PENDING" &&
      dateIso >= lv.startDate &&
      dateIso <= lv.endDate
  );
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function processShiftsIncompatible(a: ProcessConfig, b: ProcessConfig): boolean {
  if (a.id === b.id) return false;
  if (a.shift === b.shift) return false; // Same shift block allows concurrent/shared shift responsibility
  const startA = parseTimeToMinutes(a.shiftStart);
  let endA = parseTimeToMinutes(a.shiftEnd);
  if (endA <= startA) endA += 24 * 60;

  const startB = parseTimeToMinutes(b.shiftStart);
  let endB = parseTimeToMinutes(b.shiftEnd);
  if (endB <= startB) endB += 24 * 60;

  // Different shift windows that overlap partially or exceed single-shift span (e.g., MORNING + EVENING = 14h)
  const overlaps = startA < endB && startB < endA;
  const combinedSpanHours = (Math.max(endA, endB) - Math.min(startA, startB)) / 60;
  return overlaps || combinedSpanHours > 11;
}

export function employeeHasSkills(employee: Employee, process: ProcessConfig): boolean {
  if (!process.requiredSkills.length) return true;
  return process.requiredSkills.every((req) => employee.skills.includes(req));
}

export function hasDuplicateActiveAssignments(assignments: Assignment[]): Assignment[] {
  const seen = new Set<string>();
  const duplicates: Assignment[] = [];
  for (const a of assignments) {
    if (!a.active) continue;
    const key = `${a.employeeId}::${a.brandId}::${a.processId}`;
    if (seen.has(key)) duplicates.push(a);
    else seen.add(key);
  }
  return duplicates;
}
