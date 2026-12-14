import { createSeedDataset, DEFAULT_MONTH } from "../data/seedData";
import { generateMonthlyRoster } from "../engine/scheduler";
import { getSupabaseClient, isSupabaseConfigured } from "./supabaseClient";
import type { SchedulingDataset } from "../types/roster";

const STORAGE_KEY = "smart_roster_system_demo_v1";

export interface PersistenceStatus {
  mode: "supabase" | "local_demo";
  label: string;
  warning?: string;
}

export function initializeDatasetWithDefaultRoster(): SchedulingDataset {
  const base = createSeedDataset();
  const { period } = generateMonthlyRoster({
    employees: base.employees,
    brands: base.brands,
    processes: base.processes,
    assignments: base.assignments,
    leaves: base.leaves,
    holidays: base.holidays,
    options: { month: DEFAULT_MONTH },
  });

  base.rosters[DEFAULT_MONTH] = period;
  base.auditLog.unshift({
    id: `aud-gen-${Date.now()}`,
    timestamp: new Date().toISOString(),
    action: "ROSTER_GENERATED",
    actor: "System Seed",
    summary: `Generated initial ${DEFAULT_MONTH} roster (${period.entries.length} entries, ${
      period.issues.filter((i) => i.severity === "critical").length
    } critical conflicts).`,
    details: "Automatic initial roster generation from deterministic seed dataset.",
  });
  return base;
}

export function loadLocalDataset(): SchedulingDataset {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SchedulingDataset;
      if (parsed && Array.isArray(parsed.employees) && Array.isArray(parsed.brands)) {
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh deterministic seed if storage is corrupt or unavailable
  }
  const fresh = initializeDatasetWithDefaultRoster();
  saveLocalDataset(fresh);
  return fresh;
}

export function saveLocalDataset(dataset: SchedulingDataset): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function resetLocalDataset(): SchedulingDataset {
  const fresh = initializeDatasetWithDefaultRoster();
  saveLocalDataset(fresh);
  return fresh;
}

