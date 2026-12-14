import { useState } from "react";
import { Edit2, Plus, Power, X } from "lucide-react";
import { useRoster } from "../context/RosterContext";
import { employeeHasSkills } from "../engine/calendar";
import { assignmentSchema, podSchema } from "../validation/schemas";
import type { Assignment, Pod } from "../types/roster";

export function PodsAssignmentsPage() {
  const { dataset, upsertPod, upsertAssignment, toggleAssignmentActive } = useRoster();
  const [editingPod, setEditingPod] = useState<Pod | null>(null);
  const [editingAsg, setEditingAsg] = useState<Assignment | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  if (!dataset) return null;

  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));
  const brandMap = new Map(dataset.brands.map((b) => [b.id, b]));
  const procMap = new Map(dataset.processes.map((p) => [p.id, p]));

  const handleSavePod = () => {
    if (!editingPod) return;
    const parsed = podSchema.safeParse(editingPod);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid pod.");
      return;
    }
    upsertPod(editingPod);
    setEditingPod(null);
  };

  const handleSaveAssignment = () => {
    if (!editingAsg) return;
    const parsed = assignmentSchema.safeParse(editingAsg);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid assignment.");
      return;
    }

    const emp = empMap.get(editingAsg.employeeId);
    const proc = procMap.get(editingAsg.processId);
    if (!emp || !emp.active) {
      setFormError("Inactive employees cannot receive active assignments.");
      return;
    }
    if (proc && !employeeHasSkills(emp, proc)) {
      setFormError(
        `${emp.fullName} lacks required skill(s): ${proc.requiredSkills.join(", ")}.`
      );
      return;
    }

    const duplicate = dataset.assignments.some(
      (a) =>
        a.id !== editingAsg.id &&
        a.active &&
        editingAsg.active &&
        a.employeeId === editingAsg.employeeId &&
        a.brandId === editingAsg.brandId &&
        a.processId === editingAsg.processId
    );
    if (duplicate) {
      setFormError(
        "Duplicate active assignment: this employee is already assigned to this brand and process."
      );
      return;
    }

    upsertAssignment(editingAsg);
    setEditingAsg(null);
  };

  return (
    <div className="space-y-6">
      {/* Pods Grid */}
      <div className="ops-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Operational Pods ({dataset.pods.length})
            </h2>
            <p className="text-xs text-slate-500">
              Pods group employees under pod leads while assignments map capacity to brands/processes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setEditingPod({
                id: `pod-${Date.now()}`,
                name: "",
                leadEmployeeId: null,
                active: true,
                description: "",
              });
            }}
            className="ops-btn-primary text-xs"
          >
            <Plus className="h-3.5 w-3.5" /> Add Pod
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {dataset.pods.map((pod) => {
            const members = dataset.employees.filter((e) => e.podId === pod.id && e.active);
            const lead = pod.leadEmployeeId ? empMap.get(pod.leadEmployeeId) : undefined;
            return (
              <div key={pod.id} className="rounded-lg border border-slate-200 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{pod.name}</div>
                    <div className="mt-0.5 text-slate-600">
                      Lead: <strong>{lead?.fullName ?? "Unassigned"}</strong> · {members.length}{" "}
                      active members
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setEditingPod({ ...pod });
                    }}
                    className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-50"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-slate-500">{pod.description}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Resource Assignments Table */}
      <div className="ops-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Brand & Process Resource Assignments ({dataset.assignments.length})
            </h2>
            <p className="text-xs text-slate-500">
              Multi-brand assignments share the same employee capacity without double-counting headcount.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              const firstProc = dataset.processes[0];
              setEditingAsg({
                id: `asg-${Date.now()}`,
                employeeId: dataset.employees.find((e) => e.active)?.id ?? "",
                brandId: firstProc?.brandId ?? "",
                processId: firstProc?.id ?? "",
                effectiveFrom: "2026-12-01",
                effectiveTo: null,
                active: true,
                allocationPercentage: 50,
                primaryAssignment: false,
              });
            }}
            className="ops-btn-primary text-xs"
          >
            <Plus className="h-3.5 w-3.5" /> Assign Resource
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Employee</th>
                <th className="px-3 py-2.5 font-semibold">Brand · Process</th>
                <th className="px-3 py-2.5 font-semibold">Effective Window</th>
                <th className="px-3 py-2.5 font-semibold">Allocation</th>
                <th className="px-3 py-2.5 font-semibold">Primary</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {dataset.assignments.map((asg) => {
                const emp = empMap.get(asg.employeeId);
                const brand = brandMap.get(asg.brandId);
                const proc = procMap.get(asg.processId);
                return (
                  <tr key={asg.id} className={!asg.active ? "bg-slate-50 opacity-70" : ""}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {emp?.fullName} ({emp?.employeeCode})
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {brand?.name} · <strong>{proc?.name}</strong>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {asg.effectiveFrom} → {asg.effectiveTo || "Ongoing"}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {asg.allocationPercentage ?? 100}%
                    </td>
                    <td className="px-3 py-2.5">
                      {asg.primaryAssignment ? (
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                          Primary
                        </span>
                      ) : (
                        <span className="text-slate-400">Secondary</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          asg.active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {asg.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setFormError(null);
                            setEditingAsg({ ...asg });
                          }}
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAssignmentActive(asg.id)}
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                          title="Activate/deactivate assignment"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pod Modal */}
      {editingPod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-base font-semibold text-slate-900">Operational Pod</h3>
              <button
                type="button"
                onClick={() => setEditingPod(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              {formError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-slate-700">Pod Name</label>
                <input
                  type="text"
                  value={editingPod.name}
                  onChange={(e) => setEditingPod({ ...editingPod, name: e.target.value })}
                  className="ops-input"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Pod Lead</label>
                <select
                  value={editingPod.leadEmployeeId ?? ""}
                  onChange={(e) =>
                    setEditingPod({
                      ...editingPod,
                      leadEmployeeId: e.target.value || null,
                    })
                  }
                  className="ops-select w-full"
                >
                  <option value="">Unassigned</option>
                  {dataset.employees
                    .filter((e) => e.active)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.employeeCode} · {e.fullName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Description</label>
                <input
                  type="text"
                  value={editingPod.description}
                  onChange={(e) => setEditingPod({ ...editingPod, description: e.target.value })}
                  className="ops-input"
                />
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingPod.active}
                  onChange={(e) => setEditingPod({ ...editingPod, active: e.target.checked })}
                />
                Pod active
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button type="button" onClick={() => setEditingPod(null)} className="ops-btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={handleSavePod} className="ops-btn-primary">
                Save Pod
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assignment Modal */}
      {editingAsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-base font-semibold text-slate-900">Resource Assignment</h3>
              <button
                type="button"
                onClick={() => setEditingAsg(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              {formError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-slate-700">Employee</label>
                <select
                  value={editingAsg.employeeId}
                  onChange={(e) => setEditingAsg({ ...editingAsg, employeeId: e.target.value })}
                  className="ops-select w-full"
                >
                  {dataset.employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} · {e.fullName} ({e.skills.join("/")})
                      {!e.active ? " [INACTIVE]" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Brand & Process</label>
                <select
                  value={editingAsg.processId}
                  onChange={(e) => {
                    const proc = procMap.get(e.target.value);
                    setEditingAsg({
                      ...editingAsg,
                      processId: e.target.value,
                      brandId: proc?.brandId ?? editingAsg.brandId,
                    });
                  }}
                  className="ops-select w-full"
                >
                  {dataset.processes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {brandMap.get(p.brandId)?.name} · {p.name} (Skills: {p.requiredSkills.join(",")})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Effective From</label>
                  <input
                    type="date"
                    value={editingAsg.effectiveFrom}
                    onChange={(e) =>
                      setEditingAsg({ ...editingAsg, effectiveFrom: e.target.value })
                    }
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Effective To (Optional)
                  </label>
                  <input
                    type="date"
                    value={editingAsg.effectiveTo ?? ""}
                    onChange={(e) =>
                      setEditingAsg({
                        ...editingAsg,
                        effectiveTo: e.target.value || null,
                      })
                    }
                    className="ops-input"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Allocation %</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={editingAsg.allocationPercentage ?? 100}
                    onChange={(e) =>
                      setEditingAsg({
                        ...editingAsg,
                        allocationPercentage: Number(e.target.value),
                      })
                    }
                    className="ops-input"
                  />
                </div>
                <div className="flex items-end gap-4 pb-1.5">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(editingAsg.primaryAssignment)}
                      onChange={(e) =>
                        setEditingAsg({ ...editingAsg, primaryAssignment: e.target.checked })
                      }
                    />
                    Primary
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={editingAsg.active}
                      onChange={(e) =>
                        setEditingAsg({ ...editingAsg, active: e.target.checked })
                      }
                    />
                    Active
                  </label>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button type="button" onClick={() => setEditingAsg(null)} className="ops-btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={handleSaveAssignment} className="ops-btn-primary">
                Save Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
