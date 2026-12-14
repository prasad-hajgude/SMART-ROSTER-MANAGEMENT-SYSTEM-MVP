import { AlertTriangle, ArrowRight, CheckCircle2, ShieldAlert, X } from "lucide-react";
import type { Brand, Employee, ImpactPreview, ProcessConfig } from "../types/roster";
import { RosterStatusBadge, SeverityBadge } from "./StatusBadge";

interface ImpactPreviewModalProps {
  preview: ImpactPreview;
  employees: Employee[];
  brands: Brand[];
  processes: ProcessConfig[];
  onConfirm: (repairMode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL") => void;
  onSwitchMode: (mode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL") => void;
  currentMode: "VALIDATE_ONLY" | "AUTO_REPAIR_PRESERVING_MANUAL";
  onCancel: () => void;
}

export function ImpactPreviewModal({
  preview,
  employees,
  brands,
  processes,
  onConfirm,
  onSwitchMode,
  currentMode,
  onCancel,
}: ImpactPreviewModalProps) {
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const procMap = new Map(processes.map((p) => [p.id, p]));

  const hasAfterCritical = preview.after.criticalIssues > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Post-Generation Change Impact Preview
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">{preview.changeDescription}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close impact preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Strategy Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-xs text-slate-600">
              Choose how to handle the change (unrelated manual overrides are always preserved):
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onSwitchMode("VALIDATE_ONLY")}
                className={
                  currentMode === "VALIDATE_ONLY" ? "ops-btn-primary" : "ops-btn-secondary"
                }
              >
                Impact Only (Keep Schedule)
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode("AUTO_REPAIR_PRESERVING_MANUAL")}
                className={
                  currentMode === "AUTO_REPAIR_PRESERVING_MANUAL"
                    ? "ops-btn-primary"
                    : "ops-btn-secondary"
                }
              >
                Preview Auto-Repair
              </button>
            </div>
          </div>

          {/* Before vs After Summary */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs font-medium text-slate-500">Coverage Rate</div>
              <div className="mt-1 flex items-center gap-2 text-lg font-bold text-slate-900">
                <span>{preview.before.coveragePct}%</span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
                <span
                  className={
                    preview.after.coveragePct < preview.before.coveragePct
                      ? "text-red-600"
                      : "text-emerald-600"
                  }
                >
                  {preview.after.coveragePct}%
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs font-medium text-slate-500">Critical Conflicts</div>
              <div className="mt-1 flex items-center gap-2 text-lg font-bold text-slate-900">
                <span>{preview.before.criticalIssues}</span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
                <span className={hasAfterCritical ? "text-red-600" : "text-emerald-600"}>
                  {preview.after.criticalIssues}
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs font-medium text-slate-500">Affected Scope</div>
              <div className="mt-1 text-sm font-medium text-slate-800">
                {preview.affectedDates.length} date(s), {preview.affectedBrandIds.length} brand(s),{" "}
                {preview.entryChanges.length} entry change(s)
              </div>
            </div>
          </div>

          {hasAfterCritical ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <strong>Mandatory conflicts remain ({preview.after.criticalIssues}).</strong> Applying
                this change will leave uncovered brand/process slots that require manual backup
                assignment.
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                All mandatory coverage constraints remain satisfied after this change.
              </div>
            </div>
          )}

          {/* New Issues Introduced */}
          {preview.newIssues.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                Newly Introduced Conflicts ({preview.newIssues.length})
              </h3>
              <div className="space-y-2">
                {preview.newIssues.map((iss) => (
                  <div
                    key={iss.id}
                    className="rounded-lg border border-red-200 bg-red-50/40 p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={iss.severity} />
                      <span className="font-medium text-slate-900">{iss.date}</span>
                      {iss.brandId && (
                        <span className="text-slate-700">
                          {brandMap.get(iss.brandId)?.name}
                          {iss.processId ? ` · ${procMap.get(iss.processId)?.name}` : ""}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-slate-800">{iss.explanation}</p>
                    <p className="mt-1 text-xs text-blue-700">{iss.suggestedResolution}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Entry Diff Table */}
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">
              Affected Roster Entries ({preview.entryChanges.length})
            </h3>
            {preview.entryChanges.length === 0 ? (
              <p className="text-sm text-slate-500">No existing roster cells were altered.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Employee</th>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Before</th>
                      <th className="px-3 py-2 font-medium">After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {preview.entryChanges.slice(0, 25).map((chg) => {
                      const emp = empMap.get(chg.employeeId);
                      return (
                        <tr key={`${chg.employeeId}-${chg.date}`}>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {emp?.fullName ?? chg.employeeId}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{chg.date}</td>
                          <td className="px-3 py-2">
                            {chg.beforeStatus === "NONE" ? (
                              "NONE"
                            ) : (
                              <RosterStatusBadge status={chg.beforeStatus} />
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <RosterStatusBadge status={chg.afterStatus} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button type="button" onClick={onCancel} className="ops-btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(currentMode)}
            className={hasAfterCritical ? "ops-btn-danger" : "ops-btn-primary"}
          >
            {hasAfterCritical
              ? "Apply Change & Flag Conflicts"
              : "Confirm & Apply Change"}
          </button>
        </div>
      </div>
    </div>
  );
}
