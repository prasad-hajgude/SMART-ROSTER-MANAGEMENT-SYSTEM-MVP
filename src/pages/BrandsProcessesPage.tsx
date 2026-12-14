import { useEffect, useState } from "react";
import { Edit2, Plus, X } from "lucide-react";
import { ALL_SKILLS } from "../data/seedData";
import { useRoster } from "../context/RosterContext";
import { brandSchema, processSchema } from "../validation/schemas";
import { PolicyLabel, WEEKDAY_NAMES } from "../components/StatusBadge";
import type { Brand, DayOfWeek, OperatingPolicy, ProcessConfig, ShiftType } from "../types/roster";

export function BrandsProcessesPage() {
  const { dataset, navFilters, upsertBrand, upsertProcess } = useRoster();
  const [selectedBrandId, setSelectedBrandId] = useState<string>(navFilters.brandId ?? "");
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [editingProc, setEditingProc] = useState<ProcessConfig | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (navFilters.brandId) setSelectedBrandId(navFilters.brandId);
  }, [navFilters]);

  if (!dataset) return null;

  const activeBrand =
    dataset.brands.find((b) => b.id === selectedBrandId) ?? dataset.brands[0];

  const empMap = new Map(dataset.employees.map((e) => [e.id, e]));

  const saveBrand = () => {
    if (!editingBrand) return;
    const parsed = brandSchema.safeParse(editingBrand);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid brand fields.");
      return;
    }
    const dup = dataset.brands.some(
      (b) =>
        b.id !== editingBrand.id &&
        (b.code.toLowerCase() === editingBrand.code.trim().toLowerCase() ||
          b.name.toLowerCase() === editingBrand.name.trim().toLowerCase())
    );
    if (dup) {
      setFormError("Brand code or name already exists.");
      return;
    }
    upsertBrand({
      ...editingBrand,
      code: editingBrand.code.trim().toUpperCase(),
      name: editingBrand.name.trim(),
    });
    setSelectedBrandId(editingBrand.id);
    setEditingBrand(null);
  };

  const saveProcess = () => {
    if (!editingProc) return;
    const parsed = processSchema.safeParse(editingProc);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid process fields.");
      return;
    }
    upsertProcess({ ...editingProc, name: editingProc.name.trim() });
    setEditingProc(null);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Brands List */}
      <div className="ops-card flex flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">
            D2C Brands ({dataset.brands.length})
          </h2>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setEditingBrand({
                id: `brd-${Date.now()}`,
                code: "",
                name: "",
                active: true,
                notes: "",
              });
            }}
            className="ops-btn-primary px-2.5 py-1 text-xs"
          >
            <Plus className="h-3.5 w-3.5" /> Add Brand
          </button>
        </div>

        <div className="divide-y divide-slate-100 overflow-y-auto">
          {dataset.brands.map((brand) => {
            const procCount = dataset.processes.filter((p) => p.brandId === brand.id).length;
            const uniqueEmps = new Set(
              dataset.assignments
                .filter((a) => a.brandId === brand.id && a.active)
                .map((a) => a.employeeId)
            ).size;
            const selected = activeBrand?.id === brand.id;
            return (
              <div
                key={brand.id}
                onClick={() => setSelectedBrandId(brand.id)}
                className={`flex cursor-pointer items-center justify-between px-4 py-3 transition-colors ${
                  selected ? "bg-blue-50/70" : "hover:bg-slate-50"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 text-sm">{brand.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {brand.code}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {procCount} process(es) · {uniqueEmps} assigned staff
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFormError(null);
                    setEditingBrand({ ...brand });
                  }}
                  className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-white"
                  title="Edit brand"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Brand Processes */}
      <div className="space-y-4 lg:col-span-2">
        {activeBrand && (
          <div className="ops-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeBrand.name} ({activeBrand.code})
                </h2>
                <p className="text-xs text-slate-500">
                  {activeBrand.notes || "Configure independent process operating calendars and staffing rules."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setEditingProc({
                    id: `prc-${Date.now()}`,
                    brandId: activeBrand.id,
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
                  });
                }}
                className="ops-btn-primary text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Add Process to {activeBrand.code}
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {dataset.processes
                .filter((p) => p.brandId === activeBrand.id)
                .map((proc) => {
                  const assignedEmps = dataset.assignments
                    .filter((a) => a.processId === proc.id && a.active)
                    .map((a) => empMap.get(a.employeeId)?.fullName ?? a.employeeId);
                  const overrides = Object.entries(proc.dailyMinStaffing)
                    .map(([d, count]) => `${WEEKDAY_NAMES[Number(d)]}:${count}`)
                    .join(", ");

                  return (
                    <div
                      key={proc.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {proc.name}
                            </span>
                            <PolicyLabel policy={proc.operatingPolicy} />
                            {!proc.active && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                                Inactive
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                            <span>
                              <strong>Min Staffing:</strong> {proc.minStaffing}
                              {overrides ? ` (Overrides: ${overrides})` : ""}
                            </span>
                            <span>
                              <strong>Shift:</strong> {proc.shift} ({proc.shiftStart}–{proc.shiftEnd})
                            </span>
                            <span>
                              <strong>Required Skills:</strong>{" "}
                              {proc.requiredSkills.join(", ") || "Any"}
                            </span>
                          </div>
                          <div className="mt-1 text-slate-600">
                            <strong>Assigned Staff:</strong>{" "}
                            {assignedEmps.length > 0 ? assignedEmps.join(", ") : "None assigned"}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setFormError(null);
                            setEditingProc({
                              ...proc,
                              customOperatingDays: [...proc.customOperatingDays],
                              dailyMinStaffing: { ...proc.dailyMinStaffing },
                              requiredSkills: [...proc.requiredSkills],
                            });
                          }}
                          className="ops-btn-secondary px-2.5 py-1 text-xs"
                        >
                          <Edit2 className="h-3 w-3" /> Edit Rules
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Brand Modal */}
      {editingBrand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-base font-semibold text-slate-900">Brand Details</h3>
              <button
                type="button"
                onClick={() => setEditingBrand(null)}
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
                <label className="mb-1 block font-medium text-slate-700">Brand Code</label>
                <input
                  type="text"
                  value={editingBrand.code}
                  onChange={(e) => setEditingBrand({ ...editingBrand, code: e.target.value })}
                  className="ops-input"
                  placeholder="AURA"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Brand Name</label>
                <input
                  type="text"
                  value={editingBrand.name}
                  onChange={(e) => setEditingBrand({ ...editingBrand, name: e.target.value })}
                  className="ops-input"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Operational Notes</label>
                <input
                  type="text"
                  value={editingBrand.notes}
                  onChange={(e) => setEditingBrand({ ...editingBrand, notes: e.target.value })}
                  className="ops-input"
                />
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingBrand.active}
                  onChange={(e) => setEditingBrand({ ...editingBrand, active: e.target.checked })}
                />
                Active brand
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button type="button" onClick={() => setEditingBrand(null)} className="ops-btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={saveBrand} className="ops-btn-primary">
                Save Brand
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Process Modal */}
      {editingProc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-base font-semibold text-slate-900">
                Process Rules — {editingProc.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProc(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
              {formError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Process Name</label>
                  <input
                    type="text"
                    value={editingProc.name}
                    onChange={(e) => setEditingProc({ ...editingProc, name: e.target.value })}
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Operating Policy</label>
                  <select
                    value={editingProc.operatingPolicy}
                    onChange={(e) =>
                      setEditingProc({
                        ...editingProc,
                        operatingPolicy: e.target.value as OperatingPolicy,
                      })
                    }
                    className="ops-select w-full"
                  >
                    <option value="EVERY_DAY">Every day (incl. Sundays & Holidays)</option>
                    <option value="EXCEPT_PUBLIC_HOLIDAYS">Every day except public holidays</option>
                    <option value="EXCEPT_SUNDAYS_AND_HOLIDAYS">
                      Every day except Sundays & holidays
                    </option>
                    <option value="CUSTOM">Custom operating days & exceptions</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Default Min Staffing
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={editingProc.minStaffing}
                    onChange={(e) =>
                      setEditingProc({ ...editingProc, minStaffing: Number(e.target.value) })
                    }
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Shift Window</label>
                  <select
                    value={editingProc.shift}
                    onChange={(e) =>
                      setEditingProc({ ...editingProc, shift: e.target.value as ShiftType })
                    }
                    className="ops-select w-full"
                  >
                    <option value="MORNING">MORNING (08:00–17:00)</option>
                    <option value="GENERAL">GENERAL (09:00–18:00)</option>
                    <option value="EVENING">EVENING (13:00–22:00)</option>
                    <option value="NIGHT">NIGHT (21:00–06:00)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Shift Start</label>
                  <input
                    type="text"
                    value={editingProc.shiftStart}
                    onChange={(e) => setEditingProc({ ...editingProc, shiftStart: e.target.value })}
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Shift End</label>
                  <input
                    type="text"
                    value={editingProc.shiftEnd}
                    onChange={(e) => setEditingProc({ ...editingProc, shiftEnd: e.target.value })}
                    className="ops-input"
                  />
                </div>
              </div>

              {editingProc.operatingPolicy === "CUSTOM" && (
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Custom Operating Weekdays
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAY_NAMES.map((day, idx) => {
                      const d = idx as DayOfWeek;
                      const checked = editingProc.customOperatingDays.includes(d);
                      return (
                        <label key={day} className="flex items-center gap-1 rounded border px-2 py-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...editingProc.customOperatingDays, d].sort()
                                : editingProc.customOperatingDays.filter((x) => x !== d);
                              setEditingProc({ ...editingProc, customOperatingDays: next });
                            }}
                          />
                          {day}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Day-Specific Min Staffing Overrides (optional)
                </label>
                <div className="grid grid-cols-7 gap-1.5">
                  {WEEKDAY_NAMES.map((day, idx) => {
                    const d = idx as DayOfWeek;
                    return (
                      <div key={day}>
                        <div className="mb-0.5 text-center text-[10px] text-slate-500">{day}</div>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={editingProc.dailyMinStaffing[d] ?? ""}
                          placeholder={String(editingProc.minStaffing)}
                          onChange={(e) => {
                            const nextOverrides = { ...editingProc.dailyMinStaffing };
                            if (e.target.value === "") delete nextOverrides[d];
                            else nextOverrides[d] = Number(e.target.value);
                            setEditingProc({ ...editingProc, dailyMinStaffing: nextOverrides });
                          }}
                          className="ops-input px-1 text-center text-xs"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">Required Skills</label>
                <div className="flex flex-wrap gap-2">
                  {ALL_SKILLS.map((sk) => (
                    <label key={sk} className="flex items-center gap-1 rounded border px-2 py-1">
                      <input
                        type="checkbox"
                        checked={editingProc.requiredSkills.includes(sk)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...editingProc.requiredSkills, sk]
                            : editingProc.requiredSkills.filter((s) => s !== sk);
                          setEditingProc({ ...editingProc, requiredSkills: next });
                        }}
                      />
                      {sk}
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingProc.active}
                  onChange={(e) => setEditingProc({ ...editingProc, active: e.target.checked })}
                />
                Process active
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button type="button" onClick={() => setEditingProc(null)} className="ops-btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={saveProcess} className="ops-btn-primary">
                Save Process Rules
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
