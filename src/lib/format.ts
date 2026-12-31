import type { Lead, LeadPriority, LeadStatus } from "../types";

export function formatDate(value?: string | Date): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatRelativeDate(value?: string | Date): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatDate(d);
}

export function getStatusTextClass(status: LeadStatus): string {
  switch (status) {
    case "Closed":
      return "text-emerald-700 dark:text-emerald-400 font-medium";
    case "Proposal Sent":
      return "text-amber-700 dark:text-amber-400 font-medium";
    case "Qualified":
      return "text-blue-700 dark:text-blue-400 font-medium";
    case "Contacted":
      return "text-sky-700 dark:text-sky-400 font-medium";
    case "New":
    default:
      return "text-slate-600 dark:text-slate-400 font-medium";
  }
}

export function getPriorityTextClass(priority: LeadPriority): string {
  switch (priority) {
    case "High":
      return "text-red-700 dark:text-red-400 font-medium";
    case "Medium":
      return "text-amber-700 dark:text-amber-400 font-medium";
    case "Low":
    default:
      return "text-slate-600 dark:text-slate-400 font-medium";
  }
}

export function exportLeadsCsv(leads: Lead[], filename = "anvaya-leads.csv"): void {
  const headers = [
    "Name",
    "Status",
    "Priority",
    "Source",
    "Sales Agent",
    "Time to Close (days)",
    "Tags",
    "Updated At",
  ];
  const escape = (val: string | number) =>
    `"${String(val).replace(/"/g, '""')}"`;

  const rows = leads.map((lead) => [
    escape(lead.name),
    escape(lead.status),
    escape(lead.priority),
    escape(lead.source),
    escape(lead.salesAgent?.name || "Unassigned"),
    lead.timeToClose,
    escape((lead.tags || []).join("; ")),
    escape(formatDate(lead.updatedAt)),
  ]);

  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
