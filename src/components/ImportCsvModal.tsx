import { useRef, useState } from "react";
import { AlertCircle, Download, FileSpreadsheet, Upload, X } from "lucide-react";
import toast from "react-hot-toast";
import { api } from "../lib/api";
import {
  downloadSampleCsv,
  formatCurrency,
  parseLeadsCsv,
  type ParsedCsvLead,
} from "../lib/format";
import { EMAIL_REGEX } from "../lib/validation";

interface ImportCsvModalProps {
  open: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

export function ImportCsvModal({
  open,
  isAdmin,
  onClose,
  onImported,
}: ImportCsvModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState("");
  const [parsedRows, setParsedRows] = useState<ParsedCsvLead[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  if (!open) return null;

  const processCsv = (text: string) => {
    setRawText(text);
    if (!text.trim()) {
      setParsedRows([]);
      setParseError(null);
      return;
    }
    const { rows, error } = parseLeadsCsv(text);
    if (error) {
      setParsedRows([]);
      setParseError(error);
    } else {
      setParseError(null);
      setParsedRows(rows);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setParseError("CSV file must be 2 MB or smaller.");
      return;
    }
    const content = await file.text();
    processCsv(content);
  };

  const rowIssue = (row: ParsedCsvLead): string | null => {
    if (!row.name.trim()) return "Missing name";
    if (row.email && !EMAIL_REGEX.test(row.email)) return "Invalid email";
    if (!Number.isFinite(row.dealValue) || row.dealValue < 0)
      return "Invalid deal value";
    return null;
  };

  const validCount = parsedRows.filter((r) => !rowIssue(r)).length;
  const invalidCount = parsedRows.length - validCount;

  const resetAndClose = () => {
    if (importing) return;
    setRawText("");
    setParsedRows([]);
    setParseError(null);
    onClose();
  };

  const handleImport = async () => {
    if (parsedRows.length === 0) {
      setParseError("Upload a CSV file or paste CSV rows before importing.");
      return;
    }
    if (parsedRows.length > 100) {
      setParseError("Please import 100 rows or fewer per batch.");
      return;
    }
    setImporting(true);
    try {
      const result = await api.importLeads(
        parsedRows.map((r) => ({
          name: r.name,
          company: r.company,
          email: r.email,
          phone: r.phone,
          source: r.source,
          status: r.status,
          priority: r.priority,
          dealValue: Number.isFinite(r.dealValue) ? r.dealValue : 0,
          timeToClose: Number.isFinite(r.timeToClose) ? r.timeToClose : 14,
          salesAgent: r.salesAgent,
          tags: r.tags,
        }))
      );
      await onImported();
      if (result.importedCount > 0) {
        toast.success(
          `Imported ${result.importedCount} lead${
            result.importedCount === 1 ? "" : "s"
          }${
            result.skippedCount > 0
              ? ` (${result.skippedCount} skipped)`
              : ""
          }`
        );
        resetAndClose();
      } else {
        setParseError(
          result.errors[0]?.message || "No valid leads were imported."
        );
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Failed to import CSV leads."
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-csv-title"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="import-csv-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Import Leads from CSV
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Upload or paste up to 100 rows.{" "}
              {isAdmin
                ? "Unmatched agent names default to your own profile."
                : "All imported leads will be assigned to you."}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={resetAndClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Choose CSV File</span>
          </button>
          <button
            type="button"
            onClick={downloadSampleCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Template</span>
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="csv-paste-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Or paste CSV data
            </label>
            {(rawText || parseError || parsedRows.length > 0) && (
              <button
                type="button"
                onClick={() => processCsv("")}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
          </div>
          <textarea
            id="csv-paste-input"
            rows={5}
            value={rawText}
            onChange={(e) => processCsv(e.target.value)}
            placeholder="Name,Company,Email,Phone,Source,Status,Priority,Deal Value,Time to Close,Tags"
            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          />
        </div>

        {parseError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {parsedRows.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <div className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Preview ({parsedRows.length} rows)</span>
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  {validCount} ready
                </span>
                {invalidCount > 0 && (
                  <span className="text-red-600 dark:text-red-400 font-medium">
                    {invalidCount} will be skipped
                  </span>
                )}
              </div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto max-h-56">
              <table className="w-full text-left border-collapse text-xs min-w-[560px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-3 font-medium">Row</th>
                    <th className="py-2 px-3 font-medium">Lead</th>
                    <th className="py-2 px-3 font-medium">Company</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium text-right">Value</th>
                    <th className="py-2 px-3 font-medium">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {parsedRows.slice(0, 20).map((row) => {
                    const issue = rowIssue(row);
                    return (
                      <tr
                        key={row.rowNumber}
                        className={
                          issue ? "bg-red-50/50 dark:bg-red-950/20" : undefined
                        }
                      >
                        <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">
                          {row.rowNumber}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {row.name || "—"}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                          {row.company || "—"}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                          {row.status}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCurrency(row.dealValue)}
                        </td>
                        <td className="py-2 px-3">
                          {issue ? (
                            <span className="text-red-600 dark:text-red-400 font-medium">
                              {issue}
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Ready
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {parsedRows.length > 20 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Showing first 20 of {parsedRows.length} rows.
              </p>
            )}
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={importing}
            onClick={resetAndClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || validCount === 0}
            onClick={() => void handleImport()}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {importing
              ? "Importing..."
              : `Import ${validCount > 0 ? validCount : ""} Lead${
                  validCount === 1 ? "" : "s"
                }`}
          </button>
        </div>
      </div>
    </div>
  );
}
