import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const employeeSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(3, "Employee code must be at least 3 characters")
    .max(20, "Employee code must be at most 20 characters"),
  fullName: z.string().trim().min(2, "Full name is required"),
  email: z.string().trim().email("Valid email address is required"),
  active: z.boolean(),
  podId: z.string().min(1, "Operational pod is required"),
  isPodLead: z.boolean(),
  skills: z.array(z.string().trim().min(1)).min(1, "Select at least one skill"),
  weeklyOffPreference: z.number().int().min(0).max(6).nullable(),
  availableDays: z
    .array(z.number().int().min(0).max(6))
    .min(1, "Employee must be available on at least one weekday"),
  blockedDates: z.array(z.string().regex(isoDateRegex, "Invalid date format")),
  maxWorkingDaysPerMonth: z.number().int().min(1).max(31).nullable(),
  maxHoursPerWeek: z.number().int().min(8).max(84).nullable(),
  schedulingNotes: z.string().max(300),
});

export const brandSchema = z.object({
  code: z.string().trim().min(2, "Brand code is required").max(16),
  name: z.string().trim().min(2, "Brand name is required"),
  active: z.boolean(),
  notes: z.string().max(300),
});

export const processSchema = z.object({
  brandId: z.string().min(1, "Parent brand is required"),
  name: z.string().trim().min(2, "Process name is required"),
  operatingPolicy: z.enum([
    "EVERY_DAY",
    "EXCEPT_PUBLIC_HOLIDAYS",
    "EXCEPT_SUNDAYS_AND_HOLIDAYS",
    "CUSTOM",
  ]),
  customOperatingDays: z.array(z.number().int().min(0).max(6)),
  minStaffing: z.number().int().min(0).max(50),
  shift: z.enum(["MORNING", "GENERAL", "EVENING", "NIGHT", "FULL_DAY"]),
  shiftStart: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm format"),
  shiftEnd: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm format"),
  requiredSkills: z.array(z.string().trim().min(1)),
  active: z.boolean(),
});

export const assignmentSchema = z
  .object({
    employeeId: z.string().min(1, "Employee is required"),
    brandId: z.string().min(1, "Brand is required"),
    processId: z.string().min(1, "Process is required"),
    effectiveFrom: z.string().regex(isoDateRegex, "Valid start date required"),
    effectiveTo: z
      .string()
      .regex(isoDateRegex, "Valid end date required")
      .nullable()
      .optional(),
    active: z.boolean(),
    allocationPercentage: z.number().int().min(1).max(100).optional(),
    primaryAssignment: z.boolean().optional(),
  })
  .refine(
    (data) => !data.effectiveTo || data.effectiveTo >= data.effectiveFrom,
    {
      message: "Effective To date cannot be before Effective From date",
      path: ["effectiveTo"],
    }
  );

export const leaveRequestSchema = z
  .object({
    employeeId: z.string().min(1, "Employee is required"),
    startDate: z.string().regex(isoDateRegex, "Valid start date required"),
    endDate: z.string().regex(isoDateRegex, "Valid end date required"),
    leaveType: z.enum(["PLANNED_LEAVE", "COMP_OFF", "EMERGENCY_LEAVE"]),
    status: z.enum(["APPROVED", "PENDING", "REJECTED"]),
    reason: z.string().trim().max(250),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: "End date must be on or after start date",
    path: ["endDate"],
  });

export const publicHolidaySchema = z.object({
  date: z.string().regex(isoDateRegex, "Valid date required"),
  name: z.string().trim().min(2, "Holiday name is required"),
  recurring: z.boolean(),
});

export const podSchema = z.object({
  name: z.string().trim().min(2, "Pod name is required"),
  leadEmployeeId: z.string().nullable(),
  active: z.boolean(),
  description: z.string().max(250),
});