export async function loadDataset(): Promise<{
  dataset: SchedulingDataset;
  status: PersistenceStatus;
}> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured) {
    return {
      dataset: loadLocalDataset(),
      status: {
        mode: "local_demo",
        label: "Local Browser Demo Mode (localStorage)",
        warning:
          "Supabase credentials are not configured. Changes persist in this browser's localStorage only, not a shared PostgreSQL database.",
      },
    };
  }

  try {
    const [podsRes, empsRes, brandsRes, procsRes, asgsRes, leavesRes, holsRes, periodsRes, auditRes] =
      await Promise.all([
        client.from("pods").select("*"),
        client.from("employees").select("*"),
        client.from("brands").select("*"),
        client.from("processes").select("*"),
        client.from("assignments").select("*"),
        client.from("leave_requests").select("*"),
        client.from("public_holidays").select("*"),
        client.from("roster_periods").select("*"),
        client.from("audit_records").select("*").order("timestamp", { ascending: false }).limit(100),
      ]);

    const firstError =
      podsRes.error ||
      empsRes.error ||
      brandsRes.error ||
      procsRes.error ||
      asgsRes.error ||
      leavesRes.error ||
      holsRes.error ||
      periodsRes.error;

    if (firstError) {
      return {
        dataset: loadLocalDataset(),
        status: {
          mode: "local_demo",
          label: "Local Fallback Mode (Supabase Schema Missing/Unavailable)",
          warning: `Supabase query failed (${firstError.message}). Falling back to browser localStorage.`,
        },
      };
    }

    if (!empsRes.data || empsRes.data.length === 0) {
      const seeded = initializeDatasetWithDefaultRoster();
      await syncDatasetToSupabase(seeded);
      return {
        dataset: seeded,
        status: {
          mode: "supabase",
          label: "Supabase PostgreSQL Connected (Seeded)",
        },
      };
    }

    const entriesRes = await client.from("roster_entries").select("*");
    const issuesRes = await client.from("validation_issues").select("*");

    const rosters: SchedulingDataset["rosters"] = {};
    for (const p of periodsRes.data ?? []) {
      const pEntries = (entriesRes.data ?? [])
        .filter((e) => e.period_id === p.id)
        .map((e) => ({
          id: e.id,
          periodId: e.period_id,
          employeeId: e.employee_id,
          date: e.date,
          status: e.status,
          assignedProcessIds: e.assigned_process_ids ?? [],
          assignedBrandIds: e.assigned_brand_ids ?? [],
          shift: e.shift,
          notes: e.notes ?? "",
          manualOverride: Boolean(e.manual_override),
        }));

      const pIssues = (issuesRes.data ?? [])
        .filter((i) => i.period_id === p.id)
        .map((i) => ({
          id: i.id,
          severity: i.severity,
          category: i.category,
          conflictType: i.conflict_type,
          date: i.date,
          brandId: i.brand_id ?? undefined,
          processId: i.process_id ?? undefined,
          employeeId: i.employee_id ?? undefined,
          affectedAssignmentIds: i.affected_assignment_ids ?? [],
          explanation: i.explanation,
          suggestedResolution: i.suggested_resolution ?? "",
          requiredStaffing: i.required_staffing ?? undefined,
          actualStaffing: i.actual_staffing ?? undefined,
          deficit: i.deficit ?? undefined,
          resolved: Boolean(i.resolved),
        }));

      rosters[p.month] = {
        id: p.id,
        month: p.month,
        status: p.status,
        generatedAt: p.generated_at,
        includePendingLeaves: Boolean(p.include_pending_leaves),
        entries: pEntries,
        issues: pIssues,
      };
    }

    const dataset: SchedulingDataset = {
      pods: (podsRes.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        leadEmployeeId: p.lead_employee_id,
        active: p.active,
        description: p.description ?? "",
      })),
      employees: (empsRes.data ?? []).map((e) => ({
        id: e.id,
        employeeCode: e.employee_code,
        fullName: e.full_name,
        email: e.email,
        active: e.active,
        podId: e.pod_id,
        isPodLead: e.is_pod_lead,
        skills: e.skills ?? [],
        weeklyOffPreference: e.weekly_off_preference,
        availability: {
          availableDays: e.available_days ?? [0, 1, 2, 3, 4, 5, 6],
          blockedDates: e.blocked_dates ?? [],
        },
        maxWorkingDaysPerMonth: e.max_working_days_per_month,
        maxHoursPerWeek: e.max_hours_per_week,
        schedulingNotes: e.scheduling_notes ?? "",
      })),
      brands: (brandsRes.data ?? []).map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        active: b.active,
        notes: b.notes ?? "",
      })),
      processes: (procsRes.data ?? []).map((pr) => ({
        id: pr.id,
        brandId: pr.brand_id,
        name: pr.name,
        operatingPolicy: pr.operating_policy,
        customOperatingDays: pr.custom_operating_days ?? [1, 2, 3, 4, 5, 6],
        closedDates: pr.closed_dates ?? [],
        openOverrideDates: pr.open_override_dates ?? [],
        minStaffing: pr.min_staffing,
        dailyMinStaffing: pr.daily_min_staffing ?? {},
        shift: pr.shift,
        shiftStart: pr.shift_start,
        shiftEnd: pr.shift_end,
        requiredSkills: pr.required_skills ?? [],
        active: pr.active,
      })),
      assignments: (asgsRes.data ?? []).map((a) => ({
        id: a.id,
        employeeId: a.employee_id,
        brandId: a.brand_id,
        processId: a.process_id,
        effectiveFrom: a.effective_from,
        effectiveTo: a.effective_to,
        active: a.active,
        allocationPercentage: a.allocation_percentage ?? 100,
        primaryAssignment: Boolean(a.primary_assignment),
      })),
      leaves: (leavesRes.data ?? []).map((l) => ({
        id: l.id,
        employeeId: l.employee_id,
        startDate: l.start_date,
        endDate: l.end_date,
        leaveType: l.leave_type,
        status: l.status,
        reason: l.reason ?? "",
      })),
      holidays: (holsRes.data ?? []).map((h) => ({
        id: h.id,
        date: h.date,
        name: h.name,
        recurring: Boolean(h.recurring),
      })),
      rosters,
      auditLog: (auditRes.data ?? []).map((a) => ({
        id: a.id,
        timestamp: a.timestamp,
        action: a.action,
        actor: a.actor,
        summary: a.summary,
        details: a.details ?? "",
      })),
    };

    return {
      dataset,
      status: {
        mode: "supabase",
        label: "Supabase PostgreSQL Connected",
      },
    };
  } catch (err) {
    return {
      dataset: loadLocalDataset(),
      status: {
        mode: "local_demo",
        label: "Local Fallback Mode",
        warning: err instanceof Error ? err.message : "Failed to connect to Supabase.",
      },
    };
  }
}

