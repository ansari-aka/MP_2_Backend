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

export function formatCurrency(value?: number): string {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(num);
}

export function exportLeadsCsv(leads: Lead[], filename = "anvaya-leads.csv"): void {
  const headers = [
    "Name",
    "Company",
    "Email",
    "Phone",
    "Status",
    "Priority",
    "Source",
    "Sales Agent",
    "Deal Value",
    "Time to Close (days)",
    "Tags",
    "Updated At",
  ];
  const escape = (val: string | number) =>
    `"${String(val).replace(/"/g, '""')}"`;

  const rows = leads.map((lead) => [
    escape(lead.name),
    escape(lead.company || ""),
    escape(lead.email || ""),
    escape(lead.phone || ""),
    escape(lead.status),
    escape(lead.priority),
    escape(lead.source),
    escape(lead.salesAgent?.name || "Unassigned"),
    Number(lead.dealValue) || 0,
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

export function downloadSampleCsv(): void {
  const sample = [
    "Name,Company,Email,Phone,Source,Status,Priority,Deal Value,Time to Close,Tags",
    'Acme Industrial Renewal,Acme Corp,ops@acme.example,+1 555-0101,Referral,Qualified,High,45000,14,"Enterprise; Q1"',
    'Northstar Logistics Trial,Northstar LLC,buyer@northstar.example,+1 555-0142,Website,New,Medium,18500,30,"Inbound"',
  ].join("\n");
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", "anvaya-leads-template.csv");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export interface ParsedCsvLead {
  rowNumber: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  source: string;
  status: string;
  priority: string;
  dealValue: number;
  timeToClose: number;
  salesAgent: string;
  tags: string[];
}

export function parseLeadsCsv(rawText: string): {
  rows: ParsedCsvLead[];
  error?: string;
} {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return {
      rows: [],
      error: "Include a header row and at least one lead row.",
    };
  }

  const headers = splitCsvLine(lines[0]).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, "")
  );

  const findIndex = (...aliases: string[]) =>
    headers.findIndex((h) => aliases.includes(h));

  const nameIdx = findIndex("name", "leadname", "lead", "title");
  if (nameIdx === -1) {
    return {
      rows: [],
      error: 'CSV header must include a "Name" column.',
    };
  }

  const companyIdx = findIndex("company", "organization", "org", "account");
  const emailIdx = findIndex("email", "contactemail", "workemail");
  const phoneIdx = findIndex("phone", "contactphone", "tel", "mobile");
  const sourceIdx = findIndex("source", "leadsource", "channel");
  const statusIdx = findIndex("status", "stage");
  const priorityIdx = findIndex("priority");
  const valueIdx = findIndex("dealvalue", "value", "amount", "revenue", "deal");
  const ttcIdx = findIndex("timetoclose", "timetoclosedays", "days", "ttc");
  const agentIdx = findIndex("salesagent", "agent", "owner", "assignee");
  const tagsIdx = findIndex("tags", "tag", "labels");

  const rows: ParsedCsvLead[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const get = (idx: number) => (idx >= 0 ? (cols[idx] || "").trim() : "");
    const rawValue = get(valueIdx).replace(/[$,\s]/g, "");
    const rawTtc = get(ttcIdx);
    const parsedTags = get(tagsIdx)
      .split(/[;|]/)
      .map((t) => t.trim())
      .filter(Boolean);

    rows.push({
      rowNumber: i + 1,
      name: get(nameIdx),
      company: get(companyIdx),
      email: get(emailIdx),
      phone: get(phoneIdx),
      source: get(sourceIdx) || "Website",
      status: get(statusIdx) || "New",
      priority: get(priorityIdx) || "Medium",
      dealValue: rawValue ? Number(rawValue) : 0,
      timeToClose: rawTtc ? Number(rawTtc) : 14,
      salesAgent: get(agentIdx),
      tags: parsedTags,
    });
  }

  return { rows };
}
