import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { AgentAvatar } from "../components/AgentAvatar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import type { SalesAgent } from "../types";

export function SalesAgentsList() {
  const { user } = useAuth();
  const { agents, leads, loading, refreshAgents } = useLeadContext();
  const [deleteTarget, setDeleteTarget] = useState<SalesAgent | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isAdmin = user?.role === "Admin";

  const statsByAgent = useMemo(() => {
    const map = new Map<
      string,
      { total: number; closed: number; open: number; winRate: number }
    >();
    for (const agent of agents) {
      const assigned = leads.filter((l) => l.salesAgent?._id === agent._id);
      const closed = assigned.filter((l) => l.status === "Closed").length;
      const total = assigned.length;
      map.set(agent._id, {
        total,
        closed,
        open: total - closed,
        winRate: total > 0 ? Math.round((closed / total) * 100) : 0,
      });
    }
    return map;
  }, [agents, leads]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteAgent(deleteTarget._id);
      toast.success(`Removed "${deleteTarget.name}"`);
      setDeleteTarget(null);
      await refreshAgents();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to remove sales agent"
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout
      breadcrumb="Sales Agents"
      section="Team"
      action={
        isAdmin ? (
          <Link
            to="/agentForm"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Agent</span>
          </Link>
        ) : null
      }
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isAdmin ? "Sales Agents" : "My Agent Profile"}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? "Manage team members and inspect assigned lead volume and win rates."
              : "Your sales agent profile and personal assigned lead metrics. Only Admins can view the full team directory."}
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : agents.length === 0 ? (
          <EmptyState
            title="No sales agents yet"
            description="Add your first sales agent so you can assign leads and track close rates."
            action={
              isAdmin ? (
                <Link
                  to="/agentForm"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-blue-600 rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Sales Agent</span>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {agents.map((agent) => {
              const stats = statsByAgent.get(agent._id) || {
                total: 0,
                closed: 0,
                open: 0,
                winRate: 0,
              };
              return (
                <div
                  key={agent._id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col justify-between gap-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <AgentAvatar agent={agent} size="lg" />
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {agent.name}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {agent.email}
                        </p>
                        {agent.createdAt && (
                          <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                            Joined {formatDate(agent.createdAt)}
                          </p>
                        )}
                      </div>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        aria-label={`Remove ${agent.name}`}
                        onClick={() => setDeleteTarget(agent)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Assigned</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {stats.total}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Closed</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {stats.closed}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Win Rate</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {stats.winRate}%
                      </div>
                    </div>
                  </div>

                  <Link
                    to={`/leadsByAgent?salesAgent=${encodeURIComponent(agent._id)}`}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors w-fit"
                  >
                    View assigned leads
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove sales agent?"
        description={
          deleteTarget && (statsByAgent.get(deleteTarget._id)?.total || 0) > 0
            ? `${deleteTarget.name} currently owns ${statsByAgent.get(deleteTarget._id)?.total} lead(s). Reassign them before removing.`
            : `Remove "${deleteTarget?.name || ""}" from the sales team directory?`
        }
        confirmLabel="Remove Agent"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
