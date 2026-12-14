import { Database, History, RotateCcw } from "lucide-react";
import { useRoster } from "../context/RosterContext";

export function SettingsPage() {
  const { dataset, persistenceStatus, resetDemo } = useRoster();

  if (!dataset) return null;

  return (
    <div className="space-y-6">
      <div className="ops-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Database className="h-4 w-4 text-blue-600" />
              Persistence & Environment Mode
            </h2>
            <p className="mt-1 text-sm font-medium text-slate-800">{persistenceStatus.label}</p>
            {persistenceStatus.warning && (
              <p className="mt-1 max-w-2xl text-xs text-amber-700">{persistenceStatus.warning}</p>
            )}
            <p className="mt-2 text-xs text-slate-500">
              Security note: Only the public Supabase anon key (`VITE_SUPABASE_ANON_KEY`) is ever
              referenced in frontend code. Never expose service-role keys in browser bundles. This
              MVP runs without multi-user authentication for assessment demonstration.
            </p>
          </div>
          <button type="button" onClick={resetDemo} className="ops-btn-secondary text-xs">
            <RotateCcw className="h-3.5 w-3.5" /> Reset Seed Dataset
          </button>
        </div>
      </div>

      {/* Audit History */}
      <div className="ops-card overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <History className="h-4 w-4 text-blue-600" />
            Audit & Change History ({dataset.auditLog.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Timestamp</th>
                <th className="px-4 py-2.5 font-semibold">Action</th>
                <th className="px-4 py-2.5 font-semibold">Actor</th>
                <th className="px-4 py-2.5 font-semibold">Summary</th>
                <th className="px-4 py-2.5 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {dataset.auditLog.map((rec) => (
                <tr key={rec.id}>
                  <td className="whitespace-nowrap px-4 py-2 text-slate-500">
                    {new Date(rec.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-2 font-medium text-blue-700">{rec.action}</td>
                  <td className="px-4 py-2 text-slate-700">{rec.actor}</td>
                  <td className="px-4 py-2 text-slate-900">{rec.summary}</td>
                  <td className="px-4 py-2 text-slate-500">{rec.details || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
