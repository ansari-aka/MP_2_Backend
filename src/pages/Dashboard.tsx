import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search, X } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { LeadTable } from "../components/LeadTable";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { TableSkeleton } from "../components/Skeleton";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { formatCurrency } from "../lib/format";
import { LEAD_STATUSES, type Lead, type LeadStatus } from "../types";

export function Dashboard() {
  const { user } = useAuth();
  const { leads, agents, loading, error, refreshLeads } = useLeadContext();
  const [statusFilter, setStatusFilter] = useState<"All" | LeadStatus>("All");
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canModifyLead = (lead: Lead) =>
    user?.role === "Admin" || user?.salesAgent === lead.salesAgent?._id;

  const metrics = useMemo(() => {
    const total = leads.length;
    const closedLeads = leads.filter((l) => l.status === "Closed");
    const openLeads = leads.filter((l) => l.status !== "Closed");
    const closed = closedLeads.length;
    const inPipeline = total - closed;
    const pipelineValue = openLeads.reduce(
      (sum, l) => sum + (Number(l.dealValue) || 0),
      0
    );
    const closedValue = closedLeads.reduce(
      (sum, l) => sum + (Number(l.dealValue) || 0),
      0
    );
    const avgDays =
      total > 0
        ? (
            leads.reduce((acc, l) => acc + (Number(l.timeToClose) || 0), 0) /
            total
          ).toFixed(1)
        : "0.0";
    const statusCounts = LEAD_STATUSES.map((s) => ({
      status: s,
      count: leads.filter((l) => l.status === s).length,
    }));
    return {
      total,
      closed,
      inPipeline,
      pipelineValue,
      closedValue,
      avgDays,
      statusCounts,
    };
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((lead) => {
      const statusOk = statusFilter === "All" || lead.status === statusFilter;
      const searchOk =
        !q ||
        lead.name.toLowerCase().includes(q) ||
        lead.source.toLowerCase().includes(q) ||
        (lead.salesAgent?.name || "").toLowerCase().includes(q) ||
        (lead.tags || []).some((t) => t.toLowerCase().includes(q));
      return statusOk && searchOk;
    });
  }, [leads, statusFilter, query]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteLead(deleteTarget._id);
      toast.success(`Removed "${deleteTarget.name}"`);
      setDeleteTarget(null);
      await refreshLeads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove lead");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout breadcrumb="Overview">
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {user?.role === "Admin" ? "Sales Pipeline" : "My Sales Pipeline"}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {user?.role === "Admin"
                ? `Organization-wide deals, workload, and close velocity across ${agents.length} sales ${agents.length === 1 ? "agent" : "agents"}.`
                : `Leads assigned directly to ${user?.name || "your account"}. Only Admins can view the full team pipeline.`}
            </p>
          </div>
          <Link
            to="/reports"
            className="text-sm font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
          >
            {user?.role === "Admin" ? "View pipeline reports" : "View my reports"}
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-5 sm:p-6">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {user?.role === "Admin" ? "Total Leads" : "My Leads"}
            </div>
            <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {metrics.total}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {user?.role === "Admin" ? "All tracked accounts" : "Assigned to you"}
            </div>
          </div>
          <div className="p-5 sm:p-6 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Open Pipeline</div>
            <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {metrics.pipelineValue > 0
                ? formatCurrency(metrics.pipelineValue)
                : metrics.inPipeline}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {metrics.inPipeline} open {metrics.inPipeline === 1 ? "opportunity" : "opportunities"}
            </div>
          </div>
          <div className="p-5 sm:p-6">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Closed Revenue</div>
            <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {metrics.closedValue > 0
                ? formatCurrency(metrics.closedValue)
                : metrics.closed}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {metrics.total > 0
                ? `${metrics.closed} won · ${Math.round((metrics.closed / metrics.total) * 100)}% win rate`
                : "No closed leads yet"}
            </div>
          </div>
          <div className="p-5 sm:p-6 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg. Time to Close</div>
            <div className="mt-2 font-mono text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {metrics.avgDays}
              <span className="ml-1 text-base font-normal text-slate-500 dark:text-slate-400">days</span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Across current pipeline</div>
          </div>
        </div>

        <section aria-label="Pipeline stages" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Stage Distribution
            </h2>
            <Link
              to="/leadsByStatus"
              className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              Open board view
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {metrics.statusCounts.map(({ status, count }) => {
              const pct =
                metrics.total > 0 ? Math.round((count / metrics.total) * 100) : 0;
              return (
                <Link
                  key={status}
                  to={`/leadsByStatus?status=${encodeURIComponent(status)}`}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg p-4 transition-colors block"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{status}</div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {count}
                    </span>
                    <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                      {pct}%
                    </span>
                  </div>
                  <div className="mt-2.5 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        status === "Closed"
                          ? "bg-emerald-600 dark:bg-emerald-500"
                          : status === "Proposal Sent"
                          ? "bg-amber-500"
                          : status === "Qualified"
                          ? "bg-blue-600 dark:bg-blue-500"
                          : status === "Contacted"
                          ? "bg-sky-500"
                          : "bg-slate-400 dark:bg-slate-500"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full"
              role="tablist"
              aria-label="Filter leads by status"
            >
              {(["All", ...LEAD_STATUSES] as const).map((tab) => {
                const active = statusFilter === tab;
                return (
                  <button
                    key={tab}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    {tab}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search leads, agents, tags"
                placeholder="Search leads, agents, tags..."
                className="w-full pl-9 pr-8 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {error ? (
            <div className="p-5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : loading ? (
            <TableSkeleton rows={6} />
          ) : filteredLeads.length > 0 ? (
            <LeadTable
              leads={filteredLeads}
              canModify={canModifyLead}
              onDeleteRequest={(lead) => setDeleteTarget(lead)}
            />
          ) : (
            <EmptyState
              title="No matching leads"
              description={
                query || statusFilter !== "All"
                  ? "Try clearing your search or selecting another pipeline stage."
                  : "Create your first sales lead to start tracking your pipeline."
              }
              action={
                query || statusFilter !== "All" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setStatusFilter("All");
                    }}
                    className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Reset filters
                  </button>
                ) : (
                  <Link
                    to="/leadForm"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add First Lead</span>
                  </Link>
                )
              }
            />
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete lead?"
        description={`"${deleteTarget?.name || ""}" and its comments will be permanently removed from your pipeline.`}
        confirmLabel="Delete Lead"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
