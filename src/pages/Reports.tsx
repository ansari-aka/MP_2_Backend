import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Printer, X } from "lucide-react";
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
import { PrintableReportModal } from "../components/PrintableReportModal";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { api } from "../lib/api";
import { formatCurrency, formatDate } from "../lib/format";
import {
  ISO_DATE_MAX,
  ISO_DATE_MIN,
  inputStateClass,
  isValidIsoDate,
} from "../lib/validation";
import type { PipelineReport } from "../types";

const STATUS_COLORS: Record<string, string> = {
  New: "#94a3b8",
  Contacted: "#0284c7",
  Qualified: "#2563eb",
  "Proposal Sent": "#d97706",
  Closed: "#16a34a",
};

type PresetKey = "all" | "7d" | "30d" | "90d" | "custom";

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function Reports() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const isAdmin = user?.role === "Admin";
  const isDark = theme === "dark";

  const [preset, setPreset] = useState<PresetKey>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [printOpen, setPrintOpen] = useState(false);
  const [report, setReport] = useState<PipelineReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const dateError = useMemo(() => {
    if (fromDate && !isValidIsoDate(fromDate)) {
      return "Enter a valid 'From' date between 2000 and 2099.";
    }
    if (toDate && !isValidIsoDate(toDate)) {
      return "Enter a valid 'To' date between 2000 and 2099.";
    }
    if (fromDate && toDate && fromDate > toDate) {
      return "'From' date cannot be after 'To' date.";
    }
    return null;
  }, [fromDate, toDate]);

  const loadReport = useCallback(async (from: string, to: string) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getPipelineReport({
        from: from || undefined,
        to: to || undefined,
      });
      if (reqId === requestIdRef.current) {
        setReport(data);
      }
    } catch (err) {
      if (reqId === requestIdRef.current) {
        setError(err instanceof Error ? err.message : "Failed to load reports");
      }
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (dateError) return;
    void loadReport(fromDate, toDate);
  }, [fromDate, toDate, dateError, loadReport]);

  const applyPreset = (key: PresetKey) => {
    setPreset((prev) => (prev === key ? prev : key));
    if (key === "all") {
      setFromDate((prev) => (prev === "" ? prev : ""));
      setToDate((prev) => (prev === "" ? prev : ""));
    } else if (key === "7d") {
      const nextFrom = isoDateDaysAgo(7);
      const nextTo = todayIso();
      setFromDate((prev) => (prev === nextFrom ? prev : nextFrom));
      setToDate((prev) => (prev === nextTo ? prev : nextTo));
    } else if (key === "30d") {
      const nextFrom = isoDateDaysAgo(30);
      const nextTo = todayIso();
      setFromDate((prev) => (prev === nextFrom ? prev : nextFrom));
      setToDate((prev) => (prev === nextTo ? prev : nextTo));
    } else if (key === "90d") {
      const nextFrom = isoDateDaysAgo(90);
      const nextTo = todayIso();
      setFromDate((prev) => (prev === nextFrom ? prev : nextFrom));
      setToDate((prev) => (prev === nextTo ? prev : nextTo));
    }
  };

  const handleFromDateChange = useCallback(
    (nextValue: string) => {
      if (nextValue === fromDate) return;
      setFromDate(nextValue);
      const nextPreset: PresetKey = nextValue || toDate ? "custom" : "all";
      setPreset((prev) => (prev === nextPreset ? prev : nextPreset));
    },
    [fromDate, toDate]
  );

  const handleToDateChange = useCallback(
    (nextValue: string) => {
      if (nextValue === toDate) return;
      setToDate(nextValue);
      const nextPreset: PresetKey = fromDate || nextValue ? "custom" : "all";
      setPreset((prev) => (prev === nextPreset ? prev : nextPreset));
    },
    [fromDate, toDate]
  );

  const hasDateFilter = Boolean(fromDate || toDate || preset !== "all");

  const validFromLabel =
    fromDate && isValidIsoDate(fromDate) ? formatDate(fromDate) : "";
  const validToLabel =
    toDate && isValidIsoDate(toDate) ? formatDate(toDate) : "";

  const rangeLabel =
    validFromLabel || validToLabel
      ? `${validFromLabel || "Start"} – ${validToLabel || "Today"}`
      : "All Time";

  const gridStroke = isDark ? "#1e293b" : "#f1f5f9";
  const tickFill = isDark ? "#94a3b8" : "#475569";
  const tooltipStyle = useMemo(
    () => ({
      borderRadius: 8,
      border: isDark ? "1px solid #334155" : "1px solid #e2e8f0",
      backgroundColor: isDark ? "#0f172a" : "#ffffff",
      color: isDark ? "#f1f5f9" : "#0f172a",
      fontSize: 12,
    }),
    [isDark]
  );

  const legendStyle = useMemo(() => ({ fontSize: 12 }), []);

  const pipelinePieData = useMemo(
    () =>
      report
        ? [
            { name: "Closed", value: report.closedCount, color: "#16a34a" },
            {
              name: "In Pipeline",
              value: report.pipelineCount,
              color: "#2563eb",
            },
          ]
        : [],
    [report]
  );

  return (
    <Layout
      breadcrumb={isAdmin ? "Reports" : "My Reports"}
      section="Analytics"
      action={
        <button
          type="button"
          disabled={!report || loading}
          onClick={() => setPrintOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 print:hidden"
        >
          <Printer className="w-4 h-4" />
          <span>Print Summary</span>
        </button>
      }
    >
      <div className="space-y-8 print:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="hidden print:block text-xs font-medium text-slate-500 uppercase tracking-wider mb-1">
              Anvaya CRM · Executive Report Summary
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {isAdmin ? "Pipeline Reports" : "My Pipeline Report"}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {isAdmin
                ? "Organization-wide revenue forecast, conversion metrics, and stage distribution."
                : "Personal revenue forecast, conversion metrics, and stage breakdown for your assigned leads."}
            </p>
            <p className="hidden print:block mt-1 text-xs text-slate-600">
              Date Range: {rangeLabel} · Prepared for {user?.name} ({user?.role}) · Printed {formatDate(new Date())}
            </p>
          </div>
        </div>

        {/* Date-Range Filters */}
        <div className="space-y-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 print:hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full w-fit"
              role="tablist"
              aria-label="Report date range presets"
            >
              {(
                [
                  { key: "all", label: "All Time" },
                  { key: "7d", label: "Last 7 Days" },
                  { key: "30d", label: "Last 30 Days" },
                  { key: "90d", label: "Last 90 Days" },
                ] as const
              ).map((tab) => {
                const active = preset === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => applyPreset(tab.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                <span>From</span>
                <input
                  type="date"
                  min={ISO_DATE_MIN}
                  max={ISO_DATE_MAX}
                  value={fromDate}
                  aria-invalid={Boolean(dateError)}
                  onChange={(e) => handleFromDateChange(e.target.value)}
                  className={`px-2.5 py-1.5 text-xs rounded-md border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] transition-colors ${inputStateClass(
                    Boolean(dateError)
                  )}`}
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                <span>To</span>
                <input
                  type="date"
                  min={ISO_DATE_MIN}
                  max={ISO_DATE_MAX}
                  value={toDate}
                  aria-invalid={Boolean(dateError)}
                  onChange={(e) => handleToDateChange(e.target.value)}
                  className={`px-2.5 py-1.5 text-xs rounded-md border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 dark:[color-scheme:dark] transition-colors ${inputStateClass(
                    Boolean(dateError)
                  )}`}
                />
              </label>
              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => applyPreset("all")}
                  aria-label="Clear date range"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>
          {dateError && (
            <p
              role="alert"
              className="text-xs font-medium text-red-600 dark:text-red-400 lg:text-right"
            >
              {dateError}
            </p>
          )}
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
            {/* Volume & Conversion KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
              <div className="p-5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Total Leads
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {report.totalLeads}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {rangeLabel}
                </div>
              </div>
              <div className="p-5 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Open Pipeline Value
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatCurrency(report.pipelineValue)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {report.pipelineCount} open deal{report.pipelineCount === 1 ? "" : "s"}
                </div>
              </div>
              <div className="p-5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Weighted Forecast
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {formatCurrency(report.weightedForecast)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Stage-probability adjusted
                </div>
              </div>
              <div className="p-5 border-l border-slate-200 dark:border-slate-800 lg:border-l-0">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Closed Revenue
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatCurrency(report.closedValue)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {report.totalLeads > 0
                    ? `${Math.round((report.closedCount / report.totalLeads) * 100)}% win rate · ${report.avgTimeToClose}d avg`
                    : "No leads in range"}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 break-inside-avoid">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Closed vs. Active Pipeline
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Proportion of closed deals against open opportunities ({rangeLabel})
                </p>
                <div className="mt-5 h-64 min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={256}>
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
                      <Legend wrapperStyle={legendStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 break-inside-avoid">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isAdmin ? "Leads by Sales Agent" : "My Deal Breakdown"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? "Open versus closed leads owned by each team member"
                    : "Your open versus closed assigned leads"}
                </p>
                <div className="mt-5 h-64 min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={256}>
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
                      <Legend wrapperStyle={legendStyle} />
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

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 break-inside-avoid">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Lead Status Distribution
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Current lead volume at every stage of the sales funnel
                </p>
                <div className="mt-5 h-64 min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={256}>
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

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 break-inside-avoid">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Leads by Acquisition Source
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Volume of inbound and outbound leads per channel
                </p>
                <div className="mt-5 h-64 min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={256}>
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

            {/* Stage Revenue Breakdown Table */}
            <section className="space-y-3 break-inside-avoid">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Revenue by Pipeline Stage
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Deal value aggregated per stage ({rangeLabel})
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[460px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-medium">Stage</th>
                      <th className="py-3 px-4 font-medium text-right">Deals</th>
                      <th className="py-3 px-4 font-medium text-right">
                        Total Value
                      </th>
                      <th className="py-3 px-4 font-medium text-right">
                        Share of Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {report.byStatus.map((row) => (
                      <tr key={row.status}>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {row.status}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {row.count}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatCurrency(row.value)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {report.totalValue > 0
                            ? `${Math.round((row.value / report.totalValue) * 100)}%`
                            : "0%"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-3 break-inside-avoid">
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
                  <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4 font-medium">Lead</th>
                        <th className="py-3 px-4 font-medium">Sales Agent</th>
                        <th className="py-3 px-4 font-medium">Source</th>
                        <th className="py-3 px-4 font-medium text-right">
                          Deal Value
                        </th>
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
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                            {lead.dealValue ? formatCurrency(lead.dealValue) : "—"}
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

      {report && (
        <PrintableReportModal
          open={printOpen}
          onClose={() => setPrintOpen(false)}
          report={report}
          rangeLabel={rangeLabel}
          isAdmin={isAdmin}
          userName={user?.name}
          userRole={user?.role}
        />
      )}
    </Layout>
  );
}
