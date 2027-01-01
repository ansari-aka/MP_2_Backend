import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { ThemeProvider, useTheme } from "./contexts/ThemeContext";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { LeadManageProvider } from "./contexts/LeadContext";
import { AuthPage } from "./pages/AuthPage";
import { Dashboard } from "./pages/Dashboard";
import { LeadLists } from "./pages/LeadLists";
import { LeadDetails } from "./pages/LeadDetails";
import { LeadForm } from "./pages/LeadForm";
import { SalesAgentsList } from "./pages/SalesAgentsList";
import { AgentForm } from "./pages/AgentForm";
import { LeadsByStatus } from "./pages/LeadsByStatus";
import { LeadsByAgent } from "./pages/LeadsByAgent";
import { Reports } from "./pages/Reports";
import { ActivityLog } from "./pages/ActivityLog";
import { ApiDocs } from "./pages/ApiDocs";
import { UsersManagement } from "./pages/UsersManagement";

function AppRoutes() {
  const { user, setupStatus, checking } = useAuth();
  const { theme } = useTheme();

  if (checking && !setupStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500 dark:text-slate-400">
        Connecting to Anvaya CRM...
      </div>
    );
  }

  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3200,
          style: {
            fontSize: "13px",
            borderRadius: "8px",
            border: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0",
            background: theme === "dark" ? "#0f172a" : "#ffffff",
            color: theme === "dark" ? "#f1f5f9" : "#0f172a",
          },
        }}
      />

      {!setupStatus?.mongoConnected || !user ? (
        <AuthPage />
      ) : (
        <LeadManageProvider>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/leadsOverview" element={<LeadLists />} />
            <Route path="/leads/:leadId" element={<LeadDetails />} />
            <Route path="/leadForm" element={<LeadForm />} />
            <Route path="/leadForm/:leadId" element={<LeadForm />} />
            <Route path="/salesAgent" element={<SalesAgentsList />} />
            <Route path="/agentForm" element={<AgentForm />} />
            <Route path="/users" element={<UsersManagement />} />
            <Route path="/leadsByStatus" element={<LeadsByStatus />} />
            <Route path="/leadsByAgent" element={<LeadsByAgent />} />
            <Route path="/activity" element={<ActivityLog />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/api-docs" element={<ApiDocs />} />
          </Routes>
        </LeadManageProvider>
      )}
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
