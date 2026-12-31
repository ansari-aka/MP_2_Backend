import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { LeadTable } from "../components/LeadTable";
import { AgentAvatar } from "../components/AgentAvatar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { TableSkeleton } from "../components/Skeleton";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { LEAD_PRIORITIES, LEAD_STATUSES, type Lead } from "../types";

export function LeadsByAgent() {
  const { user } = useAuth();
  const { leads, agents, loading, refreshLeads } = useLeadContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sortOrder, setSortOrder] = useState<"Ascending" | "Descending">("Ascending");
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedAgent = searchParams.get("salesAgent") || "";
  const selectedStatus = searchParams.get("status") || "";
  const selectedPriority = searchParams.get("priority") || "";

  const canModifyLead = (lead: Lead) =>
    user?.role === "Admin" || user?.salesAgent === lead.salesAgent?._id;

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const activeAgent = agents.find((a) => a._id === selectedAgent) || null;

  const filteredLeads = useMemo(() => {
    const list = leads.filter((lead) => {
      if (selectedAgent && lead.salesAgent?._id !== selectedAgent) return false;
      if (selectedStatus && lead.status !== selectedStatus) return false;
      if (selectedPriority && lead.priority !== selectedPriority) return false;
      return true;
    });
    return [...list].sort((a, b) =>
      sortOrder === "Ascending"
        ? a.timeToClose - b.timeToClose
        : b.timeToClose - a.timeToClose
    );
  }, [leads, selectedAgent, selectedStatus, selectedPriority, sortOrder]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteLead(deleteTarget._id);
      toast.success(`Removed "${deleteTarget.name}"`);
      setDeleteTarget(null);
      await refreshLeads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete lead");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout breadcrumb="By Agent" section="Pipeline">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {user?.role === "Admin" ? "Leads by Sales Agent" : "My Assigned Leads"}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {user?.role === "Admin"
              ? "Monitor individual workload, open deals, and close velocity per agent."
              : "View leads assigned directly to your account. Only Admins can inspect other agents' pipelines."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => updateParam("salesAgent", "")}
            className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
              !selectedAgent
                ? "bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600"
                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            All Agents
          </button>
          {agents.map((agent) => {
            const count = leads.filter(
              (l) => l.salesAgent?._id === agent._id
            ).length;
            const active = selectedAgent === agent._id;
            return (
              <button
                key={agent._id}
                type="button"
                onClick={() => updateParam("salesAgent", agent._id)}
                className={`inline-flex items-center gap-2.5 pl-2 pr-3.5 py-1.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? "bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600"
                    : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <AgentAvatar agent={agent} size="sm" />
                <span className="whitespace-nowrap">{agent.name}</span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? "text-slate-300 dark:text-blue-100" : "text-slate-400"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {activeAgent && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <AgentAvatar agent={activeAgent} size="lg" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {activeAgent.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{activeAgent.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-8 text-sm">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Showing</div>
                <div className="font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {filteredLeads.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Closed</div>
                <div className="font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {filteredLeads.filter((l) => l.status === "Closed").length}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Avg. Close</div>
                <div className="font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {filteredLeads.length > 0
                    ? `${Math.round(
                        filteredLeads.reduce((s, l) => s + l.timeToClose, 0) /
                          filteredLeads.length
                      )}d`
                    : "—"}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedStatus}
            onChange={(e) => updateParam("status", e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
          >
            <option value="">All Statuses</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={selectedPriority}
            onChange={(e) => updateParam("priority", e.target.value)}
            aria-label="Filter by priority"
            className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
          >
            <option value="">All Priorities</option>
            {LEAD_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={sortOrder}
            onChange={(e) =>
              setSortOrder(e.target.value as "Ascending" | "Descending")
            }
            aria-label="Sort by time to close"
            className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
          >
            <option value="Ascending">Time to Close: Low to High</option>
            <option value="Descending">Time to Close: High to Low</option>
          </select>
        </div>

        {loading ? (
          <TableSkeleton rows={6} />
        ) : filteredLeads.length > 0 ? (
          <LeadTable
            leads={filteredLeads}
            canModify={canModifyLead}
            onDeleteRequest={(lead) => setDeleteTarget(lead)}
          />
        ) : (
          <EmptyState
            title="No leads assigned"
            description="No leads match the selected sales agent and filter criteria."
          />
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete lead?"
        description={`"${deleteTarget?.name || ""}" will be permanently removed.`}
        confirmLabel="Delete Lead"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
