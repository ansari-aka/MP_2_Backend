import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Download, Printer, X } from "lucide-react";
import toast from "react-hot-toast";
import { formatCurrency, formatDate } from "../lib/format";
import type { PipelineReport } from "../types";

interface PrintableReportModalProps {
  open: boolean;
  onClose: () => void;
  report: PipelineReport;
  rangeLabel: string;
  isAdmin: boolean;
  userName?: string;
  userRole?: string;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildStandaloneReportHtml(
  report: PipelineReport,
  rangeLabel: string,
  isAdmin: boolean,
  userName: string,
  userRole: string
): string {
  const winRate =
    report.totalLeads > 0
      ? `${Math.round((report.closedCount / report.totalLeads) * 100)}%`
      : "0%";

  const stageRows = report.byStatus
    .map((row) => {
      const share =
        report.totalValue > 0
          ? Math.round((row.value / report.totalValue) * 100)
          : 0;
      return `<tr>
        <td>${escapeHtml(row.status)}</td>
        <td class="num">${row.count}</td>
        <td class="num">${escapeHtml(formatCurrency(row.value))}</td>
        <td class="num">${share}%</td>
      </tr>`;
    })
    .join("");

  const sourceRows = report.bySource
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.source)}</td>
        <td class="num">${row.count}</td>
        <td class="num">${escapeHtml(formatCurrency(row.value))}</td>
      </tr>`
    )
    .join("");

  const agentRows = report.byAgent
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.name)}</td>
        <td class="num">${row.total}</td>
        <td class="num">${row.open}</td>
        <td class="num">${row.closed}</td>
        <td class="num">${row.winRate}%</td>
        <td class="num">${escapeHtml(formatCurrency(row.closedValue))}</td>
      </tr>`
    )
    .join("");

  const closedRows = report.closedLastWeek
    .map(
      (lead) => `<tr>
        <td>${escapeHtml(lead.name)}</td>
        <td>${escapeHtml(lead.salesAgent?.name || "Unassigned")}</td>
        <td>${escapeHtml(lead.source)}</td>
        <td class="num">${lead.dealValue ? escapeHtml(formatCurrency(lead.dealValue)) : "—"}</td>
        <td class="num">${lead.timeToClose}d</td>
        <td class="num">${escapeHtml(formatDate(lead.closedAt || lead.updatedAt))}</td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Anvaya CRM - Pipeline Report Summary (${escapeHtml(rangeLabel)})</title>
  <style>
    @page { size: auto; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 28px;
      line-height: 1.45;
    }
    .wrap { max-width: 960px; margin: 0 auto; }
    .eyebrow { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #64748b; font-weight: 600; }
    h1 { margin: 4px 0 6px; font-size: 24px; letter-spacing: -0.02em; }
    .meta { font-size: 12px; color: #475569; margin: 0 0 24px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin-bottom: 24px; }
    .kpi { padding: 14px 16px; border-right: 1px solid #e2e8f0; }
    .kpi:last-child { border-right: none; }
    .kpi-label { font-size: 11px; color: #64748b; font-weight: 500; }
    .kpi-value { font-size: 20px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    .green { color: #047857; }
    .blue { color: #1d4ed8; }
    h2 { font-size: 14px; margin: 22px 0 8px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; font-size: 12px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { background: #f8fafc; color: #475569; font-weight: 600; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    tr:last-child td { border-bottom: none; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    .empty { padding: 16px; border: 1px solid #e2e8f0; font-size: 12px; color: #64748b; border-radius: 6px; }
    .print-bar { margin-bottom: 20px; text-align: right; }
    .print-btn { padding: 8px 14px; font-size: 13px; background: #0f172a; color: #fff; border: none; border-radius: 6px; cursor: pointer; }
    @media print { .print-bar { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="print-bar">
      <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </div>
    <div class="eyebrow">Anvaya CRM · Executive Report Summary</div>
    <h1>${escapeHtml(isAdmin ? "Pipeline Report Summary" : "My Pipeline Report Summary")}</h1>
    <p class="meta">Date Range: ${escapeHtml(rangeLabel)} · Prepared for ${escapeHtml(userName)} (${escapeHtml(userRole)}) · Generated ${escapeHtml(formatDate(new Date()))}</p>

    <div class="kpis">
      <div class="kpi">
        <div class="kpi-label">Total Leads</div>
        <div class="kpi-value">${report.totalLeads}</div>
        <div class="kpi-sub">${report.pipelineCount} open · ${report.closedCount} closed</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Open Pipeline Value</div>
        <div class="kpi-value">${escapeHtml(formatCurrency(report.pipelineValue))}</div>
        <div class="kpi-sub">Active opportunities</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Weighted Forecast</div>
        <div class="kpi-value blue">${escapeHtml(formatCurrency(report.weightedForecast))}</div>
        <div class="kpi-sub">Stage-probability adjusted</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Closed Revenue</div>
        <div class="kpi-value green">${escapeHtml(formatCurrency(report.closedValue))}</div>
        <div class="kpi-sub">${winRate} win rate · ${report.avgTimeToClose}d avg</div>
      </div>
    </div>

    <div class="grid2">
      <div>
        <h2>Revenue by Pipeline Stage</h2>
        <table>
          <thead><tr><th>Stage</th><th class="num">Deals</th><th class="num">Value</th><th class="num">Share</th></tr></thead>
          <tbody>${stageRows}</tbody>
        </table>
      </div>
      <div>
        <h2>Acquisition Sources</h2>
        <table>
          <thead><tr><th>Source</th><th class="num">Deals</th><th class="num">Value</th></tr></thead>
          <tbody>${sourceRows}</tbody>
        </table>
      </div>
    </div>

    ${
      report.byAgent.length > 0
        ? `<h2>${isAdmin ? "Sales Agent Performance" : "My Performance"}</h2>
          <table>
            <thead><tr><th>Agent</th><th class="num">Total</th><th class="num">Open</th><th class="num">Closed</th><th class="num">Win Rate</th><th class="num">Closed Value</th></tr></thead>
            <tbody>${agentRows}</tbody>
          </table>`
        : ""
    }

    <h2>Closed in the Last 7 Days</h2>
    ${
      report.closedLastWeek.length === 0
        ? `<div class="empty">No leads were closed in the last 7 days.</div>`
        : `<table>
            <thead><tr><th>Lead</th><th>Sales Agent</th><th>Source</th><th class="num">Value</th><th class="num">Days</th><th class="num">Closed</th></tr></thead>
            <tbody>${closedRows}</tbody>
          </table>`
    }
  </div>
</body>
</html>`;
}

