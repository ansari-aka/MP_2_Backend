import { useState } from "react";
import { Play } from "lucide-react";
import { Layout } from "../components/Layout";
import { rawApiCall } from "../lib/api";

interface EndpointSpec {
  id: string;
  group: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  auth: "Public" | "Authenticated" | "Admin";
  description: string;
  defaultBody?: string;
}

const ENDPOINTS: EndpointSpec[] = [
  {
    id: "health",
    group: "System",
    method: "GET",
    path: "/health",
    auth: "Public",
    description: "Check API availability and MongoDB Atlas connection state.",
  },
  {
    id: "setup-status",
    group: "Auth",
    method: "GET",
    path: "/auth/setup-status",
    auth: "Public",
    description: "Check whether MongoDB is connected and an initial Admin exists.",
  },
  {
    id: "auth-me",
    group: "Auth",
    method: "GET",
    path: "/auth/me",
    auth: "Authenticated",
    description: "Return the currently authenticated user profile and role.",
  },
  {
    id: "auth-users",
    group: "Auth",
    method: "GET",
    path: "/auth/users",
    auth: "Admin",
    description: "List all registered Admin and Sales Agent accounts.",
  },
  {
    id: "auth-user-role",
    group: "Auth",
    method: "PATCH",
    path: "/auth/users/<userId>",
    auth: "Admin",
    description:
      "Promote or demote a user between Admin and Sales Agent (prevents self-demotion or removing the last Admin).",
    defaultBody: JSON.stringify({ role: "Admin" }, null, 2),
  },
  {
    id: "auth-user-delete",
    group: "Auth",
    method: "DELETE",
    path: "/auth/users/<userId>",
    auth: "Admin",
    description: "Delete a user account (prevents self-deletion or removing the last Admin).",
  },
  {
    id: "leads-list",
    group: "Leads",
    method: "GET",
    path: "/leads",
    auth: "Authenticated",
    description:
      "List leads (Admins see all leads; Sales Agents see only their assigned leads). Optional params: status, salesAgent, priority, source, tag, search.",
  },
  {
    id: "leads-create",
    group: "Leads",
    method: "POST",
    path: "/leads",
    auth: "Authenticated",
    description:
      "Create a new lead in MongoDB and record an activity log entry. Sales Agents can only assign new leads to themselves.",
    defaultBody: JSON.stringify(
      {
        name: "Sample Enterprise Lead",
        source: "Website",
        salesAgent: "<agentId>",
        status: "New",
        priority: "High",
        timeToClose: 21,
        tags: ["Inbound"],
      },
      null,
      2
    ),
  },
  {
    id: "leads-update",
    group: "Leads",
    method: "PATCH",
    path: "/leads/<leadId>",
    auth: "Authenticated",
    description:
      "Update lead attributes or stage. Admins can edit any lead; Sales Agents can edit assigned leads.",
    defaultBody: JSON.stringify({ status: "Qualified" }, null, 2),
  },
  {
    id: "leads-bulk-status",
    group: "Leads",
    method: "POST",
    path: "/leads/bulk-status",
    auth: "Authenticated",
    description: "Bulk-update pipeline status for multiple selected leads (respects role ownership).",
    defaultBody: JSON.stringify(
      { leadIds: ["<leadId1>", "<leadId2>"], status: "Contacted" },
      null,
      2
    ),
  },
  {
    id: "leads-import",
    group: "Leads",
    method: "POST",
    path: "/leads/import",
    auth: "Authenticated",
    description: "Import up to 100 leads from CSV rows with server-side validation and tag syncing.",
    defaultBody: JSON.stringify(
      {
        leads: [
          {
            name: "Acme Expansion",
            company: "Acme Corp",
            email: "ops@acme.example",
            source: "Referral",
            status: "Qualified",
            priority: "High",
            dealValue: 45000,
            timeToClose: 14,
          },
        ],
      },
      null,
      2
    ),
  },
  {
    id: "agents-list",
    group: "Sales Agents",
    method: "GET",
    path: "/agents",
    auth: "Authenticated",
    description:
      "List sales agent profiles (Admins see all agents; Sales Agents see only their own profile).",
  },
  {
    id: "agents-create",
    group: "Sales Agents",
    method: "POST",
    path: "/agents",
    auth: "Admin",
    description: "Create a new sales agent profile.",
    defaultBody: JSON.stringify(
      { name: "New Agent", email: "agent@company.com" },
      null,
      2
    ),
  },
  {
    id: "tags-list",
    group: "Tags",
    method: "GET",
    path: "/tags",
    auth: "Authenticated",
    description: "List reusable CRM tags.",
  },
  {
    id: "activity-list",
    group: "Activity Log",
    method: "GET",
    path: "/activity?limit=25",
    auth: "Authenticated",
    description:
      "Fetch recent audit log events (Admins see all activity; Sales Agents see only activity on their assigned leads and actions). Supports entityType, action, leadId, and limit.",
  },
  {
    id: "report-pipeline",
    group: "Reports",
    method: "GET",
    path: "/report/pipeline",
    auth: "Authenticated",
    description:
      "Aggregate counts, deal value, weighted forecast, and trailing 7-day closes. Supports optional from/to (YYYY-MM-DD) params.",
  },
  {
    id: "report-week",
    group: "Reports",
    method: "GET",
    path: "/report/last-week",
    auth: "Authenticated",
    description:
      "List leads closed within the trailing 7 days, scoped to the user's role.",
  },
];

