import { useEffect, useState } from "react";
import { Edit2, Plus, Power, Search, X } from "lucide-react";
import { ALL_SKILLS } from "../data/seedData";
import { useRoster } from "../context/RosterContext";
import { employeeSchema } from "../validation/schemas";
import { WEEKDAY_NAMES } from "../components/StatusBadge";
import type { DayOfWeek, Employee } from "../types/roster";

export function EmployeesPage() {
  const { dataset, navFilters, upsertEmployee, toggleEmployeeActive } = useRoster();
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState(navFilters.podId ?? "ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const [editing, setEditing] = useState<Employee | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [blockedInput, setBlockedInput] = useState("");

  useEffect(() => {
    if (navFilters.podId) setPodFilter(navFilters.podId);
  }, [navFilters]);

  if (!dataset) return null;

  const podMap = new Map(dataset.pods.map((p) => [p.id, p]));
  const brandMap = new Map(dataset.brands.map((b) => [b.id, b]));

  const filtered = dataset.employees.filter((e) => {
    if (podFilter !== "ALL" && e.podId !== podFilter) return false;
    if (statusFilter === "ACTIVE" && !e.active) return false;
    if (statusFilter === "INACTIVE" && e.active) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (
        !e.fullName.toLowerCase().includes(q) &&
        !e.employeeCode.toLowerCase().includes(q) &&
        !e.email.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const openCreate = () => {
    const nextNum = dataset.employees.length + 1;
    const code = `EMP-${String(nextNum).padStart(3, "0")}`;
    setIsNew(true);
    setFormError(null);
    setBlockedInput("");
    setEditing({
      id: `emp-${Date.now()}`,
      employeeCode: code,
      fullName: "",
      email: "",
      active: true,
      podId: dataset.pods[0]?.id ?? "",
      isPodLead: false,
      skills: ["CS"],
      weeklyOffPreference: 0,
      availability: { availableDays: [0, 1, 2, 3, 4, 5, 6], blockedDates: [] },
      maxWorkingDaysPerMonth: 26,
      maxHoursPerWeek: 48,
      schedulingNotes: "",
    });
  };

  const openEdit = (emp: Employee) => {
    setIsNew(false);
    setFormError(null);
    setBlockedInput(emp.availability.blockedDates.join(", "));
    setEditing({
      ...emp,
      skills: [...emp.skills],
      availability: {
        availableDays: [...emp.availability.availableDays],
        blockedDates: [...emp.availability.blockedDates],
      },
    });
  };

  const handleSave = () => {
    if (!editing) return;
    const blockedDates = blockedInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = employeeSchema.safeParse({
      employeeCode: editing.employeeCode,
      fullName: editing.fullName,
      email: editing.email,
      active: editing.active,
      podId: editing.podId,
      isPodLead: editing.isPodLead,
      skills: editing.skills,
      weeklyOffPreference: editing.weeklyOffPreference,
      availableDays: editing.availability.availableDays,
      blockedDates,
      maxWorkingDaysPerMonth: editing.maxWorkingDaysPerMonth,
      maxHoursPerWeek: editing.maxHoursPerWeek,
      schedulingNotes: editing.schedulingNotes,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Validation failed.");
      return;
    }

    const dupCode = dataset.employees.some(
      (e) =>
        e.id !== editing.id &&
        e.employeeCode.toLowerCase() === editing.employeeCode.trim().toLowerCase()
    );
    if (dupCode) {
      setFormError(`Duplicate employee code: ${editing.employeeCode}`);
      return;
    }

    const dupEmail = dataset.employees.some(
      (e) =>
        e.id !== editing.id &&
        e.email.toLowerCase() === editing.email.trim().toLowerCase()
    );
    if (dupEmail) {
      setFormError(`Duplicate email address: ${editing.email}`);
      return;
    }

    const prev = dataset.employees.find((e) => e.id === editing.id);
    const availabilityChanged =
      !isNew &&
      prev &&
      (prev.active !== editing.active ||
        prev.availability.availableDays.join(",") !== editing.availability.availableDays.join(",") ||
        prev.availability.blockedDates.join(",") !== blockedDates.join(","));

    upsertEmployee(
      {
        ...editing,
        employeeCode: editing.employeeCode.trim().toUpperCase(),
        fullName: editing.fullName.trim(),
        email: editing.email.trim(),
        availability: {
          availableDays: editing.availability.availableDays,
          blockedDates,
        },
      },
      Boolean(availabilityChanged)
    );
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      <div className="ops-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, email..."
              className="ops-input w-60 pl-8"
            />
          </div>
          <select
            value={podFilter}
            onChange={(e) => setPodFilter(e.target.value)}
            className="ops-select"
          >
            <option value="ALL">All Pods</option>
            {dataset.pods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
            className="ops-select"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>
        <button type="button" onClick={openCreate} className="ops-btn-primary">
          <Plus className="h-4 w-4" /> Add Employee
        </button>
      </div>

      <div className="ops-card overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Employee</th>
              <th className="px-3 py-2.5 font-semibold">Pod & Role</th>
              <th className="px-3 py-2.5 font-semibold">Skills</th>
              <th className="px-3 py-2.5 font-semibold">Assigned Brands</th>
              <th className="px-3 py-2.5 font-semibold">Off Pref / Max Days</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {filtered.map((emp) => {
              const assignedBrands = Array.from(
                new Set(
                  dataset.assignments
                    .filter((a) => a.employeeId === emp.id && a.active)
                    .map((a) => brandMap.get(a.brandId)?.name ?? a.brandId)
                )
              );
              return (
                <tr key={emp.id} className={!emp.active ? "bg-slate-50/70 opacity-75" : ""}>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">{emp.fullName}</div>
                    <div className="text-[11px] text-slate-500">
                      {emp.employeeCode} · {emp.email}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-slate-800">{podMap.get(emp.podId)?.name.split(" — ")[0]}</div>
                    {emp.isPodLead && (
                      <span className="inline-block rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                        Pod Lead
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {emp.skills.map((sk) => (
                        <span
                          key={sk}
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {assignedBrands.length > 0 ? assignedBrands.join(", ") : "Bench / Reserve"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {emp.weeklyOffPreference !== null
                      ? WEEKDAY_NAMES[emp.weeklyOffPreference]
                      : "Any"}{" "}
                    · {emp.maxWorkingDaysPerMonth ?? 26}d/mo
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        emp.active
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {emp.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(emp)}
                        className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        title="Edit employee"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleEmployeeActive(emp.id)}
                        className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        title={emp.active ? "Deactivate employee" : "Activate employee"}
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

      {/* Create / Edit Employee Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-base font-semibold text-slate-900">
                {isNew ? "Add Employee" : `Edit Employee — ${editing.employeeCode}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {formError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Employee Code</label>
                  <input
                    type="text"
                    value={editing.employeeCode}
                    onChange={(e) => setEditing({ ...editing, employeeCode: e.target.value })}
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Full Name</label>
                  <input
                    type="text"
                    value={editing.fullName}
                    onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Email</label>
                  <input
                    type="email"
                    value={editing.email}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    className="ops-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Operational Pod</label>
                  <select
                    value={editing.podId}
                    onChange={(e) => setEditing({ ...editing, podId: e.target.value })}
                    className="ops-select w-full"
                  >
                    {dataset.pods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Preferred Weekly Off
                  </label>
                  <select
                    value={editing.weeklyOffPreference === null ? "" : editing.weeklyOffPreference}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        weeklyOffPreference:
                          e.target.value === "" ? null : (Number(e.target.value) as DayOfWeek),
                      })
                    }
                    className="ops-select w-full"
                  >
                    <option value="">No preference</option>
                    {WEEKDAY_NAMES.map((day, idx) => (
                      <option key={day} value={idx}>
                        {day}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">Max Days/Mo</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={editing.maxWorkingDaysPerMonth ?? 26}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          maxWorkingDaysPerMonth: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="ops-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">Max Hrs/Wk</label>
                    <input
                      type="number"
                      min={8}
                      max={84}
                      value={editing.maxHoursPerWeek ?? 48}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          maxHoursPerWeek: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="ops-input"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-slate-700">
                  Skills & Process Qualifications
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_SKILLS.map((skill) => {
                    const has = editing.skills.includes(skill);
                    return (
                      <label
                        key={skill}
                        className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={has}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setEditing({ ...editing, skills: [...editing.skills, skill] });
                            } else {
                              setEditing({
                                ...editing,
                                skills: editing.skills.filter((s) => s !== skill),
                              });
                            }
                          }}
                        />
                        {skill}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-slate-700">
                  Available Weekdays
                </label>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAY_NAMES.map((day, idx) => {
                    const d = idx as DayOfWeek;
                    const has = editing.availability.availableDays.includes(d);
                    return (
                      <label
                        key={day}
                        className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={has}
                          onChange={(e) => {
                            const nextDays = e.target.checked
                              ? [...editing.availability.availableDays, d].sort()
                              : editing.availability.availableDays.filter((x) => x !== d);
                            setEditing({
                              ...editing,
                              availability: { ...editing.availability, availableDays: nextDays },
                            });
                          }}
                        />
                        {day}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Blocked Dates (comma-separated YYYY-MM-DD)
                </label>
                <input
                  type="text"
                  value={blockedInput}
                  onChange={(e) => setBlockedInput(e.target.value)}
                  placeholder="2026-12-19, 2026-12-20"
                  className="ops-input"
                />
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.active}
                    onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                  />
                  Active employee
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.isPodLead}
                    onChange={(e) => setEditing({ ...editing, isPodLead: e.target.checked })}
                  />
                  Pod Lead designation
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button type="button" onClick={() => setEditing(null)} className="ops-btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={handleSave} className="ops-btn-primary">
                Save Employee
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