export function PrintableReportModal({
  open,
  onClose,
  report,
  rangeLabel,
  isAdmin,
  userName = "Team Member",
  userRole = "User",
}: PrintableReportModalProps) {
  useEffect(() => {
    if (!open) return;
    document.body.classList.add("print-summary-active");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.classList.remove("print-summary-active");
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const winRate =
    report.totalLeads > 0
      ? Math.round((report.closedCount / report.totalLeads) * 100)
      : 0;

  const handleBrowserPrint = () => {
    const htmlEl = document.documentElement;
    const hadDark = htmlEl.classList.contains("dark");
    if (hadDark) htmlEl.classList.remove("dark");

    const restore = () => {
      if (hadDark) htmlEl.classList.add("dark");
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);

    requestAnimationFrame(() => {
      try {
        window.print();
      } catch {
        toast.error("Print dialog blocked by browser. Use Download HTML to print.");
        restore();
      }
      // Fallback restore in case the browser suppresses afterprint inside an iframe
      setTimeout(() => {
        if (hadDark && !htmlEl.classList.contains("dark")) {
          htmlEl.classList.add("dark");
        }
      }, 1500);
    });
  };

  const handleDownloadHtml = () => {
    const html = buildStandaloneReportHtml(
      report,
      rangeLabel,
      isAdmin,
      userName,
      userRole
    );
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `anvaya-report-${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("Downloaded printable report summary");
  };

  return createPortal(
    <div
      id="print-summary-portal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-summary-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-white text-slate-900 border border-slate-200 shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:rounded-none print:border-none print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Action Bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50 print:hidden">
          <div>
            <h2
              id="print-summary-title"
              className="text-sm font-semibold text-slate-900"
            >
              Print Summary Preview
            </h2>
            <p className="text-xs text-slate-500">
              Clean white-paper layout ready for printing or saving as PDF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download HTML</span>
            </button>
            <button
              type="button"
              onClick={handleBrowserPrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              aria-label="Close print preview"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6 bg-white text-slate-900 print:overflow-visible print:p-0">
          <header className="border-b border-slate-200 pb-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Anvaya CRM · Executive Report Summary
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {isAdmin ? "Pipeline Report Summary" : "My Pipeline Report Summary"}
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Date Range: <strong>{rangeLabel}</strong> · Prepared for {userName} ({userRole}) · Generated {formatDate(new Date())}
            </p>
          </header>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 break-inside-avoid">
            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500">Total Leads</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {report.totalLeads}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {report.pipelineCount} open · {report.closedCount} closed
              </div>
            </div>
            <div className="p-4 border-l border-slate-200 sm:border-l-0">
              <div className="text-[11px] font-medium text-slate-500">
                Open Pipeline Value
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatCurrency(report.pipelineValue)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Active opportunities
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500">
                Weighted Forecast
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
                {formatCurrency(report.weightedForecast)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Stage-probability adjusted
              </div>
            </div>
            <div className="p-4 border-l border-slate-200 sm:border-l-0">
              <div className="text-[11px] font-medium text-slate-500">
                Closed Revenue
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {formatCurrency(report.closedValue)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {winRate}% win rate · {report.avgTimeToClose}d avg
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 break-inside-avoid">
            <section>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Revenue by Pipeline Stage
              </h3>
              <table className="w-full text-left border-collapse border border-slate-200 text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 font-medium">Stage</th>
                    <th className="py-2 px-3 font-medium text-right">Deals</th>
                    <th className="py-2 px-3 font-medium text-right">Value</th>
                    <th className="py-2 px-3 font-medium text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.byStatus.map((row) => (
                    <tr key={row.status}>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {row.status}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.count}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(row.value)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                        {report.totalValue > 0
                          ? `${Math.round((row.value / report.totalValue) * 100)}%`
                          : "0%"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Leads by Acquisition Source
              </h3>
              <table className="w-full text-left border-collapse border border-slate-200 text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 font-medium">Source</th>
                    <th className="py-2 px-3 font-medium text-right">Deals</th>
                    <th className="py-2 px-3 font-medium text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.bySource.map((row) => (
                    <tr key={row.source}>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {row.source}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.count}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(row.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          {report.byAgent.length > 0 && (
            <section className="break-inside-avoid">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                {isAdmin ? "Sales Agent Performance" : "My Performance"}
              </h3>
              <table className="w-full text-left border-collapse border border-slate-200 text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 font-medium">Agent</th>
                    <th className="py-2 px-3 font-medium text-right">Total</th>
                    <th className="py-2 px-3 font-medium text-right">Open</th>
                    <th className="py-2 px-3 font-medium text-right">Closed</th>
                    <th className="py-2 px-3 font-medium text-right">Win Rate</th>
                    <th className="py-2 px-3 font-medium text-right">Closed Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.byAgent.map((agent) => (
                    <tr key={agent._id}>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {agent.name}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {agent.total}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {agent.open}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {agent.closed}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {agent.winRate}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700">
                        {formatCurrency(agent.closedValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="break-inside-avoid">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Closed in the Last 7 Days
            </h3>
            {report.closedLastWeek.length === 0 ? (
              <div className="p-4 border border-slate-200 rounded-lg text-xs text-slate-500">
                No leads were closed in the last 7 days.
              </div>
            ) : (
              <table className="w-full text-left border-collapse border border-slate-200 text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 font-medium">Lead</th>
                    <th className="py-2 px-3 font-medium">Sales Agent</th>
                    <th className="py-2 px-3 font-medium">Source</th>
                    <th className="py-2 px-3 font-medium text-right">Value</th>
                    <th className="py-2 px-3 font-medium text-right">Days</th>
                    <th className="py-2 px-3 font-medium text-right">Closed Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.closedLastWeek.map((lead) => (
                    <tr key={lead._id}>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {lead.name}
                      </td>
                      <td className="py-2 px-3 text-slate-700">
                        {lead.salesAgent?.name || "Unassigned"}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{lead.source}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                        {lead.dealValue ? formatCurrency(lead.dealValue) : "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {lead.timeToClose}d
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-600">
                        {formatDate(lead.closedAt || lead.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
}
