import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Layout } from "../components/Layout";
import { AgentAvatar } from "../components/AgentAvatar";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import type { PipelineReport } from "../types";

const STATUS_COLORS: Record<string, string> = {
  New: "#94a3b8",
  Contacted: "#0284c7",
  Qualified: "#2563eb",
  "Proposal Sent": "#d97706",
  Closed: "#16a34a",
};

export function Reports() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const isAdmin = user?.role === "Admin";
  const isDark = theme === "dark";
  const [report, setReport] = useState<PipelineReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .getPipelineReport()
      .then((data) => setReport(data))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load reports")
      )
      .finally(() => setLoading(false));
  }, []);

  const gridStroke = isDark ? "#1e293b" : "#f1f5f9";
  const tickFill = isDark ? "#94a3b8" : "#475569";
  const tooltipStyle = {
    borderRadius: 8,
    border: isDark ? "1px solid #334155" : "1px solid #e2e8f0",
    backgroundColor: isDark ? "#0f172a" : "#ffffff",
    color: isDark ? "#f1f5f9" : "#0f172a",
    fontSize: 12,
  };

  const pipelinePieData = report
    ? [
        { name: "Closed", value: report.closedCount, color: "#16a34a" },
        { name: "In Pipeline", value: report.pipelineCount, color: "#2563eb" },
      ]
    : [];

  return (
    <Layout breadcrumb={isAdmin ? "Reports" : "My Reports"} section="Analytics">
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isAdmin ? "Pipeline Reports" : "My Pipeline Report"}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? "Organization-wide conversion metrics, stage distribution, and weekly closed deals."
              : "Personal conversion metrics, stage breakdown, and deals closed for your assigned leads."}
          </p>
        </div>

        {error ? (
          <div className="p-5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        ) : loading || !report ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
              <div className="p-5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Total Tracked
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {report.totalLeads}
                </div>
              </div>
              <div className="p-5 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Closed Last 7 Days
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {report.closedLastWeekCount}
                </div>
              </div>
              <div className="p-5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Win Rate
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {report.totalLeads > 0
                    ? Math.round((report.closedCount / report.totalLeads) * 100)
                    : 0}
                  %
                </div>
              </div>
              <div className="p-5 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Avg. Close Window
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {report.avgTimeToClose}d
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Closed vs. Active Pipeline
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Overall proportion of closed deals against open opportunities
                </p>
                <div className="mt-5 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pipelinePieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={92}
                        paddingAngle={2}
                      >
                        {pipelinePieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isAdmin ? "Leads by Sales Agent" : "My Deal Breakdown"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? "Open versus closed leads owned by each team member"
                    : "Your open versus closed assigned leads"}
                </p>
                <div className="mt-5 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={report.byAgent}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 12, fill: tickFill }}
                        tickFormatter={(val: string) => val.split(" ")[0]}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: tickFill }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        dataKey="closed"
                        name="Closed"
                        fill="#16a34a"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="open"
                        name="Open"
                        fill="#2563eb"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Lead Status Distribution
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Current lead volume at every stage of the sales funnel
                </p>
                <div className="mt-5 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={report.byStatus}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        horizontal={false}
                        stroke={gridStroke}
                      />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: tickFill }}
                      />
                      <YAxis
                        type="category"
                        dataKey="status"
                        width={96}
                        tick={{ fontSize: 12, fill: tickFill }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="count" name="Leads" radius={[0, 4, 4, 0]}>
                        {report.byStatus.map((entry) => (
                          <Cell
                            key={entry.status}
                            fill={STATUS_COLORS[entry.status] || "#475569"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Leads by Acquisition Source
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Volume of inbound and outbound leads per channel
                </p>
                <div className="mt-5 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={report.bySource}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis
                        dataKey="source"
                        tick={{ fontSize: 11, fill: tickFill }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: tickFill }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        dataKey="count"
                        name="Leads"
                        fill={isDark ? "#60a5fa" : "#0f172a"}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <section className="space-y-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Closed in the Last 7 Days
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Deals marked closed within the trailing weekly window
                </p>
              </div>
              {report.closedLastWeek.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No leads were closed in the last 7 days.
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[600px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4 font-medium">Lead</th>
                        <th className="py-3 px-4 font-medium">Sales Agent</th>
                        <th className="py-3 px-4 font-medium">Source</th>
                        <th className="py-3 px-4 font-medium text-right">
                          Days to Close
                        </th>
                        <th className="py-3 px-4 font-medium text-right">
                          Closed Date
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {report.closedLastWeek.map((lead) => (
                        <tr
                          key={lead._id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <Link
                              to={`/leads/${lead._id}`}
                              className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400"
                            >
                              {lead.name}
                            </Link>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <AgentAvatar agent={lead.salesAgent} size="sm" />
                              <span className="text-slate-700 dark:text-slate-300">
                                {lead.salesAgent?.name || "Unassigned"}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                            {lead.source}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                            {lead.timeToClose}d
                          </td>
                          <td className="py-3 px-4 text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatDate(lead.closedAt || lead.updatedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
