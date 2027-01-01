import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import type { Lead } from "../types";
import { AgentAvatar } from "./AgentAvatar";
import {
  formatCurrency,
  formatRelativeDate,
  getPriorityTextClass,
  getStatusTextClass,
} from "../lib/format";

interface LeadTableProps {
  leads: Lead[];
  onDeleteRequest?: (lead: Lead) => void;
  showUpdated?: boolean;
  canModify?: (lead: Lead) => boolean;
  defaultPageSize?: number;
  selectable?: boolean;
  selectedIds?: string[];
  onToggleSelect?: (leadId: string) => void;
  onToggleSelectAll?: (leadIds: string[], checked: boolean) => void;
}

type PageSizeOption = 10 | 25 | 50 | "all";

export function LeadTable({
  leads,
  onDeleteRequest,
  showUpdated = true,
  canModify,
  defaultPageSize = 10,
  selectable = false,
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
}: LeadTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(
    defaultPageSize === 25 || defaultPageSize === 50 ? defaultPageSize : 10
  );

  const totalLeads = leads.length;
  const totalPages =
    pageSize === "all" ? 1 : Math.max(1, Math.ceil(totalLeads / pageSize));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [totalLeads, pageSize]);

  const visibleLeads = useMemo(() => {
    if (pageSize === "all") return leads;
    const start = (currentPage - 1) * pageSize;
    return leads.slice(start, start + pageSize);
  }, [leads, currentPage, pageSize]);

  const startItem =
    totalLeads === 0 ? 0 : pageSize === "all" ? 1 : (currentPage - 1) * pageSize + 1;
  const endItem =
    pageSize === "all"
      ? totalLeads
      : Math.min(currentPage * pageSize, totalLeads);

  const selectableVisibleIds = visibleLeads
    .filter((l) => (canModify ? canModify(l) : true))
    .map((l) => l._id);
  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedIds.includes(id));

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
      <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[820px]">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
            {selectable && (
              <th className="py-3 pl-4 pr-2 w-10">
                <input
                  type="checkbox"
                  aria-label="Select all visible leads"
                  checked={allVisibleSelected}
                  disabled={selectableVisibleIds.length === 0}
                  onChange={(e) =>
                    onToggleSelectAll?.(selectableVisibleIds, e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                />
              </th>
            )}
            <th className="py-3 px-4 font-medium">Lead</th>
            <th className="py-3 px-4 font-medium">Status</th>
            <th className="py-3 px-4 font-medium">Priority</th>
            <th className="py-3 px-4 font-medium">Sales Agent</th>
            <th className="py-3 px-4 font-medium">Source</th>
            <th className="py-3 px-4 font-medium text-right">Deal Value</th>
            <th className="py-3 px-4 font-medium text-right">Close</th>
            {showUpdated && (
              <th className="py-3 px-4 font-medium text-right">Updated</th>
            )}
            <th className="py-3 px-4 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          {visibleLeads.map((lead) => {
            const allowed = canModify ? canModify(lead) : true;
            const isSelected = selectedIds.includes(lead._id);
            return (
              <tr
                key={lead._id}
                className={`group transition-colors ${
                  isSelected
                    ? "bg-blue-50/60 dark:bg-blue-950/25"
                    : "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                }`}
              >
                {selectable && (
                  <td className="py-3 pl-4 pr-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${lead.name}`}
                      checked={isSelected}
                      disabled={!allowed}
                      onChange={() => onToggleSelect?.(lead._id)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-30"
                    />
                  </td>
                )}
                <td className="py-3 px-4">
                  <div className="min-w-0">
                    <Link
                      to={`/leads/${lead._id}`}
                      className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>{lead.name}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors shrink-0" />
                    </Link>
                    {(lead.company || (lead.tags && lead.tags.length > 0)) && (
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                        {[lead.company, ...(lead.tags || [])]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                  </div>
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <span className={`text-xs ${getStatusTextClass(lead.status)}`}>
                    {lead.status}
                  </span>
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <span
                    className={`text-xs ${getPriorityTextClass(lead.priority)}`}
                  >
                    {lead.priority}
                  </span>
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <div className="flex items-center gap-2.5">
                    <AgentAvatar agent={lead.salesAgent} size="sm" />
                    <span className="text-slate-700 dark:text-slate-300">
                      {lead.salesAgent?.name || "Unassigned"}
                    </span>
                  </div>
                </td>
                <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  {lead.source}
                </td>
                <td className="py-3 px-4 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                  {lead.dealValue ? formatCurrency(lead.dealValue) : "—"}
                </td>
                <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                  {lead.timeToClose}d
                </td>
                {showUpdated && (
                  <td className="py-3 px-4 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {formatRelativeDate(lead.updatedAt)}
                  </td>
                )}
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  {allowed ? (
                    <div className="inline-flex items-center gap-1">
                      <Link
                        to={`/leadForm/${lead._id}`}
                        aria-label={`Edit ${lead.name}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </Link>
                      {onDeleteRequest && (
                        <button
                          type="button"
                          aria-label={`Delete ${lead.name}`}
                          onClick={() => onDeleteRequest(lead)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <Link
                      to={`/leads/${lead._id}`}
                      className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      View
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      {totalLeads > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              Showing{" "}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {startItem}–{endItem}
              </span>{" "}
              of{" "}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {totalLeads}
              </span>
            </span>
            <label className="inline-flex items-center gap-1.5">
              <span>Rows:</span>
              <select
                aria-label="Rows per page"
                value={String(pageSize)}
                onChange={(e) => {
                  const val = e.target.value;
                  setPageSize(
                    val === "all" ? "all" : (Number(val) as 10 | 25 | 50)
                  );
                }}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
              >
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="all">All</option>
              </select>
            </label>
          </div>
          {pageSize !== "all" && totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 tabular-nums text-slate-700 dark:text-slate-300">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
