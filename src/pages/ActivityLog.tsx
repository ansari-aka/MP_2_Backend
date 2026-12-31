import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, RefreshCw } from "lucide-react";
import { Layout } from "../components/Layout";
import { EmptyState } from "../components/EmptyState";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../lib/api";
import { formatDate, formatRelativeDate } from "../lib/format";
import type { ActivityLogItem } from "../types";

const ADMIN_ENTITY_FILTERS: Array<{ label: string; value: string }> = [
  { label: "All Activity", value: "" },
  { label: "Leads", value: "lead" },
  { label: "Comments", value: "comment" },
  { label: "Sales Agents", value: "agent" },
  { label: "Accounts", value: "user" },
];

const AGENT_ENTITY_FILTERS: Array<{ label: string; value: string }> = [
  { label: "All Activity", value: "" },
  { label: "My Leads", value: "lead" },
  { label: "Comments", value: "comment" },
];

export function ActivityLog() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";
  const entityFilters = isAdmin ? ADMIN_ENTITY_FILTERS : AGENT_ENTITY_FILTERS;
  const [items, setItems] = useState<ActivityLogItem[]>([]);
  const [entityType, setEntityType] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadActivity = async (type: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getActivity({ entityType: type, limit: 150 });
      setItems(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load activity log"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadActivity(entityType);
  }, [entityType]);

  return (
    <Layout
      breadcrumb={isAdmin ? "Activity Log" : "My Activity"}
      section="Audit"
      action={
        <button
          type="button"
          onClick={() => void loadActivity(entityType)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isAdmin ? "Activity Log" : "My Activity"}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? "Organization-wide audit trail of lead updates, stage changes, reassignments, comments, and team actions."
              : "Recent updates, stage changes, and comments for leads assigned to you."}
          </p>
        </div>

        <div
          className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Filter activity by category"
        >
          {entityFilters.map((tab) => {
            const active = entityType === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setEntityType(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="p-5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        ) : loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="p-4 h-16 animate-pulse flex items-center gap-4">
                <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800" />
                <div className="h-3.5 w-80 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No activity recorded yet"
            description="Important changes to leads, comments, and sales agents will appear here automatically."
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item) => {
              const isLeadLink =
                (item.entityType === "lead" || item.entityType === "comment") &&
                item.entityId &&
                item.action !== "lead.deleted";
              return (
                <div
                  key={item._id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="mt-0.5 p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                      <Activity className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-slate-900 dark:text-slate-100">
                        {item.summary}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{item.actorRole}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">
                          {item.action}
                        </span>
                        {isLeadLink && (
                          <>
                            <span aria-hidden="true">·</span>
                            <Link
                              to={`/leads/${item.entityId}`}
                              className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                            >
                              Open lead
                            </Link>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div
                    className="pl-9 sm:pl-0 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0"
                    title={formatDate(item.createdAt)}
                  >
                    {formatRelativeDate(item.createdAt)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