const METHOD_COLORS: Record<EndpointSpec["method"], string> = {
  GET: "text-emerald-700 dark:text-emerald-400",
  POST: "text-blue-700 dark:text-blue-400",
  PATCH: "text-amber-700 dark:text-amber-400",
  DELETE: "text-red-700 dark:text-red-400",
};

export function ApiDocs() {
  const [selectedId, setSelectedId] = useState(ENDPOINTS[4].id);
  const selected = ENDPOINTS.find((e) => e.id === selectedId) || ENDPOINTS[0];
  const [pathInput, setPathInput] = useState(selected.path);
  const [bodyInput, setBodyInput] = useState(selected.defaultBody || "");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    status: number;
    statusText: string;
    elapsedMs: number;
    body: unknown;
  } | null>(null);

  const handleSelect = (spec: EndpointSpec) => {
    setSelectedId(spec.id);
    setPathInput(spec.path);
    setBodyInput(spec.defaultBody || "");
    setResult(null);
  };

  const handleSend = async () => {
    setRunning(true);
    try {
      const normalizedPath = pathInput.startsWith("/") ? pathInput : `/${pathInput}`;
      const res = await rawApiCall(selected.method, normalizedPath, bodyInput);
      setResult(res);
    } catch (err) {
      setResult({
        status: 0,
        statusText: "Network Error",
        elapsedMs: 0,
        body: { error: err instanceof Error ? err.message : String(err) },
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <Layout breadcrumb="API Docs" section="Developer" action={null}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Interactive API Reference
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Inspect Anvaya CRM REST endpoints under <code className="font-mono text-xs">/api</code> and send live authenticated requests using your active session.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Endpoints List */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {ENDPOINTS.map((spec) => {
              const active = spec.id === selectedId;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => handleSelect(spec)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    active
                      ? "bg-slate-100 dark:bg-slate-800"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono text-[11px] font-semibold w-12 shrink-0 ${METHOD_COLORS[spec.method]}`}
                    >
                      {spec.method}
                    </span>
                    <span className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate">
                      {spec.path}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {spec.auth}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Request Tester */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{selected.group}</span>
                <span aria-hidden="true">·</span>
                <span>{selected.auth} access</span>
              </div>
              <h2 className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100">
                <span className={METHOD_COLORS[selected.method]}>
                  {selected.method}
                </span>{" "}
                /api{selected.path}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {selected.description}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1 flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 overflow-hidden">
                <span className="px-3 text-xs font-mono text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700">
                  /api
                </span>
                <input
                  type="text"
                  aria-label="API request path"
                  value={pathInput}
                  onChange={(e) => setPathInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs font-mono bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                />
                {pathInput && (
                  <button
                    type="button"
                    onClick={() => setPathInput("")}
                    aria-label="Clear path"
                    className="px-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={running}
                onClick={handleSend}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{running ? "Sending..." : "Send Request"}</span>
              </button>
            </div>

            {(selected.method === "POST" || selected.method === "PATCH") && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    JSON Request Body
                  </label>
                  {bodyInput && (
                    <button
                      type="button"
                      onClick={() => setBodyInput("")}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <textarea
                  rows={8}
                  value={bodyInput}
                  onChange={(e) => setBodyInput(e.target.value)}
                  className="w-full p-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>
            )}

            <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  Response
                </span>
                {result && (
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    HTTP {result.status} {result.statusText} · {result.elapsedMs}ms
                  </span>
                )}
              </div>
              <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed">
                {result
                  ? JSON.stringify(result.body, null, 2)
                  : "Click \"Send Request\" to test this endpoint live."}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
