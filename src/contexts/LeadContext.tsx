import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "../lib/api";
import { useAuth } from "./AuthContext";
import type { Lead, SalesAgent, Tag } from "../types";

interface LeadContextValue {
  leads: Lead[];
  agents: SalesAgent[];
  tags: Tag[];
  loading: boolean;
  error: string | null;
  refreshAll: () => Promise<void>;
  refreshLeads: () => Promise<void>;
  refreshAgents: () => Promise<void>;
  refreshTags: () => Promise<void>;
}

const LeadContext = createContext<LeadContextValue | null>(null);

export function LeadManageProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [agents, setAgents] = useState<SalesAgent[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshLeads = useCallback(async () => {
    if (!user) return;
    const data = await api.getLeads();
    setLeads(data);
  }, [user]);

  const refreshAgents = useCallback(async () => {
    if (!user) return;
    const data = await api.getAgents();
    setAgents(data);
  }, [user]);

  const refreshTags = useCallback(async () => {
    if (!user) return;
    const data = await api.getTags();
    setTags(data);
  }, [user]);

  const refreshAll = useCallback(async () => {
    if (!user) {
      setLeads([]);
      setAgents([]);
      setTags([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [leadsData, agentsData, tagsData] = await Promise.all([
        api.getLeads(),
        api.getAgents(),
        api.getTags(),
      ]);
      setLeads(leadsData);
      setAgents(agentsData);
      setTags(tagsData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load CRM data";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setLeads([]);
    setAgents([]);
    setTags([]);
    void refreshAll();
  }, [user?._id, refreshAll]);

  return (
    <LeadContext.Provider
      value={{
        leads,
        agents,
        tags,
        loading,
        error,
        refreshAll,
        refreshLeads,
        refreshAgents,
        refreshTags,
      }}
    >
      {children}
    </LeadContext.Provider>
  );
}

export function useLeadContext(): LeadContextValue {
  const ctx = useContext(LeadContext);
  if (!ctx) {
    throw new Error("useLeadContext must be used inside LeadManageProvider");
  }
  return ctx;
}
