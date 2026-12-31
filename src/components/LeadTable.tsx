import { Link } from "react-router-dom";
import { ArrowUpRight, Pencil, Trash2 } from "lucide-react";
import type { Lead } from "../types";
import { AgentAvatar } from "./AgentAvatar";
import {
  formatRelativeDate,
  getPriorityTextClass,
  getStatusTextClass,
} from "../lib/format";

interface LeadTableProps {
  leads: Lead[];
  onDeleteRequest?: (lead: Lead) => void;
  showUpdated?: boolean;
  canModify?: (lead: Lead) => boolean;
}

export function LeadTable({
  leads,
  onDeleteRequest,
  showUpdated = true,
  canModify,
}: LeadTableProps) {
  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[720px]">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
            <th className="py-3 px-4 font-medium">Lead</th>
            <th className="py-3 px-4 font-medium">Status</th>
            <th className="py-3 px-4 font-medium">Priority</th>
            <th className="py-3 px-4 font-medium">Sales Agent</th>
            <th className="py-3 px-4 font-medium">Source</th>
            <th className="py-3 px-4 font-medium text-right">Time to Close</th>
            {showUpdated && (
              <th className="py-3 px-4 font-medium text-right">Updated</th>
            )}
            <th className="py-3 px-4 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          {leads.map((lead) => {
            const allowed = canModify ? canModify(lead) : true;
            return (
              <tr
                key={lead._id}
                className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td className="py-3 px-4">
                  <div className="min-w-0">
                    <Link
                      to={`/leads/${lead._id}`}
                      className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>{lead.name}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors shrink-0" />
                    </Link>
                    {lead.tags && lead.tags.length > 0 && (
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                        {lead.tags.join(" · ")}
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
  );
}
