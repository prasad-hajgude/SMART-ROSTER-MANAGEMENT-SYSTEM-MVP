import { Layout } from "./components/Layout";
import { RosterProvider, useRoster } from "./context/RosterContext";
import { BrandsProcessesPage } from "./pages/BrandsProcessesPage";
import { ConflictsCoveragePage } from "./pages/ConflictsCoveragePage";
import { DashboardPage } from "./pages/DashboardPage";
import { EmployeesPage } from "./pages/EmployeesPage";
import { LeaveHolidaysPage } from "./pages/LeaveHolidaysPage";
import { MonthlyRosterPage } from "./pages/MonthlyRosterPage";
import { PodsAssignmentsPage } from "./pages/PodsAssignmentsPage";
import { SettingsPage } from "./pages/SettingsPage";

function ActiveView() {
  const { activeNav, loading } = useRoster();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
        Loading Smart Roster workspace...
      </div>
    );
  }

  switch (activeNav) {
    case "dashboard":
      return <DashboardPage />;
    case "roster":
      return <MonthlyRosterPage />;
    case "employees":
      return <EmployeesPage />;
    case "brands":
      return <BrandsProcessesPage />;
    case "pods":
      return <PodsAssignmentsPage />;
    case "leaves":
      return <LeaveHolidaysPage />;
    case "conflicts":
      return <ConflictsCoveragePage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
}

export function App() {
  return (
    <RosterProvider>
      <Layout>
        <ActiveView />
      </Layout>
    </RosterProvider>
  );
}

export default App;
