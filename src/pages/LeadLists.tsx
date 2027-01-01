import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download, RotateCcw, Search, Upload, X } from "lucide-react";
import toast from "react-hot-toast";
import { Layout } from "../components/Layout";
import { LeadTable } from "../components/LeadTable";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { ImportCsvModal } from "../components/ImportCsvModal";
import { TableSkeleton } from "../components/Skeleton";
import { useAuth } from "../contexts/AuthContext";
import { useLeadContext } from "../contexts/LeadContext";
import { api } from "../lib/api";
import { exportLeadsCsv } from "../lib/format";
import {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  type Lead,
  type LeadStatus,
} from "../types";

const PRIORITY_RANK = { Low: 1, Medium: 2, High: 3 };

export function LeadLists() {
  const { user } = useAuth();
  const { leads, agents, loading, error, refreshAll, refreshLeads } = useLeadContext();
  const [status, setStatus] = useState("");
  const [salesAgent, setSalesAgent] = useState("");
  const [priority, setPriority] = useState("");
  const [source, setSource] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"Updated" | "Priority" | "Time to Close">("Time to Close");
  const [sortOrder, setSortOrder] = useState<"Ascending" | "Descending">("Ascending");
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<LeadStatus>("Contacted");
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const canModifyLead = (lead: Lead) =>
    user?.role === "Admin" || user?.salesAgent === lead.salesAgent?._id;

  const hasFilters = Boolean(status || salesAgent || priority || source || search);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = leads.filter((lead) => {
      if (status && lead.status !== status) return false;
      if (salesAgent && lead.salesAgent?._id !== salesAgent) return false;
      if (priority && lead.priority !== priority) return false;
      if (source && lead.source !== source) return false;
      if (
        q &&
        !(
          lead.name.toLowerCase().includes(q) ||
          (lead.company || "").toLowerCase().includes(q) ||
          (lead.email || "").toLowerCase().includes(q) ||
          (lead.salesAgent?.name || "").toLowerCase().includes(q) ||
          (lead.tags || []).some((t) => t.toLowerCase().includes(q))
        )
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let diff = 0;
      if (sortBy === "Priority") {
        diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      } else if (sortBy === "Time to Close") {
        diff = a.timeToClose - b.timeToClose;
      } else {
        diff =
          new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      }
      return sortOrder === "Ascending" ? diff : -diff;
    });
  }, [leads, status, salesAgent, priority, source, search, sortBy, sortOrder]);

  const resetFilters = () => {
    setStatus("");
    setSalesAgent("");
    setPriority("");
    setSource("");
    setSearch("");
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
      toast.error(err instanceof Error ? err.message : "Failed to remove lead");
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = (ids: string[], checked: boolean) => {
    setSelectedIds((prev) => {
      if (checked) return Array.from(new Set([...prev, ...ids]));
      return prev.filter((id) => !ids.includes(id));
    });
  };

  const handleBulkStatus = async () => {
    if (selectedIds.length === 0) return;
    setBulkUpdating(true);
    try {
      const res = await api.bulkUpdateLeadStatus(selectedIds, bulkStatus);
      toast.success(`Updated ${res.updatedCount} lead(s) to ${res.status}`);
      setSelectedIds([]);
      await refreshLeads();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update selected leads"
      );
    } finally {
      setBulkUpdating(false);
    }
  };

  const isAdmin = user?.role === "Admin";

  return (
    <Layout breadcrumb={isAdmin ? "All Leads" : "My Leads"} section="Pipeline">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {isAdmin ? "All Leads" : "My Leads"}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {isAdmin
                ? "Filter across the entire organization by stage, owner, priority, or source. Showing "
                : "Filter your assigned leads by stage, priority, or acquisition source. Showing "}
              <span className="font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                {filteredLeads.length}
              </span>{" "}
              of{" "}
              <span className="font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                {leads.length}
              </span>{" "}
              leads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              disabled={filteredLeads.length === 0}
              onClick={() => {
                exportLeadsCsv(filteredLeads);
                toast.success("Exported filtered leads to CSV");
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              isAdmin ? "lg:grid-cols-5" : "lg:grid-cols-4"
            } gap-3`}
          >
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search leads"
                placeholder="Search leads..."
                className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label="Filter by status"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="">All Statuses</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {isAdmin && (
              <select
                value={salesAgent}
                onChange={(e) => setSalesAgent(e.target.value)}
                aria-label="Filter by sales agent"
                className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <option value="">All Sales Agents</option>
                {agents.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              aria-label="Filter by priority"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="">All Priorities</option>
              {LEAD_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              aria-label="Filter by source"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="">All Sources</option>
              {LEAD_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Sort by</span>
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as "Updated" | "Priority" | "Time to Close"
                  )
                }
                aria-label="Sort field"
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <option value="Time to Close">Time to Close</option>
                <option value="Priority">Priority</option>
                <option value="Updated">Last Updated</option>
              </select>
              <select
                value={sortOrder}
                onChange={(e) =>
                  setSortOrder(e.target.value as "Ascending" | "Descending")
                }
                aria-label="Sort order"
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <option value="Ascending">Ascending</option>
                <option value="Descending">Descending</option>
              </select>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear filters</span>
              </button>
            )}
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-slate-900 text-white dark:bg-blue-950/60 dark:border dark:border-blue-800">
            <span className="text-sm font-medium tabular-nums">
              {selectedIds.length} lead{selectedIds.length === 1 ? "" : "s"} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bulk status target"
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value as LeadStatus)}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    Move to: {s}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={bulkUpdating}
                onClick={() => void handleBulkStatus()}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer disabled:opacity-50"
              >
                {bulkUpdating ? "Updating..." : "Apply Status"}
              </button>
              <button
                type="button"
                disabled={bulkUpdating}
                onClick={() => setSelectedIds([])}
                className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-300 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {error ? (
          <div className="p-5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        ) : loading ? (
          <TableSkeleton rows={8} />
        ) : filteredLeads.length > 0 ? (
          <LeadTable
            leads={filteredLeads}
            canModify={canModifyLead}
            onDeleteRequest={(lead) => setDeleteTarget(lead)}
            selectable
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
          />
        ) : (
          <EmptyState
            title="No leads match these filters"
            description="Adjust one or more filter criteria, or create a new lead directly."
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Clear filters
                </button>
              ) : (
                <Link
                  to="/leadForm"
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg"
                >
                  Add Lead
                </Link>
              )
            }
          />
        )}
      </div>

      <ImportCsvModal
        open={importOpen}
        isAdmin={isAdmin}
        onClose={() => setImportOpen(false)}
        onImported={refreshAll}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete lead?"
        description={`"${deleteTarget?.name || ""}" and its comments will be permanently removed.`}
        confirmLabel="Delete Lead"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
