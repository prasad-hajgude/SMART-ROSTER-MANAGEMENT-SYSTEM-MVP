import type {
  Brand,
  Employee,
  Pod,
  ProcessConfig,
  RosterPeriod,
  ValidationIssue,
} from "../types/roster";

function escapeCsv(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildRosterCsv(params: {
  period: RosterPeriod;
  employees: Employee[];
  pods: Pod[];
  brands: Brand[];
  processes: ProcessConfig[];
}): string {
  const { period, employees, pods, brands, processes } = params;
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const podMap = new Map(pods.map((p) => [p.id, p]));
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const procMap = new Map(processes.map((p) => [p.id, p]));

  const lines: string[] = [
    ["Roster Month", period.month, "Status", period.status, "Generated At", period.generatedAt]
      .map(escapeCsv)
      .join(","),
    "",
    [
      "Employee Code",
      "Employee Name",
      "Pod",
      "Date",
      "Status",
      "Brands",
      "Processes",
      "Shift",
      "Manual Override",
      "Notes",
    ]
      .map(escapeCsv)
      .join(","),
  ];

  for (const entry of period.entries) {
    const emp = empMap.get(entry.employeeId);
    const pod = emp ? podMap.get(emp.podId) : undefined;
    const brandNames = entry.assignedBrandIds
      .map((id) => brandMap.get(id)?.name ?? id)
      .join(" | ");
    const procNames = entry.assignedProcessIds
      .map((id) => {
        const proc = procMap.get(id);
        if (!proc) return id;
        const b = brandMap.get(proc.brandId);
        return `${b?.code ?? proc.brandId}:${proc.name}`;
      })
      .join(" | ");

    lines.push(
      [
        emp?.employeeCode ?? entry.employeeId,
        emp?.fullName ?? entry.employeeId,
        pod?.name ?? "",
        entry.date,
        entry.status,
        brandNames,
        procNames,
        entry.shift ?? "",
        entry.manualOverride ? "Yes" : "No",
        entry.notes,
      ]
        .map(escapeCsv)
        .join(",")
    );
  }

  return lines.join("\n");
}

export function exportRosterCsv(params: Parameters<typeof buildRosterCsv>[0]): void {
  const csv = buildRosterCsv(params);
  triggerDownload(`roster-${params.period.month}.csv`, csv);
}

export function buildIssuesCsv(params: {
  month: string;
  generatedAt: string;
  rosterStatus: string;
  issues: ValidationIssue[];
  employees: Employee[];
  brands: Brand[];
  processes: ProcessConfig[];
}): string {
  const { month, generatedAt, rosterStatus, issues, employees, brands, processes } = params;
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const procMap = new Map(processes.map((p) => [p.id, p]));

  const lines: string[] = [
    ["Issues Report Month", month, "Roster Status", rosterStatus, "Generated At", generatedAt]
      .map(escapeCsv)
      .join(","),
    "",
    [
      "Severity",
      "Category",
      "Conflict Type",
      "Date",
      "Brand",
      "Process",
      "Employee",
      "Required Staffing",
      "Actual Staffing",
      "Deficit",
      "Resolved",
      "Explanation",
      "Suggested Resolution",
    ]
      .map(escapeCsv)
      .join(","),
  ];

  for (const iss of issues) {
    const emp = iss.employeeId ? empMap.get(iss.employeeId) : undefined;
    const brand = iss.brandId ? brandMap.get(iss.brandId) : undefined;
    const proc = iss.processId ? procMap.get(iss.processId) : undefined;

    lines.push(
      [
        iss.severity,
        iss.category,
        iss.conflictType,
        iss.date,
        brand?.name ?? "",
        proc?.name ?? "",
        emp ? `${emp.fullName} (${emp.employeeCode})` : "",
        iss.requiredStaffing ?? "",
        iss.actualStaffing ?? "",
        iss.deficit ?? "",
        iss.resolved ? "Yes" : "No",
        iss.explanation,
        iss.suggestedResolution,
      ]
        .map(escapeCsv)
        .join(",")
    );
  }

  return lines.join("\n");
}

export function exportIssuesCsv(params: Parameters<typeof buildIssuesCsv>[0]): void {
  const csv = buildIssuesCsv(params);
  triggerDownload(`coverage-issues-${params.month}.csv`, csv);
}
