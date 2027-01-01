export type LeadSource =
  | "Website"
  | "Referral"
  | "Cold Call"
  | "Advertisement"
  | "Email"
  | "Other";

export type LeadStatus =
  | "New"
  | "Contacted"
  | "Qualified"
  | "Proposal Sent"
  | "Closed";

export type LeadPriority = "High" | "Medium" | "Low";

export type UserRole = "Admin" | "Sales Agent";

export const LEAD_SOURCES: LeadSource[] = [
  "Website",
  "Referral",
  "Cold Call",
  "Advertisement",
  "Email",
  "Other",
];

export const LEAD_STATUSES: LeadStatus[] = [
  "New",
  "Contacted",
  "Qualified",
  "Proposal Sent",
  "Closed",
];

export const LEAD_PRIORITIES: LeadPriority[] = ["High", "Medium", "Low"];

export interface AuthUser {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  salesAgent: string | null;
  createdAt?: string;
}

export interface SetupStatus {
  mongoConfigured: boolean;
  mongoConnected: boolean;
  dbError: string | null;
  hasAdmin: boolean;
  userCount: number;
}

export interface SalesAgent {
  _id: string;
  name: string;
  email: string;
  avatar?: string;
  createdAt?: string;
}

export interface Lead {
  _id: string;
  name: string;
  source: LeadSource;
  salesAgent: SalesAgent | null;
  status: LeadStatus;
  tags: string[];
  timeToClose: number;
  priority: LeadPriority;
  dealValue?: number;
  company?: string;
  email?: string;
  phone?: string;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
}

export interface LeadPayload {
  name: string;
  source: LeadSource;
  salesAgent: string;
  status: LeadStatus;
  priority: LeadPriority;
  timeToClose: number;
  dealValue?: number;
  company?: string;
  email?: string;
  phone?: string;
  tags: string[];
}

export interface LeadComment {
  _id: string;
  lead: Lead | string;
  author: SalesAgent | null;
  createdBy?: string | null;
  commentText: string;
  createdAt: string;
}

export interface Tag {
  _id: string;
  name: string;
  createdAt?: string;
}

export interface ActivityLogItem {
  _id: string;
  action:
    | "lead.created"
    | "lead.status_changed"
    | "lead.updated"
    | "lead.reassigned"
    | "lead.deleted"
    | "lead.bulk_updated"
    | "lead.imported"
    | "comment.created"
    | "comment.deleted"
    | "agent.created"
    | "agent.deleted"
    | "user.registered"
    | "user.role_updated"
    | "user.deleted";
  entityType: "lead" | "comment" | "agent" | "user";
  entityId: string;
  entityName: string;
  actor: string | null;
  actorName: string;
  actorRole: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface PipelineReport {
  totalLeads: number;
  pipelineCount: number;
  closedCount: number;
  totalValue: number;
  pipelineValue: number;
  closedValue: number;
  weightedForecast: number;
  avgTimeToClose: number;
  closedLastWeekCount: number;
  closedLastWeek: Lead[];
  dateRange?: {
    from: string | null;
    to: string | null;
  };
  byStatus: Array<{ status: LeadStatus; count: number; value: number }>;
  bySource: Array<{ source: LeadSource; count: number; value: number }>;
  byAgent: Array<{
    _id: string;
    name: string;
    email: string;
    avatar: string;
    total: number;
    closed: number;
    open: number;
    winRate: number;
    totalValue: number;
    closedValue: number;
  }>;
}

export interface ImportLeadRow {
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  source?: string;
  status?: string;
  priority?: string;
  dealValue?: number;
  timeToClose?: number;
  salesAgent?: string;
  tags?: string[];
}

export interface ImportLeadsResult {
  importedCount: number;
  skippedCount: number;
  errors: Array<{ row: number; message: string }>;
  leads: Lead[];
}
