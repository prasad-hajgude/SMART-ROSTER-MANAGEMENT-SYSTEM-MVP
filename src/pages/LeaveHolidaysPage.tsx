import { useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { useRoster } from "../context/RosterContext";
import { leaveRequestSchema, publicHolidaySchema } from "../validation/schemas";
import type { LeaveRequest, LeaveType, PublicHoliday } from "../types/roster";

export function LeaveHolidaysPage() {
  const {
    dataset,
    activeMonth,
    currentRoster,
    generateRosterForMonth,
    upsertLeaveRequest,
    updateLeaveStatus,
    upsertHoliday,
    deleteHoliday,
  } = useRoster();

  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveForm, setLeaveForm] = useState<LeaveRequest>({
    id: "",
    employeeId: "",
    startDate: `${activeMonth}-20`,
    endDate: `${activeMonth}-20`,
    leaveType: "PLANNED_LEAVE",
    status: "APPROVED",
    reason: "",
  });
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");
  const [holidayRecurring, setHolidayRecurring] = useState(false);
  const [holidayError, setHolidayError] = useState<string | null>(null);

  if (!dataset) return null;

  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));

  const openLeaveModal = () => {
    setLeaveError(null);
    setLeaveForm({
      id: `lv-${Date.now()}`,
      employeeId: dataset.employees.find((e) => e.active)?.id ?? "",
      startDate: `${activeMonth}-20`,
      endDate: `${activeMonth}-20`,
      leaveType: "PLANNED_LEAVE",
      status: "APPROVED",
      reason: "",
    });
    setShowLeaveModal(true);
  };

  const handleSaveLeave = () => {
    const parsed = leaveRequestSchema.safeParse(leaveForm);
    if (!parsed.success) {
      setLeaveError(parsed.error.issues[0]?.message ?? "Invalid leave request.");
      return;
    }

    const overlaps = dataset.leaves.some(
      (lv) =>
        lv.id !== leaveForm.id &&
        lv.employeeId === leaveForm.employeeId &&
        lv.status !== "REJECTED" &&
        leaveForm.startDate <= lv.endDate &&
        leaveForm.endDate >= lv.startDate
    );
    if (overlaps) {
      setLeaveError("Overlapping active/pending leave already exists for this employee and date range.");
      return;
    }

    upsertLeaveRequest(leaveForm);
    setShowLeaveModal(false);
  };

  const handleAddHoliday = () => {
    const parsed = publicHolidaySchema.safeParse({
      date: holidayDate,
      name: holidayName,
      recurring: holidayRecurring,
    });
    if (!parsed.success) {
      setHolidayError(parsed.error.issues[0]?.message ?? "Invalid holiday.");
      return;
    }
    const dup = dataset.holidays.some((h) => h.date === holidayDate);
    if (dup) {
      setHolidayError(`A holiday is already configured for ${holidayDate}.`);
      return;
    }
    const next: PublicHoliday = {
      id: `hol-${Date.now()}`,
      date: holidayDate,
      name: holidayName.trim(),
      recurring: holidayRecurring,
    };
    upsertHoliday(next);
    setHolidayDate("");
    setHolidayName("");
    setHolidayError(null);
  };

  return (
    <div className="space-y-6">
      {/* Pending Leaves Scenario Toggle */}
      <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Leave Impact Scenario Mode ({activeMonth})
          </h2>
          <p className="text-xs text-slate-500">
            Only APPROVED leaves affect the confirmed roster by default. Toggle pending leaves to
            preview potential coverage risks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              generateRosterForMonth({
                month: activeMonth,
                includePendingLeaves: !(currentRoster?.includePendingLeaves ?? false),
                preserveManualEdits: true,
              })
            }
            className={
              currentRoster?.includePendingLeaves ? "ops-btn-primary text-xs" : "ops-btn-secondary text-xs"
            }
          >
            {currentRoster?.includePendingLeaves
              ? "Scenario Active: Pending Leaves Included (Click to Revert)"
              : "Preview Roster with Pending Leaves"}
          </button>
          <button type="button" onClick={openLeaveModal} className="ops-btn-primary text-xs">
            <Plus className="h-3.5 w-3.5" /> Add Leave / Comp-Off
          </button>
        </div>
      </div>

      {/* Leaves & Comp-offs Table */}
      <div className="ops-card overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Leave & Comp-Off Requests ({dataset.leaves.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Employee</th>
                <th className="px-3 py-2.5 font-semibold">Dates</th>
                <th className="px-3 py-2.5 font-semibold">Type</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">Reason</th>
                <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {dataset.leaves.map((lv) => {
                const emp = empMap.get(lv.employeeId);
                return (
                  <tr key={lv.id}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {emp?.fullName} ({emp?.employeeCode})
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {lv.startDate === lv.endDate
                        ? lv.startDate
                        : `${lv.startDate} → ${lv.endDate}`}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{lv.leaveType.replace("_", " ")}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          lv.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700"
                            : lv.status === "PENDING"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {lv.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{lv.reason || "—"}</td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex gap-1.5">
                        {lv.status !== "APPROVED" && (
                          <button
                            type="button"
                            onClick={() => updateLeaveStatus(lv.id, "APPROVED")}
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                            title="Approve & analyze post-generation roster impact"
                          >
                            <Check className="h-3 w-3" /> Approve
                          </button>
                        )}
                        {lv.status !== "REJECTED" && (
                          <button
                            type="button"
                            onClick={() => updateLeaveStatus(lv.id, "REJECTED")}
                            className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Public Holidays Calendar */}
      <div className="ops-card p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Public Holiday Calendar ({dataset.holidays.length})
        </h2>
        <div className="mb-4 flex flex-wrap items-end gap-2.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">Date</label>
            <input
              type="date"
              value={holidayDate}
              onChange={(e) => setHolidayDate(e.target.value)}
              className="ops-input"
            />
          </div>
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block font-medium text-slate-700">Holiday Name</label>
            <input
              type="text"
              value={holidayName}
              onChange={(e) => setHolidayName(e.target.value)}
              placeholder="Diwali / Independence Day"
              className="ops-input"
            />
          </div>
          <label className="flex items-center gap-1.5 pb-2">
            <input
              type="checkbox"
              checked={holidayRecurring}
              onChange={(e) => setHolidayRecurring(e.target.checked)}
            />
            Recurring yearly
          </label>
          <button type="button" onClick={handleAddHoliday} className="ops-btn-primary text-xs">
            <Plus className="h-3.5 w-3.5" /> Add Holiday
          </button>
        </div>
        {holidayError && (
          <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
            {holidayError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {dataset.holidays
            .slice()
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((hol) => (
              <div
                key={hol.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{hol.name}</div>
                  <div className="text-slate-500">
                    {hol.date} {hol.recurring ? "· Recurring" : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteHoliday(hol.id)}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  title="Remove holiday"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
        </div>
      </div>

      {/* Add Leave Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-base font-semibold text-slate-900">
                Add Leave / Comp-Off Request
              </h3>
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              {leaveError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {leaveError}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-slate-700">Employee</label>
                <select
                  value={leaveForm.employeeId}
                  onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })}
                  className="ops-select w-full"
                >
                  {dataset.employees
                    .filter((e) => e.active)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.employeeCode} · {e.fullName}
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Start Date</label>
                  <input
                    type="date"
                    value={leaveForm.startDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">End Date</label>
                  <input
                    type="date"
                    value={leaveForm.endDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                    className="ops-input"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Leave Type</label>
                  <select
                    value={leaveForm.leaveType}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, leaveType: e.target.value as LeaveType })
                    }
                    className="ops-select w-full"
                  >
                    <option value="PLANNED_LEAVE">Planned Leave</option>
                    <option value="COMP_OFF">Comp-Off</option>
                    <option value="EMERGENCY_LEAVE">Emergency Leave</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Status</label>
                  <select
                    value={leaveForm.status}
                    onChange={(e) =>
                      setLeaveForm({
                        ...leaveForm,
                        status: e.target.value as LeaveRequest["status"],
                      })
                    }
                    className="ops-select w-full"
                  >
                    <option value="APPROVED">APPROVED (triggers roster impact check)</option>
                    <option value="PENDING">PENDING</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Reason</label>
                <input
                  type="text"
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  placeholder="Medical / family / campaign comp-off"
                  className="ops-input"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="ops-btn-secondary"
              >
                Cancel
              </button>
              <button type="button" onClick={handleSaveLeave} className="ops-btn-primary">
                Save Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
