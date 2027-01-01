import { useMemo, useState, type DragEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Columns3, GripVertical, List } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { LeadTable } from "../components/LeadTable";
import { AgentAvatar } from "../components/AgentAvatar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { formatCurrency, getPriorityTextClass } from "../lib/format";
import {
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  type Lead,
  type LeadStatus,
} from "../types";

export function LeadsByStatus() {
  const { user } = useAuth();
  const { leads, agents, loading, refreshLeads } = useLeadContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<"board" | "list">(
    searchParams.get("status") ? "list" : "board"
  );
  const [movingId, setMovingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStatus | null>(null);
  const [optimisticOverrides, setOptimisticOverrides] = useState<
    Record<string, LeadStatus>
  >({});
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedStatus = searchParams.get("status") || "";
  const selectedAgent = searchParams.get("salesAgent") || "";
  const selectedPriority = searchParams.get("priority") || "";

  const canModifyLead = (lead: Lead) =>
    user?.role === "Admin" || user?.salesAgent === lead.salesAgent?._id;

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const displayLeads = useMemo(() => {
    return leads
      .map((l) =>
        optimisticOverrides[l._id]
          ? { ...l, status: optimisticOverrides[l._id] }
          : l
      )
      .filter((lead) => {
        if (selectedStatus && lead.status !== selectedStatus) return false;
        if (selectedAgent && lead.salesAgent?._id !== selectedAgent) return false;
        if (selectedPriority && lead.priority !== selectedPriority) return false;
        return true;
      });
  }, [leads, optimisticOverrides, selectedStatus, selectedAgent, selectedPriority]);

  const handleStageMove = async (leadId: string, newStatus: LeadStatus) => {
    const target = leads.find((l) => l._id === leadId);
    if (!target || target.status === newStatus) return;
    if (!canModifyLead(target)) {
      toast.error("Sales Agents can only move leads assigned to them.");
      return;
    }

    setMovingId(leadId);
    setOptimisticOverrides((prev) => ({ ...prev, [leadId]: newStatus }));
    try {
      await api.updateLead(leadId, { status: newStatus });
      await refreshLeads();
      toast.success(`Moved "${target.name}" to ${newStatus}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to move lead");
    } finally {
      setOptimisticOverrides((prev) => {
        const next = { ...prev };
        delete next[leadId];
        return next;
      });
      setMovingId(null);
    }
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>, lead: Lead) => {
    if (!canModifyLead(lead)) {
      e.preventDefault();
      toast.error("Only Admins or the assigned agent can move this lead.");
      return;
    }
    setDraggingId(lead._id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", lead._id);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>, stage: LeadStatus) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverStage !== stage) {
      setDragOverStage(stage);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, stage: LeadStatus) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData("text/plain") || draggingId;
    setDragOverStage(null);
    setDraggingId(null);
    if (leadId) {
      void handleStageMove(leadId, stage);
    }
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDragOverStage(null);
  };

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
    <Layout breadcrumb="By Status" section="Pipeline">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Leads by Status
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {user?.role === "Admin"
                ? "Drag cards between columns to advance pipeline stages across all agents, or switch to list view."
                : "Drag your assigned leads between columns to advance stages, or switch to list view."}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setView("board")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                view === "board"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Board</span>
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                view === "list"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {view === "list" && (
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
          )}
          {user?.role === "Admin" && (
            <select
              value={selectedAgent}
              onChange={(e) => updateParam("salesAgent", e.target.value)}
              aria-label="Filter by sales agent"
              className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
            >
              <option value="">All Agents</option>
              {agents.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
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
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {LEAD_STATUSES.map((s) => (
              <div
                key={s}
                className="h-64 bg-slate-100 dark:bg-slate-800/60 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : view === "list" ? (
          displayLeads.length > 0 ? (
            <LeadTable
              leads={displayLeads}
              canModify={canModifyLead}
              onDeleteRequest={(lead) => setDeleteTarget(lead)}
            />
          ) : (
            <EmptyState
              title="No leads in this view"
              description="Try choosing a different status, agent, or priority filter."
            />
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 items-start">
            {LEAD_STATUSES.map((stage) => {
              const stageLeads = displayLeads.filter(
                (l) => l.status === stage
              );
              const isDropTarget = dragOverStage === stage;
              return (
                <div
                  key={stage}
                  onDragOver={(e) => handleDragOver(e, stage)}
                  onDragLeave={() => {
                    if (dragOverStage === stage) setDragOverStage(null);
                  }}
                  onDrop={(e) => handleDrop(e, stage)}
                  className={`rounded-lg p-3 space-y-3 min-h-[220px] border transition-colors ${
                    isDropTarget
                      ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 dark:border-blue-500 ring-1 ring-blue-400/40"
                      : "bg-slate-100/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {stage}
                    </h2>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {stageLeads.length}
                      {stageLeads.some((l) => (Number(l.dealValue) || 0) > 0)
                        ? ` · ${formatCurrency(
                            stageLeads.reduce(
                              (sum, l) => sum + (Number(l.dealValue) || 0),
                              0
                            )
                          )}`
                        : ""}
                    </span>
                  </div>

                  {stageLeads.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-300/70 dark:border-slate-700 rounded-md">
                      {isDropTarget ? "Drop here" : "Empty stage"}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {stageLeads.map((lead) => {
                        const allowed = canModifyLead(lead);
                        const isDragging = draggingId === lead._id;
                        return (
                          <div
                            key={lead._id}
                            draggable={allowed}
                            onDragStart={(e) => handleDragStart(e, lead)}
                            onDragEnd={handleDragEnd}
                            className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-3.5 space-y-2.5 transition-all ${
                              allowed
                                ? "cursor-grab active:cursor-grabbing hover:border-slate-300 dark:hover:border-slate-600"
                                : "opacity-90"
                            } ${isDragging ? "opacity-40 scale-[0.98]" : ""}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link
                                  to={`/leads/${lead._id}`}
                                  className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 transition-colors leading-snug block"
                                >
                                  {lead.name}
                                </Link>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                  <span
                                    className={getPriorityTextClass(
                                      lead.priority
                                    )}
                                  >
                                    {lead.priority}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {lead.timeToClose}d
                                  </span>
                                  {(Number(lead.dealValue) || 0) > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                        {formatCurrency(lead.dealValue)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              {allowed && (
                                <GripVertical
                                  className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <AgentAvatar agent={lead.salesAgent} size="sm" />
                                <span className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                  {lead.salesAgent?.name.split(" ")[0] || "—"}
                                </span>
                              </div>
                              {allowed && (
                                <select
                                  aria-label={`Move ${lead.name} to status`}
                                  value={lead.status}
                                  disabled={movingId === lead._id}
                                  onChange={(e) =>
                                    handleStageMove(
                                      lead._id,
                                      e.target.value as LeadStatus
                                    )
                                  }
                                  className="text-[11px] px-1.5 py-1 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                                >
                                  {LEAD_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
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