export async function syncDatasetToSupabase(dataset: SchedulingDataset): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured) return;

  await client.from("pods").upsert(
    dataset.pods.map((p) => ({
      id: p.id,
      name: p.name,
      lead_employee_id: null,
      active: p.active,
      description: p.description,
    }))
  );

  await client.from("employees").upsert(
    dataset.employees.map((e) => ({
      id: e.id,
      employee_code: e.employeeCode,
      full_name: e.fullName,
      email: e.email,
      active: e.active,
      pod_id: e.podId,
      is_pod_lead: e.isPodLead,
      skills: e.skills,
      weekly_off_preference: e.weeklyOffPreference,
      available_days: e.availability.availableDays,
      blocked_dates: e.availability.blockedDates,
      max_working_days_per_month: e.maxWorkingDaysPerMonth,
      max_hours_per_week: e.maxHoursPerWeek,
      scheduling_notes: e.schedulingNotes,
    }))
  );

  await client.from("pods").upsert(
    dataset.pods.map((p) => ({
      id: p.id,
      name: p.name,
      lead_employee_id: p.leadEmployeeId,
      active: p.active,
      description: p.description,
    }))
  );

  await client.from("brands").upsert(
    dataset.brands.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      active: b.active,
      notes: b.notes,
    }))
  );

  await client.from("processes").upsert(
    dataset.processes.map((pr) => ({
      id: pr.id,
      brand_id: pr.brandId,
      name: pr.name,
      operating_policy: pr.operatingPolicy,
      custom_operating_days: pr.customOperatingDays,
      closed_dates: pr.closedDates,
      open_override_dates: pr.openOverrideDates,
      min_staffing: pr.minStaffing,
      daily_min_staffing: pr.dailyMinStaffing,
      shift: pr.shift,
      shift_start: pr.shiftStart,
      shift_end: pr.shiftEnd,
      required_skills: pr.requiredSkills,
      active: pr.active,
    }))
  );

  await client.from("assignments").upsert(
    dataset.assignments.map((a) => ({
      id: a.id,
      employee_id: a.employeeId,
      brand_id: a.brandId,
      process_id: a.processId,
      effective_from: a.effectiveFrom,
      effective_to: a.effectiveTo ?? null,
      active: a.active,
      allocation_percentage: a.allocationPercentage ?? 100,
      primary_assignment: Boolean(a.primaryAssignment),
    }))
  );

  await client.from("leave_requests").upsert(
    dataset.leaves.map((l) => ({
      id: l.id,
      employee_id: l.employeeId,
      start_date: l.startDate,
      end_date: l.endDate,
      leave_type: l.leaveType,
      status: l.status,
      reason: l.reason,
    }))
  );

  await client.from("public_holidays").upsert(
    dataset.holidays.map((h) => ({
      id: h.id,
      date: h.date,
      name: h.name,
      recurring: h.recurring,
    }))
  );

  for (const period of Object.values(dataset.rosters)) {
    await client.from("roster_periods").upsert({
      id: period.id,
      month: period.month,
      status: period.status,
      include_pending_leaves: period.includePendingLeaves,
      generated_at: period.generatedAt,
    });

    if (period.entries.length > 0) {
      await client.from("roster_entries").upsert(
        period.entries.map((e) => ({
          id: e.id,
          period_id: period.id,
          employee_id: e.employeeId,
          date: e.date,
          status: e.status,
          assigned_process_ids: e.assignedProcessIds,
          assigned_brand_ids: e.assignedBrandIds,
          shift: e.shift ?? null,
          notes: e.notes,
          manual_override: Boolean(e.manualOverride),
        }))
      );
    }
  }

  if (dataset.auditLog.length > 0) {
    await client.from("audit_records").upsert(
      dataset.auditLog.slice(0, 50).map((a) => ({
        id: a.id,
        timestamp: a.timestamp,
        action: a.action,
        actor: a.actor,
        summary: a.summary,
        details: a.details,
      }))
    );
  }
}
